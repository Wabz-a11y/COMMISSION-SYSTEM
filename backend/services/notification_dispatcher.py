"""
Unified Multi-Channel Notification Dispatcher for ACC DeJury.
Coordinates In-App (MongoDB), Email (via standalone email-api), and SMS (via TalkSasa).
"""
from __future__ import annotations

import os
from typing import Any, Dict, List, Optional

from .email_service import (
    get_email_service_status,
    send_case_update_email,
    send_complaint_receipt_email,
    send_generic_email,
    send_staff_assigned_email,
)
from .sms_service import (
    get_sms_service_status,
    send_admin_sms_alert,
    send_case_update_sms,
    send_complaint_receipt_sms,
    send_sms,
    send_sms_background,
    send_staff_assigned_sms,
)


def get_notification_channels_status() -> Dict[str, Any]:
    return {
        "in_app": {"configured": True, "provider": "mongodb"},
        "email": get_email_service_status(),
        "sms": get_sms_service_status(),
    }


def _resolve_contact_targets(
    case: Optional[Dict[str, Any]] = None,
    profile: Optional[Dict[str, Any]] = None,
    settings_override: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Resolve recipient email, phone, and enabled channel flags."""
    prof = profile or {}
    ns = settings_override if isinstance(settings_override, dict) else (prof.get("notification_settings") or {})
    channels_cfg = ns.get("channels") or {}

    # Resolve email: complaint email > custom_email > profile email
    case_email = ((case or {}).get("complainantEmail") or "").strip()
    custom_email = (ns.get("custom_email") or "").strip()
    profile_email = (prof.get("email") or "").strip()
    if settings_override is not None:
        email_mode = ns.get("email_mode") or "profile"
        target_email = custom_email if (email_mode == "custom" and custom_email) else (profile_email or custom_email or case_email)
    else:
        target_email = case_email or custom_email or profile_email

    # Resolve phone: complaint phone > notification phone > profile phone
    case_phone = ((case or {}).get("complainantPhone") or "").strip()
    ns_phone = (ns.get("phone_number") or "").strip()
    profile_phone = (prof.get("phone") or "").strip()
    if settings_override is not None:
        target_phone = ns_phone or profile_phone or case_phone
    else:
        target_phone = case_phone or ns_phone or profile_phone

    enabled_master = ns.get("enabled", True) if ns else True
    email_enabled = bool(enabled_master and channels_cfg.get("email", bool(target_email)))
    sms_enabled = bool(enabled_master and channels_cfg.get("sms", bool(target_phone)))

    return {
        "email": target_email,
        "phone": target_phone,
        "emailEnabled": email_enabled,
        "smsEnabled": sms_enabled,
    }


def dispatch_complaint_filed_notifications(
    case: Dict[str, Any],
    profile: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Dispatch Email + SMS acknowledgement when a new complaint is submitted."""
    targets = _resolve_contact_targets(case=case, profile=profile)
    report: Dict[str, Any] = {"in_app": {"success": True}}
    channels_used: List[str] = ["In-App"]

    if targets["email"] and targets["emailEnabled"]:
        res = send_complaint_receipt_email(case, targets["email"], background=True)
        report["email"] = res
        if res.get("success"):
            channels_used.append("Email")

    if targets["phone"] and targets["smsEnabled"]:
        res = send_complaint_receipt_sms(case, targets["phone"], background=True)
        report["sms"] = res
        if res.get("success"):
            channels_used.append("SMS")

    # Optional Commission duty alert for Critical urgency complaints
    if str(case.get("urgency") or "").lower() == "critical":
        alert_msg = (
            f"ACC CRITICAL ALERT: New case {case.get('id')} against {case.get('advocateName')} "
            f"({case.get('category')}). Immediate State Counsel triage required."
        )
        report["admin_sms"] = send_admin_sms_alert(alert_msg, background=True)

        admin_email = (os.getenv("COMMISSION_ADMIN_EMAIL") or "").strip()
        if admin_email and "@" in admin_email:
            report["admin_email"] = send_generic_email(
                to_email=admin_email,
                subject=f"[ACC CRITICAL] New Complaint Filed — {case.get('id')}",
                message_text=(
                    f"A Critical urgency complaint has been filed.\n\n"
                    f"Case ID: {case.get('id')}\n"
                    f"Complainant: {case.get('complainantName')}\n"
                    f"Advocate: {case.get('advocateName')}\n"
                    f"Category: {case.get('category')}\n"
                    f"ADR Status: {case.get('adrStatus')}\n"
                ),
                portal_label="ACC Commission Staff Portal",
                cta_url=(os.getenv("COMMISSION_URL") or "http://localhost:5174").strip(),
                cta_text="Open Commission Docket",
                background=True,
            )

    return {"channelsDispatched": channels_used, "deliveryReport": report}


def dispatch_case_updated_notifications(
    case: Dict[str, Any],
    title: str,
    message: str,
    actor: str,
    profile: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Dispatch Email + SMS when a complaint is updated by the Commission or complainant."""
    targets = _resolve_contact_targets(case=case, profile=profile)
    report: Dict[str, Any] = {"in_app": {"success": True}}
    channels_used: List[str] = ["In-App"]

    if targets["email"] and targets["emailEnabled"]:
        res = send_case_update_email(case, targets["email"], title=title, message=message, actor=actor, background=True)
        report["email"] = res
        if res.get("success"):
            channels_used.append("Email")

    if targets["phone"] and targets["smsEnabled"]:
        res = send_case_update_sms(case, targets["phone"], summary=message, background=True)
        report["sms"] = res
        if res.get("success"):
            channels_used.append("SMS")

    return {"channelsDispatched": channels_used, "deliveryReport": report}


def dispatch_test_notifications_sync(
    settings_obj: Dict[str, Any],
    profile: Optional[Dict[str, Any]],
    case_id: str,
    stage_num: int,
    status_label: str,
) -> Dict[str, Any]:
    """Synchronously test Email & SMS delivery and return exact per-channel status."""
    targets = _resolve_contact_targets(profile=profile, settings_override=settings_obj)
    language = settings_obj.get("language", "English")
    summary_text = (
        f"[{language}] ACC Test Alert — Case {case_id} is currently at Stage {stage_num}/5 ({status_label}). "
        f"Your multi-channel notifications are active."
    )

    report: Dict[str, Any] = {"in_app": {"success": True}}
    channels_used: List[str] = ["In-App"]

    if targets["emailEnabled"] and targets["email"]:
        email_res = send_generic_email(
            to_email=targets["email"],
            subject=f"ACC Notification Test ({case_id})",
            message_text=summary_text,
            portal_label="ACC Citizen Complaints Portal",
            cta_url=(os.getenv("FRONTEND_URL") or "http://localhost:5173").strip(),
            cta_text="Open ACC Portal",
            background=False,
        )
        report["email"] = email_res
        if email_res.get("success"):
            channels_used.append("Email")
    elif targets["emailEnabled"]:
        report["email"] = {"success": False, "skipped": True, "error": "No email address configured"}

    if targets["smsEnabled"] and targets["phone"]:
        sms_res = send_sms(targets["phone"], summary_text)
        report["sms"] = sms_res
        if sms_res.get("success"):
            channels_used.append("SMS")
    elif targets["smsEnabled"]:
        report["sms"] = {"success": False, "skipped": True, "error": "No phone number configured"}

    return {
        "channelsDispatched": channels_used,
        "deliveryReport": report,
        "targetEmail": targets["email"],
        "targetPhone": targets["phone"],
    }


def dispatch_staff_welcome_notification(staff: Dict[str, Any]) -> Dict[str, Any]:
    """Send onboarding email + SMS when Commission Administrator creates a new staff account."""
    email_res = send_staff_assigned_email(staff, background=True)
    sms_res = send_staff_assigned_sms(staff, background=True) if (staff.get("phone") or "").strip() else {"success": False, "skipped": True}
    return {"email": email_res, "sms": sms_res}

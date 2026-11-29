"""
Unified Multi-Channel Notification Dispatcher for ACC DeJury.
Coordinates In-App (MongoDB), Email (via email-api + SMTP fallback), and SMS (via TalkSasa),
recording every Email/SMS attempt in the persistent `notification_outbox` so undelivered
notifications per channel are automatically checked and redelivered.
"""
from __future__ import annotations

import os
from typing import Any, Dict, List, Optional

from .delivery_queue import (
    dispatch_with_outbox,
    list_undelivered_notifications,
    retry_undelivered_notifications,
)
from .email_service import get_email_service_status
from .sms_service import get_sms_service_status, normalize_kenyan_phone


def get_notification_channels_status() -> Dict[str, Any]:
    undelivered_email = len(list_undelivered_notifications(channel="email"))
    undelivered_sms = len(list_undelivered_notifications(channel="sms"))
    return {
        "in_app": {"configured": True, "provider": "mongodb"},
        "email": {**get_email_service_status(), "undeliveredCount": undelivered_email},
        "sms": {**get_sms_service_status(), "undeliveredCount": undelivered_sms},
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

    case_email = ((case or {}).get("complainantEmail") or "").strip()
    custom_email = (ns.get("custom_email") or "").strip()
    profile_email = (prof.get("email") or "").strip()
    if settings_override is not None:
        email_mode = ns.get("email_mode") or "profile"
        target_email = (
            custom_email
            if (email_mode == "custom" and custom_email)
            else (profile_email or custom_email or case_email)
        )
    else:
        target_email = case_email or custom_email or profile_email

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
    notification_id: str = "",
) -> Dict[str, Any]:
    """Dispatch Email + SMS acknowledgement via persistent outbox when a complaint is submitted."""
    targets = _resolve_contact_targets(case=case, profile=profile)
    report: Dict[str, Any] = {"in_app": {"success": True}}
    channels_used: List[str] = ["In-App"]
    case_id = case.get("id") or ""

    citizen_assessment = case.get("juriCitizenAssessment") or {}
    is_valid_for_acc = citizen_assessment.get("accJurisdictionValid", True)
    jurisdiction_verdict = (citizen_assessment.get("jurisdictionVerdict") or "").strip()
    next_steps = citizen_assessment.get("nextStepsForComplainant") or []
    first_next_step = (next_steps[0] if isinstance(next_steps, list) and next_steps else "").strip()

    if targets["email"] and targets["emailEnabled"] and "@" in targets["email"]:
        if not is_valid_for_acc:
            res = dispatch_with_outbox(
                channel="email",
                kind="case_update",
                recipient=targets["email"],
                payload={
                    "case": case,
                    "title": f"Jurisdiction Notice for {case_id} — Action Required",
                    "message": (
                        f"Juri Citizen reviewed your complaint ({case_id}) and flagged that it may fall outside "
                        f"the Advocates Complaints Commission (ACC) mandate: {jurisdiction_verdict}. "
                        f"{('Recommended next step: ' + first_next_step) if first_next_step else ''}"
                    ).strip(),
                    "actor": "Juri Citizen (ACC Intake Assistant)",
                },
                notification_id=notification_id,
                case_id=case_id,
                background=True,
            )
        else:
            res = dispatch_with_outbox(
                channel="email",
                kind="complaint_receipt",
                recipient=targets["email"],
                payload={"case": case},
                notification_id=notification_id,
                case_id=case_id,
                background=True,
            )
        report["email"] = res
        channels_used.append("Email")

    if targets["phone"] and targets["smsEnabled"]:
        phone_norm = normalize_kenyan_phone(targets["phone"])
        if len(phone_norm) >= 9:
            advocate = case.get("advocateName") or "Advocate"
            urgency = case.get("urgency") or "Standard"
            if not is_valid_for_acc:
                short_reason = (jurisdiction_verdict or "Outside ACC mandate")[:110]
                short_next = first_next_step[:110] if first_next_step else "Check your ACC Portal for guidance."
                sms_msg = (
                    f"ACC Jurisdiction Notice ({case_id}): Your submission may not be handled by ACC "
                    f"({short_reason}). Next step: {short_next}"
                )
            else:
                sms_msg = (
                    f"ACC Notice: Your complaint ({case_id}) against {advocate} has been registered "
                    f"(Priority: {urgency}). Quote {case_id} in all correspondence. "
                    f"Track progress on the ACC Portal."
                )
            res = dispatch_with_outbox(
                channel="sms",
                kind="sms_text",
                recipient=phone_norm,
                payload={"message": sms_msg},
                notification_id=notification_id,
                case_id=case_id,
                background=True,
            )
            report["sms"] = res
            channels_used.append("SMS")

    # Optional Commission duty alert for Critical urgency complaints
    if str(case.get("urgency") or "").lower() == "critical":
        admin_phone = (
            os.getenv("COMMISSION_ADMIN_PHONE")
            or os.getenv("ACC_SUPPORT_PHONE")
            or os.getenv("SUPPORT_PHONE")
            or ""
        ).strip()
        if admin_phone:
            alert_msg = (
                f"ACC CRITICAL ALERT: New case {case_id} against {case.get('advocateName')} "
                f"({case.get('category')}). Immediate State Counsel triage required."
            )
            report["admin_sms"] = dispatch_with_outbox(
                channel="sms",
                kind="sms_text",
                recipient=normalize_kenyan_phone(admin_phone),
                payload={"message": alert_msg},
                case_id=case_id,
                background=True,
            )

        admin_email = (os.getenv("COMMISSION_ADMIN_EMAIL") or "").strip()
        if admin_email and "@" in admin_email:
            report["admin_email"] = dispatch_with_outbox(
                channel="email",
                kind="generic",
                recipient=admin_email,
                payload={
                    "subject": f"[ACC CRITICAL] New Complaint Filed — {case_id}",
                    "message_text": (
                        f"A Critical urgency complaint has been filed.\n\n"
                        f"Case ID: {case_id}\n"
                        f"Complainant: {case.get('complainantName')}\n"
                        f"Advocate: {case.get('advocateName')}\n"
                        f"Category: {case.get('category')}\n"
                        f"ADR Status: {case.get('adrStatus')}\n"
                    ),
                    "portal_label": "ACC Commission Staff Portal",
                    "cta_url": (os.getenv("COMMISSION_URL") or "http://localhost:5174").strip(),
                    "cta_text": "Open Commission Docket",
                },
                case_id=case_id,
                background=True,
            )

    return {"channelsDispatched": channels_used, "deliveryReport": report}


def dispatch_case_updated_notifications(
    case: Dict[str, Any],
    title: str,
    message: str,
    actor: str,
    profile: Optional[Dict[str, Any]] = None,
    notification_id: str = "",
) -> Dict[str, Any]:
    """Dispatch Email + SMS via persistent outbox when a complaint is updated."""
    targets = _resolve_contact_targets(case=case, profile=profile)
    report: Dict[str, Any] = {"in_app": {"success": True}}
    channels_used: List[str] = ["In-App"]
    case_id = case.get("id") or ""

    if targets["email"] and targets["emailEnabled"] and "@" in targets["email"]:
        res = dispatch_with_outbox(
            channel="email",
            kind="case_update",
            recipient=targets["email"],
            payload={"case": case, "title": title, "message": message, "actor": actor},
            notification_id=notification_id,
            case_id=case_id,
            background=True,
        )
        report["email"] = res
        channels_used.append("Email")

    if targets["phone"] and targets["smsEnabled"]:
        phone_norm = normalize_kenyan_phone(targets["phone"])
        if len(phone_norm) >= 9:
            stage_num = int(case.get("stageIndex") or 0) + 1
            status = case.get("status") or "Updated"
            short_summary = (message or "").strip()
            if len(short_summary) > 180:
                short_summary = short_summary[:177] + "..."
            sms_msg = f"ACC Case Update ({case_id}): Stage {stage_num}/5 ({status}). {short_summary}"
            res = dispatch_with_outbox(
                channel="sms",
                kind="sms_text",
                recipient=phone_norm,
                payload={"message": sms_msg},
                notification_id=notification_id,
                case_id=case_id,
                background=True,
            )
            report["sms"] = res
            channels_used.append("SMS")

    return {"channelsDispatched": channels_used, "deliveryReport": report}


def dispatch_test_notifications_sync(
    settings_obj: Dict[str, Any],
    profile: Optional[Dict[str, Any]],
    case_id: str,
    stage_num: int,
    status_label: str,
    notification_id: str = "",
) -> Dict[str, Any]:
    """Synchronously test Email & SMS delivery via outbox and return exact per-channel status."""
    targets = _resolve_contact_targets(profile=profile, settings_override=settings_obj)
    language = settings_obj.get("language", "English")
    summary_text = (
        f"[{language}] ACC Test Alert — Case {case_id} is currently at Stage {stage_num}/5 ({status_label}). "
        f"Your notifications are active."
    )

    report: Dict[str, Any] = {"in_app": {"success": True}}
    channels_used: List[str] = ["In-App"]

    if targets["emailEnabled"] and targets["email"] and "@" in targets["email"]:
        email_res = dispatch_with_outbox(
            channel="email",
            kind="generic",
            recipient=targets["email"],
            payload={
                "subject": f"ACC Notification Test ({case_id})",
                "message_text": summary_text,
                "portal_label": "ACC Citizen Complaints Portal",
                "cta_url": (os.getenv("FRONTEND_URL") or "http://localhost:5173").strip(),
                "cta_text": "Open ACC Portal",
            },
            notification_id=notification_id,
            case_id=case_id,
            background=False,
        )
        report["email"] = email_res
        if email_res.get("success"):
            channels_used.append("Email")
    elif targets["emailEnabled"]:
        report["email"] = {"success": False, "skipped": True, "error": "No email address configured"}

    if targets["smsEnabled"] and targets["phone"]:
        phone_norm = normalize_kenyan_phone(targets["phone"])
        if len(phone_norm) >= 9:
            sms_res = dispatch_with_outbox(
                channel="sms",
                kind="sms_text",
                recipient=phone_norm,
                payload={"message": summary_text},
                notification_id=notification_id,
                case_id=case_id,
                background=False,
            )
            report["sms"] = sms_res
            if sms_res.get("success"):
                channels_used.append("SMS")
        else:
            report["sms"] = {"success": False, "error": "Invalid phone number"}
    elif targets["smsEnabled"]:
        report["sms"] = {"success": False, "skipped": True, "error": "No phone number configured"}

    return {
        "channelsDispatched": channels_used,
        "deliveryReport": report,
        "targetEmail": targets["email"],
        "targetPhone": targets["phone"],
    }


def dispatch_staff_welcome_notification(staff: Dict[str, Any]) -> Dict[str, Any]:
    """Send onboarding email + SMS via outbox when Commission Administrator creates a new staff account."""
    result: Dict[str, Any] = {}
    email = (staff.get("email") or "").strip()
    if email and "@" in email:
        result["email"] = dispatch_with_outbox(
            channel="email",
            kind="staff_welcome",
            recipient=email,
            payload={"staff": staff},
            background=True,
        )
    phone = (staff.get("phone") or "").strip()
    if phone:
        phone_norm = normalize_kenyan_phone(phone)
        if len(phone_norm) >= 9:
            name = staff.get("name") or "Counsel"
            role = staff.get("role") or "State Counsel"
            sms_msg = (
                f"ACC Commission Portal: Hello {name}, your account ({email}) has been assigned "
                f"the role '{role}'. Please sign in using the credentials provided by the Administrator."
            )
            result["sms"] = dispatch_with_outbox(
                channel="sms",
                kind="sms_text",
                recipient=phone_norm,
                payload={"message": sms_msg},
                background=True,
            )
    return result


def dispatch_official_notice_sync(
    *,
    case_id: str,
    subject: str,
    body_text: str,
    sms_summary: str,
    advocate_email: str = "",
    advocate_phone: str = "",
    send_email: bool = True,
    send_sms: bool = True,
    cc_complainant: bool = False,
    complainant_email: str = "",
    complainant_phone: str = "",
) -> Dict[str, Any]:
    """Synchronously dispatch an official ACC notice/summons to the respondent advocate (and optional complainant CC)."""
    report: Dict[str, Any] = {}
    channels_used: List[str] = []
    recipients: List[str] = []

    adv_email = (advocate_email or "").strip()
    adv_phone = (advocate_phone or "").strip()
    comp_email = (complainant_email or "").strip()
    comp_phone = (complainant_phone or "").strip()

    if send_email:
        if adv_email and "@" in adv_email:
            email_res = dispatch_with_outbox(
                channel="email",
                kind="generic",
                recipient=adv_email,
                payload={
                    "subject": subject,
                    "message_text": body_text,
                    "portal_label": "Advocates Complaints Commission — Official Statutory Notice",
                    "cta_url": (os.getenv("FRONTEND_URL") or "http://localhost:5173").strip(),
                    "cta_text": "ACC Portal",
                },
                case_id=case_id,
                background=False,
            )
            report["advocateEmail"] = {**email_res, "recipient": adv_email}
            recipients.append(f"Advocate Email ({adv_email})")
            if email_res.get("success") and "Email" not in channels_used:
                channels_used.append("Email")
        else:
            report["advocateEmail"] = {"success": False, "skipped": True, "error": "No valid advocate email provided"}

        if cc_complainant and comp_email and "@" in comp_email and comp_email.lower() != adv_email.lower():
            cc_email_res = dispatch_with_outbox(
                channel="email",
                kind="generic",
                recipient=comp_email,
                payload={
                    "subject": f"[CC] {subject}",
                    "message_text": body_text,
                    "portal_label": "Advocates Complaints Commission — Complainant Copy",
                    "cta_url": (os.getenv("FRONTEND_URL") or "http://localhost:5173").strip(),
                    "cta_text": "Track Complaint",
                },
                case_id=case_id,
                background=False,
            )
            report["complainantCcEmail"] = {**cc_email_res, "recipient": comp_email}
            recipients.append(f"Complainant CC Email ({comp_email})")
            if cc_email_res.get("success") and "Email" not in channels_used:
                channels_used.append("Email")

    if send_sms:
        phone_norm = normalize_kenyan_phone(adv_phone) if adv_phone else ""
        if len(phone_norm) >= 9:
            sms_res = dispatch_with_outbox(
                channel="sms",
                kind="sms_text",
                recipient=phone_norm,
                payload={"message": sms_summary[:440]},
                case_id=case_id,
                background=False,
            )
            report["advocateSms"] = {**sms_res, "recipient": phone_norm}
            recipients.append(f"Advocate SMS ({phone_norm})")
            if sms_res.get("success") and "SMS" not in channels_used:
                channels_used.append("SMS")
        else:
            report["advocateSms"] = {"success": False, "skipped": True, "error": "No valid advocate phone number provided"}

        if cc_complainant and comp_phone:
            comp_norm = normalize_kenyan_phone(comp_phone)
            if len(comp_norm) >= 9 and comp_norm != phone_norm:
                cc_sms_res = dispatch_with_outbox(
                    channel="sms",
                    kind="sms_text",
                    recipient=comp_norm,
                    payload={"message": f"ACC Copy ({case_id}): {sms_summary}"[:440]},
                    case_id=case_id,
                    background=False,
                )
                report["complainantCcSms"] = {**cc_sms_res, "recipient": comp_norm}
                recipients.append(f"Complainant CC SMS ({comp_norm})")
                if cc_sms_res.get("success") and "SMS" not in channels_used:
                    channels_used.append("SMS")

    return {
        "channelsDispatched": channels_used,
        "deliveryReport": report,
        "recipients": recipients,
    }


def dispatch_certificate_requested_notifications(
    cert: Dict[str, Any],
    profile: Optional[Dict[str, Any]] = None,
    notification_id: str = "",
) -> Dict[str, Any]:
    """Dispatch In-App + Email + SMS notifications when a Certificate of Good Standing is requested."""
    report: Dict[str, Any] = {"in_app": {"success": True}}
    channels_used: List[str] = ["In-App"]

    cert_id = cert.get("id") or ""
    verif_code = cert.get("verificationCode") or ""
    adv_name = cert.get("advocateName") or "Advocate"
    lsk_no = cert.get("lskNumber") or ""
    screening = cert.get("autoScreeningNote") or ""
    lsk_info = cert.get("lskVerification") or {}
    lsk_summary = (
        f"LSK Live Check: {lsk_info.get('practicingStatus', 'Verified')} ({lsk_info.get('practicingYear', '')})"
        if lsk_info.get("verified")
        else "LSK Live Check: Pending manual confirmation"
    )

    prof = profile or {}
    target_email = (cert.get("email") or prof.get("email") or "").strip()
    target_phone = (cert.get("phone") or prof.get("phone") or "").strip()
    frontend_url = (os.getenv("FRONTEND_URL") or "http://localhost:5173").strip().rstrip("/")
    commission_url = (os.getenv("COMMISSION_URL") or "http://localhost:5174").strip().rstrip("/")

    if target_email and "@" in target_email:
        res = dispatch_with_outbox(
            channel="email",
            kind="generic",
            recipient=target_email,
            payload={
                "subject": f"ACC Certificate of Good Standing Request Received — {cert_id}",
                "message_text": (
                    f"Dear {adv_name},\n\n"
                    f"Your request for an Advocates Complaints Commission (ACC) Certificate of Good Standing has been received.\n\n"
                    f"Request Reference: {cert_id}\n"
                    f"Verification Code: {verif_code}\n"
                    f"LSK / P.105 No: {lsk_no}\n"
                    f"Purpose: {cert.get('purpose') or 'General Standing'}\n"
                    f"ACC Screening: {screening}\n"
                    f"{lsk_summary}\n\n"
                    f"You will be notified via Email, SMS, and In-App once Commission Counsel completes review."
                ),
                "portal_label": "ACC Citizen & Advocate Portal",
                "cta_url": frontend_url,
                "cta_text": "Open ACC Portal",
            },
            notification_id=notification_id,
            case_id=cert_id,
            background=True,
        )
        report["email"] = res
        channels_used.append("Email")

    if target_phone:
        phone_norm = normalize_kenyan_phone(target_phone)
        if len(phone_norm) >= 9:
            sms_msg = (
                f"ACC Good Standing ({cert_id}): Request received for {adv_name} ({lsk_no}). "
                f"Verification Code: {verif_code}. Status: Pending Counsel review."
            )
            res = dispatch_with_outbox(
                channel="sms",
                kind="sms_text",
                recipient=phone_norm,
                payload={"message": sms_msg},
                notification_id=notification_id,
                case_id=cert_id,
                background=True,
            )
            report["sms"] = res
            channels_used.append("SMS")

    # Notify Commission admin/duty channels if configured
    admin_email = (os.getenv("COMMISSION_ADMIN_EMAIL") or "").strip()
    if admin_email and "@" in admin_email:
        report["commission_email"] = dispatch_with_outbox(
            channel="email",
            kind="generic",
            recipient=admin_email,
            payload={
                "subject": f"[ACC Desk] New Good Standing Request — {cert_id} ({adv_name})",
                "message_text": (
                    f"A new Certificate of Good Standing request requires review.\n\n"
                    f"Request ID: {cert_id}\n"
                    f"Advocate: {adv_name} ({lsk_no})\n"
                    f"Law Firm: {cert.get('lawFirm') or 'N/A'}\n"
                    f"ACC Auto-Screen: {screening}\n"
                    f"{lsk_summary}\n"
                ),
                "portal_label": "ACC Commission Operations Console",
                "cta_url": commission_url,
                "cta_text": "Review in Good Standing Desk",
            },
            case_id=cert_id,
            background=True,
        )

    admin_phone = (
        os.getenv("COMMISSION_ADMIN_PHONE")
        or os.getenv("ACC_SUPPORT_PHONE")
        or ""
    ).strip()
    if admin_phone:
        admin_norm = normalize_kenyan_phone(admin_phone)
        if len(admin_norm) >= 9:
            report["commission_sms"] = dispatch_with_outbox(
                channel="sms",
                kind="sms_text",
                recipient=admin_norm,
                payload={
                    "message": f"ACC Desk: New Good Standing request {cert_id} for {adv_name} ({lsk_no}). {screening[:110]}"
                },
                case_id=cert_id,
                background=True,
            )

    return {"channelsDispatched": channels_used, "deliveryReport": report}


def dispatch_certificate_decision_notifications(
    cert: Dict[str, Any],
    reviewer: str,
    profile: Optional[Dict[str, Any]] = None,
    notification_id: str = "",
) -> Dict[str, Any]:
    """Dispatch In-App + Email + SMS notifications when a Certificate of Good Standing is Approved or Declined."""
    report: Dict[str, Any] = {"in_app": {"success": True}}
    channels_used: List[str] = ["In-App"]

    cert_id = cert.get("id") or ""
    verif_code = cert.get("verificationCode") or ""
    adv_name = cert.get("advocateName") or "Advocate"
    lsk_no = cert.get("lskNumber") or ""
    status = cert.get("status") or "Updated"
    review_note = (cert.get("reviewNote") or "").strip()

    prof = profile or {}
    target_email = (cert.get("email") or prof.get("email") or "").strip()
    target_phone = (cert.get("phone") or prof.get("phone") or "").strip()
    frontend_url = (os.getenv("FRONTEND_URL") or "http://localhost:5173").strip().rstrip("/")

    if target_email and "@" in target_email:
        if status == "Approved":
            subject = f"APPROVED: ACC Certificate of Good Standing Issued — {verif_code}"
            body_text = (
                f"Dear {adv_name},\n\n"
                f"Your ACC Certificate of Good Standing has been APPROVED and issued.\n\n"
                f"Certificate Ref: {cert_id}\n"
                f"Public Verification Code: {verif_code}\n"
                f"LSK / P.105 No: {lsk_no}\n"
                f"Authorized By: {reviewer}\n"
                f"Note: {review_note or 'Cleared against ACC complaints docket.'}\n\n"
                f"Anyone can verify this certificate online using code {verif_code}."
            )
        else:
            subject = f"ACC Certificate of Good Standing Update ({status}) — {cert_id}"
            body_text = (
                f"Dear {adv_name},\n\n"
                f"Your ACC Certificate of Good Standing request ({cert_id}) has been marked as {status}.\n\n"
                f"LSK / P.105 No: {lsk_no}\n"
                f"Reviewed By: {reviewer}\n"
                f"Reason / Note: {review_note or cert.get('autoScreeningNote') or 'Contact ACC Registry for details.'}\n"
            )
        res = dispatch_with_outbox(
            channel="email",
            kind="generic",
            recipient=target_email,
            payload={
                "subject": subject,
                "message_text": body_text,
                "portal_label": "ACC Citizen & Advocate Portal",
                "cta_url": frontend_url,
                "cta_text": "Verify / View on ACC Portal",
            },
            notification_id=notification_id,
            case_id=cert_id,
            background=True,
        )
        report["email"] = res
        channels_used.append("Email")

    if target_phone:
        phone_norm = normalize_kenyan_phone(target_phone)
        if len(phone_norm) >= 9:
            if status == "Approved":
                sms_msg = (
                    f"ACC Good Standing APPROVED ({cert_id}): Certificate issued for {adv_name} ({lsk_no}). "
                    f"Public Verification Code: {verif_code}."
                )
            else:
                short_reason = (review_note or cert.get("autoScreeningNote") or "Pending active docket matters")[:120]
                sms_msg = (
                    f"ACC Good Standing {status.upper()} ({cert_id}) for {adv_name} ({lsk_no}). "
                    f"Note: {short_reason}"
                )
            res = dispatch_with_outbox(
                channel="sms",
                kind="sms_text",
                recipient=phone_norm,
                payload={"message": sms_msg},
                notification_id=notification_id,
                case_id=cert_id,
                background=True,
            )
            report["sms"] = res
            channels_used.append("SMS")

    return {"channelsDispatched": channels_used, "deliveryReport": report}


__all__ = [
    "dispatch_case_updated_notifications",
    "dispatch_certificate_decision_notifications",
    "dispatch_certificate_requested_notifications",
    "dispatch_complaint_filed_notifications",
    "dispatch_official_notice_sync",
    "dispatch_staff_welcome_notification",
    "dispatch_test_notifications_sync",
    "get_notification_channels_status",
    "list_undelivered_notifications",
    "retry_undelivered_notifications",
]

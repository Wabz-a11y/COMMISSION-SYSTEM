"""
TalkSasa Bulk SMS Notification Service for ACC DeJury — modeled on HouseConnect's sms.py.

Required env vars in backend/.env:
  TALKSASA_API_KEY   = <your TalkSasa Bearer token>
  TALKSASA_SENDER_ID = <registered sender ID, e.g. TALKSASA or ACC-KENYA>
  TALKSASA_API_URL   = https://bulksms.talksasa.com/api/v3/sms/send
  ACC_SUPPORT_PHONE  = <optional Commission duty phone for critical alerts, e.g. +2547...>
"""
from __future__ import annotations

import os
import re
import threading
import logging
from typing import Any, Dict

import httpx

logger = logging.getLogger("acc_sms_service")

DEFAULT_TALKSASA_URL = "https://bulksms.talksasa.com/api/v3/sms/send"


def _get_sms_config() -> tuple[str, str, str]:
    api_key = (os.getenv("TALKSASA_API_KEY") or "").strip()
    sender_id = (os.getenv("TALKSASA_SENDER_ID") or "TALKSASA").strip()
    base_url = (os.getenv("TALKSASA_API_URL") or DEFAULT_TALKSASA_URL).strip()
    base_url = base_url.rstrip("/")
    if base_url.endswith("/sms/send"):
        url = base_url
    else:
        url = f"{base_url}/sms/send"
    return api_key, sender_id, url


def get_sms_service_status() -> Dict[str, Any]:
    api_key, sender_id, url = _get_sms_config()
    return {
        "configured": bool(api_key and sender_id),
        "provider": "talksasa",
        "senderId": sender_id if api_key else None,
        "endpoint": url,
    }


def normalize_kenyan_phone(phone: str) -> str:
    """Normalize Kenyan phone formats (07..., 01..., +254..., 7..., 1...) to 254XXXXXXXXX."""
    recipient = re.sub(r"[^\d]", "", (phone or "").strip().lstrip("+"))
    if recipient.startswith("0") and len(recipient) >= 9:
        recipient = "254" + recipient[1:]
    elif (recipient.startswith("7") or recipient.startswith("1")) and len(recipient) == 9:
        recipient = "254" + recipient
    return recipient


def send_sms(phone: str, message: str) -> Dict[str, Any]:
    """Send SMS via TalkSasa API v3 synchronously. Never raises to callers."""
    api_key, sender_id, url = _get_sms_config()

    if not api_key:
        logger.info("[TALKSASA] TALKSASA_API_KEY not configured — skipping SMS.")
        return {"success": False, "skipped": True, "error": "TALKSASA_API_KEY not configured"}
    if not sender_id:
        logger.info("[TALKSASA] TALKSASA_SENDER_ID not configured — skipping SMS.")
        return {"success": False, "skipped": True, "error": "TALKSASA_SENDER_ID not configured"}

    recipient = normalize_kenyan_phone(phone)
    if not recipient or len(recipient) < 9:
        logger.warning("[TALKSASA] Invalid phone: %s", phone)
        return {
            "success": False,
            "error": f"Invalid phone number: {phone}. Use format 07XXXXXXXX or 2547XXXXXXXX.",
        }

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    payload = {
        "recipient": recipient,
        "message": (message or "").strip()[:460],
        "sender_id": sender_id,
    }

    try:
        with httpx.Client(timeout=15.0) as client:
            r = client.post(url, json=payload, headers=headers)

        if r.status_code in (200, 201, 202):
            try:
                data = r.json()
                inner = data.get("data") if isinstance(data.get("data"), dict) else {}
                sms_id = data.get("id") or data.get("message_id") or inner.get("uid") or inner.get("queue_uid")
                status = str(data.get("status", "")).lower()
                if status in ("success", "sent", "queued", "accepted", ""):
                    logger.info("[TALKSASA] SMS accepted/sent to %s (ID: %s)", recipient, sms_id)
                    return {"success": True, "provider": "talksasa", "recipient": recipient, "id": sms_id}
                err = data.get("message") or data.get("error") or str(data)
                logger.warning("[TALKSASA] Provider notice for %s: %s", recipient, err)
                return {"success": False, "error": err, "recipient": recipient}
            except Exception:
                return {"success": True, "provider": "talksasa", "recipient": recipient}
        err_text = r.text[:300]
        logger.warning("[TALKSASA] HTTP %s: %s", r.status_code, err_text)
        return {"success": False, "error": f"HTTP {r.status_code}: {err_text}", "recipient": recipient}
    except Exception as e:
        logger.warning("[TALKSASA] Network/Timeout error sending SMS: %s", e)
        return {"success": False, "error": str(e), "recipient": recipient}


def send_sms_background(phone: str, message: str) -> Dict[str, Any]:
    """Queue TalkSasa SMS in a daemon thread so API responses remain non-blocking."""
    api_key, sender_id, _ = _get_sms_config()
    if not api_key or not sender_id:
        return {"success": False, "skipped": True, "error": "TALKSASA_API_KEY not configured"}
    recipient = normalize_kenyan_phone(phone)
    if not recipient or len(recipient) < 9:
        return {"success": False, "skipped": True, "error": "Invalid phone number"}
    t = threading.Thread(target=send_sms, args=(recipient, message), daemon=True)
    t.start()
    return {"success": True, "queued": True, "provider": "talksasa", "recipient": recipient}


def send_complaint_receipt_sms(
    case: Dict[str, Any],
    phone: str,
    background: bool = True,
) -> Dict[str, Any]:
    """Send concise ACC complaint registration SMS to complainant."""
    case_id = case.get("id") or ""
    advocate = case.get("advocateName") or "Advocate"
    urgency = case.get("urgency") or "Standard"
    msg = (
        f"ACC Notice: Your complaint ({case_id}) against {advocate} has been registered "
        f"(Priority: {urgency}). Quote {case_id} in all correspondence. "
        f"Track progress on the ACC Portal."
    )
    return send_sms_background(phone, msg) if background else send_sms(phone, msg)


def send_case_update_sms(
    case: Dict[str, Any],
    phone: str,
    summary: str,
    background: bool = True,
) -> Dict[str, Any]:
    """Send concise ACC case progress update SMS to complainant."""
    case_id = case.get("id") or ""
    stage_num = int(case.get("stageIndex") or 0) + 1
    status = case.get("status") or "Updated"
    short_summary = (summary or "").strip()
    if len(short_summary) > 180:
        short_summary = short_summary[:177] + "..."
    msg = f"ACC Case Update ({case_id}): Stage {stage_num}/5 ({status}). {short_summary}"
    return send_sms_background(phone, msg) if background else send_sms(phone, msg)


def send_staff_assigned_sms(staff: Dict[str, Any], background: bool = True) -> Dict[str, Any]:
    """Send onboarding SMS to a newly assigned Commission staff member if phone is provided."""
    phone = (staff.get("phone") or "").strip()
    if not phone:
        return {"success": False, "skipped": True, "error": "No staff phone provided"}
    name = staff.get("name") or "Counsel"
    role = staff.get("role") or "State Counsel"
    email = staff.get("email") or ""
    msg = (
        f"ACC Commission Portal: Hello {name}, your account ({email}) has been assigned "
        f"the role '{role}'. Please sign in using the credentials provided by the Administrator."
    )
    return send_sms_background(phone, msg) if background else send_sms(phone, msg)


def send_admin_sms_alert(message: str, background: bool = True) -> Dict[str, Any]:
    """Dispatch SMS alert to Commission duty/admin phone if configured."""
    target_phone = (
        os.getenv("COMMISSION_ADMIN_PHONE")
        or os.getenv("ACC_SUPPORT_PHONE")
        or os.getenv("SUPPORT_PHONE")
        or ""
    ).strip()
    if not target_phone:
        return {"success": False, "skipped": True, "error": "COMMISSION_ADMIN_PHONE not configured"}
    return send_sms_background(target_phone, message) if background else send_sms(target_phone, message)

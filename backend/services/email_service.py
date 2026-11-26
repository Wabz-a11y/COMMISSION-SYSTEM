"""
Centralized Email Client for ACC DeJury — modeled on HouseConnect's email-api pattern.
ALL emails are dispatched over HTTPS to the standalone `email-api` microservice (Vercel).
The Django backend never opens outbound SMTP sockets directly.

Required env vars in backend/.env:
  EMAIL_API_URL    = https://<your-acc-email-api>.vercel.app (or http://localhost:8001 locally)
  EMAIL_API_KEY    = <shared secret matching email-api EMAIL_API_KEY / EMAIL_API_SECRET>
  EMAIL_API_SECRET = <optional alias for EMAIL_API_KEY>
"""
from __future__ import annotations

import os
import threading
import logging
from typing import Any, Dict, Optional

import httpx

logger = logging.getLogger("acc_email_service")

_TIMEOUT = httpx.Timeout(connect=10.0, read=25.0, write=10.0, pool=5.0)


def _get_email_api_config() -> tuple[str, str]:
    api_url = (os.getenv("EMAIL_API_URL") or "").strip().rstrip("/")
    api_secret = (os.getenv("EMAIL_API_SECRET") or os.getenv("EMAIL_API_KEY") or "").strip()
    return api_url, api_secret


def get_email_service_status() -> Dict[str, Any]:
    api_url, api_secret = _get_email_api_config()
    return {
        "configured": bool(api_url),
        "hasSecret": bool(api_secret),
        "provider": "email-api",
        "endpoint": api_url or None,
    }


def _post_sync(endpoint: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """POST exclusively over HTTPS to the standalone Vercel email-api. Never opens SMTP from Render."""
    api_url, api_secret = _get_email_api_config()
    recipient = (payload.get("email") or payload.get("to_email") or "").strip()

    if not api_url:
        logger.info("[EMAIL-API] EMAIL_API_URL not configured — skipping /%s", endpoint)
        return {"success": False, "skipped": True, "error": "EMAIL_API_URL not configured", "recipient": recipient}

    url = f"{api_url}/{endpoint.lstrip('/')}"
    headers: Dict[str, str] = {"Content-Type": "application/json"}
    if api_secret:
        headers["X-Email-Secret"] = api_secret
        headers["Authorization"] = f"Bearer {api_secret}"

    try:
        with httpx.Client(timeout=_TIMEOUT) as client:
            r = client.post(url, json=payload, headers=headers)
        if r.status_code == 200:
            try:
                data = r.json()
                if data.get("sent", True):
                    logger.info("[EMAIL-API] Sent /%s -> %s", endpoint, recipient)
                    return {"success": True, "provider": "email-api", "recipient": recipient}
            except Exception:
                return {"success": True, "provider": "email-api", "recipient": recipient}
        api_error = f"HTTP {r.status_code}: {r.text[:250]}"
        logger.warning("[EMAIL-API] Failed /%s -> %s (%s)", endpoint, recipient, api_error)
        return {"success": False, "error": api_error, "recipient": recipient}
    except httpx.ConnectError as e:
        api_error = f"Email API unreachable: {e}"
        logger.warning("[EMAIL-API] Unreachable (%s): %s", url, e)
        return {"success": False, "error": api_error, "recipient": recipient}
    except httpx.TimeoutException as e:
        api_error = f"Email API timed out: {e}"
        logger.warning("[EMAIL-API] Timed out (%s): %s", url, e)
        return {"success": False, "error": api_error, "recipient": recipient}
    except Exception as e:
        logger.warning("[EMAIL-API] Unexpected error on /%s: %s", endpoint, e)
        return {"success": False, "error": str(e), "recipient": recipient}


def _dispatch(endpoint: str, payload: Dict[str, Any], background: bool = True) -> Dict[str, Any]:
    if not background:
        return _post_sync(endpoint, payload)
    api_url, _ = _get_email_api_config()
    if not api_url:
        return {"success": False, "skipped": True, "error": "EMAIL_API_URL not configured"}
    t = threading.Thread(target=_post_sync, args=(endpoint, payload), daemon=True)
    t.start()
    return {"success": True, "queued": True, "provider": "email-api"}


def _format_kes(amount: Any) -> str:
    try:
        val = float(amount or 0)
        return f"KES {val:,.0f}"
    except Exception:
        return "KES 0"


# ── Public ACC Email Helpers ──────────────────────────────────────────────────

def send_complaint_receipt_email(
    case: Dict[str, Any],
    to_email: str,
    background: bool = True,
) -> Dict[str, Any]:
    """Send official ACC complaint acknowledgement email via /send-complaint-receipt."""
    to_email = (to_email or "").strip()
    if not to_email or "@" not in to_email:
        return {"success": False, "skipped": True, "error": "No valid recipient email"}

    frontend_url = (os.getenv("FRONTEND_URL") or "http://localhost:5173").strip().rstrip("/")
    payload = {
        "email": to_email,
        "complainant_name": case.get("complainantName") or "Complainant",
        "case_id": case.get("id") or "",
        "advocate_name": case.get("advocateName") or "Advocate",
        "category": case.get("category") or "Professional Misconduct",
        "claimed_amount_formatted": _format_kes(case.get("claimedAmountKes")),
        "urgency": case.get("urgency") or "Standard",
        "adr_status": case.get("adrStatus") or "Intake & Preliminary Assessment",
        "submitted_at": case.get("submittedAt") or "",
        "portal_url": frontend_url,
    }
    return _dispatch("send-complaint-receipt", payload, background=background)


def send_case_update_email(
    case: Dict[str, Any],
    to_email: str,
    title: str,
    message: str,
    actor: str = "ACC State Counsel",
    background: bool = True,
) -> Dict[str, Any]:
    """Send case progress / Commission action update email via /send-case-update."""
    to_email = (to_email or "").strip()
    if not to_email or "@" not in to_email:
        return {"success": False, "skipped": True, "error": "No valid recipient email"}

    frontend_url = (os.getenv("FRONTEND_URL") or "http://localhost:5173").strip().rstrip("/")
    recovered = float(case.get("recoveredAmountKes") or 0)
    payload = {
        "email": to_email,
        "complainant_name": case.get("complainantName") or "Complainant",
        "case_id": case.get("id") or "",
        "title": title,
        "message": message,
        "status": case.get("status") or "Active",
        "stage_number": int(case.get("stageIndex") or 0) + 1,
        "actor": actor or "ACC State Counsel",
        "recovered_amount_formatted": _format_kes(recovered) if recovered > 0 else None,
        "portal_url": frontend_url,
    }
    return _dispatch("send-case-update", payload, background=background)


def send_staff_assigned_email(
    staff: Dict[str, Any],
    background: bool = True,
) -> Dict[str, Any]:
    """Notify newly assigned Commission staff member via /send-staff-welcome."""
    to_email = (staff.get("email") or "").strip()
    if not to_email or "@" not in to_email:
        return {"success": False, "skipped": True, "error": "No valid staff email"}

    commission_url = (os.getenv("COMMISSION_URL") or "http://localhost:5174").strip().rstrip("/")
    payload = {
        "email": to_email,
        "name": staff.get("name") or "Commission Staff",
        "role": staff.get("role") or "State Counsel",
        "department": staff.get("department") or "Complaints & Investigations",
        "assigned_by": staff.get("assignedBy") or "Commission Administrator",
        "portal_url": commission_url,
    }
    return _dispatch("send-staff-welcome", payload, background=background)


def send_generic_email(
    to_email: str,
    subject: str,
    message_text: str,
    message_html: str = "",
    portal_label: Optional[str] = None,
    cta_url: Optional[str] = None,
    cta_text: Optional[str] = None,
    reply_to: Optional[str] = None,
    background: bool = True,
) -> Dict[str, Any]:
    """Send a generic branded email via /send-message."""
    to_email = (to_email or "").strip()
    if not to_email or "@" not in to_email:
        return {"success": False, "skipped": True, "error": "No valid recipient email"}

    payload: Dict[str, Any] = {
        "email": to_email,
        "first_name": "",
        "subject": subject,
        "message_html": message_html or "",
        "message_text": message_text or "",
    }
    if portal_label:
        payload["portal_label"] = portal_label
    if cta_url:
        payload["cta_url"] = cta_url
    if cta_text:
        payload["cta_text"] = cta_text
    if reply_to:
        payload["reply_to"] = reply_to
    return _dispatch("send-message", payload, background=background)

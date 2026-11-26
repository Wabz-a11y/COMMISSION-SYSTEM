"""
Persistent Notification Outbox & Undelivered Retry Engine for ACC DeJury.
Tracks every Email and SMS delivery attempt in MongoDB (`db.notification_outbox`),
automatically retries undelivered items per channel on a background schedule,
and supports on-demand inspection and redelivery via API.
"""
from __future__ import annotations

import logging
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

logger = logging.getLogger("acc_delivery_queue")

_worker_lock = threading.Lock()
_worker_started = False


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _get_outbox_collection():
    from api.database import get_db
    return get_db().notification_outbox


def _get_notifications_collection():
    from api.database import get_db
    return get_db().notifications


def enqueue_delivery_record(
    channel: str,
    kind: str,
    recipient: str,
    payload: Dict[str, Any],
    notification_id: str = "",
    case_id: str = "",
    initial_result: Optional[Dict[str, Any]] = None,
    max_attempts: int = 10,
) -> Dict[str, Any]:
    """Record a channel delivery attempt in db.notification_outbox."""
    now = _now_iso()
    res = initial_result or {}
    succeeded = bool(res.get("success")) and not bool(res.get("queued"))
    status = "delivered" if succeeded else ("pending" if res.get("queued") else "failed")

    doc: Dict[str, Any] = {
        "id": f"outbox-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}",
        "notificationId": notification_id or "",
        "caseId": case_id or "",
        "channel": channel,  # "email" | "sms"
        "kind": kind,        # "complaint_receipt" | "case_update" | "staff_welcome" | "generic" | "sms_text"
        "recipient": recipient,
        "payload": payload,
        "status": status,
        "attempts": 1 if initial_result is not None else 0,
        "maxAttempts": max_attempts,
        "lastError": "" if succeeded else str(res.get("error") or ""),
        "provider": res.get("provider") or ("email-api" if channel == "email" else "talksasa"),
        "createdAt": now,
        "updatedAt": now,
        "deliveredAt": now if succeeded else None,
    }
    try:
        _get_outbox_collection().insert_one(doc)
    except Exception as exc:
        logger.warning("[OUTBOX] Failed to insert outbox record: %s", exc)
    doc.pop("_id", None)
    return doc


def update_outbox_result(outbox_id: str, result: Dict[str, Any]) -> None:
    """Update an existing outbox record after a delivery attempt completes."""
    now = _now_iso()
    succeeded = bool(result.get("success"))
    coll = _get_outbox_collection()
    existing = coll.find_one({"id": outbox_id})
    if not existing:
        return

    attempts = int(existing.get("attempts") or 0) + 1
    updates: Dict[str, Any] = {
        "attempts": attempts,
        "status": "delivered" if succeeded else "failed",
        "lastError": "" if succeeded else str(result.get("error") or "Delivery failed"),
        "provider": result.get("provider") or existing.get("provider") or "",
        "updatedAt": now,
    }
    if succeeded:
        updates["deliveredAt"] = now

    coll.update_one({"id": outbox_id}, {"$set": updates})

    # Reflect successful retry on the parent in-app notification if linked
    notif_id = existing.get("notificationId") or ""
    if succeeded and notif_id:
        try:
            ncoll = _get_notifications_collection()
            notif = ncoll.find_one({"id": notif_id})
            if notif:
                ch_label = "Email" if existing.get("channel") == "email" else "SMS"
                channels = list(notif.get("channelsDispatched") or ["In-App"])
                if ch_label not in channels:
                    channels.append(ch_label)
                report = dict(notif.get("deliveryReport") or {})
                report[existing.get("channel")] = {
                    "success": True,
                    "provider": updates["provider"],
                    "deliveredAt": now,
                    "retried": True,
                }
                ncoll.update_one(
                    {"id": notif_id},
                    {"$set": {"channelsDispatched": channels, "deliveryReport": report}},
                )
        except Exception as exc:
            logger.warning("[OUTBOX] Failed to sync parent notification %s: %s", notif_id, exc)


def _execute_outbox_item(item: Dict[str, Any]) -> Dict[str, Any]:
    """Deliver a single outbox item through its specific channel."""
    from .email_service import (
        send_case_update_email,
        send_complaint_receipt_email,
        send_generic_email,
        send_staff_assigned_email,
    )
    from .sms_service import send_sms

    channel = item.get("channel")
    kind = item.get("kind")
    recipient = item.get("recipient") or ""
    payload = item.get("payload") or {}

    if channel == "email":
        if kind == "complaint_receipt":
            return send_complaint_receipt_email(payload.get("case") or {}, recipient, background=False)
        if kind == "case_update":
            return send_case_update_email(
                payload.get("case") or {},
                recipient,
                title=payload.get("title") or "ACC Case Update",
                message=payload.get("message") or "",
                actor=payload.get("actor") or "ACC State Counsel",
                background=False,
            )
        if kind == "staff_welcome":
            return send_staff_assigned_email(payload.get("staff") or {"email": recipient}, background=False)
        return send_generic_email(
            to_email=recipient,
            subject=payload.get("subject") or "ACC Notification",
            message_text=payload.get("message_text") or "",
            message_html=payload.get("message_html") or "",
            portal_label=payload.get("portal_label"),
            cta_url=payload.get("cta_url"),
            cta_text=payload.get("cta_text"),
            reply_to=payload.get("reply_to"),
            background=False,
        )

    if channel == "sms":
        message = payload.get("message") or ""
        return send_sms(recipient, message)

    return {"success": False, "error": f"Unknown delivery channel: {channel}"}


def dispatch_with_outbox(
    channel: str,
    kind: str,
    recipient: str,
    payload: Dict[str, Any],
    notification_id: str = "",
    case_id: str = "",
    background: bool = True,
) -> Dict[str, Any]:
    """
    Create an outbox record and dispatch synchronously or in a background thread.
    Any failure stays recorded as `status: "failed"` for automatic or manual retry.
    """
    record = enqueue_delivery_record(
        channel=channel,
        kind=kind,
        recipient=recipient,
        payload=payload,
        notification_id=notification_id,
        case_id=case_id,
        initial_result={"success": False, "queued": True},
    )
    outbox_id = record["id"]

    def _run() -> Dict[str, Any]:
        res = _execute_outbox_item(record)
        update_outbox_result(outbox_id, res)
        return res

    if background:
        t = threading.Thread(target=_run, daemon=True)
        t.start()
        return {"success": True, "queued": True, "outboxId": outbox_id, "channel": channel}

    res = _run()
    res["outboxId"] = outbox_id
    return res


def list_undelivered_notifications(channel: Optional[str] = None, limit: int = 100) -> List[Dict[str, Any]]:
    """Return undelivered (pending/failed) notification outbox records, optionally filtered by channel."""
    coll = _get_outbox_collection()
    items = [d for d in coll.find({}) if d.get("status") in ("pending", "failed")]
    if channel in ("email", "sms"):
        items = [d for d in items if d.get("channel") == channel]
    items.sort(key=lambda x: x.get("createdAt") or "", reverse=True)
    cleaned: List[Dict[str, Any]] = []
    for d in items[:limit]:
        d.pop("_id", None)
        cleaned.append(d)
    return cleaned


def retry_undelivered_notifications(
    channel: Optional[str] = None,
    outbox_id: Optional[str] = None,
    max_batch: int = 25,
) -> Dict[str, Any]:
    """
    Check undelivered notifications for the given channel (or all channels) and deliver them.
    """
    coll = _get_outbox_collection()
    candidates = [
        d for d in coll.find({})
        if d.get("status") in ("pending", "failed")
        and int(d.get("attempts") or 0) < int(d.get("maxAttempts") or 10)
    ]
    if outbox_id:
        candidates = [d for d in candidates if d.get("id") == outbox_id]
    elif channel in ("email", "sms"):
        candidates = [d for d in candidates if d.get("channel") == channel]

    candidates.sort(key=lambda x: x.get("createdAt") or "")
    batch = candidates[:max_batch]

    delivered = 0
    still_failed = 0
    results: List[Dict[str, Any]] = []

    for item in batch:
        res = _execute_outbox_item(item)
        update_outbox_result(item["id"], res)
        ok = bool(res.get("success"))
        if ok:
            delivered += 1
        else:
            still_failed += 1
        results.append({
            "id": item["id"],
            "channel": item.get("channel"),
            "recipient": item.get("recipient"),
            "caseId": item.get("caseId") or "",
            "delivered": ok,
            "error": "" if ok else str(res.get("error") or ""),
        })

    return {
        "checked": len(batch),
        "delivered": delivered,
        "stillFailed": still_failed,
        "results": results,
    }


def start_delivery_retry_worker(interval_seconds: int = 60) -> None:
    """Start a singleton daemon thread that periodically retries undelivered Email/SMS notifications."""
    global _worker_started
    with _worker_lock:
        if _worker_started:
            return
        _worker_started = True

    def _loop():
        # Brief initial delay so Django/DB startup finishes cleanly
        time.sleep(8)
        while True:
            try:
                summary = retry_undelivered_notifications(max_batch=15)
                if summary["checked"] > 0:
                    logger.info(
                        "[OUTBOX-WORKER] Checked %s undelivered -> %s delivered, %s still failed",
                        summary["checked"],
                        summary["delivered"],
                        summary["stillFailed"],
                    )
            except Exception as exc:
                logger.warning("[OUTBOX-WORKER] Sweep error: %s", exc)
            time.sleep(interval_seconds)

    t = threading.Thread(target=_loop, name="acc-notification-retry-worker", daemon=True)
    t.start()

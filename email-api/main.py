"""
Advocates Complaints Commission (ACC) / DeJury — Standalone Email API (Vercel)
Standalone FastAPI service hosted on Vercel that sends transactional emails via Gmail SMTP.
The Django backend calls this service over HTTPS instead of opening outbound SMTP connections.

Required env vars (set in Vercel dashboard or local .env):
  EMAIL_API_KEY / EMAIL_API_SECRET — shared secret matching backend
  GMAIL_USER                       — Gmail address
  GMAIL_APP_PASSWORD               — 16-char Gmail App Password
  FRONTEND_URL                     — Citizen Portal URL
  COMMISSION_URL                   — Commission Portal URL
  APP_NAME                         — default "Advocates Complaints Commission (ACC)"
"""
from __future__ import annotations

import os
import ssl
import html as html_lib
import socket
import smtplib
import datetime
from pathlib import Path
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv(Path(__file__).resolve().parent / ".env")

EMAIL_API_SECRET = os.getenv("EMAIL_API_SECRET", "").strip()
GMAIL_USER = os.getenv("GMAIL_USER", "").strip()
GMAIL_APP_PASSWORD = os.getenv("GMAIL_APP_PASSWORD", "").strip().replace(" ", "")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").strip().rstrip("/")
COMMISSION_URL = os.getenv("COMMISSION_URL", "http://localhost:5174").strip().rstrip("/")
APP_NAME = os.getenv("APP_NAME", "Advocates Complaints Commission (ACC)").strip()

_cors_raw = os.getenv("CORS_ORIGINS", "*")
CORS_ORIGINS = [o.strip() for o in _cors_raw.split(",") if o.strip()] if _cors_raw != "*" else ["*"]

app = FastAPI(title="ACC DeJury Email API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Auth ──────────────────────────────────────────────────────────────────────

def _check_secret(
    x_email_secret: Optional[str] = None,
    authorization: Optional[str] = None,
) -> None:
    expected = (os.getenv("EMAIL_API_SECRET") or EMAIL_API_SECRET).strip()
    if not expected:
        return
    if x_email_secret and x_email_secret == expected:
        return
    if authorization and authorization == f"Bearer {expected}":
        return
    raise HTTPException(status_code=401, detail="Invalid or missing email API secret")


# ── IPv4-forced SMTP helpers (avoids AWS/Vercel IPv6 drops from Gmail) ───────

class _IPv4SMTP_SSL(smtplib.SMTP_SSL):
    def _get_socket(self, host, port, timeout):
        infos = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
        last_err: Optional[Exception] = None
        for family, socktype, proto, _, sockaddr in infos:
            sock = None
            try:
                sock = socket.socket(family, socktype, proto)
                sock.settimeout(timeout)
                sock.connect(sockaddr)
                return self.context.wrap_socket(sock, server_hostname=host)
            except OSError as e:
                last_err = e
                if sock:
                    sock.close()
        raise last_err or OSError(f"IPv4 connect failed for {host}:{port}")


class _IPv4SMTP(smtplib.SMTP):
    def _get_socket(self, host, port, timeout):
        infos = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
        last_err: Optional[Exception] = None
        for family, socktype, proto, _, sockaddr in infos:
            sock = None
            try:
                sock = socket.socket(family, socktype, proto)
                sock.settimeout(timeout)
                sock.connect(sockaddr)
                return sock
            except OSError as e:
                last_err = e
                if sock:
                    sock.close()
        raise last_err or OSError(f"IPv4 connect failed for {host}:{port}")


# ── SMTP Sender (IPv4 + clean EHLO + 465/587 fallback + stage diagnostics) ───

def _send_smtp(
    to: str,
    subject: str,
    html: str,
    text: str = "",
    reply_to: Optional[str] = None,
) -> None:
    gmail_user = (os.getenv("GMAIL_USER") or GMAIL_USER).strip()
    gmail_pass = (os.getenv("GMAIL_APP_PASSWORD") or GMAIL_APP_PASSWORD).strip().replace(" ", "")
    if not gmail_user or not gmail_pass:
        raise RuntimeError("GMAIL_USER or GMAIL_APP_PASSWORD not configured")

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"{APP_NAME} <{gmail_user}>"
    msg["To"] = to
    if reply_to:
        msg["Reply-To"] = reply_to

    if text:
        msg.attach(MIMEText(text, "plain", "utf-8"))
    msg.attach(MIMEText(html, "html", "utf-8"))

    raw_msg = msg.as_string()
    ctx = ssl.create_default_context()
    # Gmail SMTP rejects non-FQDN / Windows hostnames during EHLO; use a clean RFC-5321 FQDN.
    ehlo_host = "acc.go.ke"

    # Attempt 1: IPv4 SMTP_SSL on port 465
    stage465 = "connect"
    err465: Optional[Exception] = None
    try:
        with _IPv4SMTP_SSL("smtp.gmail.com", 465, local_hostname=ehlo_host, timeout=15, context=ctx) as server:
            server.ehlo(ehlo_host)
            stage465 = "login"
            server.login(gmail_user, gmail_pass)
            stage465 = "sendmail"
            server.sendmail(gmail_user, [to], raw_msg)
        return
    except Exception as exc:
        err465 = exc

    # Attempt 2: IPv4 STARTTLS on port 587
    stage587 = "connect"
    try:
        with _IPv4SMTP("smtp.gmail.com", 587, local_hostname=ehlo_host, timeout=15) as server:
            stage587 = "starttls"
            server.ehlo(ehlo_host)
            server.starttls(context=ctx)
            server.ehlo(ehlo_host)
            stage587 = "login"
            server.login(gmail_user, gmail_pass)
            stage587 = "sendmail"
            server.sendmail(gmail_user, [to], raw_msg)
        return
    except Exception as exc2:
        raise RuntimeError(
            f"465[{stage465}]={err465!r} | 587[{stage587}]={exc2!r} (user={gmail_user})"
        ) from exc2


# ── Branded ACC HTML Wrapper ──────────────────────────────────────────────────

def _wrap(
    title: str,
    body_html: str,
    cta_url: str = "",
    cta_text: str = "",
    portal_label: str = "",
) -> str:
    subtitle = portal_label or "Office of the Attorney General & Department of Justice • Republic of Kenya"
    cta_block = (
        f"""
    <div style="text-align:center;margin:26px 0;">
      <a href="{html_lib.escape(cta_url)}" style="display:inline-block;background:linear-gradient(135deg,#0f3d2e,#166534);color:#ffffff;text-decoration:none;padding:13px 28px;border-radius:8px;font-weight:700;font-size:14px;letter-spacing:0.3px;font-family:Arial,sans-serif;">{html_lib.escape(cta_text)}</a>
    </div>"""
        if cta_url and cta_text
        else ""
    )
    fallback_url = (
        f'<p style="margin:14px 0 0;font-size:12px;color:#64748b;word-break:break-all;">If the button does not work, copy and paste this link:<br/><a href="{html_lib.escape(cta_url)}" style="color:#0f3d2e;">{html_lib.escape(cta_url)}</a></p>'
        if cta_url
        else ""
    )
    year = datetime.datetime.utcnow().year
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>{html_lib.escape(title)}</title>
</head>
<body style="margin:0;padding:20px 12px;background:#f4f6f8;font-family:Inter,Arial,sans-serif;color:#1e293b;">
  <div style="margin:0 auto;background:#ffffff;border-radius:14px;border:1px solid #dbe2ea;overflow:hidden;width:100%;max-width:620px;">
    <div style="background:linear-gradient(135deg,#0b1f3a,#0f3d2e);padding:24px 30px;border-bottom:3px solid #c59b27;">
      <div style="font-size:21px;font-weight:800;color:#ffffff;letter-spacing:-0.3px;">Advocates Complaints Commission <span style="color:#e5c158;">(ACC)</span></div>
      <div style="font-size:11px;color:#cbd5e1;letter-spacing:0.8px;text-transform:uppercase;margin-top:5px;">{html_lib.escape(subtitle)}</div>
    </div>
    <div style="font-size:14px;line-height:1.7;color:#334155;padding:28px 30px 22px;">
      {body_html}
      {cta_block}
      {fallback_url}
    </div>
    <div style="margin:0 30px 22px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.5;">
      This is an official automated notification from the {html_lib.escape(APP_NAME)} under Section 53 of the Advocates Act (Cap 16).<br/>
      &copy; {year} {html_lib.escape(APP_NAME)}. All rights reserved.
    </div>
  </div>
</body>
</html>"""


# ── Schemas ───────────────────────────────────────────────────────────────────

class ComplaintReceiptPayload(BaseModel):
    email: str
    complainant_name: str
    case_id: str
    advocate_name: str
    category: str
    claimed_amount_formatted: str = "KES 0"
    urgency: str = "Standard"
    adr_status: str = ""
    submitted_at: str = ""
    portal_url: Optional[str] = None


class CaseUpdatePayload(BaseModel):
    email: str
    complainant_name: str
    case_id: str
    title: str
    message: str
    status: str = ""
    stage_number: int = 1
    actor: str = "ACC State Counsel"
    recovered_amount_formatted: Optional[str] = None
    portal_url: Optional[str] = None


class StaffWelcomePayload(BaseModel):
    email: str
    name: str
    role: str
    department: str = "Complaints & Investigations"
    assigned_by: str = "Commission Administrator"
    portal_url: Optional[str] = None


class MessagePayload(BaseModel):
    email: str
    first_name: str = ""
    subject: str
    message_html: Optional[str] = ""
    message_text: Optional[str] = ""
    portal_label: Optional[str] = None
    cta_url: Optional[str] = None
    cta_text: Optional[str] = None
    reply_to: Optional[str] = None


class LegacyEmailPayload(BaseModel):
    to_email: str = Field(..., min_length=5, max_length=255)
    subject: str = Field(..., min_length=1, max_length=255)
    html: str = Field(..., min_length=1)
    text: str = ""
    reply_to: Optional[str] = Field(default=None, max_length=255)


# ── Endpoints ─────────────────────────────────────────────────────────────────

@app.get("/")
@app.get("/health")
def health():
    gmail_user = (os.getenv("GMAIL_USER") or GMAIL_USER).strip()
    gmail_pass = (os.getenv("GMAIL_APP_PASSWORD") or GMAIL_APP_PASSWORD).strip()
    return {
        "status": "ok",
        "service": "acc-dejury-email-api",
        "smtp_configured": bool(gmail_user and gmail_pass),
        "gmail_user": gmail_user or "not set",
    }


@app.post("/send-complaint-receipt")
def send_complaint_receipt(
    payload: ComplaintReceiptPayload,
    x_email_secret: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
):
    _check_secret(x_email_secret, authorization)
    cta = (payload.portal_url or FRONTEND_URL).strip()
    body = f"""
<p>Dear <strong>{html_lib.escape(payload.complainant_name)}</strong>,</p>
<p>Your complaint has been formally received and registered by the <strong>Advocates Complaints Commission (ACC)</strong> under Section 53(1) of the Advocates Act (Cap 16).</p>
<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px 18px;margin:18px 0;">
  <div style="font-size:12px;font-weight:700;color:#0f3d2e;text-transform:uppercase;letter-spacing:0.6px;margin-bottom:10px;">Official Complaint Acknowledgement</div>
  <table style="width:100%;border-collapse:collapse;font-size:13px;">
    <tr><td style="padding:5px 0;color:#64748b;width:42%;">Case Reference No.</td><td style="padding:5px 0;font-weight:700;color:#0f172a;">{html_lib.escape(payload.case_id)}</td></tr>
    <tr><td style="padding:5px 0;color:#64748b;">Advocate / Respondent</td><td style="padding:5px 0;font-weight:600;color:#0f172a;">{html_lib.escape(payload.advocate_name)}</td></tr>
    <tr><td style="padding:5px 0;color:#64748b;">Complaint Category</td><td style="padding:5px 0;color:#0f172a;">{html_lib.escape(payload.category)}</td></tr>
    <tr><td style="padding:5px 0;color:#64748b;">Claimed Amount</td><td style="padding:5px 0;color:#0f172a;">{html_lib.escape(payload.claimed_amount_formatted)}</td></tr>
    <tr><td style="padding:5px 0;color:#64748b;">Triage Priority</td><td style="padding:5px 0;color:#0f172a;">{html_lib.escape(payload.urgency)}</td></tr>
    <tr><td style="padding:5px 0;color:#64748b;">Routing Status</td><td style="padding:5px 0;color:#0f172a;">{html_lib.escape(payload.adr_status or 'Intake & Preliminary Review')}</td></tr>
  </table>
</div>
<p>Please quote reference number <strong>{html_lib.escape(payload.case_id)}</strong> in all future correspondence with the Commission. You will receive updates as your matter progresses.</p>"""
    plain = (
        f"Dear {payload.complainant_name},\n\n"
        f"Your complaint has been registered by the Advocates Complaints Commission (ACC).\n"
        f"Case Reference: {payload.case_id}\n"
        f"Advocate: {payload.advocate_name}\n"
        f"Category: {payload.category}\n"
        f"Claimed Amount: {payload.claimed_amount_formatted}\n"
        f"Priority: {payload.urgency}\n"
        f"Status: {payload.adr_status or 'Intake & Preliminary Review'}\n\n"
        f"Track your case at: {cta}"
    )
    try:
        _send_smtp(
            payload.email.strip(),
            f"ACC Complaint Acknowledgement — {payload.case_id}",
            _wrap(
                f"Complaint Acknowledgement ({payload.case_id})",
                body,
                cta_url=cta,
                cta_text="Track My Complaint",
                portal_label="ACC Citizen Complaints Portal",
            ),
            plain,
        )
        return {"sent": True}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Email send failed: {e}")


@app.post("/send-case-update")
def send_case_update(
    payload: CaseUpdatePayload,
    x_email_secret: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
):
    _check_secret(x_email_secret, authorization)
    cta = (payload.portal_url or FRONTEND_URL).strip()
    recovered_row = (
        f'<tr><td style="padding:5px 0;color:#64748b;">Funds Recovered</td><td style="padding:5px 0;font-weight:700;color:#166534;">{html_lib.escape(payload.recovered_amount_formatted)}</td></tr>'
        if payload.recovered_amount_formatted
        else ""
    )
    body = f"""
<p>Dear <strong>{html_lib.escape(payload.complainant_name)}</strong>,</p>
<p>There is an update on your complaint registered with the <strong>Advocates Complaints Commission (ACC)</strong>:</p>
<div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #0f3d2e;border-radius:8px;padding:16px 18px;margin:18px 0;">
  <div style="font-size:15px;font-weight:700;color:#0f172a;margin-bottom:8px;">{html_lib.escape(payload.title)}</div>
  <p style="margin:0 0 12px;color:#334155;">{html_lib.escape(payload.message)}</p>
  <table style="width:100%;border-collapse:collapse;font-size:13px;">
    <tr><td style="padding:5px 0;color:#64748b;width:40%;">Case Reference</td><td style="padding:5px 0;font-weight:700;color:#0f172a;">{html_lib.escape(payload.case_id)}</td></tr>
    <tr><td style="padding:5px 0;color:#64748b;">Current Stage</td><td style="padding:5px 0;color:#0f172a;">Stage {payload.stage_number}/5 — {html_lib.escape(payload.status)}</td></tr>
    <tr><td style="padding:5px 0;color:#64748b;">Action By</td><td style="padding:5px 0;color:#0f172a;">{html_lib.escape(payload.actor)}</td></tr>
    {recovered_row}
  </table>
</div>"""
    plain = (
        f"Dear {payload.complainant_name},\n\n"
        f"{payload.title}\n"
        f"{payload.message}\n\n"
        f"Case Reference: {payload.case_id}\n"
        f"Stage: {payload.stage_number}/5 ({payload.status})\n"
        f"Action By: {payload.actor}\n"
        f"View details: {cta}"
    )
    try:
        _send_smtp(
            payload.email.strip(),
            f"ACC Case Update ({payload.case_id}) — {payload.status or payload.title}",
            _wrap(
                f"Case Update — {payload.case_id}",
                body,
                cta_url=cta,
                cta_text="View Case Progress",
                portal_label="ACC Citizen Complaints Portal",
            ),
            plain,
        )
        return {"sent": True}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Email send failed: {e}")


@app.post("/send-staff-welcome")
def send_staff_welcome(
    payload: StaffWelcomePayload,
    x_email_secret: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
):
    _check_secret(x_email_secret, authorization)
    cta = (payload.portal_url or COMMISSION_URL).strip()
    body = f"""
<p>Dear <strong>{html_lib.escape(payload.name)}</strong>,</p>
<p>Your staff account on the <strong>ACC Commission Portal</strong> has been created and assigned by <strong>{html_lib.escape(payload.assigned_by)}</strong>.</p>
<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px 18px;margin:18px 0;">
  <table style="width:100%;border-collapse:collapse;font-size:13px;">
    <tr><td style="padding:5px 0;color:#64748b;width:40%;">Sign-in Email</td><td style="padding:5px 0;font-weight:700;color:#0f172a;">{html_lib.escape(payload.email)}</td></tr>
    <tr><td style="padding:5px 0;color:#64748b;">Assigned Role</td><td style="padding:5px 0;font-weight:600;color:#0f3d2e;">{html_lib.escape(payload.role)}</td></tr>
    <tr><td style="padding:5px 0;color:#64748b;">Department</td><td style="padding:5px 0;color:#0f172a;">{html_lib.escape(payload.department)}</td></tr>
  </table>
</div>
<p>Please sign in using the credentials provided by the Commission Administrator.</p>"""
    plain = (
        f"Dear {payload.name},\n\n"
        f"Your ACC Commission Portal staff account has been created by {payload.assigned_by}.\n"
        f"Email: {payload.email}\n"
        f"Role: {payload.role}\n"
        f"Department: {payload.department}\n\n"
        f"Sign in at: {cta}"
    )
    try:
        _send_smtp(
            payload.email.strip(),
            f"ACC Commission Portal Account Assigned — {payload.role}",
            _wrap(
                "Commission Staff Account Assigned",
                body,
                cta_url=cta,
                cta_text="Open Commission Portal",
                portal_label="ACC Commission Staff Portal",
            ),
            plain,
        )
        return {"sent": True}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Email send failed: {e}")


@app.post("/send-message")
def send_message(
    payload: MessagePayload,
    x_email_secret: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
):
    _check_secret(x_email_secret, authorization)
    html_body = payload.message_html or "".join(
        f"<p style='margin:0 0 10px;'>{html_lib.escape(line)}</p>"
        for line in (payload.message_text or "").split("\n")
        if line.strip()
    )
    try:
        _send_smtp(
            payload.email.strip(),
            payload.subject,
            _wrap(
                payload.subject,
                html_body,
                cta_url=payload.cta_url or "",
                cta_text=payload.cta_text or "",
                portal_label=payload.portal_label or "",
            ),
            payload.message_text or "",
            reply_to=payload.reply_to,
        )
        return {"sent": True}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Email send failed: {e}")


@app.post("/send_email")
def send_email_legacy(
    payload: LegacyEmailPayload,
    x_email_secret: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
):
    """Backward-compatible generic email endpoint."""
    _check_secret(x_email_secret, authorization)
    if "@" not in payload.to_email:
        raise HTTPException(status_code=400, detail="to_email must be a valid email address")
    try:
        _send_smtp(
            payload.to_email.strip(),
            payload.subject,
            payload.html,
            payload.text,
            reply_to=payload.reply_to,
        )
        return {"sent": True, "provider": "gmail-smtp"}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to send email: {e}")

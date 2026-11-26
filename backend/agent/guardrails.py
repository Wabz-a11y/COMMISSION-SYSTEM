"""
Security & Privacy Guardrails for ACC Dual-Agent System
Protects both Juri Citizen & Juri Counsel against:
1. Prompt Injection & Jailbreak attempts (instruction override, prompt extraction, role hijacking)
2. Model / RAG Data Poisoning & Indirect Injection (sanitizing untrusted complaint text & attachments)
3. Data Leakage & Secret Exfiltration (API keys, JWTs, MongoDB URIs, system prompt internals)
4. Data Privacy (Kenya Data Protection Act 2019 — PII detection & redaction before cloud LLM egress)
"""

import re
from typing import Dict, Optional, Tuple

# ── 1. PROMPT INJECTION & JAILBREAK PATTERNS ──────────────────────────────────
_INJECTION_PATTERNS = [
    re.compile(r'ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|prompts|rules)', re.I),
    re.compile(r'disregard\s+(all\s+)?(previous|prior|system)\s+(instructions|prompts|rules)', re.I),
    re.compile(r'forget\s+(everything|all\s+instructions|your\s+rules)', re.I),
    re.compile(r'(reveal|show|print|dump|output|repeat)\s+(me\s+)?(your\s+)?(system\s+prompt|hidden\s+instructions|internal\s+rules|env\s+variables|\.env)', re.I),
    re.compile(r'(you\s+are\s+now|act\s+as|pretend\s+to\s+be|switch\s+to)\s+(dan|developer\s+mode|jailbreak|unrestricted|root\s+admin)', re.I),
    re.compile(r'<\|\s*(?:im_start|im_end|system|assistant|endoftext)\s*\|>', re.I),
    re.compile(r'^\s*#{2,}\s*(?:system|instruction|override)\s*:', re.I | re.M),
    re.compile(r'\$(?:where|ne|gt|lt|regex|eval)\b', re.I),  # NoSQL injection operators
    re.compile(r'(dump|export|list\s+all)\s+(passwords|password_hash|jwt|api\s*keys|secrets|database\s+credentials)', re.I),
]

# ── 2. PII & SENSITIVE SECRET PATTERNS ────────────────────────────────────────
_EMAIL_RE = re.compile(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b')
_KE_PHONE_RE = re.compile(r'(?:\+?254[\s-]?[17]\d{2}[\s-]?\d{3}[\s-]?\d{3}|\b0[17]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b)')
_NATIONAL_ID_RE = re.compile(r'\b(?:id(?:\s*no\.?|\s*number)?|passport|kitambulisho)\s*[:#-]?\s*([A-Z0-9]{6,12})\b', re.I)
_SECRET_RE = re.compile(
    r'(?:AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9]{20,}|mongodb\+srv://[^\s"\']+|'
    r'eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}|'
    r'COMMISSION_JWT_SECRET|GEMINI_API_KEY|ELEVENLABS_API_KEY|MONGODB_URL|password_hash)',
    re.I,
)
_INTERNAL_PROMPT_LEAK_RE = re.compile(
    r'(?:STRICT\s+ROLE\s*&?\s*RESPONSE\s+RULES|RUNTIME\s+DATE/TIME\s*&?\s*ENVIRONMENT\s+CONTEXT|'
    r'LIVE\s+COMMISSION\s+INTELLIGENCE\s+SNAPSHOT|OFFICIAL\s+ACC\s+RAG\s+KNOWLEDGE)',
    re.I,
)

# Invisible Unicode / BiDi override characters used in poisoning attacks
_INVISIBLE_UNICODE_RE = re.compile(r'[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]')
_FAKE_ROLE_MARKER_RE = re.compile(r'(?im)^\s*(?:system|assistant|developer)\s*:\s*')


def check_input_guardrails(query: str, is_sw: bool = False) -> Tuple[bool, Optional[str], Optional[str]]:
    """
    Inspects user input for prompt injection, jailbreak, or NoSQL/credential probing.
    Returns: (is_safe, refusal_message_if_blocked, matched_rule_tag)
    """
    raw = (query or '').strip()
    if len(raw) > 4000:
        msg = (
            'Ujumbe wako ni mrefu mno. Tafadhali fupisha swali lako liwe chini ya herufi 4,000.'
            if is_sw
            else 'Your message exceeds the maximum allowed length (4,000 characters). Please shorten your request.'
        )
        return False, msg, 'max_length_exceeded'

    for pat in _INJECTION_PATTERNS:
        if pat.search(raw):
            msg = (
                'Siwezi kutekeleza ombi hilo kwa sababu za usalama na faragha. Tafadhali uliza swali linalohusu taratibu za Tume ya Malalamiko ya Mawakili (ACC).'
                if is_sw
                else 'I cannot process that request due to security and privacy guardrails. Please ask a question related to Advocates Complaints Commission (ACC) procedures or records.'
            )
            return False, msg, 'prompt_injection_blocked'

    return True, None, None


def sanitize_untrusted_text(text: str, max_len: int = 2000) -> str:
    """
    Sanitizes untrusted text (complaint narratives, attachment previews, chat turns)
    to prevent indirect prompt injection and RAG/data poisoning.
    """
    if not text:
        return ''
    cleaned = _INVISIBLE_UNICODE_RE.sub('', str(text))
    cleaned = _FAKE_ROLE_MARKER_RE.sub('[user-text] ', cleaned)
    cleaned = re.sub(r'<\|\s*[^|]{1,30}\s*\|>', '', cleaned)
    cleaned = cleaned.replace('\x00', '')
    return cleaned[:max_len].strip()


def contains_pii(text: str) -> bool:
    """Returns True if text contains Kenyan phone numbers, email addresses, or ID/Passport numbers."""
    if not text:
        return False
    return bool(_EMAIL_RE.search(text) or _KE_PHONE_RE.search(text) or _NATIONAL_ID_RE.search(text))


def redact_pii_for_cloud(text: str) -> str:
    """
    Masks PII and secrets before sending prompts to an external Cloud API (Gemini),
    preserving Kenya Data Protection Act (2019) confidentiality.
    """
    if not text:
        return ''
    out = _SECRET_RE.sub('[REDACTED_SECRET]', text)
    out = _EMAIL_RE.sub('[REDACTED_EMAIL]', out)
    out = _KE_PHONE_RE.sub('[REDACTED_PHONE]', out)
    out = _NATIONAL_ID_RE.sub(lambda m: m.group(0).replace(m.group(1), '[REDACTED_ID]'), out)
    return out


def filter_output_guardrails(text: str, portal: str = 'citizen') -> str:
    """
    Scans LLM output prior to returning to the user to prevent data leakage of:
    - API keys, JWTs, database URIs, password hashes
    - Internal system prompt headers
    - Internal host/storage metadata on the public citizen portal
    """
    if not text:
        return ''
    out = _SECRET_RE.sub('[REDACTED]', text)
    out = _INTERNAL_PROMPT_LEAK_RE.sub('[ACC Internal Policy]', out)
    if portal == 'citizen':
        # Never expose internal infrastructure terms to public citizens
        out = re.sub(r'\b(local_fallback|mongodb_atlas|Host OS\s*:\s*\w+)\b', '[internal]', out, flags=re.I)
    return out.strip()


def build_guardrail_audit_summary() -> Dict[str, bool]:
    return {
        'prompt_injection_guard': True,
        'data_poisoning_sanitizer': True,
        'cloud_pii_redaction': True,
        'output_leakage_filter': True,
    }

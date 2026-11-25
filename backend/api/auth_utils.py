import base64
import hashlib
import hmac
import json
import os
import time
from typing import Any, Dict, Optional

COMMISSION_JWT_SECRET = os.getenv(
    'COMMISSION_JWT_SECRET',
    'acc-dejury-commission-jwt-secret-2026'
)
TOKEN_EXPIRE_HOURS = int(os.getenv('COMMISSION_TOKEN_EXPIRE_HOURS', '24'))


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('ascii')


def _b64url_decode(s: str) -> bytes:
    padding = '=' * (-len(s) % 4)
    return base64.urlsafe_b64decode(s + padding)


def hash_password(raw_password: str) -> str:
    salt = 'acc_oag_kenya_salt_2026'
    digest = hashlib.pbkdf2_hmac(
        'sha256',
        raw_password.encode('utf-8'),
        salt.encode('utf-8'),
        120_000,
    )
    return _b64url_encode(digest)


def verify_password(raw_password: str, hashed: str) -> bool:
    return hmac.compare_digest(hash_password(raw_password), hashed)


def create_commission_jwt(payload: Dict[str, Any]) -> str:
    header = {'alg': 'HS256', 'typ': 'JWT'}
    now = int(time.time())
    body = {
        **payload,
        'iat': now,
        'exp': now + TOKEN_EXPIRE_HOURS * 3600,
    }
    h_b64 = _b64url_encode(json.dumps(header, separators=(',', ':')).encode('utf-8'))
    p_b64 = _b64url_encode(json.dumps(body, separators=(',', ':')).encode('utf-8'))
    signing_input = f'{h_b64}.{p_b64}'.encode('ascii')
    sig = hmac.new(
        COMMISSION_JWT_SECRET.encode('utf-8'),
        signing_input,
        hashlib.sha256,
    ).digest()
    return f'{h_b64}.{p_b64}.{_b64url_encode(sig)}'


def decode_commission_jwt(token: str) -> Optional[Dict[str, Any]]:
    try:
        parts = token.split('.')
        if len(parts) != 3:
            return None
        h_b64, p_b64, s_b64 = parts
        signing_input = f'{h_b64}.{p_b64}'.encode('ascii')
        expected_sig = hmac.new(
            COMMISSION_JWT_SECRET.encode('utf-8'),
            signing_input,
            hashlib.sha256,
        ).digest()
        if not hmac.compare_digest(_b64url_encode(expected_sig), s_b64):
            return None
        payload = json.loads(_b64url_decode(p_b64).decode('utf-8'))
        if int(payload.get('exp', 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def extract_bearer_user(request) -> Optional[Dict[str, Any]]:
    auth_header = request.headers.get('Authorization', '')
    if not auth_header.startswith('Bearer '):
        return None
    token = auth_header[7:].strip()
    return decode_commission_jwt(token)

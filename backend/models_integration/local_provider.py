"""
Local On-Premise Model Providers (Ollama & OpenAI-Compatible Local API)
Enables 100% private, zero-cloud-egress inference for confidential ACC complaints and PII.
"""

from typing import Any, Dict, List, Optional, Tuple
import httpx

from .config import (
    LOCAL_API_BASE_URL,
    LOCAL_API_KEY,
    LOCAL_API_MODEL,
    OLLAMA_BASE_URL,
    OLLAMA_MODEL,
)


def list_ollama_models(timeout: float = 2.5) -> List[str]:
    """Query local Ollama server for installed models; returns [] if Ollama is not running."""
    if not OLLAMA_BASE_URL:
        return []
    try:
        resp = httpx.get(f'{OLLAMA_BASE_URL}/api/tags', timeout=timeout)
        if resp.status_code == 200:
            data = resp.json()
            return [m.get('name', '') for m in (data.get('models') or []) if m.get('name')]
    except Exception:
        pass
    return []


def is_ollama_available() -> bool:
    return len(list_ollama_models(timeout=1.5)) > 0


def is_local_api_configured() -> bool:
    return bool(LOCAL_API_BASE_URL)


def call_ollama(
    system_prompt: str,
    query: str,
    history: Optional[List[Dict[str, str]]] = None,
    model_name: Optional[str] = None,
    temperature: float = 0.35,
    timeout: float = 35.0,
) -> Tuple[Optional[str], str]:
    target_model = (model_name or OLLAMA_MODEL).strip()
    messages: List[Dict[str, str]] = [{'role': 'system', 'content': system_prompt}]
    for turn in (history or [])[-8:]:
        sender = turn.get('sender') or turn.get('role') or 'user'
        text = (turn.get('text') or '').strip()
        if not text:
            continue
        messages.append({
            'role': 'assistant' if sender in ('ai', 'model', 'assistant') else 'user',
            'content': text,
        })
    messages.append({'role': 'user', 'content': query})

    try:
        resp = httpx.post(
            f'{OLLAMA_BASE_URL}/api/chat',
            json={
                'model': target_model,
                'messages': messages,
                'stream': False,
                'options': {'temperature': temperature},
            },
            timeout=timeout,
        )
        if resp.status_code == 200:
            data = resp.json()
            text = ((data.get('message') or {}).get('content') or '').strip()
            if text:
                return text, f'ollama/{target_model}'
    except Exception:
        pass
    return None, f'ollama/{target_model}'


def call_local_openai_api(
    system_prompt: str,
    query: str,
    history: Optional[List[Dict[str, str]]] = None,
    model_name: Optional[str] = None,
    temperature: float = 0.35,
    max_tokens: int = 750,
    timeout: float = 35.0,
) -> Tuple[Optional[str], str]:
    if not LOCAL_API_BASE_URL:
        return None, f'local_api/{model_name or LOCAL_API_MODEL}'

    target_model = (model_name or LOCAL_API_MODEL).strip()
    messages: List[Dict[str, str]] = [{'role': 'system', 'content': system_prompt}]
    for turn in (history or [])[-8:]:
        sender = turn.get('sender') or turn.get('role') or 'user'
        text = (turn.get('text') or '').strip()
        if not text:
            continue
        messages.append({
            'role': 'assistant' if sender in ('ai', 'model', 'assistant') else 'user',
            'content': text,
        })
    messages.append({'role': 'user', 'content': query})

    url = LOCAL_API_BASE_URL
    if not url.endswith('/chat/completions'):
        url = f'{url}/v1/chat/completions' if not url.endswith('/v1') else f'{url}/chat/completions'

    try:
        resp = httpx.post(
            url,
            headers={
                'Content-Type': 'application/json',
                'Authorization': f'Bearer {LOCAL_API_KEY}',
            },
            json={
                'model': target_model,
                'messages': messages,
                'temperature': temperature,
                'max_tokens': max_tokens,
            },
            timeout=timeout,
        )
        if resp.status_code == 200:
            data = resp.json()
            choices = data.get('choices') or []
            if choices:
                text = ((choices[0].get('message') or {}).get('content') or '').strip()
                if text:
                    return text, f'local_api/{target_model}'
    except Exception:
        pass
    return None, f'local_api/{target_model}'

"""
Cloud Gemini API Provider with Automatic Multi-Model Fallback
"""

import os
from typing import Any, Dict, List, Optional, Tuple
import httpx


def has_gemini_api_key() -> bool:
    return bool((os.getenv('GEMINI_API_KEY') or '').strip())


def call_gemini_api(
    system_prompt: str,
    query: str,
    candidate_models: List[str],
    history: Optional[List[Dict[str, str]]] = None,
    temperature: float = 0.35,
    max_tokens: int = 750,
) -> Tuple[Optional[str], str, List[str]]:
    api_key = (os.getenv('GEMINI_API_KEY') or '').strip()
    if not api_key or not candidate_models:
        return None, (candidate_models[0] if candidate_models else 'none'), []

    contents: List[Dict[str, Any]] = []
    for turn in (history or [])[-8:]:
        sender = turn.get('sender') or turn.get('role') or 'user'
        text = (turn.get('text') or '').strip()
        if not text:
            continue
        contents.append({
            'role': 'model' if sender in ('ai', 'model', 'assistant') else 'user',
            'parts': [{'text': text}],
        })
    contents.append({'role': 'user', 'parts': [{'text': query}]})

    failed_models: List[str] = []
    for model_id in candidate_models:
        try:
            url = (
                'https://generativelanguage.googleapis.com/v1beta/models/'
                f'{model_id}:generateContent?key={api_key}'
            )
            resp = httpx.post(
                url,
                json={
                    'system_instruction': {'parts': [{'text': system_prompt}]},
                    'contents': contents,
                    'generationConfig': {'temperature': temperature, 'maxOutputTokens': max_tokens},
                },
                timeout=14.0,
            )
            if resp.status_code == 200:
                data = resp.json()
                candidates_out = data.get('candidates') or []
                if candidates_out:
                    parts = candidates_out[0].get('content', {}).get('parts', [])
                    text = ''.join(p.get('text', '') for p in parts).strip()
                    if text:
                        return text, model_id, failed_models
            failed_models.append(model_id)
        except Exception:
            failed_models.append(model_id)
            continue

    return None, candidate_models[0], failed_models

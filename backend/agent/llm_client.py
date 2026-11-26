"""
Shared Gemini Multi-Model Client & Language Detection for Juri Citizen & Juri Counsel
"""

import os
import re
from typing import Any, Dict, List, Optional, Tuple
import httpx

_DEFAULT_PRIMARY_MODEL = (os.getenv('GEMINI_MODEL') or 'gemini-3.5-flash-lite').strip()
_RAW_FALLBACKS = (
    os.getenv('GEMINI_FALLBACK_MODELS')
    or 'gemini-3.8-flash,gemini-3.6-flash,gemini-flash-latest,gemini-2.5-flash,gemini-2.5-flash-lite'
)


def _build_initial_model_pool() -> List[str]:
    pool: List[str] = []
    for m in [_DEFAULT_PRIMARY_MODEL, *_RAW_FALLBACKS.split(','), 'gemini-2.5-flash', 'gemini-flash-latest']:
        cleaned = (m or '').strip()
        if cleaned and cleaned not in pool:
            pool.append(cleaned)
    return pool


MODEL_POOL: List[str] = _build_initial_model_pool()
_ACTIVE_MODEL: str = MODEL_POOL[0]

_MODEL_LABELS: Dict[str, str] = {
    'gemini-3.5-flash-lite': 'Gemini 3.5 Flash Lite (Fastest)',
    'gemini-3.8-flash': 'Gemini 3.8 Flash (Balanced)',
    'gemini-3.6-flash': 'Gemini 3.6 Flash',
    'gemini-flash-latest': 'Gemini Flash Latest (Auto)',
    'gemini-2.5-flash': 'Gemini 2.5 Flash',
    'gemini-2.5-flash-lite': 'Gemini 2.5 Flash Lite',
    'gemini-2.5-pro': 'Gemini 2.5 Pro (Deep Reasoning)',
}

_SWAHILI_MARKERS = {
    'habari', 'jambo', 'mambo', 'sasa', 'niaje', 'hujambo', 'sijambo', 'shikamoo',
    'asante', 'tafadhali', 'nataka', 'naomba', 'malalamiko', 'lalamiko', 'wakili',
    'mawakili', 'kesi', 'hali', 'maendeleo', 'hatua', 'kusajili', 'kuwasilisha',
    'wasilisha', 'ushahidi', 'nyaraka', 'pesa', 'fedha', 'fomu', 'msaada', 'vipi',
    'nini', 'je', 'kuhusu', 'yangu', 'zangu', 'orodha', 'onyesha', 'hakiki', 'tume',
    'sheria', 'notisi', 'muhtasari', 'sajili', 'ninawezaje', 'niko', 'wapi', 'kwa',
    'ya', 'na', 'ni', 'za', 'hii', 'hiyo', 'gani', 'ndio', 'hapana', 'karibu',
    'ushauri', 'nishauri', 'nifanye', 'hakimu', 'jaji', 'polisi', 'fidia', 'bure',
}

_ENGLISH_MARKERS = {
    'hello', 'hi', 'hey', 'how', 'what', 'where', 'check', 'status', 'progress',
    'complaint', 'complaints', 'advocate', 'lawyer', 'verify', 'submit', 'file',
    'list', 'show', 'draft', 'notice', 'brief', 'summary', 'summarize', 'help',
    'documents', 'evidence', 'my', 'all', 'the', 'case', 'cases', 'rank', 'priority',
    'repeat', 'frequency', 'scan', 'handoff',
}


def detect_kiswahili(query: str, user: Optional[Dict[str, Any]] = None) -> bool:
    tokens = set(re.findall(r'[a-zA-Z]+', (query or '').lower()))
    sw_hits = len(tokens & _SWAHILI_MARKERS)
    en_hits = len(tokens & _ENGLISH_MARKERS)
    if sw_hits > 0 and sw_hits >= en_hits:
        return True
    if en_hits > 0 and sw_hits == 0:
        return False
    pref_lang = ((user or {}).get('notification_settings') or {}).get('language', '')
    return pref_lang == 'Kiswahili'


def get_active_model() -> str:
    return _ACTIVE_MODEL


def has_llm_api_key() -> bool:
    return bool((os.getenv('GEMINI_API_KEY') or '').strip())


def list_available_models() -> List[Dict[str, Any]]:
    return [
        {
            'id': m,
            'label': _MODEL_LABELS.get(m, m),
            'is_active': m == _ACTIVE_MODEL,
            'priority': idx + 1,
        }
        for idx, m in enumerate(MODEL_POOL)
    ]


def set_active_model(model_id: str) -> Dict[str, Any]:
    global _ACTIVE_MODEL
    cleaned = (model_id or '').strip()
    if not cleaned:
        raise ValueError('Model ID cannot be empty.')
    if cleaned not in MODEL_POOL:
        MODEL_POOL.insert(0, cleaned)
    _ACTIVE_MODEL = cleaned
    return {
        'active_model': _ACTIVE_MODEL,
        'available_models': list_available_models(),
    }


def _get_candidate_models(requested_model: Optional[str] = None) -> List[str]:
    ordered: List[str] = []
    for m in [requested_model, _ACTIVE_MODEL, *MODEL_POOL]:
        cleaned = (m or '').strip()
        if cleaned and cleaned not in ordered:
            ordered.append(cleaned)
    return ordered


def call_gemini(
    system_prompt: str,
    query: str,
    requested_model: Optional[str] = None,
    history: Optional[List[Dict[str, str]]] = None,
    temperature: float = 0.35,
    max_tokens: int = 750,
) -> Tuple[Optional[str], str, List[str]]:
    api_key = (os.getenv('GEMINI_API_KEY') or '').strip()
    candidates = _get_candidate_models(requested_model)
    if not api_key:
        return None, candidates[0], []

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
    for model_id in candidates:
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

    return None, candidates[0], failed_models

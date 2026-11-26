"""
Privacy-Aware Hybrid Model Router (Local Ollama / Local API + Cloud Gemini API)
- Routes to local on-premise models when configured (`LLM_PROVIDER=local|ollama|local_api`)
  or when `requested_model` starts with `ollama/` or `local_api/`.
- In `auto` mode, prefers local Ollama/Local API when available (especially when PII is present),
  and falls back cleanly to Cloud Gemini API (with PII redaction applied prior to egress).
"""

from typing import Any, Dict, List, Optional, Tuple

from .config import (
    GEMINI_MODEL_LABELS,
    LLM_PROVIDER,
    LOCAL_API_MODEL,
    OLLAMA_MODEL,
    PRIVACY_FORCE_LOCAL_FOR_PII,
    build_gemini_pool,
)
from .gemini_provider import call_gemini_api, has_gemini_api_key
from .local_provider import (
    call_local_openai_api,
    call_ollama,
    is_local_api_configured,
    is_ollama_available,
    list_ollama_models,
)

MODEL_POOL: List[str] = build_gemini_pool()
_ACTIVE_MODEL: str = (
    f'ollama/{OLLAMA_MODEL}'
    if LLM_PROVIDER == 'ollama'
    else f'local_api/{LOCAL_API_MODEL}'
    if LLM_PROVIDER == 'local_api'
    else MODEL_POOL[0]
)


def get_active_model() -> str:
    return _ACTIVE_MODEL


def has_any_llm_configured() -> bool:
    return has_gemini_api_key() or is_local_api_configured() or is_ollama_available()


def list_available_models() -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    idx = 1

    # Include local Ollama models if Ollama is running
    ollama_models = list_ollama_models(timeout=1.0)
    for om in ollama_models:
        mid = f'ollama/{om}'
        items.append({
            'id': mid,
            'label': f'Local Ollama — {om} (Private On-Premise)',
            'provider': 'ollama',
            'is_local': True,
            'is_active': mid == _ACTIVE_MODEL,
            'priority': idx,
        })
        idx += 1

    # Include configured OpenAI-compatible Local API model
    if is_local_api_configured():
        mid = f'local_api/{LOCAL_API_MODEL}'
        items.append({
            'id': mid,
            'label': f'Local API — {LOCAL_API_MODEL} (Private On-Premise)',
            'provider': 'local_api',
            'is_local': True,
            'is_active': mid == _ACTIVE_MODEL,
            'priority': idx,
        })
        idx += 1

    # Include Cloud Gemini pool
    for m in MODEL_POOL:
        items.append({
            'id': m,
            'label': GEMINI_MODEL_LABELS.get(m, m),
            'provider': 'gemini',
            'is_local': False,
            'is_active': m == _ACTIVE_MODEL,
            'priority': idx,
        })
        idx += 1

    return items


def set_active_model(model_id: str) -> Dict[str, Any]:
    global _ACTIVE_MODEL
    cleaned = (model_id or '').strip()
    if not cleaned:
        raise ValueError('Model ID cannot be empty.')
    if not cleaned.startswith(('ollama/', 'local_api/')) and cleaned not in MODEL_POOL:
        MODEL_POOL.insert(0, cleaned)
    _ACTIVE_MODEL = cleaned
    return {
        'active_model': _ACTIVE_MODEL,
        'provider_mode': LLM_PROVIDER,
        'available_models': list_available_models(),
    }


def _get_gemini_candidates(requested_model: Optional[str] = None) -> List[str]:
    ordered: List[str] = []
    for m in [requested_model, _ACTIVE_MODEL, *MODEL_POOL]:
        cleaned = (m or '').strip()
        if cleaned and not cleaned.startswith(('ollama/', 'local_api/')) and cleaned not in ordered:
            ordered.append(cleaned)
    return ordered


def route_llm_call(
    system_prompt: str,
    query: str,
    requested_model: Optional[str] = None,
    history: Optional[List[Dict[str, str]]] = None,
    temperature: float = 0.35,
    max_tokens: int = 750,
    contains_pii: bool = False,
    cloud_redacted_prompt: Optional[str] = None,
    cloud_redacted_query: Optional[str] = None,
) -> Tuple[Optional[str], str, List[str]]:
    """
    Hybrid router supporting Ollama, OpenAI-compatible Local API, and Cloud Gemini API.
    - Local models receive unredacted on-premise context (zero external egress).
    - Cloud Gemini API receives PII-redacted prompt/query when provided.
    """
    failed: List[str] = []
    req = (requested_model or _ACTIVE_MODEL or '').strip()

    # 1. Explicit Ollama model requested or provider == 'ollama'
    if req.startswith('ollama/') or LLM_PROVIDER == 'ollama':
        om_name = req.split('/', 1)[1] if req.startswith('ollama/') else OLLAMA_MODEL
        text, used = call_ollama(system_prompt, query, history=history, model_name=om_name, temperature=temperature)
        if text:
            return text, used, failed
        failed.append(used)
        if LLM_PROVIDER == 'ollama':
            return None, used, failed

    # 2. Explicit Local OpenAI-compatible API requested or provider == 'local_api'
    if req.startswith('local_api/') or LLM_PROVIDER == 'local_api':
        lm_name = req.split('/', 1)[1] if req.startswith('local_api/') else LOCAL_API_MODEL
        text, used = call_local_openai_api(
            system_prompt, query, history=history, model_name=lm_name, temperature=temperature, max_tokens=max_tokens
        )
        if text:
            return text, used, failed
        failed.append(used)
        if LLM_PROVIDER == 'local_api':
            return None, used, failed

    # 3. Local-only mode or privacy-preferred auto mode when local server is available
    try_local_first = (
        LLM_PROVIDER == 'local'
        or (LLM_PROVIDER == 'auto' and (contains_pii and PRIVACY_FORCE_LOCAL_FOR_PII))
    )
    if try_local_first:
        if is_ollama_available():
            text, used = call_ollama(system_prompt, query, history=history, temperature=temperature)
            if text:
                return text, used, failed
            failed.append(used)
        if is_local_api_configured():
            text, used = call_local_openai_api(
                system_prompt, query, history=history, temperature=temperature, max_tokens=max_tokens
            )
            if text:
                return text, used, failed
            failed.append(used)
        if LLM_PROVIDER == 'local':
            return None, f'ollama/{OLLAMA_MODEL}', failed

    # 4. Cloud Gemini API fallback (uses PII-redacted prompt & query for privacy)
    candidates = _get_gemini_candidates(requested_model)
    safe_sys = cloud_redacted_prompt if cloud_redacted_prompt is not None else system_prompt
    safe_q = cloud_redacted_query if cloud_redacted_query is not None else query
    text, used, gem_failed = call_gemini_api(
        system_prompt=safe_sys,
        query=safe_q,
        candidate_models=candidates,
        history=history,
        temperature=temperature,
        max_tokens=max_tokens,
    )
    return text, used, [*failed, *gem_failed]

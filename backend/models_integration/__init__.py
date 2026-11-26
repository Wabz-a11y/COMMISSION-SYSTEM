from .config import LLM_PROVIDER, LOCAL_API_BASE_URL, OLLAMA_BASE_URL, OLLAMA_MODEL
from .local_provider import is_local_api_configured, is_ollama_available, list_ollama_models
from .router import (
    get_active_model,
    has_any_llm_configured,
    list_available_models,
    route_llm_call,
    set_active_model,
)

__all__ = [
    'LLM_PROVIDER',
    'OLLAMA_BASE_URL',
    'OLLAMA_MODEL',
    'LOCAL_API_BASE_URL',
    'is_ollama_available',
    'is_local_api_configured',
    'list_ollama_models',
    'get_active_model',
    'has_any_llm_configured',
    'list_available_models',
    'set_active_model',
    'route_llm_call',
]

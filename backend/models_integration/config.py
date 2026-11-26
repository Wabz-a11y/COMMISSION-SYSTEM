"""
Model Integration Configuration
Supports both Cloud API (Gemini) and Local On-Premise Models (Ollama / OpenAI-compatible Local API)
for strict data privacy and confidentiality under the Kenya Data Protection Act (2019).
"""

import os
from typing import Dict, List

# Provider mode:
# - "auto": prefer local Ollama/Local API if reachable (or when PII is detected), else Gemini API
# - "ollama": force local Ollama server
# - "local_api": force OpenAI-compatible local server (LM Studio, vLLM, llama.cpp server)
# - "local": try Ollama first, then Local API (never send data to external cloud)
# - "gemini": use Gemini API (with PII redaction guardrail before cloud egress)
LLM_PROVIDER: str = (os.getenv('LLM_PROVIDER') or 'auto').strip().lower()

# Ollama settings
OLLAMA_BASE_URL: str = (os.getenv('OLLAMA_BASE_URL') or 'http://127.0.0.1:11434').strip().rstrip('/')
OLLAMA_MODEL: str = (os.getenv('OLLAMA_MODEL') or 'llama3.1:8b').strip()

# OpenAI-compatible Local API settings (LM Studio / vLLM / llama.cpp)
LOCAL_API_BASE_URL: str = (os.getenv('LOCAL_API_BASE_URL') or '').strip().rstrip('/')
LOCAL_API_MODEL: str = (os.getenv('LOCAL_API_MODEL') or 'local-model').strip()
LOCAL_API_KEY: str = (os.getenv('LOCAL_API_KEY') or 'local-no-key').strip()

# Privacy policy: if true, prefer local model whenever PII is present in the request
PRIVACY_FORCE_LOCAL_FOR_PII: bool = (os.getenv('PRIVACY_FORCE_LOCAL_FOR_PII') or 'true').strip().lower() in (
    '1', 'true', 'yes', 'on'
)

# Cloud Gemini settings
DEFAULT_GEMINI_PRIMARY: str = (os.getenv('GEMINI_MODEL') or 'gemini-3.5-flash-lite').strip()
DEFAULT_GEMINI_FALLBACKS: str = (
    os.getenv('GEMINI_FALLBACK_MODELS')
    or 'gemini-3.8-flash,gemini-3.6-flash,gemini-flash-latest,gemini-2.5-flash,gemini-2.5-flash-lite'
)


def build_gemini_pool() -> List[str]:
    pool: List[str] = []
    for m in [DEFAULT_GEMINI_PRIMARY, *DEFAULT_GEMINI_FALLBACKS.split(','), 'gemini-2.5-flash', 'gemini-flash-latest']:
        cleaned = (m or '').strip()
        if cleaned and cleaned not in pool:
            pool.append(cleaned)
    return pool


GEMINI_MODEL_LABELS: Dict[str, str] = {
    'gemini-3.5-flash-lite': 'Gemini 3.5 Flash Lite (Fastest)',
    'gemini-3.8-flash': 'Gemini 3.8 Flash (Balanced)',
    'gemini-3.6-flash': 'Gemini 3.6 Flash',
    'gemini-flash-latest': 'Gemini Flash Latest (Auto)',
    'gemini-2.5-flash': 'Gemini 2.5 Flash',
    'gemini-2.5-flash-lite': 'Gemini 2.5 Flash Lite',
    'gemini-2.5-pro': 'Gemini 2.5 Pro (Deep Reasoning)',
}

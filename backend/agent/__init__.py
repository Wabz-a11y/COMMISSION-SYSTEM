"""
ACC Dual-Agent Package (`backend/agent`)
Inspired by PAPGENT modular architecture:
- `juri_citizen`: Citizen Portal Information, Procedural Directives & Intake/Attachment Scanner
- `juri_counsel`: Commission Portal State Counsel Intelligence, Priority Ranking & Repeat-Offender Copilot
- `a2a_bus`: Agent-to-Agent communication bus connecting Juri Citizen <-> Juri Counsel
- `rag`: Semantic RAG engine over official acc.go.ke FAQs & Advocates Act Cap 16 statutory limits
- `tools`: MCP-style tool registry & execution handlers
"""

from .a2a_bus import a2a_bus
from .juri_citizen import assess_submitted_complaint, handle_citizen_query
from .juri_counsel import curate_counsel_brief, handle_counsel_query
from .llm_client import (
    get_active_model,
    has_llm_api_key,
    list_available_models,
    set_active_model,
)
from .rag import acc_rag
from .tools import (
    analyze_advocate_repeat_reports,
    analyze_misconduct_frequency,
    call_mcp_tool,
    draft_show_cause_notice,
    format_kes,
    list_mcp_tools,
    lookup_lsk_advocate_live,
    rank_docket_by_priority,
    scan_complaint_and_attachments,
    search_acc_knowledge_base,
)

__all__ = [
    'a2a_bus',
    'acc_rag',
    'assess_submitted_complaint',
    'curate_counsel_brief',
    'handle_citizen_query',
    'handle_counsel_query',
    'get_active_model',
    'has_llm_api_key',
    'list_available_models',
    'set_active_model',
    'list_mcp_tools',
    'call_mcp_tool',
    'scan_complaint_and_attachments',
    'rank_docket_by_priority',
    'analyze_misconduct_frequency',
    'analyze_advocate_repeat_reports',
    'draft_show_cause_notice',
    'lookup_lsk_advocate_live',
    'search_acc_knowledge_base',
    'format_kes',
]

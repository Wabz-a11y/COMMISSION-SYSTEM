"""
Shared RAG Knowledge Base & Live LSK Lookup MCP Tools
"""

from typing import Any, Dict, List, Optional

from ..rag import acc_rag
from .mcp_registry import register_mcp_tool


@register_mcp_tool(
    name='search_acc_knowledge_base',
    description='Retrieves official ACC FAQs (acc.go.ke), statutory limits (Advocates Act Cap 16), and filing directives via RAG.',
    owner='shared',
    parameters={
        'query': {'type': 'string', 'description': 'Search query'},
        'top_k': {'type': 'integer', 'description': 'Maximum chunks to retrieve'},
    },
)
def search_acc_knowledge_base(query: str, top_k: int = 3) -> List[Dict[str, Any]]:
    return acc_rag.retrieve(query, top_k=top_k)


@register_mcp_tool(
    name='lookup_lsk_advocate_live',
    description='Queries the live Law Society of Kenya (online.lsk.or.ke) Roll of Advocates for an advocate’s practising status.',
    owner='shared',
    parameters={
        'keyword': {'type': 'string', 'description': 'Advocate name, P.105 number, or practice number'},
        'page': {'type': 'integer', 'description': 'Page number'},
    },
)
def lookup_lsk_advocate_live(
    keyword: str,
    page: int = 1,
    complaints: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    from api.lsk_service import search_lsk_advocates_live
    data, _ = search_lsk_advocates_live(keyword=keyword, page=page, complaints=complaints)
    return data

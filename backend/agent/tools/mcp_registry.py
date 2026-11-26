"""
MCP-Style Tool Registry for ACC Dual-Agent System
Exposes JSON-Schema tool definitions and uniform tool invocation (`list_mcp_tools`, `call_mcp_tool`)
so Juri Citizen, Juri Counsel, and external MCP clients share a single verified tool surface.
"""

from typing import Any, Callable, Dict, List, Optional

_TOOL_REGISTRY: Dict[str, Dict[str, Any]] = {}


def register_mcp_tool(
    name: str,
    description: str,
    owner: str,  # 'juri_citizen' | 'juri_counsel' | 'shared'
    parameters: Dict[str, Any],
) -> Callable:
    def decorator(fn: Callable) -> Callable:
        _TOOL_REGISTRY[name] = {
            'name': name,
            'description': description,
            'owner': owner,
            'inputSchema': {
                'type': 'object',
                'properties': parameters,
            },
            'handler': fn,
        }
        return fn
    return decorator


def list_mcp_tools(owner: Optional[str] = None) -> List[Dict[str, Any]]:
    out = []
    for meta in _TOOL_REGISTRY.values():
        if owner and meta['owner'] not in (owner, 'shared'):
            continue
        out.append({
            'name': meta['name'],
            'description': meta['description'],
            'owner': meta['owner'],
            'inputSchema': meta['inputSchema'],
        })
    return out


def call_mcp_tool(name: str, arguments: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    entry = _TOOL_REGISTRY.get(name)
    if not entry:
        return {'status': 'error', 'error': f'Unknown MCP tool: {name}'}
    try:
        res = entry['handler'](**(arguments or {}))
        return {'status': 'ok', 'tool': name, 'data': res}
    except Exception as exc:
        return {'status': 'error', 'tool': name, 'error': str(exc)}

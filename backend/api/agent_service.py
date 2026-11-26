"""
ACC Backend Agent Service Facade
Delegates cleanly to the modular `backend/agent/` dual-agent package:
- `juri_citizen` (Citizen Portal: Information Provider, Directives, Complaint/Attachment Scanner)
- `juri_counsel` (Commission Portal: State Counsel Intelligence, Priority Ranking, Repeat-Offender Analytics)
"""

import os
from typing import Any, Callable, Dict, List, Optional
import httpx

from agent import (
    a2a_bus,
    format_kes,
    get_active_model,
    handle_citizen_query,
    handle_counsel_query,
    has_llm_api_key,
    list_available_models,
    list_mcp_tools,
    scan_complaint_and_attachments,
    set_active_model,
)
from .seed_data import STATUTORY_MANDATE


def run_juri_triage(
    narrative: str,
    claimed_amount_kes: float,
    advocate_name: str,
    advocate_lsk_number: str,
    legal_matter_type: str,
    evidence_count: int,
    advocates: List[Dict[str, Any]],
    help_form_details: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    text = (narrative or '').lower()
    amount = float(claimed_amount_kes or 0)
    hf = help_form_details or {}
    sued_for_fees = (hf.get('suedForUnpaidFees') or '').strip()
    before_court = (hf.get('alreadyBeforeCourtOrTribunal') or '').strip()

    suggested_category = 'Withholding Client Funds'
    if any(w in text for w in ('withhold', 'payout', 'compensation', 'settlement', 'refused to pay', 'remit')):
        suggested_category = 'Withholding Client Funds'
    elif any(w in text for w in ('account', 'receipt', 'stamp duty', 'statement')):
        suggested_category = 'Failure to Account'
    elif any(w in text for w in ('overcharg', 'fee', 'remuneration', 'deduct')):
        suggested_category = 'Overcharging / Fee Dispute'
    elif any(w in text for w in ('without instruction', 'consent', 'unauthorized')):
        suggested_category = 'Acting Without Instructions'
    elif 'undertaking' in text:
        suggested_category = 'Dishonoring Professional Undertaking'
    elif any(w in text for w in ('conflict of interest', 'acting for both')):
        suggested_category = 'Conflict of Interest'
    elif 'undercut' in text:
        suggested_category = 'Undercutting'
    elif any(w in text for w in ('co-mingl', 'client account')):
        suggested_category = 'Failure to Maintain Separate Client Account / Co-mingling'
    elif any(w in text for w in ('informed', 'no update', 'communication')):
        suggested_category = 'Failure to Keep Client Informed'
    elif any(w in text for w in ('dismissed', 'failed to attend', 'negligen', 'missed deadline')):
        suggested_category = 'Professional Negligence'

    adv_lsk_clean = (advocate_lsk_number or '').strip().lower()
    adv_name_clean = (advocate_name or '').strip().lower()

    matched_adv = None
    for adv in advocates:
        if (adv_lsk_clean and adv.get('lskNumber', '').lower() == adv_lsk_clean) or (
            adv_name_clean and adv_name_clean in adv.get('name', '').lower()
        ):
            matched_adv = adv
            break

    repeat_flag = bool(matched_adv and matched_adv.get('repeatOffenderFlag'))
    prior_complaints = int(matched_adv.get('activeComplaintsCount', 0)) if matched_adv else 0

    urgency = 'Standard'
    if amount >= 1_000_000 or repeat_flag or (matched_adv and matched_adv.get('practisingStatus') == 'Suspended'):
        urgency = 'Critical'
    elif amount >= 300_000 or suggested_category == 'Withholding Client Funds':
        urgency = 'High'
    elif amount > 0:
        urgency = 'Medium'

    jurisdictional_blocker = sued_for_fees == 'Yes' or before_court == 'Yes'
    adr_eligible = (
        not jurisdictional_blocker
        and (not matched_adv or matched_adv.get('practisingStatus') != 'Suspended')
        and (
            suggested_category in ('Overcharging / Fee Dispute', 'Failure to Account', 'Failure to Keep Client Informed')
            or (suggested_category == 'Withholding Client Funds' and amount <= 2_500_000)
        )
    )

    adr_reason = (
        'Jurisdictional screening required first: complainant indicated active court proceedings for unpaid fees or a matter already before a court/Tribunal.'
        if jurisdictional_blocker
        else (
            f'Qualifies for Fast-Track Early ADR under {STATUTORY_MANDATE} ({suggested_category} involving {format_kes(amount)}).'
            if adr_eligible
            else 'Requires Formal Investigation & Advocates Disciplinary Tribunal prosecution.'
        )
    )

    adv_line = (
        f"{matched_adv['name']} ({matched_adv['lskNumber']}) — Status: {matched_adv['practisingStatus']}."
        if matched_adv
        else f"{advocate_name or 'Respondent Advocate'} ({advocate_lsk_number or 'Pending LSK Verification'})."
    )

    brief_lines = [
        f'• **Misconduct Classification:** {suggested_category} ({legal_matter_type}).',
        f'• **Financial Claim at Stake:** {format_kes(amount)} ({urgency} Priority).',
        f'• **Advocate Registry Check:** {adv_line}',
        f'• **ADR Routing Decision:** '
        f"{'Recommended for Fast-Track Early ADR (est. 21–35 days)' if adr_eligible else 'Route to Formal Preliminary Assessment / Investigation'} "
        f'({evidence_count} exhibit(s) attached).',
    ]
    if sued_for_fees == 'Yes':
        brief_lines.append(
            f"• **⚠️ JURISDICTIONAL ALERT (Q11i):** Advocate commenced court proceedings for unpaid fees "
            f"({hf.get('suedCommencementDate') or 'date not stated'}). Generally ACC cannot handle complaints once recovery proceedings have commenced."
        )
    if before_court == 'Yes':
        brief_lines.append(
            f"• **⚠️ SUB JUDICE ALERT:** Matter is already before a Court or the Advocates Disciplinary Tribunal "
            f"({hf.get('alreadyBeforeCourtDetails') or 'see file'})."
        )

    return {
        'suggestedCategory': suggested_category,
        'urgency': urgency,
        'confidenceScore': 96,
        'adrEligible': adr_eligible,
        'adrReason': adr_reason,
        'executiveBrief': '\n'.join(brief_lines),
        'repeatOffenderFlag': repeat_flag,
        'priorComplaintsAgainstAdvocate': prior_complaints,
        'estimatedResolutionDays': 30 if adr_eligible else 90,
    }


def process_juri_chat_query(
    query: str,
    portal: str,
    user: Dict[str, Any],
    complaints: List[Dict[str, Any]],
    advocates: List[Dict[str, Any]],
    requested_model: Optional[str] = None,
    history: Optional[List[Dict[str, str]]] = None,
    media_loader: Optional[Callable[[str], Optional[Dict[str, Any]]]] = None,
) -> Dict[str, Any]:
    if portal == 'commission':
        return handle_counsel_query(
            query=query,
            user=user,
            complaints=complaints,
            advocates=advocates,
            requested_model=requested_model,
            history=history,
            media_loader=media_loader,
        )
    return handle_citizen_query(
        query=query,
        user=user,
        complaints=complaints,
        advocates=advocates,
        requested_model=requested_model,
        history=history,
        media_loader=media_loader,
    )


def get_elevenlabs_voice_session() -> Dict[str, Any]:
    """Server-side ElevenLabs Voice session broker — keeps ELEVENLABS_API_KEY strictly on the Django backend."""
    agent_id = os.getenv('ELEVENLABS_AGENT_ID', '').strip()
    api_key = os.getenv('ELEVENLABS_API_KEY', '').strip()

    if not agent_id:
        return {
            'configured': False,
            'signedUrl': None,
            'agentId': None,
            'error': 'ELEVENLABS_AGENT_ID is not configured on backend/.env',
        }

    if not api_key:
        return {
            'configured': True,
            'signedUrl': None,
            'agentId': agent_id,
        }

    try:
        resp = httpx.get(
            'https://api.elevenlabs.io/v1/convai/conversation/get-signed-url',
            params={'agent_id': agent_id},
            headers={'xi-api-key': api_key},
            timeout=8.0,
        )
        if resp.status_code == 200:
            data = resp.json()
            if data.get('signed_url'):
                return {
                    'configured': True,
                    'signedUrl': data['signed_url'],
                    'agentId': agent_id,
                }
    except Exception as exc:
        print(f'[ACC-Backend] ElevenLabs signed URL fallback to agentId ({exc})')

    return {
        'configured': True,
        'signedUrl': None,
        'agentId': agent_id,
    }


__all__ = [
    'a2a_bus',
    'format_kes',
    'get_active_model',
    'get_elevenlabs_voice_session',
    'has_llm_api_key',
    'list_available_models',
    'list_mcp_tools',
    'process_juri_chat_query',
    'run_juri_triage',
    'scan_complaint_and_attachments',
    'set_active_model',
]

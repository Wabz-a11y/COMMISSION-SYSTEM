"""
Agent 1: Juri Citizen / Intake Agent (`juri_citizen`)
Role:
- Official ACC Information Provider & Procedural Directive Guide (STRICTLY NO LEGAL ADVICE).
- Grounded in RAG over official acc.go.ke FAQs & Advocates Act (Cap 16) limits.
- Uses MCP tools to scan user complaints (text + uploaded attachments), extract structured facts,
  rank issue priority (0-100), determine ACC statutory admissibility, and share structured Intake
  Intelligence Briefs with Juri Counsel (`juri_counsel`) over the A2A communication bus.
"""

import json
import re
from typing import Any, Callable, Dict, List, Optional

from api.seed_data import CASE_STAGES, STATUTORY_MANDATE
from .guardrails import check_input_guardrails, filter_output_guardrails
from .llm_client import call_gemini, detect_kiswahili, get_active_model, get_runtime_context_block, list_available_models
from .rag import acc_rag
from .tools import format_kes, scan_complaint_and_attachments


_GREETING_PHRASES = {
    'hi', 'hi there', 'hello', 'hello there', 'hey', 'hey there', 'hii', 'helo',
    'good morning', 'good afternoon', 'good evening', 'greetings',
    'habari', 'habari yako', 'jambo', 'hujambo', 'mambo', 'sasa', 'niaje', 'shikamoo',
}


def _is_simple_greeting(q: str) -> bool:
    clean = re.sub(r'[^a-z\s]', '', (q or '').lower()).strip()
    if not clean:
        return True
    if clean in _GREETING_PHRASES:
        return True
    words = clean.split()
    return len(words) <= 3 and any(clean.startswith(p + ' ') for p in ('hi', 'hello', 'hey', 'habari', 'jambo', 'mambo'))


def _citizen_suggestions(complaints: List[Dict[str, Any]], is_sw: bool) -> List[str]:
    if complaints:
        cid = complaints[0].get('id', '')
        if cid:
            return (
                [f'Angalia maendeleo ya kesi {cid}', f'Changanua nyaraka za kesi {cid}', 'Ni mambo gani ACC haiwezi kushughulikia?']
                if is_sw
                else [f'Check progress of {cid}', f'Scan & assess complaint {cid}', 'What can the ACC not handle?']
            )
    return (
        ['Ninawezaje kuwasilisha malalamiko kwa ACC?', 'Ni mambo gani ACC haiwezi kushughulikia?', 'Onyesha malalamiko yangu']
        if is_sw
        else ['How do I file a complaint with ACC?', 'What can the ACC not handle?', 'Check my submitted complaints']
    )


def handle_citizen_query(
    query: str,
    user: Dict[str, Any],
    complaints: List[Dict[str, Any]],
    advocates: List[Dict[str, Any]],
    requested_model: Optional[str] = None,
    history: Optional[List[Dict[str, str]]] = None,
    media_loader: Optional[Callable[[str], Optional[Dict[str, Any]]]] = None,
) -> Dict[str, Any]:
    q = (query or '').strip()
    q_lower = q.lower()
    is_sw = detect_kiswahili(q, user)
    tools_used: List[Dict[str, Any]] = []
    suggestions = _citizen_suggestions(complaints, is_sw)

    # 0A. Input Security Guardrail (Prompt Injection / Jailbreak / NoSQL probing)
    is_safe, refusal_msg, rule_tag = check_input_guardrails(q, is_sw=is_sw)
    if not is_safe:
        return {
            'agent': 'juri_citizen',
            'toolsUsed': [{'toolName': 'input_security_guardrail', 'args': {'rule': rule_tag}, 'resultSummary': 'Blocked unsafe prompt'}],
            'answer': refusal_msg,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': [],
        }

    # 0B. Simple greeting — concise 1-2 sentence reply in ONE language, no unsolicited info dump
    if _is_simple_greeting(q):
        greeting_reply = (
            'Habari! Mimi ni **Juri Citizen**. Unahitaji taarifa au maelekezo gani leo?'
            if is_sw
            else 'Hello! I am **Juri Citizen**. How can I help you today?'
        )
        return {
            'agent': 'juri_citizen',
            'toolsUsed': [],
            'answer': greeting_reply,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': [],
        }

    # 1. Explicit Scan / Priority / Admissibility Check on a complaint (uses complaint_scanner + A2A handoff to Juri Counsel)
    case_match = re.search(r'ACC-\d{4}-\d{3,6}', q, flags=re.IGNORECASE)
    matched_case = None
    if case_match:
        cid_lower = case_match.group(0).lower()
        matched_case = next((c for c in complaints if c.get('id', '').lower() == cid_lower), None)

    if any(k in q_lower for k in ('scan', 'extract', 'assess', 'admissible', 'changanua', 'kagua nyaraka')) and (matched_case or complaints):
        target = matched_case or complaints[0]
        scan = scan_complaint_and_attachments(target, media_loader=media_loader, publish_to_counsel=True)
        tools_used.append({
            'toolName': 'scan_complaint_and_attachments',
            'args': {'case_id': target['id'], 'attachments': len(target.get('evidence') or [])},
            'resultSummary': f"Priority {scan['priorityTier']} ({scan['priorityScore']}/100) • {scan['admissibilityStatus']} • Dispatched to Juri Counsel",
        })
        flags_md = '\n'.join(f'  - {fl}' for fl in scan['admissibilityFlags']) if scan['admissibilityFlags'] else '  - None detected.'
        answer = '\n'.join([
            f"### Juri Citizen Intake Scan & Admissibility Report — **{target['id']}**",
            f"- **Priority Ranking:** **{scan['priorityTier']}** (`{scan['priorityScore']}/100`)",
            f"- **ACC Jurisdiction / Admissibility:** **{scan['admissibilityStatus']}**",
            f"- **Attachments Scanned:** **{scan['attachmentsScanned']}** exhibit(s)",
            f"- **Extracted References:** Amounts: {', '.join(scan['extractedEntities']['kesMentions']) or 'None in text'} | LSK/P.105: {', '.join(scan['extractedEntities']['lskOrP105Numbers']) or target.get('advocateLskNumber', 'N/A')}",
            f"- **Screening Flags:**\n{flags_md}",
            f"- **Commission Handoff:** Structured scan brief shared with **Juri Counsel** via the ACC Agent-to-Agent bus.",
        ])
        return {
            'agent': 'juri_citizen',
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # 2. Specific Case Progress Check
    if matched_case and any(k in q_lower for k in ('progress', 'status', 'stage', 'check', 'where', 'update', 'hali', 'maendeleo', 'hatua')):
        c = matched_case
        stage_idx = int(c.get('stageIndex', 0))
        pct = int(round(((stage_idx + 1) / 5) * 100))
        next_stage = CASE_STAGES[stage_idx + 1] if stage_idx + 1 < len(CASE_STAGES) else None
        tools_used.append({
            'toolName': 'check_complaint_progress',
            'args': {'case_id': c['id']},
            'resultSummary': f"Stage {stage_idx + 1}/5 ({c['status']}) • {pct}% Complete",
        })
        answer = '\n'.join([
            f"### Case Status Report: **{c['id']}**",
            f"- **Current Stage ({stage_idx + 1}/5):** **{c['status']}** ({pct}%)",
            f"- **Respondent Advocate:** {c['advocateName']} ({c['advocateLskNumber']})",
            f"- **Category & Urgency:** {c['category']} (**{c['urgency']}**)",
            f"- **Claimed / Recovered:** {format_kes(c.get('claimedAmountKes', 0))} / {format_kes(c.get('recoveredAmountKes', 0))}",
            f"- **Next Procedural Step:** {next_stage['shortLabel'] + ' — ' + next_stage['description'] if next_stage else 'Case concluded.'}",
        ])
        return {
            'agent': 'juri_citizen',
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # 3. List Citizen's Submitted Complaints
    if any(k in q_lower for k in ('my complaint', 'submitted complaint', 'list my', 'malalamiko yangu', 'kesi zangu')):
        tools_used.append({
            'toolName': 'query_citizen_complaints',
            'args': {'count': len(complaints)},
            'resultSummary': f'Retrieved {len(complaints)} complaint(s)',
        })
        if not complaints:
            answer = (
                'Kwa sasa hakuna malalamiko yaliyosajiliwa (**kesi 0**). Tumia sehemu ya **Submit Complaint** kuwasilisha Fomu ya Msaada (Help Form).'
                if is_sw
                else 'There are currently **0 submitted complaints** on record. Directive: open the **Submit Complaint** tab to complete and sign the Official ACC Help Form.'
            )
        else:
            answer = '\n'.join([
                f"### Your Submitted Complaints ({len(complaints)})",
                '',
                *[
                    f"- **{c['id']}** ({c['status']} — Stage {int(c.get('stageIndex', 0)) + 1}/5): *{c['title']}* vs **{c['advocateName']}** ({format_kes(c.get('claimedAmountKes', 0))})"
                    for c in complaints[:10]
                ],
            ])
        return {
            'agent': 'juri_citizen',
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # 4. Retrieve Official ACC FAQ & Statutory Limits via RAG (acc.go.ke knowledge base)
    rag_hits = acc_rag.retrieve(q, top_k=3)
    rag_context = acc_rag.build_context_snippet(q, top_k=3)
    if rag_hits:
        tools_used.append({
            'toolName': 'search_acc_knowledge_base',
            'args': {'query': q[:80], 'top_k': 3},
            'resultSummary': f"Retrieved {len(rag_hits)} official ACC FAQ/statutory chunk(s)",
        })

    lang_rule = (
        'Respond 100% in Kiswahili ONLY. Do not mix English sentences.'
        if is_sw
        else 'Respond 100% in English ONLY. Do not mix Kiswahili words or greetings.'
    )

    system_prompt = (
        'You are **Juri Citizen** (`juri_citizen`), the official Information & Intake Assistant for the Advocates Complaints Commission (ACC) of Kenya.\n'
        f'Statutory framework: {STATUTORY_MANDATE}.\n'
        f'{get_runtime_context_block("citizen")}'
        'STRICT ROLE & RESPONSE RULES:\n'
        f'1. LANGUAGE: {lang_rule}\n'
        '2. ANSWER ONLY WHAT WAS ASKED: Keep replies proportional and direct. Never volunteer unrequested case counts, long statutory disclaimers, or feature lists unless directly relevant to the user’s question.\n'
        '3. INFORMATION & PROCEDURAL DIRECTIVES ONLY (NO ADVICE): Provide ONLY factual ACC information (grounded in the RAG knowledge below) and clear, neutral procedural directives. NEVER give legal advice, strategic advice, personal recommendations, or opinions on case merits.\n'
        '4. If asked for legal advice or "what should I do?", state clearly that you provide official ACC information and procedural directives only, direct the user to an independent advocate or legal aid service (such as NLAS) for legal advice, and state the relevant ACC procedure.\n'
        '5. When relevant to the user’s question, state ACC limits accurately: ACC handles Advocates/Law Firms/employees only (Judges/Magistrates -> JSC; Police -> IPOA; civil/land disputes -> Courts); ACC generally cannot handle complaints where the advocate has already sued for unpaid fees (Q11i) or matters already before a court/Tribunal; ACC cannot award court damages/compensation; services are free of charge; forms must be signed and copies only submitted.\n'
        'Keep responses concise, neutral, factual, and well-formatted in Markdown.\n'
        f'\nOFFICIAL ACC RAG KNOWLEDGE (acc.go.ke & Advocates Act Cap 16):\n{rag_context or "No specific RAG match."}\n'
    )

    gemini_reply, used_model, failed_models = call_gemini(
        system_prompt=system_prompt,
        query=q,
        requested_model=requested_model,
        history=history,
        portal='citizen',
    )
    if gemini_reply:
        return {
            'agent': 'juri_citizen',
            'toolsUsed': tools_used,
            'answer': filter_output_guardrails(gemini_reply, portal='citizen'),
            'model': used_model,
            'active_model': get_active_model(),
            'switched_from': failed_models,
            'available_models': list_available_models(),
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # Clean offline fallback grounded in RAG
    if any(k in q_lower for k in ('advice', 'advise me', 'what should i do', 'ushauri', 'nishauri', 'nifanye nini')):
        answer = (
            'Mimi ni **Juri Citizen** — natoa taarifa rasmi za ACC na maelekezo ya taratibu pekee, **sitoi ushauri wa kisheria**. Kwa ushauri wa kisheria, wasiliana na wakili huru au **NLAS**. Kuwasilisha malalamiko kwa ACC (bure), tumia sehemu ya **Submit Complaint**.'
            if is_sw
            else 'I am **Juri Citizen** — I provide factual ACC information and procedural directives only, **not legal advice**. For legal advice, consult an independent advocate or the **National Legal Aid Service (NLAS)**. To lodge a complaint with ACC (free of charge), open **Submit Complaint**, complete and sign the Help Form, and attach copies only.'
        )
    elif rag_hits:
        answer = f"### Official ACC Information ({rag_hits[0]['heading']})\n\n{rag_hits[0]['content']}"
    else:
        answer = (
            'Habari! Mimi ni **Juri Citizen**, mtoa taarifa na maelekezo rasmi wa Tume ya Malalamiko ya Mawakili (ACC). Unahitaji taarifa au maelekezo gani leo?'
            if is_sw
            else 'Hello! I am **Juri Citizen**, the official information and intake assistant for the Advocates Complaints Commission (ACC). What ACC procedure, statutory rule, or complaint status would you like information on?'
        )

    return {
        'agent': 'juri_citizen',
        'toolsUsed': tools_used,
        'answer': answer,
        'language': 'Kiswahili' if is_sw else 'English',
        'suggestions': suggestions,
    }

"""
Agent 1: Juri Citizen / Intake Agent (`juri_citizen`)
Role:
- Official ACC Information Provider & Procedural Directive Guide (STRICTLY NO LEGAL ADVICE).
- Grounded in RAG over official acc.go.ke FAQs & Advocates Act (Cap 16) limits.
- Uses MCP tools to scan user complaints (text + uploaded attachments), extract structured facts,
  rank issue priority (0-100), determine ACC statutory admissibility, and share structured Intake
  Intelligence Briefs with Juri Counsel (`juri_counsel`) over the A2A communication bus.
"""

from datetime import datetime, timezone
import json
import re
from typing import Any, Callable, Dict, List, Optional

from api.constants import CASE_STAGES, STATUTORY_MANDATE
from .a2a_bus import a2a_bus
from .guardrails import check_input_guardrails, filter_output_guardrails
from .llm_client import (
    call_gemini,
    detect_kiswahili,
    get_active_model,
    get_runtime_context_block,
    list_available_models,
    wants_bilingual_reply,
)
from .rag import acc_rag
from .tools import format_kes, scan_complaint_and_attachments


_GREETING_PHRASES = {
    'hi', 'hi there', 'hello', 'hello there', 'hey', 'hey there', 'hii', 'helo',
    'good morning', 'good afternoon', 'good evening', 'greetings',
    'habari', 'habari yako', 'jambo', 'hujambo', 'mambo', 'sasa', 'niaje', 'shikamoo',
}

_CASUAL_PHRASES = {
    'thanks', 'thank you', 'thank u', 'thx', 'ok', 'okay', 'alright', 'cool', 'great',
    'got it', 'noted', 'sure', 'fine', 'good', 'nothing', 'nothing much', 'all good',
    'just checking', 'just checking in', 'just saying hi', 'how are you', 'how r u',
    'bye', 'goodbye', 'see you', 'later',
    'asante', 'asante sana', 'shukrani', 'sawa', 'sawa sawa', 'poa', 'safi', 'salama',
    'mzuri', 'vizuri', 'niko poa', 'niko sawa', 'niko salama', 'sijambo', 'hamna',
    'hakuna', 'sina neno', 'sina shida', 'kwaheri', 'baadaye', 'tutaonana',
}

_CASUAL_SUBSTRINGS = (
    'kukujulia hali',
    'sina neno',
    'just checking',
    'just saying hi',
    'nothing much',
    'how are you',
    'uko aje',
    'uko vipi',
    'unaendeleaje',
)


def _is_simple_greeting(q: str) -> bool:
    clean = re.sub(r'[^a-z\s]', '', (q or '').lower()).strip()
    if not clean:
        return True
    if clean in _GREETING_PHRASES:
        return True
    words = clean.split()
    return len(words) <= 3 and any(clean.startswith(p + ' ') for p in ('hi', 'hello', 'hey', 'habari', 'jambo', 'mambo'))


def _is_casual_small_talk(q: str) -> bool:
    clean = re.sub(r'[^a-z\s]', '', (q or '').lower()).strip()
    if not clean:
        return True
    if clean in _CASUAL_PHRASES:
        return True
    words = clean.split()
    if len(words) <= 8 and any(sub in clean for sub in _CASUAL_SUBSTRINGS):
        return True
    return False


def _normalize_topic_tokens(text: str) -> set:
    stop = {
        'a', 'an', 'the', 'to', 'of', 'in', 'on', 'for', 'with', 'do', 'i', 'my', 'me',
        'can', 'is', 'are', 'how', 'what', 'about', 'acc', 'and', 'or', 'be', 'na', 'ya', 'wa', 'kwa',
    }
    words = re.findall(r'[a-z0-9]+', (text or '').lower())
    return {w for w in words if len(w) > 2 and w not in stop}


def _already_asked(candidate: str, prior_queries: List[str]) -> bool:
    cand_low = candidate.lower().strip()
    cand_tokens = _normalize_topic_tokens(cand_low)
    for pq in prior_queries:
        pq_low = (pq or '').lower().strip()
        if not pq_low:
            continue
        if cand_low in pq_low or pq_low in cand_low:
            return True
        pq_tokens = _normalize_topic_tokens(pq_low)
        if cand_tokens and pq_tokens:
            overlap = len(cand_tokens & pq_tokens) / max(1, min(len(cand_tokens), len(pq_tokens)))
            if overlap >= 0.6:
                return True
    return False


def _contextual_citizen_suggestions(
    query: str,
    answer: str,
    complaints: List[Dict[str, Any]],
    history: Optional[List[Dict[str, str]]],
    is_sw: bool,
) -> List[str]:
    q_low = (query or '').lower()
    a_low = (answer or '').lower()
    combined = f'{q_low} {a_low}'

    prior_queries = [query]
    if history:
        for m in history[-10:]:
            if isinstance(m, dict) and m.get('sender') == 'user' and m.get('text'):
                prior_queries.append(str(m.get('text')))

    if is_sw:
        if any(k in combined for k in ('jaji', 'hakimu', 'polisi', 'jsc', 'ipoa', 'haiwezi', 'mahakama')):
            pool = [
                'Ni utovu gani wa nidhamu wa wakili ACC hushughulikia?',
                'Je, ACC inaweza kutoa suluhu au maamuzi gani?',
                'Ninawezaje kuthibitisha hali ya wakili kupitia LSK?',
                'Ninawezaje kuwasilisha malalamiko kwa ACC?',
            ]
        elif any(k in combined for k in ('wasilisha', 'fomu', 'hatua', 'malalamiko yangu', 'kesi 0')):
            pool = [
                'Ni nyaraka zipi za ushahidi ninapaswa kuambatanisha?',
                'Ninawezaje kuthibitisha hali ya wakili kupitia LSK?',
                'Usuluhishi wa ADR wa ACC hufanyaje kazi?',
                'Ni mambo gani ACC haiwezi kushughulikia?',
            ]
        elif any(k in combined for k in ('nyaraka', 'ushahidi', 'risiti', 'sahihi')):
            pool = [
                'Inachukua muda gani kwa ACC kushughulikia malalamiko?',
                'Je, ACC inaweza kutoa suluhu au maamuzi gani?',
                'Usuluhishi wa ADR wa ACC hufanyaje kazi?',
            ]
        else:
            pool = [
                'Ninawezaje kuwasilisha malalamiko kwa ACC?',
                'Ni nyaraka zipi za ushahidi ninapaswa kuambatanisha?',
                'Ninawezaje kuthibitisha hali ya wakili kupitia LSK?',
                'Ni mambo gani ACC haiwezi kushughulikia?',
                'Usuluhishi wa ADR wa ACC hufanyaje kazi?',
            ]
    else:
        if complaints and any(k in combined for k in ('stage', 'progress', 'status', 'submitted complaint', 'my complaint')):
            cid = complaints[0].get('id', '')
            pool = [
                f'Scan & assess complaint {cid}' if cid else 'What happens during Preliminary Assessment?',
                'How does ACC ADR mediation work?',
                'What remedies can the ACC provide?',
                'What supporting documents should I attach?',
            ]
        elif any(k in combined for k in ('judge', 'magistrate', 'police', 'jsc', 'ipoa', 'cannot handle', 'not handle', 'sub judice', 'q11i', 'unpaid fee')):
            pool = [
                'What advocate misconduct can ACC handle?',
                'What remedies can the ACC provide?',
                'How do I verify an advocate via LSK?',
                'How does ACC ADR mediation work?',
            ]
        elif any(k in combined for k in ('0 submitted', 'no submitted', 'my complaint', 'submitted complaint')):
            pool = [
                'What supporting documents should I attach?',
                'How do I verify an advocate via LSK?',
                'What remedies can the ACC provide?',
                'How does ACC ADR mediation work?',
            ]
        elif any(k in combined for k in ('how do i file', 'step-by-step', 'help form', 'lodge a complaint', 'file a complaint')):
            pool = [
                'What supporting documents should I attach?',
                'How do I verify an advocate via LSK?',
                'How does ACC ADR mediation work?',
                'What remedies can the ACC provide?',
            ]
        elif any(k in combined for k in ('document', 'attach', 'exhibit', 'receipt', 'evidence', 'sign')):
            pool = [
                'How does ACC ADR mediation work?',
                'What remedies can the ACC provide?',
                'What can the ACC not handle?',
                'How do I verify an advocate via LSK?',
            ]
        elif any(k in combined for k in ('verify', 'lsk', 'practising', 'certificate')):
            pool = [
                'How do I file a complaint with ACC?',
                'What supporting documents should I attach?',
                'What remedies can the ACC provide?',
            ]
        else:
            pool = [
                'What supporting documents should I attach?',
                'How do I verify an advocate via LSK?',
                'How does ACC ADR mediation work?',
                'What remedies can the ACC provide?',
                'What can the ACC not handle?',
                'How do I file a complaint with ACC?',
            ]

    fresh = [s for s in pool if not _already_asked(s, prior_queries)]
    return fresh[:3]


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
    is_bilingual = wants_bilingual_reply(q)
    is_sw = detect_kiswahili(q, user, history=history)
    tools_used: List[Dict[str, Any]] = []

    def _sugs(ans: str) -> List[str]:
        return _contextual_citizen_suggestions(q, ans, complaints, history, is_sw)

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

    # 0B. Simple greeting — concise 1-sentence reply in the user's exact language
    if _is_simple_greeting(q):
        if is_bilingual:
            greeting_reply = (
                '**English:** Hi! I am **Juri Citizen**. How can I help you today?\n\n'
                '**Kiswahili:** Habari! Mimi ni **Juri Citizen**. Naweza kukusaidiaje leo?'
            )
        elif is_sw:
            greeting_reply = 'Habari! Mimi ni **Juri Citizen**. Naweza kukusaidiaje leo?'
        else:
            greeting_reply = 'Hi! I am **Juri Citizen**. How can I help you today?'
        return {
            'agent': 'juri_citizen',
            'toolsUsed': [],
            'answer': greeting_reply,
            'language': 'Bilingual (EN + SW)' if is_bilingual else ('Kiswahili' if is_sw else 'English'),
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
            f"- **Commission Status:** Your complaint scan summary has been queued for Commission State Counsel review.",
        ])
        return {
            'agent': 'juri_citizen',
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': _sugs(answer),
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
            'suggestions': _sugs(answer),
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
            'suggestions': _sugs(answer),
        }

    # 4. Retrieve Official ACC FAQ & Statutory Limits via RAG (skip for casual small talk)
    is_casual = _is_casual_small_talk(q)
    rag_hits = [] if is_casual else acc_rag.retrieve(q, top_k=3)
    rag_context = '' if is_casual else acc_rag.build_context_snippet(q, top_k=3)
    if rag_hits:
        tools_used.append({
            'toolName': 'search_acc_knowledge_base',
            'args': {'query': q[:80], 'top_k': 3},
            'resultSummary': f"Retrieved {len(rag_hits)} official ACC FAQ/statutory chunk(s)",
        })

    if is_bilingual:
        lang_rule = (
            'The user explicitly requested both languages. Respond concisely in BOTH English and Kiswahili '
            'using "**English:** ..." and "**Kiswahili:** ...".'
        )
    elif is_sw:
        lang_rule = 'Respond 100% in natural Kiswahili ONLY. Do NOT include an English translation or dual-language blocks.'
    else:
        lang_rule = 'Respond 100% in natural English ONLY. Do NOT include a Kiswahili translation or dual-language blocks.'

    system_prompt = (
        'You are **Juri Citizen**, the official Information & Intake Assistant for the Advocates Complaints Commission (ACC) of Kenya.\n'
        f'Statutory framework: {STATUTORY_MANDATE}.\n'
        f'{get_runtime_context_block("citizen")}'
        'STRICT ROLE & CONVERSATIONAL PRECISION RULES:\n'
        f'1. LANGUAGE: {lang_rule}\n'
        '2. DIRECT-FIRST & ADAPTIVE LENGTH:\n'
        '   - Lead immediately with the direct answer — no stiff preambles, no repeating your full title or organization name on every turn, and no unrequested boilerplate.\n'
        '   - For casual check-ins, greetings, thanks, or acknowledgments (e.g., "sina neno kukujulia hali tuh", "just checking in", "thanks", "sawa"), reply warmly and naturally in 1–2 short sentences. Do NOT recite ACC procedures or your job description.\n'
        '   - For simple, single-fact, or yes/no questions, give a crisp 1–3 sentence direct answer.\n'
        '   - When the user asks a multi-part, procedural, or in-depth question — or as the conversation goes deeper — scale your response naturally (short for quick follow-ups, thorough and well-structured with bullets/steps when deep detail is needed).\n'
        '3. INFORMATION & PROCEDURAL DIRECTIVES ONLY (NO LEGAL ADVICE): Provide ONLY factual ACC information and neutral procedural directives. NEVER give legal advice, strategic recommendations, or opinions on case merits.\n'
        '4. If asked for legal advice or "what should I do?", state briefly that you provide ACC information and procedures only, point them to an independent advocate or NLAS for legal advice, and give the relevant ACC procedure.\n'
        '5. State ACC limits accurately ONLY when relevant to the question: ACC handles Advocates/Law Firms/employees only (Judges/Magistrates -> JSC; Police -> IPOA; civil/land disputes -> Courts); ACC generally cannot handle complaints where the advocate already sued for unpaid fees (Q11i) or matters already before a court/Tribunal; ACC cannot award court damages; services are free; forms must be signed and copies only submitted.\n'
        f'\nOFFICIAL ACC REFERENCE:\n{rag_context or "None needed for this turn."}\n'
    )

    gemini_reply, used_model, failed_models = call_gemini(
        system_prompt=system_prompt,
        query=q,
        requested_model=requested_model,
        history=history,
        temperature=0.45 if is_casual else 0.3,
        max_tokens=180 if is_casual else 1200,
        portal='citizen',
    )
    if gemini_reply:
        filtered_reply = filter_output_guardrails(gemini_reply, portal='citizen')
        return {
            'agent': 'juri_citizen',
            'toolsUsed': tools_used,
            'answer': filtered_reply,
            'model': used_model,
            'active_model': get_active_model(),
            'switched_from': failed_models,
            'available_models': list_available_models(),
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': [] if is_casual else _sugs(filtered_reply),
        }

    # Clean offline fallback grounded in RAG
    if is_casual:
        answer = (
            'Asante sana, niko salama kabisa! Ukianza kuhitaji msaada wowote, niambie tu.'
            if is_sw
            else "I'm doing well, thank you for checking in! Just let me know whenever you need anything."
        )
    elif any(k in q_lower for k in ('advice', 'advise me', 'what should i do', 'ushauri', 'nishauri', 'nifanye nini')):
        answer = (
            'Natoa taarifa rasmi za ACC na maelekezo ya taratibu pekee, **sitoi ushauri wa kisheria**. Kwa ushauri wa kisheria, wasiliana na wakili huru au **NLAS**. Kuwasilisha malalamiko kwa ACC (bure), tumia sehemu ya **Submit Complaint**.'
            if is_sw
            else 'I provide factual ACC information and procedural directives only, **not legal advice**. For legal advice, consult an independent advocate or the **National Legal Aid Service (NLAS)**. To lodge a complaint with ACC (free of charge), open **Submit Complaint**, complete and sign the Help Form, and attach copies only.'
        )
    elif rag_hits:
        answer = f"### Official ACC Information ({rag_hits[0]['heading']})\n\n{rag_hits[0]['content']}"
    else:
        answer = (
            'Habari! Mimi ni **Juri Citizen**. Naweza kukusaidiaje leo?'
            if is_sw
            else 'Hi! I am **Juri Citizen**. How can I help you today?'
        )

    return {
        'agent': 'juri_citizen',
        'toolsUsed': tools_used,
        'answer': answer,
        'language': 'Kiswahili' if is_sw else 'English',
        'suggestions': [] if is_casual else _sugs(answer),
    }


def _extract_json_object(raw_text: Optional[str]) -> Optional[Dict[str, Any]]:
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    cleaned = re.sub(r'^```(?:json)?\s*', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\s*```$', '', cleaned)
    start = cleaned.find('{')
    end = cleaned.rfind('}')
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        parsed = json.loads(cleaned[start:end + 1])
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def assess_submitted_complaint(
    case_doc: Dict[str, Any],
    media_loader: Optional[Callable[[str], Optional[Dict[str, Any]]]] = None,
    publish_to_counsel: bool = True,
) -> Dict[str, Any]:
    """
    Juri Citizen automatic intake processor:
    1. Scans the complaint narrative, Help Form particulars, and attached evidence files.
    2. Determines whether the complaint falls within ACC's statutory mandate (Section 53(1) Cap 16).
    3. Ranks priority (Critical / High / Medium / Standard) with clear reasoning.
    4. Curates clear next steps for the complainant (or referral guidance if outside ACC remit).
    5. Publishes the structured assessment to Juri Counsel via the A2A bus.
    """
    scan = scan_complaint_and_attachments(case_doc, media_loader=media_loader, publish_to_counsel=False)
    hf = case_doc.get('helpFormDetails') or {}
    case_id = str(case_doc.get('id') or 'UNASSIGNED')
    advocate_name = str(case_doc.get('advocateName') or 'Respondent Advocate').strip()
    category = str(case_doc.get('category') or 'Professional Misconduct').strip()
    matter_type = str(case_doc.get('legalMatterType') or 'Legal Matter').strip()
    claimed_kes = float(case_doc.get('claimedAmountKes') or 0)
    narrative = str(case_doc.get('narrative') or '').strip()
    work_desc = str(hf.get('workInstructedDescription') or '').strip()
    work_status = str(hf.get('workStatusSoFar') or '').strip()
    remedies = list(hf.get('remediesSought') or [])
    if hf.get('otherRemedySpecification'):
        remedies.append(str(hf['otherRemedySpecification']))

    evidence_reviewed = [
        f"{att.get('name', 'Document')} ({att.get('category', 'Supporting Exhibit')})"
        for att in (scan.get('attachments') or [])
    ]

    # Deterministic baseline (used directly if LLM is unavailable or merged with LLM output)
    acc_valid = bool(scan.get('accAdmissible', True))
    priority_tier = str(scan.get('priorityTier') or 'Standard')
    priority_score = int(scan.get('priorityScore') or 45)
    admissibility_status = str(scan.get('admissibilityStatus') or 'Within ACC Statutory Mandate (Section 53(1) Cap 16)')
    flags = list(scan.get('admissibilityFlags') or [])
    referral_body = scan.get('recommendedReferral')

    if acc_valid:
        default_verdict = 'Valid for ACC Review — Within Section 53(1) Advocates Act (Cap 16) Mandate'
        default_priority_reason = (
            f"Ranked {priority_tier} ({priority_score}/100) based on alleged {category.lower()}"
            f"{f' involving {format_kes(claimed_kes)}' if claimed_kes > 0 else ''} "
            f"and {len(evidence_reviewed)} supporting document(s) attached."
        )
        default_summary = (
            f"The complainant alleges {category.lower()} against {advocate_name} in a {matter_type.lower()} matter"
            f"{f' involving {format_kes(claimed_kes)}' if claimed_kes > 0 else ''}. "
            f"{(narrative[:220] + ('...' if len(narrative) > 220 else '')) if narrative else 'Details were provided in the Help Form.'}"
        )
        default_next_steps = [
            f"Keep your reference number ({case_id}) safe and monitor updates on your ACC Portal.",
            'ACC State Counsel will verify your complaint and issue a 21-day notice to the respondent advocate or route eligible fee/funds disputes to Early ADR mediation.',
            'Keep copies of all receipts, correspondence, and agreements ready in case State Counsel requests clarification.'
        ]
        if flags:
            default_next_steps.insert(0, f"Address intake note: {flags[0]}")
    else:
        default_verdict = admissibility_status
        default_priority_reason = (
            f"Flagged for jurisdictional review ({priority_tier} — {priority_score}/100): "
            f"{flags[0] if flags else 'Complaint appears outside ACC statutory jurisdiction.'}"
        )
        default_summary = (
            f"Your submission regarding {advocate_name} ({category}) has been reviewed against the Advocates Act (Cap 16). "
            f"{flags[0] if flags else 'It appears to fall outside the matters the ACC is legally permitted to handle.'}"
        )
        default_next_steps = []
        if referral_body:
            default_next_steps.append(
                f"Submit this matter to the appropriate body: {referral_body}."
            )
        if str(hf.get('suedForUnpaidFees') or '') == 'Yes':
            default_next_steps.append(
                'Because the advocate has already filed court proceedings for unpaid legal fees, raise your defence or fee taxation directly before that court.'
            )
        if str(hf.get('alreadyBeforeCourtOrTribunal') or '') == 'Yes':
            default_next_steps.append(
                'Because this dispute is already pending before a Court or the Advocates Disciplinary Tribunal, pursue the matter within those active proceedings.'
            )
        if not default_next_steps:
            default_next_steps.append(
                'Review the ACC statutory scope and consult an independent advocate or the National Legal Aid Service (NLAS) for the right forum.'
            )
        default_next_steps.append(
            'ACC State Counsel will still verify this screening result and confirm the Commission’s decision to you in writing.'
        )

    default_findings = [
        f"Category & Matter: {category} ({matter_type})",
        f"Claimed Amount: {format_kes(claimed_kes)}" if claimed_kes > 0 else 'No specific monetary claim stated',
        f"Attachments Reviewed: {len(evidence_reviewed)} file(s)",
    ]
    if flags:
        default_findings.append(f"Jurisdictional Note: {flags[0]}")

    # Attempt real Juri Citizen LLM synthesis for richer, case-specific assessment
    llm_payload = {
        'caseId': case_id,
        'advocateName': advocate_name,
        'lawFirmName': case_doc.get('lawFirmName', ''),
        'respondentType': hf.get('respondentType', 'Advocate'),
        'category': category,
        'legalMatterType': matter_type,
        'claimedAmountKes': claimed_kes,
        'narrative': narrative[:1800],
        'workInstructed': work_desc[:800],
        'workStatus': work_status[:600],
        'remediesSought': remedies[:6],
        'suedForUnpaidFees': hf.get('suedForUnpaidFees', 'No'),
        'alreadyBeforeCourtOrTribunal': hf.get('alreadyBeforeCourtOrTribunal', 'No'),
        'attachments': scan.get('attachments', [])[:6],
        'deterministicScan': {
            'accAdmissible': acc_valid,
            'admissibilityStatus': admissibility_status,
            'admissibilityFlags': flags,
            'priorityTier': priority_tier,
            'priorityScore': priority_score,
            'recommendedReferral': referral_body,
        },
    }

    system_prompt = (
        'You are Juri Citizen, the official intake and screening assistant for the Advocates Complaints Commission (ACC) of Kenya.\n'
        f'Statutory mandate: {STATUTORY_MANDATE}.\n'
        'Analyze the submitted complaint and its attached evidence excerpts, then return ONLY a valid JSON object (no markdown, no commentary) with these exact keys:\n'
        '{\n'
        '  "accJurisdictionValid": boolean,\n'
        '  "jurisdictionVerdict": "concise 1-sentence verdict",\n'
        '  "priorityTier": "Critical" | "High" | "Medium" | "Standard",\n'
        '  "priorityReason": "1-2 plain sentences explaining why this priority was assigned",\n'
        '  "summary": "2-3 clear plain-English sentences summarizing what the complaint and attached evidence are about",\n'
        '  "keyFindings": ["2 to 4 crisp factual findings"],\n'
        '  "nextStepsForComplainant": ["2 to 3 clear, practical next steps for the citizen; if invalid, clearly state why ACC cannot handle it and where to go"],\n'
        '  "referralBody": null or "name of appropriate institution if outside ACC remit"\n'
        '}\n'
        'Rules:\n'
        '- ACC handles professional misconduct by Advocates, Law Firms, and their employees only (Judges/Magistrates -> JSC; Police -> IPOA; civil/land disputes -> Courts).\n'
        '- If suedForUnpaidFees is "Yes" or alreadyBeforeCourtOrTribunal is "Yes", accJurisdictionValid MUST be false.\n'
        '- Never use the word "OCR". Never give legal advice — provide factual screening and clear procedural next steps only.\n'
        '- Write in clear, natural, easily understandable English.'
    )

    parsed_llm = None
    try:
        reply, _, _ = call_gemini(
            system_prompt=system_prompt,
            query=f'Assess this submitted complaint:\n{json.dumps(llm_payload)}',
            temperature=0.2,
            max_tokens=650,
            portal='citizen',
        )
        parsed_llm = _extract_json_object(reply)
    except Exception:
        parsed_llm = None

    if parsed_llm:
        llm_valid = parsed_llm.get('accJurisdictionValid')
        if isinstance(llm_valid, bool):
            # Never override a hard statutory blocker (Q11i / sub judice / outside remit)
            acc_valid = acc_valid and llm_valid
        llm_tier = str(parsed_llm.get('priorityTier') or '').strip()
        if llm_tier in ('Critical', 'High', 'Medium', 'Standard'):
            priority_tier = llm_tier
        verdict = str(parsed_llm.get('jurisdictionVerdict') or default_verdict).strip()
        priority_reason = str(parsed_llm.get('priorityReason') or default_priority_reason).strip()
        summary = str(parsed_llm.get('summary') or default_summary).strip()
        key_findings = [str(x).strip() for x in (parsed_llm.get('keyFindings') or []) if str(x).strip()][:5] or default_findings
        next_steps = [str(x).strip() for x in (parsed_llm.get('nextStepsForComplainant') or []) if str(x).strip()][:4] or default_next_steps
        referral_body = parsed_llm.get('referralBody') or referral_body
    else:
        verdict = default_verdict
        priority_reason = default_priority_reason
        summary = default_summary
        key_findings = default_findings
        next_steps = default_next_steps

    assessment = {
        'accJurisdictionValid': acc_valid,
        'jurisdictionVerdict': verdict,
        'priorityTier': priority_tier,
        'priorityScore': priority_score,
        'priorityReason': priority_reason,
        'summary': summary,
        'evidenceReviewed': evidence_reviewed,
        'keyFindings': key_findings,
        'nextStepsForComplainant': next_steps,
        'referralBody': referral_body,
        'admissibilityFlags': flags,
        'extractedEntities': scan.get('extractedEntities') or {},
        'assessedAt': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
        'assessedBy': 'Juri Citizen',
    }

    if publish_to_counsel:
        msg_type = (
            'INVALID_COMPLAINT_ALERT'
            if not acc_valid
            else ('ESCALATION_ALERT' if priority_tier == 'Critical' else 'INTAKE_ASSESSMENT')
        )
        a2a_bus.publish(
            sender='juri_citizen',
            recipient='juri_counsel',
            message_type=msg_type,
            case_id=case_id,
            summary=(
                f"Juri Citizen assessed {case_id} ({advocate_name}): "
                f"{'ACC Eligible' if acc_valid else 'Outside ACC Mandate / Blocked'} • "
                f"Priority: {priority_tier} ({priority_score}/100) • {len(evidence_reviewed)} attachment(s) reviewed."
            ),
            payload=assessment,
        )

    return assessment

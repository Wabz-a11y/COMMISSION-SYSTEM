import json
import os
import re
from typing import Any, Dict, List, Optional, Tuple
import httpx
from .seed_data import CASE_STAGES, STATUTORY_MANDATE

_DEFAULT_PRIMARY_MODEL = (
    os.getenv('GEMINI_MODEL')
    or 'gemini-3.5-flash-lite'
).strip()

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
}

_ENGLISH_MARKERS = {
    'hello', 'hi', 'hey', 'how', 'what', 'where', 'check', 'status', 'progress',
    'complaint', 'complaints', 'advocate', 'lawyer', 'verify', 'submit', 'file',
    'list', 'show', 'draft', 'notice', 'brief', 'summary', 'summarize', 'help',
    'documents', 'evidence', 'my', 'all', 'the', 'case', 'cases',
}


def _detect_kiswahili(query: str, user: Optional[Dict[str, Any]] = None) -> bool:
    tokens = set(re.findall(r'[a-zA-Z]+', (query or '').lower()))
    sw_hits = len(tokens & _SWAHILI_MARKERS)
    en_hits = len(tokens & _ENGLISH_MARKERS)
    if sw_hits > 0 and sw_hits >= en_hits:
        return True
    if en_hits > 0 and sw_hits == 0:
        return False
    # If neutral (e.g. only a case ID), fall back to user's saved language preference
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
    """Switch the default active Gemini model at runtime (adds custom model ID if needed)."""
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


def format_kes(amount: float) -> str:
    return f'KES {int(round(float(amount or 0))):,}'


def _dynamic_suggestions(
    portal: str,
    complaints: List[Dict[str, Any]],
    advocates: List[Dict[str, Any]],
    is_sw: bool = False,
) -> List[str]:
    suggestions: List[str] = []
    if complaints:
        top_case = complaints[0]
        cid = top_case.get('id', '')
        if cid:
            if portal == 'commission':
                suggestions.append(
                    f'Andaa notisi ya siku 21 kwa kesi {cid}' if is_sw else f'Draft Show Cause notice for {cid}'
                )
                suggestions.append(
                    f'Tengeneza muhtasari wa kesi {cid}' if is_sw else f'Generate State Counsel brief for {cid}'
                )
            else:
                suggestions.append(
                    f'Angalia maendeleo ya kesi {cid}' if is_sw else f'Check progress of {cid}'
                )
                suggestions.append(
                    f'Muhtasari wa kesi {cid}' if is_sw else f'Summarize case {cid}'
                )
    if advocates:
        top_adv = advocates[0]
        if top_adv.get('name'):
            suggestions.append(
                f"Hakiki hali ya LSK ya {top_adv['name']}" if is_sw else f"Verify {top_adv['name']} LSK status"
            )

    if not suggestions:
        if portal == 'commission':
            return (
                [
                    'Onyesha muhtasari wa kesi zote za Tume',
                    'Angalia sajili ya mawakili (LSK)',
                    'Usuluhishi wa mapema (ADR) unafanyaje kazi?',
                ]
                if is_sw
                else [
                    'Summarize Commission docket status',
                    'Check LSK advocate registry',
                    'How does Section 53(1) ADR routing work?',
                ]
            )
        return (
            [
                'Ninawezaje kuwasilisha malalamiko dhidi ya wakili?',
                'Ni nyaraka gani za ushahidi ninazohitaji?',
                'Onyesha malalamiko yangu yaliyowasilishwa',
            ]
            if is_sw
            else [
                'How do I file a complaint against an advocate?',
                'What documents do I need to submit?',
                'Check my submitted complaints',
            ]
        )
    return suggestions[:3]


def _call_gemini_grounded(
    query: str,
    portal: str,
    complaints: List[Dict[str, Any]],
    advocates: List[Dict[str, Any]],
    requested_model: Optional[str] = None,
    is_sw: bool = False,
    history: Optional[List[Dict[str, str]]] = None,
    include_live_data: bool = True,
) -> Tuple[Optional[str], str, List[str]]:
    api_key = (os.getenv('GEMINI_API_KEY') or '').strip()
    candidates = _get_candidate_models(requested_model)
    if not api_key:
        return None, candidates[0], []

    live_cases_summary = [
        {
            'id': c.get('id'),
            'title': c.get('title'),
            'status': c.get('status'),
            'stage': f"{int(c.get('stageIndex', 0)) + 1}/5",
            'urgency': c.get('urgency'),
            'category': c.get('category'),
            'complainant': c.get('complainantName'),
            'advocate': c.get('advocateName'),
            'lskNumber': c.get('advocateLskNumber'),
            'claimedAmountKes': c.get('claimedAmountKes', 0),
            'recoveredAmountKes': c.get('recoveredAmountKes', 0),
            'adrStatus': c.get('adrStatus'),
        }
        for c in complaints[:15]
    ]
    live_advocates_summary = [
        {
            'name': a.get('name'),
            'lskNumber': a.get('lskNumber'),
            'lawFirm': a.get('lawFirm'),
            'practisingStatus': a.get('practisingStatus'),
            'activeComplaintsCount': a.get('activeComplaintsCount', 0),
            'repeatOffenderFlag': bool(a.get('repeatOffenderFlag')),
        }
        for a in advocates[:20]
    ]

    role_desc = (
        'You are Juri, a warm, intelligent AI State Counsel Copilot for the Advocates Complaints Commission (ACC) of Kenya.'
        if portal == 'commission'
        else 'You are Juri, a warm, natural, and knowledgeable AI assistant for the Advocates Complaints Commission (ACC) of Kenya (Dejury Portal).'
    )

    lang_rule = (
        'Respond strictly in clear, natural, respectful Kiswahili (the user is communicating in Kiswahili).'
        if is_sw
        else 'Match the exact language of the user. If the user writes in Kiswahili, reply completely in natural Kiswahili; if in English, reply in English.'
    )

    data_block = (
        f'\nLIVE_COMPLAINTS ({len(complaints)} total): {json.dumps(live_cases_summary)}\n'
        f'LIVE_ADVOCATES ({len(advocates)} total): {json.dumps(live_advocates_summary)}\n'
        if include_live_data
        else ''
    )

    system_prompt = (
        f'{role_desc}\n'
        f'Statutory framework: {STATUTORY_MANDATE}.\n'
        'CONVERSATION & TOOL RULES:\n'
        f'1. LANGUAGE: {lang_rule}\n'
        '2. BE NATURALLY CONVERSATIONAL: Respond like an attentive, empathetic human legal assistant—never like a robotic menu.\n'
        '   - If the user simply greets you (e.g. "hi there", "hello", "habari"), greet them back warmly in 1–2 natural sentences and ask how you can help. Do NOT mention case counts, do NOT say "you have 0 complaints", and do NOT dump a list of features unless asked.\n'
        '   - If the user describes a problem vaguely (e.g. "my lawyer took my money"), empathize briefly and ask 1–2 smart clarifying questions to guide them.\n'
        '   - Only cite or summarize live database records when the user actually asks about their complaints, a case ID, an advocate, or the Commission docket.\n'
        '3. DATA ACCURACY: Never invent or fabricate case IDs, advocate names, or KES figures. Only cite records that exist in LIVE_COMPLAINTS / LIVE_ADVOCATES.\n'
        '4. Keep replies concise, clear, and well-formatted in Markdown.'
        f'{data_block}'
    )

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
                    'generationConfig': {'temperature': 0.45, 'maxOutputTokens': 700},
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
            print(f'[JURI MODEL SWITCH] {model_id} returned HTTP {resp.status_code}; trying next fallback model.')
            failed_models.append(model_id)
        except Exception as exc:
            print(f'[JURI MODEL SWITCH] {model_id} failed ({exc}); trying next fallback model.')
            failed_models.append(model_id)
            continue

    return None, candidates[0], failed_models


def run_juri_triage(
    narrative: str,
    claimed_amount_kes: float,
    advocate_name: str,
    advocate_lsk_number: str,
    legal_matter_type: str,
    evidence_count: int,
    advocates: List[Dict[str, Any]],
) -> Dict[str, Any]:
    text = (narrative or '').lower()
    amount = float(claimed_amount_kes or 0)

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

    adr_eligible = (
        (not matched_adv or matched_adv.get('practisingStatus') != 'Suspended')
        and (
            suggested_category in ('Overcharging / Fee Dispute', 'Failure to Account')
            or (suggested_category == 'Withholding Client Funds' and amount <= 2_500_000)
        )
    )

    adr_reason = (
        f'Qualifies for Fast-Track Early ADR under {STATUTORY_MANDATE} ({suggested_category} involving '
        f'{format_kes(amount)}). Eligible for 30-day mediated restitution.'
        if adr_eligible
        else 'Requires Formal Investigation & Advocates Disciplinary Tribunal prosecution.'
    )

    adv_line = (
        f"{matched_adv['name']} ({matched_adv['lskNumber']}) — Status: {matched_adv['practisingStatus']}. "
        + (
            f'REPEAT OFFENDER ALERT ({prior_complaints} active complaints on record).'
            if repeat_flag
            else 'No repeat-offender red flags.'
        )
        if matched_adv
        else f"{advocate_name or 'Respondent Advocate'} ({advocate_lsk_number or 'Pending LSK Verification'})."
    )

    brief = '\n'.join([
        f'• **Misconduct Classification:** {suggested_category} ({legal_matter_type}).',
        f'• **Financial Claim at Stake:** {format_kes(amount)} ({urgency} Priority).',
        f'• **Advocate Registry Check:** {adv_line}',
        f'• **ADR Routing Decision:** '
        f"{'Recommended for Fast-Track Early ADR (est. 21–35 days)' if adr_eligible else 'Route to Formal Forensic Investigation & Tribunal'} "
        f'({evidence_count} exhibit(s) attached).',
    ])

    return {
        'suggestedCategory': suggested_category,
        'urgency': urgency,
        'confidenceScore': 96,
        'adrEligible': adr_eligible,
        'adrReason': adr_reason,
        'executiveBrief': brief,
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
) -> Dict[str, Any]:
    q = (query or '').strip()
    q_lower = q.lower()
    is_sw = _detect_kiswahili(q, user)
    tools_used: List[Dict[str, Any]] = []
    dyn_suggestions = _dynamic_suggestions(portal, complaints, advocates, is_sw=is_sw)

    # Detect whether the user's message actually requires live registry/tool lookup
    case_match = re.search(r'ACC-\d{4}-\d{3,6}', q, flags=re.IGNORECASE)
    tool_keywords = (
        'show cause', 'notice', 'summons', 'draft letter', 'notisi', 'andaa notisi',
        'progress', 'status', 'stage', 'hali', 'maendeleo', 'hatua',
        'brief', 'summarize', 'summary', 'muhtasari',
        'lsk', 'practising', 'repeat offender', 'registry', 'sajili', 'hakiki',
        'list', 'docket', 'my complaint', 'submitted complaint', 'all case', 'backlog',
        'orodha', 'malalamiko yangu', 'kesi zangu', 'kesi zote', 'onyesha malalamiko',
    )
    needs_tools = bool(case_match) or any(k in q_lower for k in tool_keywords)

    # 1. Gemini-First Natural Conversation for greetings, general questions, and open-ended chat
    if not needs_tools:
        gemini_reply, used_model, failed_models = _call_gemini_grounded(
            q,
            portal,
            complaints,
            advocates,
            requested_model=requested_model,
            is_sw=is_sw,
            history=history,
            include_live_data=False,
        )
        if gemini_reply:
            return {
                'toolsUsed': [],
                'answer': gemini_reply,
                'model': used_model,
                'active_model': get_active_model(),
                'switched_from': failed_models,
                'available_models': list_available_models(),
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': [],
            }

        # Natural offline fallback for greetings if remote Gemini is unreachable
        clean_greeting = re.sub(r'[^a-z\s]', '', q_lower).strip()
        greeting_phrases = {
            'hi', 'hi there', 'hello', 'hello there', 'hey', 'hey there', 'hii', 'helo',
            'jambo', 'habari', 'habari yako', 'habari za asubuhi', 'habari za mchana',
            'habari za jioni', 'mambo', 'sasa', 'niaje', 'hujambo', 'shikamoo',
            'good morning', 'good afternoon', 'good evening', 'greetings',
        }
        if clean_greeting in greeting_phrases or (
            len(clean_greeting.split()) <= 3
            and any(clean_greeting.startswith(g) for g in ('hi ', 'hello ', 'hey ', 'habari ', 'jambo ', 'mambo '))
        ):
            if is_sw:
                intro = (
                    'Habari! Mimi ni **Juri**, msaidizi wako katika Tume ya Malalamiko ya Mawakili (ACC). '
                    'Karibu sana — niambie unahitaji msaada gani leo?'
                )
            else:
                intro = (
                    'Hi there! I’m **Juri**, your assistant for the Advocates Complaints Commission (ACC). '
                    'How can I help you today?'
                )
            return {
                'toolsUsed': [],
                'answer': intro,
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': [],
            }
    matched_case = None
    if case_match:
        cid = case_match.group(0).lower()
        matched_case = next((c for c in complaints if c.get('id', '').lower() == cid), None)
        if not matched_case:
            ref_upper = case_match.group(0).upper()
            return {
                'toolsUsed': [{
                    'toolName': 'check_complaint_progress',
                    'args': {'case_id': ref_upper},
                    'resultSummary': 'Case ID not found in live docket',
                }],
                'answer': (
                    f"Sikupata malalamiko yenye nambari **`{ref_upper}`** katika sajili. Kwa sasa kuna **kesi {len(complaints)}** zilizosajiliwa."
                    if is_sw
                    else f"I could not find a complaint with reference **`{ref_upper}`** in the live database. Currently there are **{len(complaints)}** complaint(s) on record."
                ),
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': dyn_suggestions,
            }

    # 2. Commission-specific tool: Draft 21-Day Show Cause / ADR Notice
    if portal == 'commission' and any(k in q_lower for k in ('show cause', 'notice', 'summons', 'draft letter', 'notisi', 'andaa notisi')):
        target = matched_case or (complaints[0] if complaints else None)
        if not target:
            return {
                'toolsUsed': [],
                'answer': (
                    'Kwa sasa hakuna malalamiko yoyote (**kesi 0**) katika sajili ili kuandaa notisi ya siku 21.'
                    if is_sw
                    else 'There are currently **0 complaints** in the live docket, so there is no case file to draft a Show Cause notice for yet.'
                ),
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': dyn_suggestions,
            }
        tools_used.append({
            'toolName': 'draft_statutory_show_cause_notice',
            'args': {'case_id': target['id'], 'statute': STATUTORY_MANDATE},
            'resultSummary': f"Drafted 21-Day Notice for {target['advocateName']}",
        })
        if is_sw:
            answer = '\n'.join([
                f"### Rasimu ya Notisi ya Siku 21 (Kifungu cha 53(1)) — **{target['id']}**",
                f"**Kwa:** {target['advocateName']} ({target['advocateLskNumber']}), *{target['lawFirmName']}*",
                f"**Mlalamikaji:** {target['complainantName']} (Kitambulisho: {target['complainantIdNumber']})",
                '',
                f"- **KUHUSU: KESI NAMBARI {target['id']} — {target['title'].upper()}**",
                f"- Chini ya **Kifungu cha 53(1) cha Sheria ya Mawakili (Sura ya 16, Sheria za Kenya)**, Tume imepokea malalamiko ya **{target['category']}** yanayohusu **{format_kes(target.get('claimedAmountKes', 0))}**.",
                '- Unatakiwa ndani ya **siku ishirini na moja (21)** kuwasilisha:',
                '  1. Majibu yako ya maandishi kuhusu madai yaliyotolewa;',
                '  2. Taarifa za akaunti ya mteja na risiti zilizothibitishwa; na',
                f"  3. Utayari wako kwa **{'Usuluhishi wa Mapema (ADR)' if target.get('adrEligible') else 'Uchunguzi Rasmi wa Akaunti'}**.",
            ])
        else:
            answer = '\n'.join([
                f"### Statutory 21-Day Show-Cause & ADR Notice Draft — **{target['id']}**",
                f"**To:** {target['advocateName']} ({target['advocateLskNumber']}), *{target['lawFirmName']}*",
                f"**Complainant:** {target['complainantName']} (ID: {target['complainantIdNumber']})",
                '',
                f"- **RE: COMPLAINT REF {target['id']} — {target['title'].upper()}**",
                f"- Pursuant to **{STATUTORY_MANDATE}**, the Advocates Complaints Commission has received a formal complaint alleging **{target['category']}** involving **{format_kes(target.get('claimedAmountKes', 0))}**.",
                '- You are required within **twenty-one (21) days** of service to:',
                '  1. File your written response to the allegations;',
                '  2. Produce certified client-account bank statements and disbursement vouchers; and',
                f"  3. Indicate readiness for **{'Fast-Track Early ADR Mediation' if target.get('adrEligible') else 'Forensic Account Inspection'}**.",
            ])
        return {
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': dyn_suggestions,
        }

    # 3. Specific Case Progress / Status Check
    if matched_case and any(k in q_lower for k in ('progress', 'status', 'stage', 'check', 'where', 'update', 'hali', 'maendeleo', 'hatua', 'angalia')) and not any(k in q_lower for k in ('brief', 'muhtasari')):
        c = matched_case
        stage_idx = int(c.get('stageIndex', 0))
        pct = int(round(((stage_idx + 1) / 5) * 100))
        next_stage = CASE_STAGES[stage_idx + 1] if stage_idx + 1 < len(CASE_STAGES) else None

        tools_used.append({
            'toolName': 'check_complaint_progress',
            'args': {'case_id': c['id']},
            'resultSummary': f"Stage {stage_idx + 1}/5 ({c['status']}) • {pct}% Complete • Recovered: {format_kes(c.get('recoveredAmountKes', 0))}",
        })

        timeline = c.get('timeline') or []
        latest = timeline[-1] if timeline else {'title': c['status'], 'description': 'File registered.'}

        if is_sw:
            answer = '\n'.join([
                f"### Ripoti ya Maendeleo ya Kesi: **{c['id']}**",
                f"**Kichwa:** {c['title']}",
                '',
                f"- **Hatua ya Sasa ({stage_idx + 1} kati ya 5):** **{c['status']}** ({pct}% Imekamilika)",
                f"- **Kipaumbele na Aina:** **{c['urgency']}** — {c['category']}",
                f"- **Wakili Anayelalamikiwa:** {c['advocateName']} ({c['advocateLskNumber']}) — *{c['lawFirmName']}*",
                f"- **Wakili wa Serikali (ACC):** {c['assignedCounsel']}",
                f"- **Hali ya Fedha:** Zinazodaiwa **{format_kes(c.get('claimedAmountKes', 0))}** | Zilizorejeshwa **{format_kes(c.get('recoveredAmountKes', 0))}**",
                f"- **Hali ya Usuluhishi (ADR):** **{c['adrStatus']}**",
                f"- **Hatua ya Hivi Karibuni:** **{latest.get('title')}** — {latest.get('description')}",
            ])
        else:
            answer = '\n'.join([
                f"### Case Progress Report: **{c['id']}**",
                f"**Title:** {c['title']}",
                '',
                f"- **Current Stage ({stage_idx + 1} of 5):** **{c['status']}** ({pct}% Complete)",
                f"- **Urgency & Classification:** **{c['urgency']} Priority** — {c['category']}",
                f"- **Respondent Advocate:** {c['advocateName']} ({c['advocateLskNumber']}) — *{c['lawFirmName']}*",
                f"- **Assigned ACC Counsel:** {c['assignedCounsel']}",
                f"- **Financial Status:** Claimed **{format_kes(c.get('claimedAmountKes', 0))}** | Recovered **{format_kes(c.get('recoveredAmountKes', 0))}**",
                f"- **ADR Routing Status:** **{c['adrStatus']}**",
                f"- **Latest Milestone:** **{latest.get('title')}** — {latest.get('description')}",
                (
                    f"- **Next Pipeline Step:** *{next_stage['shortLabel']} — {next_stage['description']}*"
                    if next_stage
                    else '- **Final Determination:** *Case concluded and restitution verified.*'
                ),
            ])
        return {
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': dyn_suggestions,
        }

    # 4. State Counsel Brief / Case Summary
    if any(k in q_lower for k in ('brief', 'summarize', 'summary', 'muhtasari')) and (matched_case or any(k in q_lower for k in ('case', 'counsel', 'kesi'))):
        target = matched_case or (complaints[0] if complaints else None)
        if not target:
            return {
                'toolsUsed': [],
                'answer': (
                    'Kwa sasa hakuna malalamiko (**kesi 0**) katika sajili ya kuandalia muhtasari.'
                    if is_sw
                    else 'There are currently **0 complaints** in the live database to generate a case brief for.'
                ),
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': dyn_suggestions,
            }
        evs = target.get('evidence') or []
        tools_used.append({
            'toolName': 'generate_counsel_case_brief',
            'args': {'case_id': target['id'], 'include_ocr_exhibits': True},
            'resultSummary': f"Generated legal brief for {target['id']} ({len(evs)} exhibits)",
        })
        heading = (
            f"### Muhtasari wa Kisheria wa Kesi: **{target['id']}**"
            if is_sw
            else f"### Juri AI Structured State Counsel Brief: **{target['id']}**"
        )
        parties = (
            f"**Mlalamikaji:** {target['complainantName']} dhidi ya **Wakili:** {target['advocateName']} ({target['advocateLskNumber']})"
            if is_sw
            else f"**Complainant:** {target['complainantName']} vs. **Respondent:** {target['advocateName']} ({target['advocateLskNumber']})"
        )
        exhibits_hdr = f"### Nyaraka za Ushahidi ({len(evs)})" if is_sw else f"### Indexed Supporting Exhibits ({len(evs)})"
        lines = [heading, parties, '', target.get('aiSummaryBrief', ''), '', exhibits_hdr]
        if evs:
            for idx, ev in enumerate(evs, 1):
                lines.append(f"- **{idx}. {ev.get('name')}** ({ev.get('documentCategory')}) — *{ev.get('ocrExtractedSummary', 'Attached')}*")
        else:
            lines.append('- Hakuna nyaraka za ushahidi zilizopakiwa bado.' if is_sw else '- No digital exhibits uploaded yet.')

        return {
            'toolsUsed': tools_used,
            'answer': '\n'.join(lines),
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': dyn_suggestions,
        }

    # 5. Advocate LSK Verification & Repeat Offender Scan
    matched_adv = None
    for a in advocates:
        if a.get('lskNumber') and a['lskNumber'].lower() in q_lower:
            matched_adv = a
            break
        parts = [p for p in a.get('name', '').lower().replace('adv.', '').split() if len(p) > 3]
        if any(p in q_lower for p in parts):
            matched_adv = a
            break

    if matched_adv or any(k in q_lower for k in ('advocate', 'lsk', 'practising', 'repeat offender', 'registry', 'wakili', 'mawakili', 'sajili', 'hakiki')):
        if matched_adv:
            tools_used.append({
                'toolName': 'verify_advocate_lsk_status',
                'args': {'advocate_name': matched_adv['name'], 'lsk_number': matched_adv['lskNumber']},
                'resultSummary': f"Status: {matched_adv['practisingStatus']} • Active Files: {matched_adv.get('activeComplaintsCount', 0)}",
            })
            if is_sw:
                answer = '\n'.join([
                    f"### Uhakiki wa Sajili ya Mawakili (LSK & ACC): **{matched_adv['name']}**",
                    '',
                    f"- **Nambari ya LSK:** **{matched_adv['lskNumber']}** (Alisajiliwa {matched_adv.get('admissionYear', 'N/A')})",
                    f"- **Kampuni ya Sheria:** {matched_adv.get('lawFirm', 'N/A')} ({matched_adv.get('county', 'N/A')})",
                    f"- **Hali ya Leseni:** **{matched_adv['practisingStatus']}**",
                    f"- **Rekodi ya ACC:** **Kesi {matched_adv.get('activeComplaintsCount', 0)} zinazoendelea** / {matched_adv.get('resolvedComplaintsCount', 0)} zilizokamilika",
                    f"- **Tathmini ya Hatari:** **{matched_adv.get('riskLevel', 'Low')}**",
                ])
            else:
                answer = '\n'.join([
                    f"### LSK & ACC Registry Verification: **{matched_adv['name']}**",
                    '',
                    f"- **LSK Number:** **{matched_adv['lskNumber']}** (Admitted {matched_adv.get('admissionYear', 'N/A')})",
                    f"- **Law Firm:** {matched_adv.get('lawFirm', 'N/A')} ({matched_adv.get('county', 'N/A')})",
                    f"- **Practising Status:** **{matched_adv['practisingStatus']}**",
                    f"- **ACC Record:** **{matched_adv.get('activeComplaintsCount', 0)} active** / {matched_adv.get('resolvedComplaintsCount', 0)} resolved",
                    f"- **Risk Assessment:** **{matched_adv.get('riskLevel', 'Low')}**",
                ])
            return {
                'toolsUsed': tools_used,
                'answer': answer,
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': dyn_suggestions,
            }

        tools_used.append({
            'toolName': 'verify_advocate_lsk_status',
            'args': {'filter': 'all_registry_advocates'},
            'resultSummary': f"Scanned {len(advocates)} LSK advocate(s) in live registry",
        })
        if not advocates:
            return {
                'toolsUsed': tools_used,
                'answer': (
                    'Kwa sasa kuna **mawakili 0** waliosajiliwa katika sajili ya mfumo. Maafisa wa Tume wanaweza kuongeza mawakili kupitia sehemu ya **LSK Advocate Registry**.'
                    if is_sw
                    else 'There are currently **0 advocates** registered in the live ACC/LSK database. Commission staff can enroll advocates via the **LSK Advocate Registry** tab.'
                ),
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': dyn_suggestions,
            }
        hdr = (
            f'### Sajili ya Mawakili ya LSK & ACC (Rekodi {len(advocates)})'
            if is_sw
            else f'### Live LSK & ACC Advocate Registry ({len(advocates)} Records)'
        )
        return {
            'toolsUsed': tools_used,
            'answer': '\n'.join([
                hdr,
                '',
                *[
                    f"- **{a['name']} ({a['lskNumber']})** — *{a.get('lawFirm', '')}*: **{a['practisingStatus']}** | Active Files: **{a.get('activeComplaintsCount', 0)}** {'**[REPEAT OFFENDER]**' if a.get('repeatOffenderFlag') else ''}"
                    for a in advocates
                ],
            ]),
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': dyn_suggestions,
        }

    # 6. Explicit Docket / Complaints List Request
    if any(k in q_lower for k in ('list', 'docket', 'my complaint', 'submitted complaint', 'all case', 'cases', 'backlog', 'orodha', 'malalamiko yangu', 'kesi zangu', 'kesi zote', 'onyesha malalamiko')):
        total_claimed = sum(float(c.get('claimedAmountKes', 0)) for c in complaints)
        total_recovered = sum(float(c.get('recoveredAmountKes', 0)) for c in complaints)
        critical_count = sum(1 for c in complaints if c.get('urgency') == 'Critical' and int(c.get('stageIndex', 0)) < 4)

        tools_used.append({
            'toolName': 'query_acc_docket_summary',
            'args': {'portal': portal, 'total_files': len(complaints)},
            'resultSummary': f"{len(complaints)} Cases • {critical_count} Critical Active • Recovered: {format_kes(total_recovered)}",
        })

        if not complaints:
            if is_sw:
                empty_msg = (
                    'Kwa sasa hakuna malalamiko yoyote (**kesi 0**) yaliyosajiliwa katika mfumo.\n\n'
                    + (
                        'Malalamiko mapya yanayowasilishwa na wananchi yataonekana hapa moja kwa moja.'
                        if portal == 'commission'
                        else 'Unaweza kuwasilisha malalamiko mapya wakati wowote kupitia sehemu ya **Submit Complaint**.'
                    )
                )
            else:
                empty_msg = (
                    'There are currently **0 complaints** recorded in the live database.\n\n'
                    + (
                        'New citizen filings from the Dejury Citizen Portal will appear here automatically in real time.'
                        if portal == 'commission'
                        else 'You can file a new complaint anytime using the **Submit Complaint** tab in the navigation bar.'
                    )
                )
            return {
                'toolsUsed': tools_used,
                'answer': empty_msg,
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': dyn_suggestions,
            }

        if is_sw:
            heading = (
                f"### Orodha ya Kesi za Tume (Kesi {len(complaints)})"
                if portal == 'commission'
                else f"### Malalamiko Yako Yaliyowasilishwa (Kesi {len(complaints)})"
            )
            answer = '\n'.join([
                heading,
                '',
                *[
                    f"- **{c['id']} ({c['status']} — Hatua {int(c.get('stageIndex', 0)) + 1}/5):** *{c['title']}* dhidi ya **{c['advocateName']}** | Madai: **{format_kes(c.get('claimedAmountKes', 0))}** | Zilizorejeshwa: **{format_kes(c.get('recoveredAmountKes', 0))}**"
                    for c in complaints[:10]
                ],
                '',
                f"- **Jumla ya Madai:** **{format_kes(total_claimed)}** | **Zilizorejeshwa:** **{format_kes(total_recovered)}**",
            ])
        else:
            heading = (
                f"### Live Commission Docket ({len(complaints)} File(s))"
                if portal == 'commission'
                else f"### Your Submitted Complaints ({len(complaints)} File(s))"
            )
            answer = '\n'.join([
                heading,
                '',
                *[
                    f"- **{c['id']} ({c['status']} — Stage {int(c.get('stageIndex', 0)) + 1}/5):** *{c['title']}* against **{c['advocateName']}** | Claimed: **{format_kes(c.get('claimedAmountKes', 0))}** | Recovered: **{format_kes(c.get('recoveredAmountKes', 0))}**"
                    for c in complaints[:10]
                ],
                '',
                f"- **Total Claimed Value:** **{format_kes(total_claimed)}** | **Restituted:** **{format_kes(total_recovered)}**",
                f"- **Statutory Mandate:** {STATUTORY_MANDATE}",
            ])
        return {
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': dyn_suggestions,
        }

    # 7. General Legal / Open-Ended Question — use live Gemini with automatic multi-model switching
    gemini_reply, used_model, failed_models = _call_gemini_grounded(
        q, portal, complaints, advocates, requested_model=requested_model, is_sw=is_sw
    )
    if gemini_reply:
        return {
            'toolsUsed': [{
                'toolName': 'juri_live_legal_assistant',
                'args': {'live_cases': len(complaints), 'live_advocates': len(advocates), 'model': used_model},
                'resultSummary': f'Grounded response via {used_model}',
            }],
            'answer': gemini_reply,
            'model': used_model,
            'active_model': get_active_model(),
            'switched_from': failed_models,
            'available_models': list_available_models(),
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': dyn_suggestions,
        }

    # Clean bilingual fallback if offline / remote models unreachable
    if any(k in q_lower for k in ('file', 'submit', 'how', 'document', 'evidence', 'help', 'kuwasilisha', 'wasilisha', 'fomu', 'ushahidi', 'nyaraka', 'msaada', 'ninawezaje')):
        if is_sw:
            guide = '\n'.join([
                '### Jinsi ya Kuwasilisha Malalamiko kwa Tume ya Malalamiko ya Mawakili (ACC)',
                '',
                '- **Hatua ya 1:** Fungua sehemu ya **Submit Complaint** na ujaze Fomu Rasmi ya ACC (Maelezo yako, maelezo ya wakili, kazi uliyompa, na suluhu unayotaka).',
                '- **Hatua ya 2:** Ambatanisha nyaraka za ushahidi kama **Hati ya Kiapo (Affidavit)**, **Mkataba wa Ada**, **Risiti za Benki / M-Pesa**, au **Barua za Madai**.',
                '- **Hatua ya 3:** Baada ya kuwasilisha, kesi yako itahifadhiwa moja kwa moja kwenye sajili ya ACC na kupewa nambari rasmi (`ACC-YYYY-XXXX`) kwa ufuatiliaji chini ya **Kifungu cha 53(1) cha Sheria ya Mawakili (Sura ya 16)**.',
            ])
        else:
            guide = '\n'.join([
                '### Filing a Complaint with the Advocates Complaints Commission (ACC)',
                '',
                '- **Step 1:** Open the **Submit Complaint** tab and complete the Official ACC Help Form (Complainant details, Respondent Advocate details, Matter particulars, and Remedies sought).',
                '- **Step 2:** Attach supporting evidence such as your **Sworn Affidavit**, **Fee Agreement**, **Bank / M-Pesa Receipts**, or **Demand Letters**.',
                '- **Step 3:** Once submitted, your complaint is saved directly to the ACC Registry, assigned a live reference number (`ACC-YYYY-XXXX`), and synced to State Counsel for assessment under **Section 53(1) of the Advocates Act (Cap 16)**.',
            ])
        return {
            'toolsUsed': [],
            'answer': guide,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': dyn_suggestions,
        }

    return {
        'toolsUsed': [],
        'answer': (
            f"Nimeunganishwa na sajili ya ACC (**kesi {len(complaints)}** na **mawakili {len(advocates)}**). "
            "Unaweza kuniuliza kuangalia maendeleo ya kesi (`ACC-YYYY-XXXX`), kuonyesha malalamiko yako, kuhakiki wakili, au kukuongoza kuwasilisha malalamiko chini ya **Kifungu cha 53(1) cha Sheria ya Mawakili (Sura ya 16)**."
            if is_sw
            else f"I am connected to the live ACC database (**{len(complaints)} complaint(s)** and **{len(advocates)} advocate(s)** on record). "
            "You can ask me to check a specific complaint reference (`ACC-YYYY-XXXX`), list submitted complaints, verify an advocate in the registry, or guide you through filing under **Section 53(1) of the Advocates Act (Cap 16)**."
        ),
        'language': 'Kiswahili' if is_sw else 'English',
        'suggestions': dyn_suggestions,
    }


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

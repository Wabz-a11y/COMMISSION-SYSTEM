import json
import os
import re
from typing import Any, Dict, List, Optional
import httpx
from .seed_data import CASE_STAGES, STATUTORY_MANDATE


def format_kes(amount: float) -> str:
    return f'KES {int(round(float(amount or 0))):,}'


def _dynamic_suggestions(
    portal: str,
    complaints: List[Dict[str, Any]],
    advocates: List[Dict[str, Any]],
) -> List[str]:
    suggestions: List[str] = []
    if complaints:
        top_case = complaints[0]
        cid = top_case.get('id', '')
        if cid:
            if portal == 'commission':
                suggestions.append(f'Draft Show Cause notice for {cid}')
                suggestions.append(f'Generate State Counsel brief for {cid}')
            else:
                suggestions.append(f'Check progress of {cid}')
                suggestions.append(f'Summarize case {cid}')
    if advocates:
        top_adv = advocates[0]
        if top_adv.get('name'):
            suggestions.append(f"Verify {top_adv['name']} LSK status")

    if not suggestions:
        if portal == 'commission':
            return [
                'Summarize Commission docket status',
                'Check LSK advocate registry',
                'How does Section 53(1) ADR routing work?',
            ]
        return [
            'How do I file a complaint against an advocate?',
            'What documents do I need to submit?',
            'Check my submitted complaints',
        ]
    return suggestions[:3]


def _call_gemini_grounded(
    query: str,
    portal: str,
    complaints: List[Dict[str, Any]],
    advocates: List[Dict[str, Any]],
) -> Optional[str]:
    api_key = os.getenv('GEMINI_API_KEY', '').strip()
    if not api_key:
        return None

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
        'You are Juri, the official AI State Counsel Copilot for the Advocates Complaints Commission (ACC) of Kenya.'
        if portal == 'commission'
        else 'You are Juri, the official AI Legal Registry Assistant for the Advocates Complaints Commission (ACC) of Kenya (Dejury Portal).'
    )

    system_prompt = (
        f'{role_desc}\n'
        f'Statutory framework: {STATUTORY_MANDATE}.\n'
        'STRICT RULES:\n'
        '1. Use ONLY the live database records provided below. NEVER invent or fabricate case IDs, advocate names, or KES figures.\n'
        '2. If the database currently has 0 complaints or 0 advocates, state that honestly and guide the user on what to do next.\n'
        '3. Keep replies concise, helpful, and formatted in clean Markdown.\n\n'
        f'LIVE_COMPLAINTS ({len(complaints)} total): {json.dumps(live_cases_summary)}\n'
        f'LIVE_ADVOCATES ({len(advocates)} total): {json.dumps(live_advocates_summary)}\n'
    )

    try:
        url = (
            'https://generativelanguage.googleapis.com/v1beta/models/'
            f'gemini-2.0-flash:generateContent?key={api_key}'
        )
        resp = httpx.post(
            url,
            json={
                'system_instruction': {'parts': [{'text': system_prompt}]},
                'contents': [{'role': 'user', 'parts': [{'text': query}]}],
                'generationConfig': {'temperature': 0.3, 'maxOutputTokens': 700},
            },
            timeout=12.0,
        )
        if resp.status_code == 200:
            data = resp.json()
            candidates = data.get('candidates') or []
            if candidates:
                parts = candidates[0].get('content', {}).get('parts', [])
                text = ''.join(p.get('text', '') for p in parts).strip()
                if text:
                    return text
    except Exception as exc:
        print(f'[ACC-Backend] Gemini live chat fallback ({exc})')
    return None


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
) -> Dict[str, Any]:
    q = (query or '').strip()
    q_lower = q.lower()
    tools_used: List[Dict[str, Any]] = []
    dyn_suggestions = _dynamic_suggestions(portal, complaints, advocates)

    # 1. Conversational Greetings — respond naturally instead of dumping a full docket table
    clean_greeting = re.sub(r'[^a-z\s]', '', q_lower).strip()
    greeting_phrases = {
        'hi', 'hello', 'hey', 'hii', 'helo', 'jambo', 'habari', 'sasa', 'niaje',
        'good morning', 'good afternoon', 'good evening', 'greetings',
    }
    if clean_greeting in greeting_phrases or (len(clean_greeting.split()) <= 2 and any(clean_greeting.startswith(g) for g in ('hi ', 'hello ', 'hey '))):
        if portal == 'commission':
            intro = (
                f"Hello! I am **Juri**, your ACC State Counsel Copilot. "
                f"There are currently **{len(complaints)} complaint(s)** in the live docket and **{len(advocates)} advocate(s)** in the registry.\n\n"
                "How can I assist you? I can summarize active cases, draft 21-day Section 53(1) Show Cause notices, or check advocate records."
            )
        else:
            case_note = (
                f"You currently have **{len(complaints)} submitted complaint(s)** on record."
                if complaints
                else "You do not have any submitted complaints on record yet."
            )
            intro = (
                f"Hello! I am **Juri**, your Advocates Complaints Commission (ACC) assistant. {case_note}\n\n"
                "Ask me how to file a complaint, what supporting evidence to attach, how to check an advocate's standing, or check the live status of your cases."
            )
        return {
            'toolsUsed': [],
            'answer': intro,
            'suggestions': dyn_suggestions,
        }

    # Match real case by explicit ACC-YYYY-XXXX ID
    case_match = re.search(r'ACC-\d{4}-\d{3,6}', q, flags=re.IGNORECASE)
    matched_case = None
    if case_match:
        cid = case_match.group(0).lower()
        matched_case = next((c for c in complaints if c.get('id', '').lower() == cid), None)
        if not matched_case:
            return {
                'toolsUsed': [{
                    'toolName': 'check_complaint_progress',
                    'args': {'case_id': case_match.group(0).upper()},
                    'resultSummary': 'Case ID not found in live MongoDB docket',
                }],
                'answer': f"I could not find a complaint with reference **`{case_match.group(0).upper()}`** in the live database. Currently there are **{len(complaints)}** complaint(s) on record.",
                'suggestions': dyn_suggestions,
            }

    # 2. Commission-specific tool: Draft 21-Day Show Cause / ADR Notice
    if portal == 'commission' and any(k in q_lower for k in ('show cause', 'notice', 'summons', 'draft letter')):
        target = matched_case or (complaints[0] if complaints else None)
        if not target:
            return {
                'toolsUsed': [],
                'answer': 'There are currently **0 complaints** in the live docket, so there is no case file to draft a Show Cause notice for yet. Once a citizen submits a complaint, I can draft the statutory notice directly from the live record.',
                'suggestions': dyn_suggestions,
            }
        tools_used.append({
            'toolName': 'draft_statutory_show_cause_notice',
            'args': {'case_id': target['id'], 'statute': STATUTORY_MANDATE},
            'resultSummary': f"Drafted 21-Day Notice for {target['advocateName']}",
        })
        return {
            'toolsUsed': tools_used,
            'answer': '\n'.join([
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
            ]),
            'suggestions': dyn_suggestions,
        }

    # 3. Specific Case Progress / Status Check
    if matched_case and any(k in q_lower for k in ('progress', 'status', 'stage', 'check', 'where', 'update')) and 'brief' not in q_lower:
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

        return {
            'toolsUsed': tools_used,
            'answer': '\n'.join([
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
            ]),
            'suggestions': dyn_suggestions,
        }

    # 4. State Counsel Brief / Case Summary
    if any(k in q_lower for k in ('brief', 'summarize', 'summary')) and (matched_case or 'case' in q_lower or 'counsel' in q_lower):
        target = matched_case or (complaints[0] if complaints else None)
        if not target:
            return {
                'toolsUsed': [],
                'answer': 'There are currently **0 complaints** in the live database to generate a case brief for.',
                'suggestions': dyn_suggestions,
            }
        evs = target.get('evidence') or []
        tools_used.append({
            'toolName': 'generate_counsel_case_brief',
            'args': {'case_id': target['id'], 'include_ocr_exhibits': True},
            'resultSummary': f"Generated legal brief for {target['id']} ({len(evs)} exhibits)",
        })
        lines = [
            f"### Juri AI Structured State Counsel Brief: **{target['id']}**",
            f"**Complainant:** {target['complainantName']} vs. **Respondent:** {target['advocateName']} ({target['advocateLskNumber']})",
            '',
            target.get('aiSummaryBrief', ''),
            '',
            f"### Indexed Supporting Exhibits ({len(evs)})",
        ]
        if evs:
            for idx, ev in enumerate(evs, 1):
                lines.append(f"- **{idx}. {ev.get('name')}** ({ev.get('documentCategory')}) — *{ev.get('ocrExtractedSummary', 'Attached')}*")
        else:
            lines.append('- No digital exhibits uploaded yet.')

        return {
            'toolsUsed': tools_used,
            'answer': '\n'.join(lines),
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

    if matched_adv or any(k in q_lower for k in ('advocate', 'lsk', 'practising', 'repeat offender', 'registry')):
        if matched_adv:
            tools_used.append({
                'toolName': 'verify_advocate_lsk_status',
                'args': {'advocate_name': matched_adv['name'], 'lsk_number': matched_adv['lskNumber']},
                'resultSummary': f"Status: {matched_adv['practisingStatus']} • Active Files: {matched_adv.get('activeComplaintsCount', 0)}",
            })
            return {
                'toolsUsed': tools_used,
                'answer': '\n'.join([
                    f"### LSK & ACC Registry Verification: **{matched_adv['name']}**",
                    '',
                    f"- **LSK Number:** **{matched_adv['lskNumber']}** (Admitted {matched_adv.get('admissionYear', 'N/A')})",
                    f"- **Law Firm:** {matched_adv.get('lawFirm', 'N/A')} ({matched_adv.get('county', 'N/A')})",
                    f"- **Practising Status:** **{matched_adv['practisingStatus']}**",
                    f"- **ACC Record:** **{matched_adv.get('activeComplaintsCount', 0)} active** / {matched_adv.get('resolvedComplaintsCount', 0)} resolved",
                    f"- **Risk Assessment:** **{matched_adv.get('riskLevel', 'Low')}**",
                ]),
                'suggestions': dyn_suggestions,
            }

        tools_used.append({
            'toolName': 'verify_advocate_lsk_status',
            'args': {'filter': 'all_registry_advocates'},
            'resultSummary': f"Scanned {len(advocates)} LSK advocate(s) in live MongoDB registry",
        })
        if not advocates:
            return {
                'toolsUsed': tools_used,
                'answer': 'There are currently **0 advocates** registered in the live ACC/LSK database. Commission staff can enroll advocates via the **LSK Advocate Registry** tab.',
                'suggestions': dyn_suggestions,
            }
        return {
            'toolsUsed': tools_used,
            'answer': '\n'.join([
                f'### Live LSK & ACC Advocate Registry ({len(advocates)} Records)',
                '',
                *[
                    f"- **{a['name']} ({a['lskNumber']})** — *{a.get('lawFirm', '')}*: **{a['practisingStatus']}** | Active Files: **{a.get('activeComplaintsCount', 0)}** {'**[REPEAT OFFENDER]**' if a.get('repeatOffenderFlag') else ''}"
                    for a in advocates
                ],
            ]),
            'suggestions': dyn_suggestions,
        }

    # 6. Explicit Docket / Complaints List Request
    if any(k in q_lower for k in ('list', 'docket', 'my complaint', 'submitted complaint', 'all case', 'cases', 'backlog')):
        total_claimed = sum(float(c.get('claimedAmountKes', 0)) for c in complaints)
        total_recovered = sum(float(c.get('recoveredAmountKes', 0)) for c in complaints)
        critical_count = sum(1 for c in complaints if c.get('urgency') == 'Critical' and int(c.get('stageIndex', 0)) < 4)

        tools_used.append({
            'toolName': 'query_acc_docket_summary',
            'args': {'portal': portal, 'total_files': len(complaints)},
            'resultSummary': f"{len(complaints)} Cases • {critical_count} Critical Active • Recovered: {format_kes(total_recovered)}",
        })

        if not complaints:
            return {
                'toolsUsed': tools_used,
                'answer': (
                    'There are currently **0 complaints** recorded in the live database.\n\n'
                    + (
                        'New citizen filings from the Dejury Citizen Portal will appear here automatically in real time.'
                        if portal == 'commission'
                        else 'You can file a new complaint anytime using the **Submit Complaint** tab in the navigation bar.'
                    )
                ),
                'suggestions': dyn_suggestions,
            }

        heading = (
            f"### Live Commission Docket ({len(complaints)} File(s))"
            if portal == 'commission'
            else f"### Your Submitted Complaints ({len(complaints)} File(s))"
        )
        return {
            'toolsUsed': tools_used,
            'answer': '\n'.join([
                heading,
                '',
                *[
                    f"- **{c['id']} ({c['status']} — Stage {int(c.get('stageIndex', 0)) + 1}/5):** *{c['title']}* against **{c['advocateName']}** | Claimed: **{format_kes(c.get('claimedAmountKes', 0))}** | Recovered: **{format_kes(c.get('recoveredAmountKes', 0))}**"
                    for c in complaints[:10]
                ],
                '',
                f"- **Total Claimed Value:** **{format_kes(total_claimed)}** | **Restituted:** **{format_kes(total_recovered)}**",
                f"- **Statutory Mandate:** {STATUTORY_MANDATE}",
            ]),
            'suggestions': dyn_suggestions,
        }

    # 7. General Legal / Open-Ended Question — use live Gemini grounded in MongoDB if available
    gemini_reply = _call_gemini_grounded(q, portal, complaints, advocates)
    if gemini_reply:
        return {
            'toolsUsed': [{
                'toolName': 'juri_live_legal_assistant',
                'args': {'live_cases': len(complaints), 'live_advocates': len(advocates)},
                'resultSummary': 'Grounded response generated from live MongoDB records',
            }],
            'answer': gemini_reply,
            'suggestions': dyn_suggestions,
        }

    # Clean real-data fallback if offline / no Gemini key
    if any(k in q_lower for k in ('file', 'submit', 'how', 'document', 'evidence', 'help')):
        return {
            'toolsUsed': [],
            'answer': '\n'.join([
                '### Filing a Complaint with the Advocates Complaints Commission (ACC)',
                '',
                '- **Step 1:** Open the **Submit Complaint** tab and complete the Official ACC Help Form (Complainant details, Respondent Advocate details, Matter particulars, and Remedies sought).',
                '- **Step 2:** Attach supporting evidence such as your **Sworn Affidavit**, **Fee Agreement**, **Bank / M-Pesa Receipts**, or **Demand Letters**.',
                '- **Step 3:** Once submitted, your complaint is saved directly to the ACC Registry, assigned a live reference number (`ACC-YYYY-XXXX`), and synced to State Counsel for assessment under **Section 53(1) of the Advocates Act (Cap 16)**.',
            ]),
            'suggestions': dyn_suggestions,
        }

    return {
        'toolsUsed': [],
        'answer': (
            f"I am connected to the live ACC database (**{len(complaints)} complaint(s)** and **{len(advocates)} advocate(s)** on record). "
            "You can ask me to check a specific complaint reference (`ACC-YYYY-XXXX`), list submitted complaints, verify an advocate in the registry, or guide you through filing under **Section 53(1) of the Advocates Act (Cap 16)**."
        ),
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

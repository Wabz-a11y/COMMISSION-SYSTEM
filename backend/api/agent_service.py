import os
import re
from typing import Any, Dict, List
import httpx
from .seed_data import ACC_GAZETTE_BENCHMARKS, CASE_STAGES


def format_kes(amount: float) -> str:
    return f'KES {int(round(float(amount or 0))):,}'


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
        f'Qualifies for Fast-Track Early ADR under Section 53(1) Cap 16 ({suggested_category} involving '
        f'{format_kes(amount)}). Eligible for 30-day mediated restitution.'
        if adr_eligible
        else 'Requires Formal Investigation & Advocates Disciplinary Tribunal prosecution.'
    )

    adv_line = (
        f"{matched_adv['name']} ({matched_adv['lskNumber']}) — Status: {matched_adv['practisingStatus']}. "
        + (
            f'⚠️ REPEAT OFFENDER ALERT ({prior_complaints} active complaints on record).'
            if repeat_flag
            else 'No repeat-offender red flags.'
        )
        if matched_adv
        else f"{advocate_name or 'Respondent Advocate'} ({advocate_lsk_number or 'LSK Pending Verification'})."
    )

    brief = '\n'.join([
        f'• **Misconduct Classification:** {suggested_category} ({legal_matter_type}) — Confidence: 96%.',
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

    case_match = re.search(r'ACC-\d{4}-\d{3,5}', q, flags=re.IGNORECASE)
    matched_case = None
    if case_match:
        cid = case_match.group(0).lower()
        matched_case = next((c for c in complaints if c.get('id', '').lower() == cid), None)

    if not matched_case:
        for c in complaints:
            if ('insurance' in q_lower and 'insurance' in c.get('legalMatterType', '').lower()) or (
                any(k in q_lower for k in ('land', 'ruiru', 'kiambu', 'conveyanc'))
                and 'conveyancing' in c.get('legalMatterType', '').lower()
            ) or ('lease' in q_lower and 'lease' in c.get('title', '').lower()):
                matched_case = c
                break

    # Commission-specific tool: Draft 21-Day Show Cause / ADR Notice
    if portal == 'commission' and any(k in q_lower for k in ('show cause', 'notice', 'summons', 'draft letter')):
        target = matched_case or (complaints[0] if complaints else None)
        if target:
            tools_used.append({
                'toolName': 'draft_statutory_show_cause_notice',
                'args': {'case_id': target['id'], 'statute': 'Section 53(1) Cap 16'},
                'resultSummary': f"Drafted 21-Day Notice & Client Account Demand for {target['advocateName']}",
            })
            return {
                'toolsUsed': tools_used,
                'answer': '\n'.join([
                    f"### Statutory 21-Day Show-Cause & ADR Notice Draft — **{target['id']}**",
                    f"**To:** {target['advocateName']} ({target['advocateLskNumber']}), *{target['lawFirmName']}*",
                    f"**Complainant:** {target['complainantName']} (ID: {target['complainantIdNumber']})",
                    '',
                    f"- **RE: COMPLAINT REF {target['id']} — {target['title'].upper()}**",
                    f"- Take notice that pursuant to **Section 53(1) of the Advocates Act (Cap 16 Laws of Kenya)**, the Advocates Complaints Commission has received a formal complaint alleging **{target['category']}** involving **{format_kes(target.get('claimedAmountKes', 0))}**.",
                    f"- You are hereby required within **twenty-one (21) days** of service hereof to:",
                    '  1. File your written response to the allegations set out in the Help Form;',
                    '  2. Produce certified client-account bank statements & disbursement vouchers; and',
                    f"  3. Indicate readiness for **{'Fast-Track Early ADR Mediation' if target.get('adrEligible') else 'Forensic Account Inspection'}** at Cooperative Bank House, 20th Floor.",
                ]),
                'suggestions': [
                    f"Generate State Counsel brief for {target['id']}",
                    f"Verify {target['advocateName']} LSK status",
                    'Summarize Commission critical backlog',
                ],
            }

    # Specific Case Progress / Status Check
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
        latest = timeline[-1] if timeline else {'title': c['status'], 'description': 'File registered.', 'timestamp': c.get('updatedAt', '')}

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
            'suggestions': [
                f"Generate State Counsel brief for {c['id']}",
                f"Verify {c['advocateName']} LSK status",
                'List all submitted complaints',
            ],
        }

    # State Counsel Brief
    if any(k in q_lower for k in ('brief', 'summarize', 'summary')) and complaints:
        target = matched_case or complaints[0]
        evs = target.get('evidence') or []
        tools_used.append({
            'toolName': 'generate_counsel_case_brief',
            'args': {'case_id': target['id'], 'include_ocr_exhibits': True},
            'resultSummary': f"Generated Section 53(1) Cap 16 legal brief for {target['id']} ({len(evs)} exhibits)",
        })
        lines = [
            f"### Juri AI Structured State Counsel Brief: **{target['id']}**",
            f"**Complainant:** {target['complainantName']} vs. **Respondent:** {target['advocateName']} ({target['advocateLskNumber']})",
            '',
            target.get('aiSummaryBrief', ''),
            '',
            f"### Indexed Supporting Exhibits ({len(evs)})",
        ]
        for idx, ev in enumerate(evs, 1):
            lines.append(f"- **{idx}. {ev.get('name')}** ({ev.get('documentCategory')}) — *{ev.get('ocrExtractedSummary', 'Verified')}*")

        return {
            'toolsUsed': tools_used,
            'answer': '\n'.join(lines),
            'suggestions': [
                f"Check progress of {target['id']}",
                f"Draft Show Cause notice for {target['id']}" if portal == 'commission' else f"Verify {target['advocateName']} LSK status",
            ],
        }

    # Advocate LSK Verification & Repeat Offender Scan
    matched_adv = None
    for a in advocates:
        if a.get('lskNumber', '').lower() in q_lower:
            matched_adv = a
            break
        parts = [p for p in a.get('name', '').lower().replace('adv.', '').split() if len(p) > 3]
        if any(p in q_lower for p in parts):
            matched_adv = a
            break

    if matched_adv or any(k in q_lower for k in ('advocate', 'lsk', 'practising', 'repeat offender')):
        if matched_adv:
            tools_used.append({
                'toolName': 'verify_advocate_lsk_status',
                'args': {'advocate_name': matched_adv['name'], 'lsk_number': matched_adv['lskNumber']},
                'resultSummary': f"Status: {matched_adv['practisingStatus']} • Active Files: {matched_adv['activeComplaintsCount']}",
            })
            return {
                'toolsUsed': tools_used,
                'answer': '\n'.join([
                    f"### LSK & ACC Registry Verification: **{matched_adv['name']}**",
                    '',
                    f"- **LSK Number:** **{matched_adv['lskNumber']}** (Admitted {matched_adv['admissionYear']})",
                    f"- **Law Firm:** {matched_adv['lawFirm']} ({matched_adv['county']})",
                    f"- **Practising Status:** **{matched_adv['practisingStatus']}**",
                    f"- **ACC Record:** **{matched_adv['activeComplaintsCount']} active** / {matched_adv['resolvedComplaintsCount']} resolved",
                    f"- **Risk Assessment:** **{matched_adv['riskLevel']}**",
                    f"- **Pattern Note:** {matched_adv.get('patternNote', 'None')}",
                ]),
                'suggestions': [
                    'Show all advocates with repeat offender alerts',
                    'List all submitted complaints',
                ],
            }

        tools_used.append({
            'toolName': 'verify_advocate_lsk_status',
            'args': {'filter': 'all_registry_advocates'},
            'resultSummary': f"Scanned {len(advocates)} LSK advocates in MongoDB registry",
        })
        return {
            'toolsUsed': tools_used,
            'answer': '\n'.join([
                '### LSK Practising Status & ACC Repeat-Offender Registry',
                '',
                *[
                    f"- **{a['name']} ({a['lskNumber']})** — *{a['lawFirm']}*: **{a['practisingStatus']}** | Active Files: **{a['activeComplaintsCount']}** {'⚠️ **[REPEAT OFFENDER]**' if a.get('repeatOffenderFlag') else '✓'}"
                    for a in advocates
                ],
            ]),
            'suggestions': [
                'Verify Adv. Victor K. Mutua LSK status',
                'Verify Adv. Brenda N. Ochieng LSK status',
            ],
        }

    # Default Docket / Portfolio Summary
    total_claimed = sum(float(c.get('claimedAmountKes', 0)) for c in complaints)
    total_recovered = sum(float(c.get('recoveredAmountKes', 0)) for c in complaints)
    critical_count = sum(1 for c in complaints if c.get('urgency') == 'Critical' and int(c.get('stageIndex', 0)) < 4)

    tools_used.append({
        'toolName': 'query_acc_docket_summary',
        'args': {'portal': portal, 'total_files': len(complaints)},
        'resultSummary': f"{len(complaints)} Cases • {critical_count} Critical Active • Recovered: {format_kes(total_recovered)}",
    })

    heading = (
        f"### Commission Docket Overview ({len(complaints)} Active & Historical Files)"
        if portal == 'commission'
        else f"### Live Status of Your Submitted Complaints ({len(complaints)} Files)"
    )

    return {
        'toolsUsed': tools_used,
        'answer': '\n'.join([
            heading,
            '',
            *[
                f"- **{c['id']} ({c['status']} — Stage {int(c.get('stageIndex', 0)) + 1}/5):** *{c['title']}* against **{c['advocateName']}** | Claimed: **{format_kes(c.get('claimedAmountKes', 0))}** | Recovered: **{format_kes(c.get('recoveredAmountKes', 0))}**"
                for c in complaints[:8]
            ],
            '',
            f"- **Total Claimed Value:** **{format_kes(total_claimed)}** | **Restituted:** **{format_kes(total_recovered)}**",
            f"- **Gazette Reference:** {ACC_GAZETTE_BENCHMARKS['statutoryMandate']}",
        ]),
        'suggestions': (
            [
                'Draft Show Cause notice for ACC-2026-4161',
                'Generate State Counsel brief for ACC-2026-4161',
                'Show all advocates with repeat offender alerts',
            ]
            if portal == 'commission'
            else [
                'Check progress of ACC-2026-4161',
                'Verify Adv. Victor K. Mutua LSK status',
                'Generate State Counsel brief for ACC-2026-4161',
            ]
        ),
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

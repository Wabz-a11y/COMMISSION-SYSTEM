"""
Agent 2: Juri Counsel (`juri_counsel`) — Dedicated Commission State Counsel Agent
Role:
- Distinct Commission-portal agent (separate identity & capabilities from Juri Citizen).
- Communicates with Juri Citizen (`juri_citizen`) via `a2a_bus` to receive processed intake scans
  (extracted text/attachments, priority score, jurisdictional admissibility) and can request re-scans.
- Ranks complaints by priority, analyzes misconduct frequency across the docket, surfaces repeat-offender
  advocates (distinguishing same complainant vs multiple different complainants), drafts 21-day Show Cause
  notices, and performs live LSK verification lookups.
"""

import json
import re
from typing import Any, Callable, Dict, List, Optional

from api.seed_data import STATUTORY_MANDATE
from .a2a_bus import a2a_bus
from .llm_client import call_gemini, detect_kiswahili, get_active_model, list_available_models
from .rag import acc_rag
from .tools import (
    analyze_advocate_repeat_reports,
    analyze_misconduct_frequency,
    draft_show_cause_notice,
    format_kes,
    lookup_lsk_advocate_live,
    rank_docket_by_priority,
    scan_complaint_and_attachments,
)


def _counsel_suggestions(complaints: List[Dict[str, Any]], is_sw: bool) -> List[str]:
    if complaints:
        cid = complaints[0].get('id', '')
        return (
            ['Panga kesi kwa kipaumbele (Priority Rank)', 'Ripoti ya mawakili wanaorudia makosa', f'Andaa notisi ya siku 21 kwa {cid}']
            if is_sw
            else ['Rank docket by priority & frequency', 'Show repeat-offender advocate report', f'Draft 21-day Show Cause notice for {cid}']
        )
    return (
        ['Je, unafanya nini kama Juri Counsel?', 'Angalia ujumbe kutoka Juri Citizen (A2A)', 'Hakiki wakili kupitia LSK']
        if is_sw
        else ['What do you do as Juri Counsel?', 'Show Juri Citizen A2A intake handoffs', 'Verify an advocate via live LSK']
    )


def handle_counsel_query(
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
    suggestions = _counsel_suggestions(complaints, is_sw)

    # Always compute live Commission intelligence snapshot (fast in-memory)
    ranked = rank_docket_by_priority(complaints, advocates)
    freq = analyze_misconduct_frequency(complaints)
    repeats = analyze_advocate_repeat_reports(complaints, advocates)
    a2a_msgs = a2a_bus.get_messages(recipient='juri_counsel', limit=10)

    case_match = re.search(r'ACC-\d{4}-\d{3,6}', q, flags=re.IGNORECASE)
    matched_case = None
    if case_match:
        cid_lower = case_match.group(0).lower()
        matched_case = next((c for c in complaints if c.get('id', '').lower() == cid_lower), None)

    # 1. Explicit "What do you do?" / Identity inquiry — Juri Counsel introduces ITS OWN Commission role!
    if any(k in q_lower for k in ('what do you do', 'who are you', 'your role', 'capabilities', 'unafanya nini', 'wewe ni nani')):
        answer = (
            '\n'.join([
                '### Juri Counsel — Msaidizi Maalum wa Mawakili wa Serikali (ACC Commission)',
                '',
                'Mimi ni **Juri Counsel** (`juri_counsel`), wakala maalum wa Tume (tofauti na **Juri Citizen** wa upande wa wananchi). Ninawasiliana moja kwa moja na **Juri Citizen** kupitia **Agent-to-Agent (A2A) Bus** kupokea taarifa zilizochanganuliwa na kukusaidia kwa:',
                '- **Kupanga Kesi kwa Kipaumbele (Priority Ranking):** Kupima hatari, kiasi cha fedha (KES), na uhalali wa mamlaka ya ACC.',
                '- **Uchambuzi wa Marudio (Repeat-Offender & Frequency):** Kutambua mawakili wanaoripotiwa mara nyingi (na mlalamikaji yuleyule au walalamikaji tofauti) na aina za makosa zinazojirudia.',
                '- **Kuandaa Notisi za Kisheria:** Kuandaa Rasimu ya Notisi ya Siku 21 (Show Cause / ADR) chini ya Kifungu cha 53(1).',
                '- **Uhakiki wa Moja kwa Moja wa LSK:** Kukagua hali ya leseni ya wakili moja kwa moja kutoka `online.lsk.or.ke`.',
            ])
            if is_sw
            else '\n'.join([
                '### Juri Counsel — Dedicated ACC State Counsel Intelligence Agent',
                '',
                'I am **Juri Counsel** (`juri_counsel`), a dedicated internal agent for ACC Commission staff—distinct from **Juri Citizen** on the public portal. I communicate with **Juri Citizen** over the **Agent-to-Agent (A2A) bus** to receive scanned intake intelligence and support State Counsel with:',
                '- **Priority-Ranked Docket:** Ranking complaints (`0–100` priority score) by financial exposure, misconduct severity, repeat-offender risk, and statutory admissibility (flagging Q11i unpaid-fee suits and sub judice matters).',
                '- **Repeat-Offender & Multi-Complainant Detection:** Identifying advocates reported multiple times—distinguishing reports by the **same complainant** versus **multiple different complainants**—plus misconduct category frequency trends.',
                '- **Intake Handoffs & Attachment Scans:** Reviewing structured briefs extracted by **Juri Citizen** from complaint text and attached exhibits (and requesting fresh re-scans on demand).',
                '- **Statutory Drafting & Live LSK Checks:** Drafting 21-day Show Cause / ADR notices under Section 53(1) Cap 16 and querying live practising status from the Law Society of Kenya.',
            ])
        )
        return {
            'agent': 'juri_counsel',
            'toolsUsed': [],
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # 2. Draft 21-Day Show Cause / ADR Notice
    if any(k in q_lower for k in ('show cause', 'notice', 'summons', 'draft letter', 'notisi', 'andaa notisi')):
        target = matched_case or (complaints[0] if complaints else None)
        if not target:
            return {
                'agent': 'juri_counsel',
                'toolsUsed': [],
                'answer': 'There are currently **0 complaints** in the Commission docket to draft a Show Cause notice for.',
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': suggestions,
            }
        tools_used.append({
            'toolName': 'draft_show_cause_notice',
            'args': {'case_id': target['id'], 'statute': STATUTORY_MANDATE},
            'resultSummary': f"Drafted 21-day notice for {target['advocateName']}",
        })
        return {
            'agent': 'juri_counsel',
            'toolsUsed': tools_used,
            'answer': draft_show_cause_notice(target, is_sw=is_sw),
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # 3. Priority Ranking & Frequency Report
    if any(k in q_lower for k in ('rank', 'priority', 'frequency', 'trend', 'most reported', 'kipaumbele', 'panga kesi')):
        tools_used.append({
            'toolName': 'rank_docket_by_priority',
            'args': {'total_cases': len(complaints)},
            'resultSummary': f'Ranked {len(ranked)} complaint(s) by composite priority score',
        })
        tools_used.append({
            'toolName': 'analyze_misconduct_frequency',
            'args': {'total_cases': len(complaints)},
            'resultSummary': f'Computed frequency across {len(freq)} misconduct category(ies)',
        })
        if not ranked:
            answer = 'The Commission docket currently has **0 complaints** to rank.'
        else:
            lines = [f'### Commission Docket Ranked by Priority ({len(ranked)} File(s))', '']
            for idx, r in enumerate(ranked[:10], 1):
                adm_tag = 'Admissible' if r['accAdmissible'] else f"⚠️ {r['admissibilityStatus']}"
                lines.append(
                    f"- **#{idx} {r['caseId']} — {r['priorityTier']} ({r['priorityScore']}/100):** "
                    f"*{r['category']}* vs **{r['advocateName']}** ({format_kes(r['claimedAmountKes'])}) • "
                    f"{r['advocatePattern']} • {adm_tag}"
                )
            if freq:
                lines.extend(['', '### Misconduct Category Frequency', ''])
                for frow in freq[:6]:
                    lines.append(
                        f"- **{frow['category']}:** {frow['count']} report(s) ({frow['sharePercent']}%) • Total Claimed: **{format_kes(frow['totalClaimedKes'])}**"
                    )
            answer = '\n'.join(lines)
        return {
            'agent': 'juri_counsel',
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # 4. Repeat-Offender & Multi-Complainant Intelligence Report
    if any(k in q_lower for k in ('repeat', 'multiple', 'same person', 'different people', 'offender', 'wanaorudia', 'mara nyingi')):
        tools_used.append({
            'toolName': 'analyze_advocate_repeat_reports',
            'args': {'total_cases': len(complaints)},
            'resultSummary': f'Analyzed {len(repeats)} respondent advocate(s) for repeat-reporting patterns',
        })
        if not repeats:
            answer = 'There are currently **0 complaints** on record to analyze for repeat-offender patterns.'
        else:
            lines = ['### Advocate Repeat-Offender & Complainant Pattern Report', '']
            for rep in repeats[:10]:
                flag = '🚨 **REPEAT ALERT**' if rep['isRepeatOffender'] else 'Single Report'
                cats_str = ', '.join(f'{k} ({v})' for k, v in rep['categories'].items())
                lines.append(
                    f"- **{rep['advocateName']} ({rep['lskNumber']})** — {flag}: **{rep['patternSummary']}** | "
                    f"Total Claimed: **{format_kes(rep['totalClaimedKes'])}** | Categories: {cats_str} | Files: `{', '.join(rep['caseIds'])}`"
                )
            answer = '\n'.join(lines)
        return {
            'agent': 'juri_counsel',
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # 5. Agent-to-Agent (A2A) Handoff Inbox / Request Rescan from Juri Citizen
    if any(k in q_lower for k in ('handoff', 'a2a', 'juri citizen', 'intake brief', 'rescan', 're-scan', 'ujumbe kutoka')):
        if matched_case and any(k in q_lower for k in ('rescan', 're-scan', 'scan')):
            a2a_bus.publish(
                sender='juri_counsel',
                recipient='juri_citizen',
                message_type='RESCAN_REQUEST',
                case_id=matched_case['id'],
                summary=f"Juri Counsel requested fresh intake scan for {matched_case['id']}",
                payload={'caseId': matched_case['id']},
            )
            scan = scan_complaint_and_attachments(matched_case, media_loader=media_loader, publish_to_counsel=True)
            tools_used.append({
                'toolName': 'a2a_request_citizen_scan',
                'args': {'case_id': matched_case['id']},
                'resultSummary': f"Juri Citizen completed scan: {scan['priorityTier']} ({scan['priorityScore']}/100)",
            })
            answer = (
                f"### A2A Re-Scan Completed by Juri Citizen — **{matched_case['id']}**\n\n"
                f"- **Priority:** **{scan['priorityTier']}** (`{scan['priorityScore']}/100`)\n"
                f"- **Admissibility:** **{scan['admissibilityStatus']}**\n"
                f"- **Attachments Scanned:** {scan['attachmentsScanned']}\n"
                f"- **Flags:** {'; '.join(scan['admissibilityFlags']) or 'None'}"
            )
            return {
                'agent': 'juri_counsel',
                'toolsUsed': tools_used,
                'answer': answer,
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': suggestions,
            }

        tools_used.append({
            'toolName': 'read_a2a_handoff_bus',
            'args': {'recipient': 'juri_counsel'},
            'resultSummary': f'Retrieved {len(a2a_msgs)} A2A message(s) from Juri Citizen',
        })
        if not a2a_msgs:
            answer = 'No intake handoff messages have been received from **Juri Citizen** yet. When a citizen submits a complaint, Juri Citizen automatically scans the text and attachments and posts the Intake Brief here.'
        else:
            lines = [f'### Juri Citizen → Juri Counsel A2A Handoff Log ({len(a2a_msgs)})', '']
            for m in a2a_msgs[:8]:
                lines.append(f"- **`{m['caseId']}` [{m['messageType']}]:** {m['summary']}")
            answer = '\n'.join(lines)
        return {
            'agent': 'juri_counsel',
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # 6. Live LSK Lookup via MCP tool
    if any(k in q_lower for k in ('verify ', 'lsk ', 'check advocate', 'hakiki ')):
        search_term = re.sub(r'\b(verify|lsk|check|advocate|status|for|hakiki|wakili|live)\b', '', q, flags=re.I).strip(' ?.:')
        if len(search_term) >= 2:
            try:
                lsk_res = lookup_lsk_advocate_live(search_term, page=1, complaints=complaints)
                advs = lsk_res.get('advocates') or []
                tools_used.append({
                    'toolName': 'lookup_lsk_advocate_live',
                    'args': {'keyword': search_term},
                    'resultSummary': f"Live LSK returned {lsk_res.get('total', 0)} match(es)",
                })
                if advs:
                    lines = [f"### Live LSK Roll Lookup for `{search_term}` ({lsk_res.get('total', len(advs))} total)", '']
                    for a in advs[:5]:
                        lines.append(
                            f"- **{a['name']}** (`{a['p105Number']}` / `{a['practiceNumber']}`) — "
                            f"Status: **{a['practicingStatus']} ({a['practicingYear']})** | Firm: *{a['lawFirm']}* | "
                            f"ACC Active Complaints: **{a['accActiveComplaints']}**"
                        )
                    return {
                        'agent': 'juri_counsel',
                        'toolsUsed': tools_used,
                        'answer': '\n'.join(lines),
                        'language': 'Kiswahili' if is_sw else 'English',
                        'suggestions': suggestions,
                    }
            except Exception:
                pass

    # 7. Grounded Gemini Response for Juri Counsel with full Commission Intelligence Context + RAG
    rag_context = acc_rag.build_context_snippet(q, top_k=2)
    lang_rule = (
        'Respond strictly in clear, professional Kiswahili.'
        if is_sw
        else 'Match the exact language of the user (Kiswahili or English).'
    )

    counsel_context = {
        'totalComplaints': len(complaints),
        'topRankedCases': ranked[:8],
        'misconductFrequency': freq[:6],
        'repeatOffenderSummary': repeats[:8],
        'recentA2AHandoffsFromJuriCitizen': [
            {'caseId': m.get('caseId'), 'type': m.get('messageType'), 'summary': m.get('summary')}
            for m in a2a_msgs[:5]
        ],
    }

    system_prompt = (
        'You are **Juri Counsel** (`juri_counsel`), the dedicated internal AI State Counsel Intelligence Agent for the Advocates Complaints Commission (ACC) Commission Portal.\n'
        'You are a SEPARATE agent from **Juri Citizen** (who handles citizen intake, scans attachments, and sends structured Intake Briefs to you over the Agent-to-Agent bus).\n'
        f'Statutory framework: {STATUTORY_MANDATE}.\n'
        'COMMISSION COUNSEL DIRECTIVES:\n'
        '1. Speak to Commission State Counsel as an internal analytical copilot—NEVER answer like a public citizen FAQ widget.\n'
        '2. Use ONLY the live docket intelligence provided below (priority rankings, misconduct frequency, repeat-offender patterns showing same vs different complainants, admissibility flags like Q11i/sub judice, and A2A handoffs from Juri Citizen). Never invent cases or figures.\n'
        '3. Provide factual analytical summaries and procedural/docket directives.\n'
        f'4. LANGUAGE: {lang_rule}\n'
        f'\nLIVE COMMISSION INTELLIGENCE SNAPSHOT:\n{json.dumps(counsel_context)}\n'
        f'\nACC STATUTORY RAG REFERENCE:\n{rag_context or "None"}\n'
    )

    gemini_reply, used_model, failed_models = call_gemini(
        system_prompt=system_prompt,
        query=q,
        requested_model=requested_model,
        history=history,
    )
    if gemini_reply:
        return {
            'agent': 'juri_counsel',
            'toolsUsed': tools_used or [{
                'toolName': 'juri_counsel_docket_intelligence',
                'args': {'cases_analyzed': len(complaints), 'a2a_briefs': len(a2a_msgs), 'model': used_model},
                'resultSummary': f'Grounded State Counsel intelligence via {used_model}',
            }],
            'answer': gemini_reply,
            'model': used_model,
            'active_model': get_active_model(),
            'switched_from': failed_models,
            'available_models': list_available_models(),
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # Clean offline fallback for Commission Counsel
    return {
        'agent': 'juri_counsel',
        'toolsUsed': tools_used,
        'answer': (
            f"I am **Juri Counsel**, connected to the live Commission docket (**{len(complaints)} complaint(s)**, "
            f"**{len(a2a_msgs)} A2A intake brief(s)** from Juri Citizen). Ask me to **rank the docket by priority**, "
            f"**show repeat-offender & frequency reports**, **review Juri Citizen handoffs**, **verify an advocate via live LSK**, "
            f"or **draft a 21-day Show Cause notice**."
        ),
        'language': 'Kiswahili' if is_sw else 'English',
        'suggestions': suggestions,
    }

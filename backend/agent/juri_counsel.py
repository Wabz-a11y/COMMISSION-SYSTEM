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
from .guardrails import check_input_guardrails, filter_output_guardrails
from .llm_client import call_gemini, detect_kiswahili, get_active_model, get_runtime_context_block, list_available_models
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


def _counsel_suggestions(complaints: List[Dict[str, Any]], is_sw: bool) -> List[str]:
    if complaints:
        cid = complaints[0].get('id', '')
        return (
            ['Panga kesi kwa kipaumbele (Priority Rank)', 'Ripoti ya mawakili wanaorudia makosa', f'Andaa notisi ya siku 21 kwa {cid}']
            if is_sw
            else ['Rank docket by priority & frequency', 'Show repeat-offender advocate report', f'Draft 21-day Show Cause notice for {cid}']
        )
    return (
        ['Je, unafanya nini kama Juri Counsel?', 'Angalia muhtasari wa malalamiko mapya', 'Hakiki wakili kupitia LSK']
        if is_sw
        else ['What do you do as Juri Counsel?', 'Show recent intake summaries', 'Verify an advocate through LSK']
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

    # 0A. Input Security Guardrail (Prompt Injection / Jailbreak / Secret Exfiltration)
    is_safe, refusal_msg, rule_tag = check_input_guardrails(q, is_sw=is_sw)
    if not is_safe:
        return {
            'agent': 'juri_counsel',
            'toolsUsed': [{'toolName': 'input_security_guardrail', 'args': {'rule': rule_tag}, 'resultSummary': 'Blocked unsafe prompt'}],
            'answer': refusal_msg,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': [],
        }

    # 0B. Simple greeting — reply concisely in 1-2 sentences in ONE language, never dump unrequested docket stats
    if _is_simple_greeting(q):
        greeting_reply = (
            'Habari! Mimi ni **Juri Counsel**. Ninaweza kukusaidiaje leo?'
            if is_sw
            else 'Hello! I am **Juri Counsel**. How can I assist you today?'
        )
        return {
            'agent': 'juri_counsel',
            'toolsUsed': [],
            'answer': greeting_reply,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': [],
        }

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

    # 1. Explicit "What do you do?" / Identity inquiry — clean, natural, zero internal architecture jargon
    if any(k in q_lower for k in ('what do you do', 'who are you', 'your role', 'capabilities', 'unafanya nini', 'wewe ni nani')):
        answer = (
            '\n'.join([
                '### Juri Counsel — Msaidizi wa Mawakili wa Serikali (ACC)',
                '',
                'Mimi ni **Juri Counsel**, msaidizi wa Tume ya Malalamiko ya Mawakili (ACC). Ninakusaidia kwa:',
                '- **Kupanga Kesi kwa Kipaumbele:** Kupima hatari, kiasi cha fedha (KES), na uhalali wa mamlaka ya ACC.',
                '- **Uchambuzi wa Marudio:** Kutambua mawakili wanaoripotiwa mara nyingi (na mlalamikaji yuleyule au walalamikaji tofauti) na aina za makosa zinazojirudia.',
                '- **Uchambuzi wa Malalamiko na Nyaraka:** Kukagua muhtasari wa malalamiko na viambatanisho vilivyowasilishwa.',
                '- **Kuandaa Notisi na Uhakiki wa LSK:** Kuandaa Rasimu ya Notisi ya Siku 21 (Show Cause / ADR) chini ya Kifungu cha 53(1) na kuhakiki hali ya wakili kupitia LSK.',
            ])
            if is_sw
            else '\n'.join([
                '### Juri Counsel — ACC State Counsel Assistant',
                '',
                'I am **Juri Counsel**, your assistant for the Advocates Complaints Commission (ACC). I support State Counsel with:',
                '- **Priority-Ranked Docket:** Ranking complaints by financial exposure, misconduct severity, repeat-offender risk, and statutory admissibility (flagging unpaid-fee court suits and sub judice matters).',
                '- **Repeat-Offender & Pattern Detection:** Identifying advocates reported multiple times—distinguishing reports by the same complainant versus multiple different complainants—plus misconduct category frequency trends.',
                '- **Complaint & Exhibit Summaries:** Reviewing extracted details from complaint narratives and attached documents.',
                '- **Statutory Drafting & LSK Checks:** Drafting 21-day Show Cause / ADR notices under Section 53(1) Cap 16 and checking practising status through the Law Society of Kenya (LSK).',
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

    # 5. Recent Intake Summaries / Re-Scan Request
    if any(k in q_lower for k in ('handoff', 'a2a', 'intake brief', 'intake summar', 'rescan', 're-scan', 'muhtasari wa malalamiko mapya')):
        if matched_case and any(k in q_lower for k in ('rescan', 're-scan', 'scan')):
            a2a_bus.publish(
                sender='juri_counsel',
                recipient='juri_citizen',
                message_type='RESCAN_REQUEST',
                case_id=matched_case['id'],
                summary=f"Requested fresh intake scan for {matched_case['id']}",
                payload={'caseId': matched_case['id']},
            )
            scan = scan_complaint_and_attachments(matched_case, media_loader=media_loader, publish_to_counsel=True)
            tools_used.append({
                'toolName': 'rescan_complaint_intake',
                'args': {'case_id': matched_case['id']},
                'resultSummary': f"Scan completed: {scan['priorityTier']} ({scan['priorityScore']}/100)",
            })
            answer = (
                f"### Intake Scan Summary — **{matched_case['id']}**\n\n"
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
            'toolName': 'read_intake_summaries',
            'args': {'count': len(a2a_msgs)},
            'resultSummary': f'Retrieved {len(a2a_msgs)} intake summary record(s)',
        })
        if not a2a_msgs:
            answer = 'No intake summaries have been received yet. Once a complaint is submitted, its scanned summary and priority assessment will appear here.'
        else:
            lines = [f'### Recent Complaint Intake Summaries ({len(a2a_msgs)})', '']
            for m in a2a_msgs[:8]:
                lines.append(f"- **`{m['caseId']}`:** {m['summary']}")
            answer = '\n'.join(lines)
        return {
            'agent': 'juri_counsel',
            'toolsUsed': tools_used,
            'answer': answer,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': suggestions,
        }

    # 6. LSK Lookup via MCP tool
    if any(k in q_lower for k in ('verify ', 'lsk ', 'check advocate', 'hakiki ')):
        search_term = re.sub(r'\b(verify|lsk|check|advocate|status|for|through|via|hakiki|wakili|live)\b', '', q, flags=re.I).strip(' ?.:')
        if len(search_term) >= 2:
            try:
                lsk_res = lookup_lsk_advocate_live(search_term, page=1, complaints=complaints)
                advs = lsk_res.get('advocates') or []
                tools_used.append({
                    'toolName': 'lookup_lsk_advocate_live',
                    'args': {'keyword': search_term},
                    'resultSummary': f"LSK returned {lsk_res.get('total', 0)} match(es)",
                })
                if advs:
                    lines = [f"### LSK Roll Lookup for `{search_term}` ({lsk_res.get('total', len(advs))} total)", '']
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

    # 7. Grounded Gemini Response for Juri Counsel
    rag_context = acc_rag.build_context_snippet(q, top_k=2)
    lang_rule = (
        'Respond 100% in Kiswahili ONLY. Do not mix English sentences.'
        if is_sw
        else 'Respond 100% in English ONLY. Do not mix Kiswahili words or greetings.'
    )

    needs_docket_context = any(
        k in q_lower
        for k in (
            'case', 'complaint', 'docket', 'priority', 'rank', 'repeat', 'advocate',
            'lawyer', 'intake', 'summary', 'notice', 'adr', 'kesi', 'malalamiko', 'wakili'
        )
    )
    counsel_context = {
        'totalComplaints': len(complaints),
        'topRankedCases': ranked[:8],
        'misconductFrequency': freq[:6],
        'repeatOffenderSummary': repeats[:8],
        'recentIntakeSummaries': [
            {'caseId': m.get('caseId'), 'summary': m.get('summary')}
            for m in a2a_msgs[:5]
        ],
    }
    docket_block = f'\nCOMMISSION DOCKET DATA:\n{json.dumps(counsel_context)}\n' if needs_docket_context else ''

    system_prompt = (
        'You are **Juri Counsel**, an internal assistant for Advocates Complaints Commission (ACC) State Counsel.\n'
        f'Statutory framework: {STATUTORY_MANDATE}.\n'
        f'{get_runtime_context_block("commission")}'
        'STRICT RESPONSE RULES:\n'
        f'1. LANGUAGE: {lang_rule}\n'
        '2. ANSWER ONLY WHAT WAS ASKED: Keep replies proportional and direct. Never volunteer unrequested docket counts, statutory citations, or feature lists.\n'
        '3. Speak to Commission State Counsel as an internal analytical assistant. Only cite docket records, priority rankings, repeat-offender patterns, or intake summaries when asked. Never invent cases or figures.\n'
        '4. Provide factual analytical summaries and procedural directives only.\n'
        f'{docket_block}'
        f'\nACC STATUTORY REFERENCE:\n{rag_context or "None"}\n'
    )

    gemini_reply, used_model, failed_models = call_gemini(
        system_prompt=system_prompt,
        query=q,
        requested_model=requested_model,
        history=history,
        portal='commission',
    )
    if gemini_reply:
        return {
            'agent': 'juri_counsel',
            'toolsUsed': tools_used or [{
                'toolName': 'juri_counsel_docket_intelligence',
                'args': {'cases_analyzed': len(complaints), 'a2a_briefs': len(a2a_msgs), 'model': used_model},
                'resultSummary': f'Grounded State Counsel intelligence via {used_model}',
            }],
            'answer': filter_output_guardrails(gemini_reply, portal='commission'),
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
            f"I am **Juri Counsel**, ready to assist with the Commission docket (**{len(complaints)} complaint(s)**). "
            "Ask me to **rank the docket by priority**, **show repeat-offender & frequency reports**, "
            "**review recent intake summaries**, **verify an advocate through LSK**, or **draft a 21-day Show Cause notice**."
        ),
        'language': 'Kiswahili' if is_sw else 'English',
        'suggestions': suggestions,
    }

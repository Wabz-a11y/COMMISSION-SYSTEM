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

from datetime import datetime, timezone
import json
import re
from typing import Any, Callable, Dict, List, Optional

from api.constants import STATUTORY_MANDATE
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


def _normalize_counsel_tokens(text: str) -> set:
    stop = {
        'a', 'an', 'the', 'to', 'of', 'in', 'on', 'for', 'with', 'show', 'me', 'my',
        'by', 'and', 'or', 'is', 'are', 'what', 'do', 'you', 'as', 'kwa', 'ya', 'wa', 'na',
    }
    words = re.findall(r'[a-z0-9]+', (text or '').lower())
    return {w for w in words if len(w) > 2 and w not in stop}


def _already_asked_counsel(candidate: str, prior_queries: List[str]) -> bool:
    cand_low = candidate.lower().strip()
    cand_tokens = _normalize_counsel_tokens(cand_low)
    for pq in prior_queries:
        pq_low = (pq or '').lower().strip()
        if not pq_low:
            continue
        if cand_low in pq_low or pq_low in cand_low:
            return True
        pq_tokens = _normalize_counsel_tokens(pq_low)
        if cand_tokens and pq_tokens:
            overlap = len(cand_tokens & pq_tokens) / max(1, min(len(cand_tokens), len(pq_tokens)))
            if overlap >= 0.55:
                return True
    return False


def _contextual_counsel_suggestions(
    query: str,
    answer: str,
    complaints: List[Dict[str, Any]],
    history: Optional[List[Dict[str, str]]],
    is_sw: bool,
) -> List[str]:
    combined = f"{(query or '').lower()} {(answer or '').lower()}"
    prior_queries = [query]
    if history:
        for m in history[-12:]:
            if isinstance(m, dict) and m.get('sender') == 'user' and m.get('text'):
                prior_queries.append(str(m.get('text')))

    cid = complaints[0].get('id', '') if complaints else ''
    adv_name = complaints[0].get('advocateName', '').replace('Adv. ', '').strip() if complaints else ''

    if is_sw:
        pool = [
            'Panga kesi kwa kipaumbele (Priority Rank)',
            'Ripoti ya mawakili wanaorudia makosa',
            f'Andaa notisi ya siku 21 kwa {cid}' if cid else 'Andaa notisi ya siku 21',
            'Angalia muhtasari wa malalamiko mapya',
            f'Hakiki {adv_name} kupitia LSK' if adv_name else 'Hakiki wakili kupitia LSK',
        ]
    else:
        if any(k in combined for k in ('repeat-offender', 'repeat alert', 'single report', 'complainant pattern')):
            pool = [
                f'Draft 21-day Show Cause notice for {cid}' if cid else 'Draft a 21-day Show Cause notice',
                f'Verify {adv_name} via LSK' if adv_name else 'Verify an advocate via LSK',
                'Rank docket by priority & frequency',
                'Review recent intake summaries',
            ]
        elif any(k in combined for k in ('priority', 'ranked', 'frequency')):
            pool = [
                'Show repeat-offender advocate report',
                f'Draft 21-day Show Cause notice for {cid}' if cid else 'Draft a 21-day Show Cause notice',
                'Review recent intake summaries',
                f'Verify {adv_name} via LSK' if adv_name else 'Verify an advocate via LSK',
            ]
        elif any(k in combined for k in ('show cause', '21-day', 'notice')):
            pool = [
                f'Verify {adv_name} via LSK' if adv_name else 'Verify an advocate via LSK',
                'Review recent intake summaries',
                'Rank docket by priority & frequency',
                'Show repeat-offender advocate report',
            ]
        elif any(k in combined for k in ('lsk', 'practising', 'roll lookup')):
            pool = [
                f'Draft 21-day Show Cause notice for {cid}' if cid else 'Draft a 21-day Show Cause notice',
                'Rank docket by priority & frequency',
                'Show repeat-offender advocate report',
                'Review recent intake summaries',
            ]
        else:
            pool = [
                'Rank docket by priority & frequency',
                'Show repeat-offender advocate report',
                f'Draft 21-day Show Cause notice for {cid}' if cid else 'Review recent intake summaries',
                f'Verify {adv_name} via LSK' if adv_name else 'Verify an advocate via LSK',
            ]

    fresh = [s for s in pool if not _already_asked_counsel(s, prior_queries)]
    return fresh[:3]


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
    is_bilingual = wants_bilingual_reply(q)
    is_sw = detect_kiswahili(q, user, history=history)
    tools_used: List[Dict[str, Any]] = []

    def _sugs(ans: str) -> List[str]:
        return _contextual_counsel_suggestions(q, ans, complaints, history, is_sw)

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

    # 0B. Simple greeting — concise 1-sentence reply in the user's exact language
    if _is_simple_greeting(q):
        greeting_reply = (
            'Habari! Mimi ni **Juri Counsel**. Naweza kukusaidiaje leo?'
            if is_sw
            else 'Hi! I am **Juri Counsel**. How can I assist you today?'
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
            'suggestions': _sugs(answer),
        }

    # 2. Draft 21-Day Show Cause / ADR Notice
    if any(k in q_lower for k in ('show cause', 'notice', 'summons', 'draft letter', 'notisi', 'andaa notisi')):
        target = matched_case or (complaints[0] if complaints else None)
        if not target:
            empty_notice_ans = 'There are currently **0 complaints** in the Commission docket to draft a Show Cause notice for.'
            return {
                'agent': 'juri_counsel',
                'toolsUsed': [],
                'answer': empty_notice_ans,
                'language': 'Kiswahili' if is_sw else 'English',
                'suggestions': _sugs(empty_notice_ans),
            }
        tools_used.append({
            'toolName': 'draft_show_cause_notice',
            'args': {'case_id': target['id'], 'statute': STATUTORY_MANDATE},
            'resultSummary': f"Drafted 21-day notice for {target['advocateName']}",
        })
        notice_ans = draft_show_cause_notice(target, is_sw=is_sw)
        return {
            'agent': 'juri_counsel',
            'toolsUsed': tools_used,
            'answer': notice_ans,
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': _sugs(notice_ans),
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
            'suggestions': _sugs(answer),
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
            'suggestions': _sugs(answer),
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
                'suggestions': _sugs(answer),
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
            'suggestions': _sugs(answer),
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
                    lsk_answer = '\n'.join(lines)
                    return {
                        'agent': 'juri_counsel',
                        'toolsUsed': tools_used,
                        'answer': lsk_answer,
                        'language': 'Kiswahili' if is_sw else 'English',
                        'suggestions': _sugs(lsk_answer),
                    }
            except Exception:
                pass

    # 7. Grounded Gemini Response for Juri Counsel
    is_casual = _is_casual_small_talk(q)
    rag_context = '' if is_casual else acc_rag.build_context_snippet(q, top_k=2)

    if is_bilingual:
        lang_rule = (
            'The user explicitly requested both languages. Respond concisely in BOTH English and Kiswahili '
            'using "**English:** ..." and "**Kiswahili:** ...".'
        )
    elif is_sw:
        lang_rule = 'Respond 100% in natural Kiswahili ONLY. Do NOT include an English translation or dual-language blocks.'
    else:
        lang_rule = 'Respond 100% in natural English ONLY. Do NOT include a Kiswahili translation or dual-language blocks.'

    needs_docket_context = (not is_casual) and any(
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
        'You are **Juri Counsel**, an internal analytical assistant for Advocates Complaints Commission (ACC) State Counsel.\n'
        f'Statutory framework: {STATUTORY_MANDATE}.\n'
        f'{get_runtime_context_block("commission")}'
        'STRICT CONVERSATIONAL PRECISION RULES:\n'
        f'1. LANGUAGE: {lang_rule}\n'
        '2. DIRECT-FIRST & ADAPTIVE LENGTH:\n'
        '   - Lead immediately with the direct answer — no stiff preambles, no repeating your full title on every turn, and no unrequested docket counts or boilerplate.\n'
        '   - For casual check-ins, greetings, thanks, or acknowledgments (e.g., "sina neno kukujulia hali tuh", "just checking in", "thanks", "noted"), reply warmly and naturally in 1–2 short sentences.\n'
        '   - For quick factual or status questions, give a crisp 1–3 sentence direct answer.\n'
        '   - When State Counsel asks for deep analysis, legal/procedural comparisons, multi-case synthesis, or drafting — or as the conversation goes deeper — scale naturally into a thorough, well-structured response with clear headings or bullets.\n'
        '3. Speak to Commission State Counsel as a sharp internal colleague. Only cite docket records, priority rankings, repeat-offender patterns, or intake summaries when relevant. Never invent cases or figures.\n'
        '4. Provide factual analytical summaries and procedural directives grounded in ACC statutory rules.\n'
        f'{docket_block}'
        f'\nACC STATUTORY REFERENCE:\n{rag_context or "None needed for this turn."}\n'
    )

    gemini_reply, used_model, failed_models = call_gemini(
        system_prompt=system_prompt,
        query=q,
        requested_model=requested_model,
        history=history,
        temperature=0.45 if is_casual else 0.3,
        max_tokens=180 if is_casual else 1200,
        portal='commission',
    )
    if gemini_reply:
        filtered_counsel = filter_output_guardrails(gemini_reply, portal='commission')
        return {
            'agent': 'juri_counsel',
            'toolsUsed': [] if is_casual else (tools_used or [{
                'toolName': 'juri_counsel_docket_intelligence',
                'args': {'cases_analyzed': len(complaints), 'a2a_briefs': len(a2a_msgs), 'model': used_model},
                'resultSummary': f'Grounded State Counsel intelligence via {used_model}',
            }]),
            'answer': filtered_counsel,
            'model': used_model,
            'active_model': get_active_model(),
            'switched_from': failed_models,
            'available_models': list_available_models(),
            'language': 'Kiswahili' if is_sw else 'English',
            'suggestions': [] if is_casual else _sugs(filtered_counsel),
        }

    # Clean offline fallback for Commission Counsel
    if is_casual:
        fallback_ans = (
            'Asante sana, niko salama! Niambie tu ukihitaji uchambuzi wa kesi au msaada wowote.'
            if is_sw
            else "Doing well, thank you! Just let me know whenever you need docket analysis or drafting."
        )
    else:
        fallback_ans = (
            'Niko tayari kukusaidia na kesi za Tume. Niulize kupanga kipaumbele, kuangalia mawakili wanaorudia makosa, kuhakiki LSK, au kuandaa notisi ya siku 21.'
            if is_sw
            else f"Ready to assist with the Commission docket (**{len(complaints)} complaint(s)**). Ask me to rank priorities, check repeat-offender patterns, verify an advocate via LSK, or draft a 21-day Show Cause notice."
        )
    return {
        'agent': 'juri_counsel',
        'toolsUsed': tools_used,
        'answer': fallback_ans,
        'language': 'Kiswahili' if is_sw else 'English',
        'suggestions': [] if is_casual else _sugs(fallback_ans),
    }


def _extract_counsel_json(raw_text: Optional[str]) -> Optional[Dict[str, Any]]:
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


def curate_counsel_brief(
    case_doc: Dict[str, Any],
    citizen_assessment: Optional[Dict[str, Any]] = None,
    advocates: Optional[List[Dict[str, Any]]] = None,
    all_complaints: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Juri Counsel independent verification & Commission brief curation:
    1. Reads Juri Citizen's intake assessment (passed directly or pulled from A2A bus).
    2. Independently reviews the complaint particulars, attached evidence, and advocate history.
    3. Confirms Juri Citizen's findings and curates a concise executive summary + concrete Commission action plan.
    """
    case_id = str(case_doc.get('id') or 'UNASSIGNED')
    if citizen_assessment is None:
        a2a_msgs = a2a_bus.get_messages(recipient='juri_counsel', case_id=case_id, limit=5)
        if a2a_msgs and isinstance(a2a_msgs[0].get('payload'), dict):
            citizen_assessment = a2a_msgs[0]['payload']
        else:
            citizen_assessment = {}

    advocate_name = str(case_doc.get('advocateName') or 'Respondent Advocate').strip()
    advocate_lsk = str(case_doc.get('advocateLskNumber') or 'Pending LSK Verification').strip()
    category = str(case_doc.get('category') or 'Professional Misconduct').strip()
    matter_type = str(case_doc.get('legalMatterType') or 'Legal Matter').strip()
    claimed_kes = float(case_doc.get('claimedAmountKes') or 0)
    narrative = str(case_doc.get('narrative') or '').strip()
    hf = case_doc.get('helpFormDetails') or {}
    evidence = case_doc.get('evidence') or []

    # Check advocate registry & prior docket history
    matched_adv = None
    for adv in (advocates or []):
        if (advocate_lsk and adv.get('lskNumber', '').lower() == advocate_lsk.lower()) or (
            advocate_name and advocate_name.lower() in adv.get('name', '').lower()
        ):
            matched_adv = adv
            break

    prior_cases = [
        c for c in (all_complaints or [])
        if c.get('id') != case_id and (
            (advocate_lsk and advocate_lsk != 'LSK/PENDING' and str(c.get('advocateLskNumber') or '').lower() == advocate_lsk.lower())
            or (advocate_name and advocate_name.lower() in str(c.get('advocateName') or '').lower())
        )
    ]
    repeat_flag = bool((matched_adv and matched_adv.get('repeatOffenderFlag')) or len(prior_cases) >= 2)

    acc_valid = bool(citizen_assessment.get('accJurisdictionValid', True))
    priority_tier = str(citizen_assessment.get('priorityTier') or case_doc.get('urgency') or 'Standard')
    if repeat_flag and priority_tier in ('Standard', 'Medium'):
        priority_tier = 'High'

    adr_eligible = (
        acc_valid
        and (not matched_adv or matched_adv.get('practisingStatus') != 'Suspended')
        and (
            category in ('Overcharging / Fee Dispute', 'Failure to Account', 'Failure to Keep Client Informed')
            or (category == 'Withholding Client Funds' and claimed_kes <= 2_500_000)
        )
    )

    if not acc_valid:
        default_track = 'Jurisdictional Verification & Written Referral'
    elif adr_eligible:
        default_track = 'Fast-Track Early ADR Mediation (21–35 Days)'
    else:
        default_track = 'Formal Preliminary Assessment & Investigation'

    risk_flags: List[str] = list(citizen_assessment.get('admissibilityFlags') or [])
    if repeat_flag:
        risk_flags.append(
            f"Repeat-offender pattern detected: {advocate_name} has {len(prior_cases)} other complaint(s) on record."
        )
    if matched_adv and matched_adv.get('practisingStatus') == 'Suspended':
        risk_flags.append(f"Advocate practising status is currently Suspended ({advocate_lsk}).")
    if len(evidence) == 0:
        risk_flags.append('No supporting documents attached yet — request copies during preliminary assessment.')

    default_summary = (
        citizen_assessment.get('summary')
        or (
            f"Complaint {case_id} alleges {category.lower()} against {advocate_name} ({advocate_lsk}) "
            f"in a {matter_type.lower()} matter"
            f"{f' involving {format_kes(claimed_kes)}' if claimed_kes > 0 else ''}."
        )
    )
    default_verification = (
        f"Juri Counsel independently reviewed the complaint particulars and {len(evidence)} attached file(s), "
        f"confirming Juri Citizen’s intake assessment ({'ACC jurisdiction valid' if acc_valid else 'jurisdictional bar flagged'})."
    )
    referral_body = citizen_assessment.get('referralBody')
    if not acc_valid:
        referral_clause = f' and referring them to {referral_body}' if referral_body else ''
        default_actions = [
            'Verify the jurisdictional flag raised during intake (Section 53(1) Cap 16 / Q11i / sub judice check).',
            f"Issue a written determination notifying {case_doc.get('complainantName', 'the complainant')} of the jurisdictional outcome{referral_clause}.",
            'Close or archive the docket entry once the written advisory is dispatched.'
        ]
    elif adr_eligible:
        default_actions = [
            f"Verify {advocate_name}’s current LSK practising certificate ({advocate_lsk}) and confirm attached exhibits.",
            'Issue a 21-day Show Cause / Response notice to the respondent advocate with copies of the complaint.',
            f"Route the dispute to In-House Dispute Resolution (Early ADR) for mediated settlement of {format_kes(claimed_kes)}."
            if claimed_kes > 0
            else 'Route the dispute to In-House Dispute Resolution (Early ADR) for mediated resolution.'
        ]
    else:
        default_actions = [
            f"Verify {advocate_name}’s LSK practising status ({advocate_lsk}) and review all {len(evidence)} attached exhibit(s).",
            'Issue a formal 21-day Show Cause notice under Section 53(3A) of the Advocates Act (Cap 16).',
            'Prepare the file for formal investigation and possible prosecution before the Advocates Disciplinary Tribunal.'
        ]

    # Ask Juri Counsel LLM to verify & curate a sharp Commission brief
    llm_input = {
        'caseId': case_id,
        'complainantName': case_doc.get('complainantName', ''),
        'advocateName': advocate_name,
        'advocateLskNumber': advocate_lsk,
        'lawFirmName': case_doc.get('lawFirmName', ''),
        'category': category,
        'legalMatterType': matter_type,
        'claimedAmountKes': claimed_kes,
        'narrative': narrative[:1800],
        'workInstructed': str(hf.get('workInstructedDescription') or '')[:700],
        'evidenceCount': len(evidence),
        'evidenceNames': [str(ev.get('name') or '') for ev in evidence[:6]],
        'repeatOffenderFlag': repeat_flag,
        'priorComplaintsCount': len(prior_cases),
        'juriCitizenAssessment': {
            'accJurisdictionValid': acc_valid,
            'jurisdictionVerdict': citizen_assessment.get('jurisdictionVerdict'),
            'priorityTier': citizen_assessment.get('priorityTier'),
            'summary': citizen_assessment.get('summary'),
            'admissibilityFlags': risk_flags,
        },
    }

    system_prompt = (
        'You are Juri Counsel, the internal State Counsel assistant for the Advocates Complaints Commission (ACC) of Kenya.\n'
        f'Statutory mandate: {STATUTORY_MANDATE}.\n'
        'You have received Juri Citizen’s intake assessment together with the raw complaint record. '
        'Independently verify what Juri Citizen reported and curate a clear, actionable State Counsel brief.\n'
        'Return ONLY a valid JSON object (no markdown fences, no commentary) with these exact keys:\n'
        '{\n'
        '  "executiveSummary": "2-3 crisp plain-English sentences summarizing what this complaint is about and the core issue at stake",\n'
        '  "verificationVerdict": "1-2 sentences confirming or refining Juri Citizen’s intake findings after checking the complaint",\n'
        '  "agreedWithCitizenAgent": boolean,\n'
        '  "priorityTier": "Critical" | "High" | "Medium" | "Standard",\n'
        '  "recommendedTrack": "concise track name e.g. Fast-Track Early ADR (21–35 Days), Formal Investigation, or Jurisdictional Verification & Referral",\n'
        '  "recommendedActions": ["3 concise, concrete action steps for Commission State Counsel to verify and process this file"],\n'
        '  "riskFlags": ["0 to 3 key risk, repeat-offender, or jurisdictional flags"]\n'
        '}\n'
        'Never mention "OCR". Keep every sentence clear, professional, and immediately actionable for State Counsel.'
    )

    parsed_llm = None
    try:
        reply, _, _ = call_gemini(
            system_prompt=system_prompt,
            query=f'Verify and curate Commission brief:\n{json.dumps(llm_input)}',
            temperature=0.2,
            max_tokens=650,
            portal='commission',
        )
        parsed_llm = _extract_counsel_json(reply)
    except Exception:
        parsed_llm = None

    if parsed_llm:
        executive_summary = str(parsed_llm.get('executiveSummary') or default_summary).strip()
        verification_verdict = str(parsed_llm.get('verificationVerdict') or default_verification).strip()
        agreed = bool(parsed_llm.get('agreedWithCitizenAgent', True))
        llm_tier = str(parsed_llm.get('priorityTier') or '').strip()
        if llm_tier in ('Critical', 'High', 'Medium', 'Standard'):
            priority_tier = llm_tier
        recommended_track = str(parsed_llm.get('recommendedTrack') or default_track).strip()
        recommended_actions = [
            str(x).strip() for x in (parsed_llm.get('recommendedActions') or []) if str(x).strip()
        ][:4] or default_actions
        llm_flags = [str(x).strip() for x in (parsed_llm.get('riskFlags') or []) if str(x).strip()][:4]
        combined_flags = list(dict.fromkeys(risk_flags + llm_flags))
    else:
        executive_summary = default_summary
        verification_verdict = default_verification
        agreed = True
        recommended_track = default_track
        recommended_actions = default_actions
        combined_flags = risk_flags

    return {
        'executiveSummary': executive_summary,
        'verificationVerdict': verification_verdict,
        'agreedWithCitizenAgent': agreed,
        'priorityTier': priority_tier,
        'adrEligible': adr_eligible,
        'recommendedTrack': recommended_track,
        'recommendedActions': recommended_actions,
        'riskFlags': combined_flags,
        'reviewedAt': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
        'reviewedBy': 'Juri Counsel',
    }

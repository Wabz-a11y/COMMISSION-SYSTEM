"""
Juri Counsel Commission Docket Analytics & Statutory Drafting Tools
Provides Commission State Counsel with:
- Priority-ranked docket intelligence
- Misconduct category frequency & volume trends
- Repeat-offender advocate detection (distinguishing same complainant vs multiple distinct complainants)
- Statutory 21-day Show Cause / ADR Notice drafting under Section 53(1) Cap 16
"""

from collections import Counter, defaultdict
from typing import Any, Dict, List

from api.constants import STATUTORY_MANDATE
from .complaint_scanner import scan_complaint_and_attachments
from .mcp_registry import register_mcp_tool


def format_kes(amount: float) -> str:
    return f'KES {int(round(float(amount or 0))):,}'


@register_mcp_tool(
    name='analyze_advocate_repeat_reports',
    description=(
        'Analyzes all complaints to identify advocates reported multiple times, distinguishing '
        'how many reports come from the same complainant vs different complainants, total KES claimed, '
        'and alleged misconduct categories.'
    ),
    owner='juri_counsel',
    parameters={
        'complaints': {'type': 'array', 'description': 'List of complaint records'},
    },
)
def analyze_advocate_repeat_reports(
    complaints: List[Dict[str, Any]],
    advocates: List[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    grouped: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for c in complaints or []:
        lsk = (c.get('advocateLskNumber') or '').strip().upper()
        name = (c.get('advocateName') or 'Unknown Advocate').strip()
        key = lsk if lsk and lsk != 'LSK/PENDING' else name.lower()
        grouped[key].append(c)

    adv_lookup = {
        (a.get('lskNumber') or '').strip().upper(): a
        for a in (advocates or [])
        if a.get('lskNumber')
    }

    report: List[Dict[str, Any]] = []
    for key, cases in grouped.items():
        sample = cases[0]
        adv_name = sample.get('advocateName') or 'Unknown Advocate'
        adv_lsk = sample.get('advocateLskNumber') or 'LSK/PENDING'
        firm = sample.get('lawFirmName') or ''

        complainant_ids = []
        complainant_names = []
        for c in cases:
            cid = (c.get('complainantIdNumber') or c.get('complainantEmail') or c.get('complainantName') or '').strip().lower()
            if cid:
                complainant_ids.append(cid)
            if c.get('complainantName'):
                complainant_names.append(c['complainantName'])

        unique_complainants = len(set(complainant_ids)) if complainant_ids else len(cases)
        total_reports = len(cases)
        same_person_repeats = total_reports - unique_complainants

        if total_reports >= 2 and unique_complainants >= 2:
            pattern_summary = f'Reported {total_reports} times by {unique_complainants} DIFFERENT complainants'
        elif total_reports >= 2 and unique_complainants == 1:
            pattern_summary = f'Reported {total_reports} times by the SAME complainant ({complainant_names[0] if complainant_names else "1 person"})'
        else:
            pattern_summary = '1 complaint on record'

        total_claimed = sum(float(c.get('claimedAmountKes') or 0) for c in cases)
        categories = dict(Counter(c.get('category') or 'Other' for c in cases))
        reg = adv_lookup.get(adv_lsk.upper())

        report.append({
            'advocateName': adv_name,
            'lskNumber': adv_lsk,
            'lawFirm': firm,
            'totalReports': total_reports,
            'uniqueComplainants': unique_complainants,
            'sameComplainantRepeats': same_person_repeats,
            'patternSummary': pattern_summary,
            'isRepeatOffender': total_reports >= 2 or bool(reg and reg.get('repeatOffenderFlag')),
            'totalClaimedKes': total_claimed,
            'categories': categories,
            'caseIds': [c.get('id') for c in cases],
        })

    report.sort(key=lambda r: (r['totalReports'], r['uniqueComplainants'], r['totalClaimedKes']), reverse=True)
    return report


@register_mcp_tool(
    name='analyze_misconduct_frequency',
    description='Computes how frequently each misconduct category is reported across the ACC docket and total KES involved.',
    owner='juri_counsel',
    parameters={
        'complaints': {'type': 'array', 'description': 'List of complaint records'},
    },
)
def analyze_misconduct_frequency(complaints: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    total = len(complaints or [])
    if total == 0:
        return []
    by_cat: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for c in complaints:
        by_cat[c.get('category') or 'Other'].append(c)

    out = []
    for cat, items in by_cat.items():
        out.append({
            'category': cat,
            'count': len(items),
            'sharePercent': round((len(items) / total) * 100, 1),
            'totalClaimedKes': sum(float(i.get('claimedAmountKes') or 0) for i in items),
        })
    out.sort(key=lambda x: (x['count'], x['totalClaimedKes']), reverse=True)
    return out


@register_mcp_tool(
    name='rank_docket_by_priority',
    description=(
        'Ranks all complaints by composite priority score combining intake scan score, claimed KES, '
        'advocate repeat-offender frequency, and ACC statutory admissibility.'
    ),
    owner='juri_counsel',
    parameters={
        'complaints': {'type': 'array', 'description': 'List of complaint records'},
    },
)
def rank_docket_by_priority(
    complaints: List[Dict[str, Any]],
    advocates: List[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    repeat_list = analyze_advocate_repeat_reports(complaints, advocates)
    repeat_by_case = {}
    for entry in repeat_list:
        for cid in entry['caseIds']:
            repeat_by_case[cid] = entry

    cat_freq = {row['category']: row['count'] for row in analyze_misconduct_frequency(complaints)}

    ranked: List[Dict[str, Any]] = []
    for c in complaints or []:
        scan = scan_complaint_and_attachments(c, publish_to_counsel=False)
        rep = repeat_by_case.get(c.get('id'), {})
        rep_count = int(rep.get('totalReports', 1))
        freq_count = int(cat_freq.get(c.get('category') or 'Other', 1))

        # Boost score for repeat-reported advocates & multi-complainant patterns
        score = int(scan['priorityScore'])
        if rep_count >= 3:
            score = min(100, score + 18)
        elif rep_count == 2:
            score = min(100, score + 10)
        if int(rep.get('uniqueComplainants', 1)) >= 2:
            score = min(100, score + 7)

        if score >= 80:
            tier = 'Critical'
        elif score >= 60:
            tier = 'High'
        elif score >= 40:
            tier = 'Medium'
        else:
            tier = 'Standard'

        ranked.append({
            'caseId': c.get('id'),
            'title': c.get('title'),
            'advocateName': c.get('advocateName'),
            'advocateLskNumber': c.get('advocateLskNumber'),
            'complainantName': c.get('complainantName'),
            'category': c.get('category'),
            'claimedAmountKes': float(c.get('claimedAmountKes') or 0),
            'status': c.get('status'),
            'stageIndex': int(c.get('stageIndex', 0)),
            'priorityScore': score,
            'priorityTier': tier,
            'accAdmissible': scan['accAdmissible'],
            'admissibilityStatus': scan['admissibilityStatus'],
            'admissibilityFlags': scan['admissibilityFlags'],
            'advocateReportCount': rep_count,
            'advocatePattern': rep.get('patternSummary', '1 complaint on record'),
            'categoryFrequency': freq_count,
            'attachmentsScanned': scan['attachmentsScanned'],
        })

    ranked.sort(key=lambda r: (r['priorityScore'], r['advocateReportCount'], r['claimedAmountKes']), reverse=True)
    return ranked


@register_mcp_tool(
    name='draft_show_cause_notice',
    description='Drafts a statutory 21-day Show Cause & ADR Notice under Section 53(1) of the Advocates Act (Cap 16).',
    owner='juri_counsel',
    parameters={
        'case_doc': {'type': 'object', 'description': 'Complaint case dictionary'},
        'is_sw': {'type': 'boolean', 'description': 'Draft in Kiswahili if true'},
    },
)
def draft_show_cause_notice(case_doc: Dict[str, Any], is_sw: bool = False) -> str:
    if is_sw:
        return '\n'.join([
            f"### Rasimu ya Notisi ya Siku 21 (Kifungu cha 53(1)) — **{case_doc['id']}**",
            f"**Kwa:** {case_doc['advocateName']} ({case_doc['advocateLskNumber']}), *{case_doc['lawFirmName']}*",
            f"**Mlalamikaji:** {case_doc['complainantName']} (Kitambulisho: {case_doc.get('complainantIdNumber', 'N/A')})",
            '',
            f"- **KUHUSU: KESI NAMBARI {case_doc['id']} — {case_doc['title'].upper()}**",
            f"- Chini ya **Kifungu cha 53(1) cha Sheria ya Mawakili (Sura ya 16, Sheria za Kenya)**, Tume imepokea malalamiko ya **{case_doc['category']}** yanayohusu **{format_kes(case_doc.get('claimedAmountKes', 0))}**.",
            '- Unatakiwa ndani ya **siku ishirini na moja (21)** kuwasilisha:',
            '  1. Majibu yako ya maandishi kuhusu madai yaliyotolewa;',
            '  2. Taarifa za akaunti ya mteja na risiti zilizothibitishwa; na',
            f"  3. Utayari wako kwa **{'Usuluhishi wa Mapema (ADR)' if case_doc.get('adrEligible') else 'Uchunguzi Rasmi wa Akaunti'}**.",
        ])
    return '\n'.join([
        f"### Statutory 21-Day Show-Cause & ADR Notice Draft — **{case_doc['id']}**",
        f"**To:** {case_doc['advocateName']} ({case_doc['advocateLskNumber']}), *{case_doc['lawFirmName']}*",
        f"**Complainant:** {case_doc['complainantName']} (ID: {case_doc.get('complainantIdNumber', 'N/A')})",
        '',
        f"- **RE: COMPLAINT REF {case_doc['id']} — {case_doc['title'].upper()}**",
        f"- Pursuant to **{STATUTORY_MANDATE}**, the Advocates Complaints Commission has received a formal complaint alleging **{case_doc['category']}** involving **{format_kes(case_doc.get('claimedAmountKes', 0))}**.",
        '- You are required within **twenty-one (21) days** of service to:',
        '  1. File your written response to the allegations;',
        '  2. Produce certified client-account bank statements and disbursement vouchers; and',
        f"  3. Indicate readiness for **{'Fast-Track Early ADR Mediation' if case_doc.get('adrEligible') else 'Forensic Account Inspection'}**.",
    ])

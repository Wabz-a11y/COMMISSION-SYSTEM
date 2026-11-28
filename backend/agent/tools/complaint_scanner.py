"""
Juri Citizen Intake & Attachment Scanner Tool
Scans complaint narrative, Help Form fields, and uploaded attachments (PDF/text/exhibit metadata),
extracts key legal/financial facts, ranks issue priority (0-100), determines ACC admissibility,
and dispatches a structured Intake Intelligence Brief over the A2A bus to Juri Counsel.
"""

import base64
import re
from typing import Any, Callable, Dict, List, Optional

from ..a2a_bus import a2a_bus
from ..guardrails import sanitize_untrusted_text
from .mcp_registry import register_mcp_tool


def _extract_attachment_text_preview(ev: Dict[str, Any], media_loader: Optional[Callable[[str], Optional[Dict[str, Any]]]] = None) -> str:
    """Safely inspect attachment metadata and extract any printable ASCII/UTF-8 text from PDF/text bytes."""
    snippets: List[str] = []
    if ev.get('name'):
        snippets.append(str(ev['name']))
    if ev.get('documentCategory'):
        snippets.append(f"[{ev['documentCategory']}]")
    if ev.get('ocrExtractedSummary'):
        snippets.append(str(ev['ocrExtractedSummary']))

    # If media_loader is supplied and URL references /api/media/<id>, extract real PDF text or printable text
    url = str(ev.get('url') or '')
    m = re.search(r'/api/media/([a-zA-Z0-9_-]+)', url)
    if m and media_loader:
        try:
            doc = media_loader(m.group(1))
            if doc and doc.get('data_b64'):
                raw = base64.b64decode(doc['data_b64'])
                fname = str(doc.get('name') or ev.get('name') or '').lower()
                mime = str(doc.get('mimeType') or ev.get('mimeType') or '').lower()
                extracted_pdf_text = ''
                if mime == 'application/pdf' or fname.endswith('.pdf'):
                    try:
                        import io
                        from pypdf import PdfReader

                        reader = PdfReader(io.BytesIO(raw))
                        pages_txt = []
                        for page in reader.pages[:4]:
                            txt = (page.extract_text() or '').strip()
                            if txt:
                                pages_txt.append(txt)
                        extracted_pdf_text = ' '.join(pages_txt).strip()
                    except Exception:
                        extracted_pdf_text = ''
                if extracted_pdf_text:
                    snippets.append(extracted_pdf_text[:700])
                else:
                    printable = re.findall(rb'[A-Za-z0-9.,:/\-@ ]{6,}', raw[:120_000])
                    if printable:
                        joined = ' '.join(p.decode('ascii', errors='ignore') for p in printable[:40])
                        if joined.strip():
                            snippets.append(joined[:400])
        except Exception:
            pass
    return ' '.join(snippets).strip()


def _detect_outside_remit(text_lower: str) -> Optional[Dict[str, str]]:
    if any(k in text_lower for k in ('judge ', 'magistrate', 'judicial officer', 'kadhi', 'court staff', 'court clerk', 'deputy registrar')) and 'advocate' not in text_lower:
        return {
            'admissible': False,
            'reason': 'Complaint appears directed at a Judge, Magistrate, or Court Staff (outside ACC s.53(1) remit).',
            'referral': 'Judicial Service Commission (JSC) / Office of the Judiciary Ombudsman',
        }
    if any(k in text_lower for k in ('state counsel', 'public prosecutor', 'odpp', 'attorney general staff')) and 'private advocate' not in text_lower:
        return {
            'admissible': False,
            'reason': 'The Advocates Complaints Commission does not handle complaints against State Counsel.',
            'referral': 'Office of the Attorney General (OAG) / Public Service Commission / ODPP',
        }
    if any(k in text_lower for k in ('police officer', 'ocs ', 'dci ', 'police brutality')) and 'advocate' not in text_lower:
        return {
            'admissible': False,
            'reason': 'Complaint appears directed at Police officers (outside ACC s.53(1) remit).',
            'referral': 'Independent Policing Oversight Authority (IPOA)',
        }
    return None


@register_mcp_tool(
    name='scan_complaint_and_attachments',
    description=(
        'Scans a citizen complaint narrative, Help Form details, and uploaded attachments; '
        'extracts key facts (amounts, dates, LSK/P.105 numbers, court references), ranks priority (0-100), '
        'assesses ACC statutory admissibility, and dispatches an Intake Brief to Juri Counsel.'
    ),
    owner='juri_citizen',
    parameters={
        'case_doc': {'type': 'object', 'description': 'Complaint case dictionary'},
        'publish_to_counsel': {'type': 'boolean', 'description': 'Whether to send scan brief to Juri Counsel via A2A bus'},
    },
)
def scan_complaint_and_attachments(
    case_doc: Dict[str, Any],
    media_loader: Optional[Callable[[str], Optional[Dict[str, Any]]]] = None,
    publish_to_counsel: bool = True,
) -> Dict[str, Any]:
    case_id = str(case_doc.get('id') or 'UNASSIGNED')
    narrative = sanitize_untrusted_text(str(case_doc.get('narrative') or ''), max_len=3000)
    hf = case_doc.get('helpFormDetails') or {}
    work_desc = sanitize_untrusted_text(str(hf.get('workInstructedDescription') or ''), max_len=1500)
    work_status = sanitize_untrusted_text(str(hf.get('workStatusSoFar') or ''), max_len=1500)
    evidence = case_doc.get('evidence') or []

    # 1. Scan attachments
    scanned_attachments: List[Dict[str, Any]] = []
    attachment_text_parts: List[str] = []
    for ev in evidence:
        preview = _extract_attachment_text_preview(ev, media_loader=media_loader)
        attachment_text_parts.append(preview)
        scanned_attachments.append({
            'name': ev.get('name', 'Exhibit'),
            'category': ev.get('documentCategory', 'Supporting Exhibit'),
            'type': ev.get('type', 'pdf'),
            'extractedPreview': preview[:220],
        })

    combined_text = ' '.join([narrative, work_desc, work_status, *attachment_text_parts])
    text_lower = combined_text.lower()

    # 2. Extract structured entities from text + attachments
    extracted_kes = re.findall(r'(?:kes|kshs?\.?)\s*([0-9][0-9,]*(?:\.[0-9]+)?)', combined_text, flags=re.I)
    extracted_lsk = sorted(set(re.findall(r'(?:P\.105/\d+/\d+|LSK/\d{2,4}/\d+)', combined_text, flags=re.I)))
    extracted_dates = sorted(set(re.findall(r'\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{2,4})\b', combined_text)))
    extracted_suits = sorted(set(re.findall(r'(?:ELC|HCCC|CMCC|HC|Misc\.?)\s*(?:No\.?|Case)?\s*[0-9]+(?:\s+of\s+\d{4}|/\d{4})', combined_text, flags=re.I)))

    claimed_amount = float(case_doc.get('claimedAmountKes') or 0)
    category = str(case_doc.get('category') or 'Withholding Client Funds')

    # 3. Assess ACC Statutory Admissibility / Jurisdiction
    sued_for_fees = str(hf.get('suedForUnpaidFees') or 'No').strip()
    before_court = str(hf.get('alreadyBeforeCourtOrTribunal') or 'No').strip()
    on_behalf = bool(hf.get('onBehalfOfAnother'))
    authorised = str(hf.get('authorisedOnBehalf') or 'Yes').strip()

    admissibility_flags: List[str] = []
    admissible = True
    admissibility_status = 'Admissible under Section 53(1) Cap 16'
    recommended_referral = None

    outside = _detect_outside_remit(text_lower)
    if outside:
        admissible = False
        admissibility_status = 'Outside ACC Statutory Remit'
        admissibility_flags.append(outside['reason'])
        recommended_referral = outside['referral']

    if sued_for_fees == 'Yes':
        admissible = False
        admissibility_status = 'Jurisdiction Blocked — Advocate Sued for Unpaid Fees (Q11i)'
        admissibility_flags.append(
            f"Advocate commenced legal proceedings for unpaid legal fees ({hf.get('suedCommencementDate') or 'date unspecified'}). Generally ACC cannot handle this complaint."
        )

    if before_court == 'Yes':
        admissible = False
        admissibility_status = 'Jurisdiction Review Required — Sub Judice (Court/Tribunal)'
        admissibility_flags.append(
            f"Matter already before a Court or Advocates Disciplinary Tribunal ({hf.get('alreadyBeforeCourtDetails') or 'details pending'})."
        )

    if on_behalf and authorised == 'No':
        admissibility_flags.append('Missing written authorization (Q7c) for complaining on behalf of another person.')

    # 4. Compute Composite Priority Score (0-100)
    score = 35
    if claimed_amount >= 1_000_000:
        score += 35
    elif claimed_amount >= 300_000:
        score += 22
    elif claimed_amount > 0:
        score += 10

    if category in ('Withholding Client Funds', 'Failure to Maintain Separate Client Account / Co-mingling', 'Dishonoring Professional Undertaking'):
        score += 20
    elif category in ('Failure to Account', 'Acting Without Instructions', 'Conflict of Interest'):
        score += 12
    else:
        score += 6

    if len(evidence) >= 2:
        score += 8
    elif len(evidence) == 1:
        score += 4

    if not admissible:
        score = max(15, score - 25)

    priority_score = min(100, max(10, score))
    if priority_score >= 80:
        priority_tier = 'Critical'
    elif priority_score >= 60:
        priority_tier = 'High'
    elif priority_score >= 40:
        priority_tier = 'Medium'
    else:
        priority_tier = 'Standard'

    scan_result = {
        'caseId': case_id,
        'scannedBy': 'juri_citizen',
        'priorityScore': priority_score,
        'priorityTier': priority_tier,
        'accAdmissible': admissible,
        'admissibilityStatus': admissibility_status,
        'admissibilityFlags': admissibility_flags,
        'recommendedReferral': recommended_referral,
        'category': category,
        'claimedAmountKes': claimed_amount,
        'advocateName': case_doc.get('advocateName', ''),
        'advocateLskNumber': case_doc.get('advocateLskNumber', ''),
        'complainantName': case_doc.get('complainantName', ''),
        'attachmentsScanned': len(scanned_attachments),
        'attachments': scanned_attachments,
        'extractedEntities': {
            'kesMentions': extracted_kes[:5],
            'lskOrP105Numbers': extracted_lsk[:5],
            'datesMentioned': extracted_dates[:6],
            'courtSuitRefs': extracted_suits[:4],
        },
    }

    if publish_to_counsel:
        a2a_bus.publish(
            sender='juri_citizen',
            recipient='juri_counsel',
            message_type='ESCALATION_ALERT' if priority_tier == 'Critical' or not admissible else 'INTAKE_SCAN_BRIEF',
            case_id=case_id,
            summary=(
                f"Scanned {case_id} ({case_doc.get('advocateName', 'Respondent')}): "
                f"Priority {priority_tier} ({priority_score}/100) • {admissibility_status} • "
                f"{len(scanned_attachments)} exhibit(s) scanned."
            ),
            payload=scan_result,
        )

    return scan_result

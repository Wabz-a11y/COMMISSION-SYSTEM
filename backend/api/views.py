import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import uuid
from datetime import datetime, timezone
from django.http import HttpResponse, JsonResponse
from django.views.decorators.clickjacking import xframe_options_exempt
from django.views.decorators.csrf import csrf_exempt

from .agent_service import (
    a2a_bus,
    assess_submitted_complaint,
    curate_counsel_brief,
    format_kes,
    get_active_model,
    get_elevenlabs_voice_session,
    has_llm_api_key,
    list_available_models,
    list_mcp_tools,
    process_juri_chat_query,
    run_juri_triage,
    scan_complaint_and_attachments,
    set_active_model,
)
from .auth_utils import create_commission_jwt, extract_bearer_user, hash_password, verify_password
from .database import (
    ALL_COMMISSION_PERMISSIONS,
    get_commission_db,
    get_db,
    get_storage_mode,
    strip_mongo_id,
)
from .lsk_service import search_lsk_advocates_live
from .constants import CASE_STAGES, INITIAL_CITIZEN_PROFILE
from services.delivery_queue import dispatch_with_outbox
from services.email_service import get_email_service_status, send_generic_email
from services.sms_service import get_sms_service_status, normalize_kenyan_phone
from services.notification_dispatcher import (
    dispatch_case_updated_notifications,
    dispatch_certificate_decision_notifications,
    dispatch_certificate_requested_notifications,
    dispatch_complaint_filed_notifications,
    dispatch_official_notice_sync,
    dispatch_staff_welcome_notification,
    dispatch_test_notifications_sync,
    get_notification_channels_status,
    list_undelivered_notifications,
    retry_undelivered_notifications,
)

STAGE_LABELS = [st['label'] for st in CASE_STAGES]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')


def _json_body(request) -> dict:
    try:
        if not request.body:
            return {}
        return json.loads(request.body.decode('utf-8'))
    except Exception:
        return {}


def _record_audit(actor: str, portal: str, action: str, summary: str, case_id: str = ''):
    comm_db = get_commission_db()
    comm_db.audit_logs.insert_one({
        'id': f'audit-{int(time.time() * 1000)}-{uuid.uuid4().hex[:5]}',
        'timestamp': _now_iso(),
        'actor': actor,
        'portal': portal,
        'action': action,
        'caseId': case_id,
        'summary': summary,
    })


def _active_channels_for_profile(profile: dict) -> list:
    channels = (profile or {}).get('notification_settings', {}).get('channels', {})
    out = []
    for k, active in channels.items():
        if active:
            out.append('In-App' if k == 'in_app' else k.upper())
    return out or ['In-App']


# ==============================================================================
# 1. HEALTH & METADATA
# ==============================================================================
def health_view(request):
    db = get_db()
    return JsonResponse({
        'status': 'healthy',
        'service': 'acc-dejury-django-backend',
        'storage': get_storage_mode(),
        'counts': {
            'complaints': db.complaints.count_documents({}),
            'advocates': db.advocates.count_documents({}),
            'notifications': db.notifications.count_documents({}),
        },
        'timestamp': _now_iso(),
    })


def _normalize_advocate_name(name: str) -> str:
    cleaned = re.sub(r'\b(adv\.?|advocate|sc|mr\.?|mrs\.?|ms\.?|dr\.?)\b', '', str(name or ''), flags=re.IGNORECASE)
    return re.sub(r'\s+', ' ', cleaned).strip().lower()


def _normalize_lsk_code(code: str) -> str:
    c = str(code or '').strip().lower()
    if not c or c in ('lsk/pending', 'n/a', 'na', 'pending', 'unknown', 'none'):
        return ''
    return c


def _lookup_advocate_via_lsk_curl(
    advocate_name: str,
    lsk_number: str = '',
    complaints: list = None,
) -> dict:
    """
    Query the live LSK public directory via curl (`search_lsk_advocates_live`) to enrich
    an advocate's canonical P.105/practice number, law firm, town, and practising status.
    Never raises — returns a clean structured summary even if LSK is temporarily unreachable.
    """
    checked_at = _now_iso()
    norm_lsk = _normalize_lsk_code(lsk_number)
    norm_name = _normalize_advocate_name(advocate_name)
    queries = []
    if norm_lsk and len(norm_lsk) >= 3:
        queries.append(lsk_number.strip())
    if norm_name and len(norm_name) >= 3:
        queries.append(re.sub(r'\b(adv\.?|advocate)\b', '', advocate_name or '', flags=re.IGNORECASE).strip())

    for q_term in queries:
        if len(q_term) < 2:
            continue
        try:
            res = search_lsk_advocates_live(q_term, page=1, complaints=complaints or [])
            matches = res.get('advocates') or []
            if not matches:
                continue

            # Pick best match: exact LSK/P.105 match first, else closest name match
            best = None
            for m in matches:
                m_lsks = {
                    _normalize_lsk_code(m.get('p105Number', '')),
                    _normalize_lsk_code(m.get('practiceNumber', '')),
                    _normalize_lsk_code(m.get('lskNumber', '')),
                }
                m_lsks.discard('')
                if norm_lsk and norm_lsk in m_lsks:
                    best = m
                    break
            if not best and norm_name:
                for m in matches:
                    m_name = _normalize_advocate_name(m.get('name', ''))
                    if m_name and (norm_name == m_name or norm_name in m_name or m_name in norm_name):
                        best = m
                        break
            if not best:
                best = matches[0]

            return {
                'verified': True,
                'source': res.get('source', 'LSK Live Public Registry'),
                'matchedName': best.get('name') or advocate_name,
                'p105Number': best.get('p105Number') or '',
                'practiceNumber': best.get('practiceNumber') or '',
                'lskNumber': best.get('lskNumber') or best.get('p105Number') or lsk_number,
                'lawFirm': best.get('lawFirm') or '',
                'town': best.get('town') or '',
                'practicingStatus': best.get('practicingStatus') or 'Unknown',
                'practicingYear': str(best.get('practicingYear') or ''),
                'specialties': best.get('specialties') or [],
                'checkedAt': checked_at,
            }
        except Exception:
            continue

    return {
        'verified': False,
        'source': 'LSK Live Public Registry',
        'matchedName': advocate_name,
        'p105Number': lsk_number if norm_lsk else '',
        'practiceNumber': '',
        'lskNumber': lsk_number,
        'lawFirm': '',
        'town': '',
        'practicingStatus': 'Unverified',
        'practicingYear': '',
        'specialties': [],
        'checkedAt': checked_at,
    }


def _find_possible_duplicate(
    existing_cases: list,
    complainant_id: str,
    advocate_lsk: str,
    advocate_name: str,
    lsk_info: dict = None,
):
    cid = (complainant_id or '').strip().lower()
    candidate_lsks = {
        _normalize_lsk_code(advocate_lsk),
        _normalize_lsk_code((lsk_info or {}).get('p105Number', '')),
        _normalize_lsk_code((lsk_info or {}).get('practiceNumber', '')),
        _normalize_lsk_code((lsk_info or {}).get('lskNumber', '')),
    }
    candidate_lsks.discard('')
    candidate_names = {
        _normalize_advocate_name(advocate_name),
        _normalize_advocate_name((lsk_info or {}).get('matchedName', '')),
    }
    candidate_names.discard('')

    if not cid:
        return None
    for c in existing_cases:
        c_cid = str(c.get('complainantIdNumber') or '').strip().lower()
        if c_cid != cid:
            continue
        c_lsk = _normalize_lsk_code(c.get('advocateLskNumber', ''))
        c_lsk_meta = c.get('lskVerification') or {}
        c_lsk_set = {
            c_lsk,
            _normalize_lsk_code(c_lsk_meta.get('p105Number', '')),
            _normalize_lsk_code(c_lsk_meta.get('practiceNumber', '')),
            _normalize_lsk_code(c_lsk_meta.get('lskNumber', '')),
        }
        c_lsk_set.discard('')
        c_adv = _normalize_advocate_name(c.get('advocateName', ''))

        same_lsk = bool(candidate_lsks and c_lsk_set and (candidate_lsks & c_lsk_set))
        same_adv = bool(
            c_adv
            and any(cn and (cn in c_adv or c_adv in cn) for cn in candidate_names)
        )
        if same_lsk or same_adv:
            return {
                'possibleDuplicateOf': c.get('id'),
                'reason': (
                    f"Existing complaint {c.get('id')} already filed by ID {complainant_id} "
                    f"against {c.get('advocateName')} ({c.get('status')})."
                ),
            }
    return None


def _allocate_counsel_by_workload(existing_cases: list, urgency: str) -> str:
    """Assign complaint to the active State Counsel / Mediator with the lowest open caseload."""
    try:
        comm_db = get_commission_db()
        staff_list = [
            strip_mongo_id(s)
            for s in comm_db.staff.find({})
            if s.get('status', 'active') == 'active'
            and any(k in str(s.get('role') or '').lower() for k in ('counsel', 'mediator', 'commissioner'))
        ]
    except Exception:
        staff_list = []

    if not staff_list:
        return (
            'Lydia Ochako (ACC Deputy Chief State Counsel)'
            if urgency == 'Critical'
            else 'ACC Intake & ADR Triage Desk'
        )

    open_counts = {}
    for s in staff_list:
        label = f"{s.get('name')} ({s.get('role')})"
        open_counts[label] = 0
    for c in existing_cases:
        if int(c.get('stageIndex') or 0) >= 4:
            continue
        assigned = str(c.get('assignedCounsel') or '')
        for label in open_counts:
            if label == assigned or (label.split(' (')[0] and label.split(' (')[0].lower() in assigned.lower()):
                open_counts[label] += 1
                break

    best_label = min(open_counts.items(), key=lambda kv: kv[1])[0]
    return best_label


# ==============================================================================
# 2. COMPLAINTS CRUD (SHARED BY USER FRONTEND & COMMISSION PORTAL)
# ==============================================================================
@csrf_exempt
def check_duplicate_complaint_view(request):
    """Pre-submission duplicate check matching Complainant ID + Advocate LSK/Name (enriched via LSK curl)."""
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    body = _json_body(request)
    db = get_db()
    existing = [strip_mongo_id(c) for c in db.complaints.find({})]
    adv_name = (body.get('advocateName') or '').strip()
    adv_lsk = (body.get('advocateLskNumber') or '').strip()
    lsk_info = _lookup_advocate_via_lsk_curl(adv_name, adv_lsk, complaints=existing)
    dup = _find_possible_duplicate(
        existing,
        complainant_id=body.get('complainantIdNumber', ''),
        advocate_lsk=adv_lsk,
        advocate_name=adv_name,
        lsk_info=lsk_info,
    )
    return JsonResponse({
        'isDuplicate': bool(dup),
        'duplicateWarning': dup,
        'lskVerification': lsk_info,
    })


@csrf_exempt
def complaints_collection_view(request):
    db = get_db()
    authed_citizen = _extract_citizen_user(request)

    if request.method == 'GET':
        if authed_citizen:
            uid = authed_citizen['user_id']
            u_email = (authed_citizen.get('email') or '').strip()
            if u_email:
                query_filter = {
                    '$or': [
                        {'ownerUserId': uid},
                        {
                            'ownerUserId': {'$in': ['', None]},
                            'complainantEmail': {'$regex': f'^{re.escape(u_email)}$', '$options': 'i'},
                        },
                    ]
                }
            else:
                query_filter = {'ownerUserId': uid}
        else:
            query_filter = {}
        items = list(db.complaints.find(query_filter).sort('submittedAt', -1))
        cleaned = [strip_mongo_id(i) for i in items]
        return JsonResponse({'complaints': cleaned})

    if request.method == 'POST':
        body = _json_body(request)
        advocates = [strip_mongo_id(a) for a in db.advocates.find({})]
        owner_uid = authed_citizen['user_id'] if authed_citizen else ''
        profile_uid = owner_uid or 'dejury_portal_guest'
        profile = strip_mongo_id(db.profiles.find_one({'user_id': profile_uid})) or INITIAL_CITIZEN_PROFILE

        now = _now_iso()
        case_id = body.get('id') or f"ACC-2026-{4200 + int(time.time()) % 5500}"
        tracking_number = body.get('trackingNumber') or f"TRK-2026-{uuid.uuid4().hex[:6].upper()}"
        claimed = float(body.get('claimedAmountKes') or 0)
        narrative = (body.get('narrative') or '').strip()
        advocate_name = (body.get('advocateName') or '').strip()
        advocate_lsk = (body.get('advocateLskNumber') or 'LSK/PENDING').strip()
        matter_type = body.get('legalMatterType') or 'Conveyancing / Land Sale Proceeds'
        evidence = body.get('evidence') or []
        if len(evidence) > MAX_ATTACHMENTS_PER_COMPLAINT:
            return JsonResponse(
                {'error': f'Maximum of {MAX_ATTACHMENTS_PER_COMPLAINT} attachments allowed per complaint.'},
                status=400,
            )

        triage = run_juri_triage(
            narrative=narrative,
            claimed_amount_kes=claimed,
            advocate_name=advocate_name,
            advocate_lsk_number=advocate_lsk,
            legal_matter_type=matter_type,
            evidence_count=len(evidence),
            advocates=advocates,
            help_form_details=body.get('helpFormDetails'),
        )

        category = body.get('category') or triage['suggestedCategory']
        urgency = body.get('urgency') or triage['urgency']
        adr_eligible = body.get('adrEligible') if 'adrEligible' in body else triage['adrEligible']
        adr_status = body.get('adrStatus') or (
            'Recommended for Early ADR' if adr_eligible else 'Formal Investigation Required'
        )
        channels = _active_channels_for_profile(profile)
        complainant_name = (body.get('complainantName') or 'Complainant').strip()

        if not evidence:
            evidence = [{
                'id': f'ev-auto-{int(time.time() * 1000)}',
                'name': 'ACC_Help_Form_Signed.pdf',
                'type': 'pdf',
                'mimeType': 'application/pdf',
                'sizeBytes': 210000,
                'uploadedAt': now,
                'url': '#signed-form',
                'documentCategory': 'Sworn Affidavit',
                'ocrVerified': True,
                'ocrExtractedSummary': f'Signed Official ACC Help Form ({complainant_name})',
            }]

        all_existing_for_intake = [strip_mongo_id(c) for c in db.complaints.find({})]
        lsk_info = _lookup_advocate_via_lsk_curl(advocate_name, advocate_lsk, complaints=all_existing_for_intake)
        if lsk_info.get('verified'):
            if not _normalize_lsk_code(advocate_lsk):
                advocate_lsk = lsk_info.get('p105Number') or lsk_info.get('lskNumber') or advocate_lsk
            resolved_firm = (body.get('lawFirmName') or '').strip() or lsk_info.get('lawFirm') or f'{advocate_name} Advocates'
        else:
            resolved_firm = (body.get('lawFirmName') or f'{advocate_name} Advocates').strip()

        dup_warning = _find_possible_duplicate(
            all_existing_for_intake,
            complainant_id=(body.get('complainantIdNumber') or '').strip(),
            advocate_lsk=advocate_lsk,
            advocate_name=advocate_name,
            lsk_info=lsk_info,
        )
        intake_channel = (body.get('intakeChannel') or 'Online').strip()
        if intake_channel not in ('Online', 'Walk-In', 'Email', 'Outreach'):
            intake_channel = 'Online'
        allocated_counsel = (body.get('assignedCounsel') or '').strip() or _allocate_counsel_by_workload(
            all_existing_for_intake, urgency
        )

        new_case = {
            'id': case_id,
            'ownerUserId': owner_uid,
            'trackingNumber': tracking_number,
            'currentDivision': 'Review & Investigation Division',
            'title': (body.get('title') or f'{category} ({matter_type})').strip(),
            'complainantName': complainant_name,
            'complainantIdNumber': (body.get('complainantIdNumber') or '').strip(),
            'complainantPhone': (body.get('complainantPhone') or '').strip(),
            'complainantEmail': (body.get('complainantEmail') or '').strip(),
            'complainantCounty': (body.get('complainantCounty') or '').strip(),
            'advocateName': advocate_name,
            'advocateLskNumber': advocate_lsk,
            'lawFirmName': resolved_firm,
            'lskVerification': lsk_info,
            'legalMatterType': matter_type,
            'category': category,
            'claimedAmountKes': claimed,
            'recoveredAmountKes': float(body.get('recoveredAmountKes') or 0),
            'incidentDate': body.get('incidentDate') or now[:10],
            'submittedAt': now,
            'updatedAt': now,
            'stageIndex': 0,
            'status': 'Intake & Initial Review',
            'urgency': urgency,
            'assignedCounsel': allocated_counsel,
            'intakeChannel': intake_channel,
            'duplicateWarning': dup_warning,
            'reviewOutcome': 'Pending Review',
            'approvalStatus': 'Draft',
            'narrative': narrative,
            'adrEligible': bool(adr_eligible),
            'adrStatus': adr_status,
            'aiSummaryBrief': body.get('aiSummaryBrief') or triage['executiveBrief'],
            'helpFormDetails': body.get('helpFormDetails'),
            'evidence': evidence,
            'timeline': body.get('timeline') or [{
                'id': f'tl-{int(time.time() * 1000)}',
                'stageIndex': 0,
                'title': 'Complaint Submitted via Official ACC Help Form',
                'description': f'Classified under "{category}" ({urgency} priority • {format_kes(claimed)}). {adr_status}.',
                'timestamp': now,
                'actor': complainant_name,
                'channelNotified': channels,
            }],
        }

        # ── Step 1: Juri Citizen processes complaint + evidence, checks ACC jurisdiction,
        #            ranks priority, curates citizen next steps, and dispatches A2A handoff to Juri Counsel.
        # ── Step 2: Juri Counsel independently verifies Juri Citizen's findings and curates
        #            the Commission executive summary & action plan.
        citizen_assessment = None
        counsel_brief = None
        try:
            all_existing = [strip_mongo_id(c) for c in db.complaints.find({})]
            citizen_assessment = assess_submitted_complaint(
                new_case,
                media_loader=lambda mid: db.media_files.find_one({'id': mid}),
                publish_to_counsel=True,
            )
            counsel_brief = curate_counsel_brief(
                new_case,
                citizen_assessment=citizen_assessment,
                advocates=advocates,
                all_complaints=all_existing,
            )
            new_case['juriCitizenAssessment'] = citizen_assessment
            new_case['juriCounselBrief'] = counsel_brief
            new_case['urgency'] = counsel_brief.get('priorityTier') or citizen_assessment.get('priorityTier') or urgency
            urgency = new_case['urgency']
            new_case['adrEligible'] = bool(counsel_brief.get('adrEligible', adr_eligible))
            adr_status = (
                'Recommended for Early ADR'
                if new_case['adrEligible']
                else (
                    'Jurisdictional Review Required'
                    if not citizen_assessment.get('accJurisdictionValid', True)
                    else 'Formal Investigation Required'
                )
            )
            new_case['adrStatus'] = adr_status
            new_case['aiSummaryBrief'] = counsel_brief.get('executiveSummary') or citizen_assessment.get('summary') or new_case['aiSummaryBrief']
            if urgency == 'Critical':
                new_case['assignedCounsel'] = 'Lydia Ochako (ACC Deputy Chief State Counsel)'
        except Exception as exc:
            print(f'[ACC-Backend] Juri Citizen/Counsel intake pipeline fallback ({exc})')

        db.complaints.insert_one(new_case)

        # Automatically use the complaint form's saved email & phone (+ automatic In-App) for notifications
        form_email = (new_case.get('complainantEmail') or '').strip()
        form_phone = (new_case.get('complainantPhone') or '').strip()
        auto_channels = ['In-App']
        if form_phone:
            auto_channels.append('SMS')
        if form_email:
            auto_channels.append('Email')
        channels = auto_channels

        if form_email or form_phone:
            db.profiles.update_one(
                {'user_id': profile_uid},
                {
                    '$set': {
                        'name': complainant_name,
                        'email': form_email or profile.get('email', ''),
                        'phone': form_phone or profile.get('phone', ''),
                        'notification_settings.phone_number': form_phone or profile.get('notification_settings', {}).get('phone_number', ''),
                        'notification_settings.custom_email': form_email or profile.get('notification_settings', {}).get('custom_email', ''),
                        'notification_settings.channels.in_app': True,
                        'notification_settings.channels.sms': bool(form_phone),
                        'notification_settings.channels.email': bool(form_email),
                    }
                },
                upsert=True,
            )

        # Increment active complaints count on matched advocate
        for adv in advocates:
            if (advocate_lsk and adv.get('lskNumber', '').lower() == advocate_lsk.lower()) or (
                advocate_name and advocate_name.lower() in adv.get('name', '').lower()
            ):
                new_cnt = int(adv.get('activeComplaintsCount', 0)) + 1
                db.advocates.update_one(
                    {'id': adv['id']},
                    {
                        '$set': {
                            'activeComplaintsCount': new_cnt,
                            'repeatOffenderFlag': new_cnt >= 3 or bool(adv.get('repeatOffenderFlag')),
                        }
                    },
                )
                break

        notif_id = f'notif-{int(time.time() * 1000)}'
        # Dispatch real Email (via email-api + SMTP fallback) and SMS (via TalkSasa) with persistent outbox
        dispatch_result = dispatch_complaint_filed_notifications(
            new_case,
            profile=profile,
            notification_id=notif_id,
        )
        if dispatch_result.get('channelsDispatched'):
            channels = dispatch_result['channelsDispatched']

        is_valid_for_acc = (citizen_assessment or {}).get('accJurisdictionValid', True)
        citizen_verdict = (citizen_assessment or {}).get('jurisdictionVerdict') or ''
        citizen_next_steps = (citizen_assessment or {}).get('nextStepsForComplainant') or []
        first_step_note = f" Next step: {citizen_next_steps[0]}" if citizen_next_steps else ''

        if not is_valid_for_acc:
            notif_title = f'Jurisdiction Review Alert: {case_id}'
            notif_message = (
                f'Juri Citizen reviewed your complaint ({case_id}) and flagged that it may fall outside '
                f'the ACC mandate: {citizen_verdict}.{first_step_note}'
            )
            notif_type = 'warning'
        else:
            notif_title = f'Complaint Registered & Reviewed: {case_id}'
            notif_message = (
                f'Your complaint "{new_case["title"]}" against {advocate_name} '
                f'({format_kes(claimed)}) has been ranked {urgency} priority. {adr_status}.{first_step_note}'
            )
            notif_type = 'success'

        notif = {
            'id': notif_id,
            'recipientUserId': owner_uid,
            'title': notif_title,
            'message': notif_message,
            'time': now,
            'type': notif_type,
            'read': False,
            'caseId': case_id,
            'channelsDispatched': channels,
            'deliveryReport': dispatch_result.get('deliveryReport', {}),
        }
        db.notifications.insert_one(notif)

        # Create isolated Commission staff notification with Juri Counsel's verified summary & action prompt
        assigned_staff_id = _find_staff_id_by_name(new_case.get('assignedCounsel', '')) or 'staff-root-admin'
        counsel_summary = (counsel_brief or {}).get('executiveSummary') or ''
        counsel_track = (counsel_brief or {}).get('recommendedTrack') or adr_status
        _create_staff_notification(
            recipient_id=assigned_staff_id,
            title=f'Verify & Process New Complaint ({case_id} • {urgency})',
            message=(
                f'Juri Counsel verified {case_id} ({complainant_name} vs {advocate_name} • {category}). '
                f'Recommended track: {counsel_track}. '
                f'{counsel_summary[:180] if counsel_summary else "Please verify particulars and begin processing."}'
            ),
            notif_type='warning' if (urgency == 'Critical' or not is_valid_for_acc) else 'info',
            case_id=case_id,
        )

        _record_audit(
            actor=complainant_name,
            portal='citizen',
            action='COMPLAINT_SUBMITTED',
            case_id=case_id,
            summary=f'Citizen filed {case_id} against {advocate_name} ({format_kes(claimed)} • {urgency} urgency).',
        )

        return JsonResponse({'complaint': strip_mongo_id(new_case), 'notification': strip_mongo_id(notif)}, status=201)

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def refresh_complaint_brief_view(request, case_id: str):
    """Run Juri Citizen + Juri Counsel on an existing complaint to generate fresh structured briefs."""
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    db = get_db()
    existing = strip_mongo_id(db.complaints.find_one({'id': case_id}))
    if not existing:
        return JsonResponse({'error': f'Case {case_id} not found'}, status=404)

    advocates = [strip_mongo_id(a) for a in db.advocates.find({})]
    all_complaints = [strip_mongo_id(c) for c in db.complaints.find({})]

    citizen_assessment = assess_submitted_complaint(
        existing,
        media_loader=lambda mid: db.media_files.find_one({'id': mid}),
        publish_to_counsel=True,
    )
    counsel_brief = curate_counsel_brief(
        existing,
        citizen_assessment=citizen_assessment,
        advocates=advocates,
        all_complaints=all_complaints,
    )

    now = _now_iso()
    updates = {
        'updatedAt': now,
        'juriCitizenAssessment': citizen_assessment,
        'juriCounselBrief': counsel_brief,
        'aiSummaryBrief': counsel_brief.get('executiveSummary') or citizen_assessment.get('summary') or existing.get('aiSummaryBrief', ''),
        'urgency': counsel_brief.get('priorityTier') or citizen_assessment.get('priorityTier') or existing.get('urgency', 'Standard'),
    }
    db.complaints.update_one({'id': case_id}, {'$set': updates})
    updated_doc = strip_mongo_id(db.complaints.find_one({'id': case_id}))
    return JsonResponse({'complaint': updated_doc})


def _has_commission_acted(case_doc: dict) -> bool:
    if case_doc.get('commissionActed'):
        return True
    if int(case_doc.get('stageIndex') or 0) > 0:
        return True
    for ev in (case_doc.get('timeline') or []):
        title = str(ev.get('title') or '').lower()
        actor = str(ev.get('actor') or '').lower()
        if (
            title.startswith('commission')
            or title.startswith('acc commission')
            or title.startswith('official commission')
            or title.startswith('advanced to stage')
            or title.startswith('adr consent')
            or any(role in actor for role in ('counsel', 'commissioner', 'administrator', 'registry', 'mediator'))
        ):
            return True
    return False


@csrf_exempt
def abandon_complaint_view(request, case_id: str):
    """Allow a complainant to formally abandon / withdraw their active complaint so it does not proceed."""
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    db = get_db()
    existing = strip_mongo_id(db.complaints.find_one({'id': case_id}))
    if not existing:
        return JsonResponse({'error': f'Complaint {case_id} not found'}, status=404)

    authed_citizen = _extract_citizen_user(request)
    owner_uid = existing.get('ownerUserId') or ''
    if authed_citizen and owner_uid and owner_uid != authed_citizen['user_id']:
        return JsonResponse({'error': 'You are not authorized to abandon this complaint.'}, status=403)

    if existing.get('abandonedByComplainant'):
        return JsonResponse({'error': 'This complaint has already been abandoned.'}, status=400)
    if int(existing.get('stageIndex') or 0) >= 4:
        return JsonResponse({'error': 'Closed complaints cannot be abandoned.'}, status=400)

    body = _json_body(request)
    reason = (body.get('reason') or '').strip()
    if len(reason) < 5:
        return JsonResponse(
            {'error': 'Please provide a clear reason (at least 5 characters) for abandoning this complaint.'},
            status=400,
        )
    now = _now_iso()
    actor = (authed_citizen.get('name') if authed_citizen else existing.get('complainantName')) or 'Complainant'

    tribunal = dict(existing.get('tribunalRecord') or {})
    tribunal['disposition'] = 'Withdrawn'

    timeline_event = {
        'id': f'tl-abn-{int(time.time() * 1000)}',
        'stageIndex': 4,
        'title': 'Complaint Abandoned / Withdrawn by Complainant',
        'description': f'{actor} formally abandoned this complaint so it will not proceed further. Reason: {reason}',
        'timestamp': now,
        'actor': actor,
        'channelNotified': ['In-App', 'Email', 'SMS'],
    }

    updates = {
        'stageIndex': 4,
        'currentDivision': 'Closed / Archived',
        'status': 'Abandoned / Withdrawn by Complainant',
        'abandonedByComplainant': True,
        'abandonedAt': now,
        'abandonReason': reason,
        'tribunalRecord': tribunal,
        'updatedAt': now,
    }
    db.complaints.update_one(
        {'id': case_id},
        {'$set': updates, '$push': {'timeline': timeline_event}},
    )
    updated = strip_mongo_id(db.complaints.find_one({'id': case_id}))

    # Decrement activeComplaintsCount on matched advocate if > 0
    adv_lsk = (existing.get('advocateLskNumber') or '').strip().lower()
    adv_name = (existing.get('advocateName') or '').strip().lower()
    for adv in db.advocates.find({}):
        if (adv_lsk and str(adv.get('lskNumber') or '').strip().lower() == adv_lsk) or (
            adv_name and adv_name in str(adv.get('name') or '').lower()
        ):
            cur_active = int(adv.get('activeComplaintsCount') or 0)
            if cur_active > 0:
                db.advocates.update_one(
                    {'id': adv['id']},
                    {'$set': {'activeComplaintsCount': cur_active - 1}},
                )
            break

    # Notify complainant (In-App + Email + SMS)
    profile_uid = owner_uid or (authed_citizen['user_id'] if authed_citizen else 'dejury_portal_guest')
    profile = strip_mongo_id(db.profiles.find_one({'user_id': profile_uid})) or INITIAL_CITIZEN_PROFILE
    notif_id = f'notif-abn-{int(time.time() * 1000)}'
    dispatch_res = dispatch_case_updated_notifications(
        case=updated,
        title=f'Complaint Abandoned / Withdrawn — {case_id}',
        message=f'You have withdrawn complaint {case_id} against {existing.get("advocateName", "the advocate")}. The Commission has been notified and no further proceedings will occur.',
        actor=actor,
        profile=profile,
        notification_id=notif_id,
    )
    channels = dispatch_res.get('channelsDispatched') or ['In-App']
    user_notif = {
        'id': notif_id,
        'recipientUserId': owner_uid,
        'title': f'Complaint Abandoned / Withdrawn — {case_id}',
        'message': f'Your complaint {case_id} has been closed as Abandoned / Withdrawn. Reason: {reason}',
        'time': now,
        'type': 'warning',
        'read': False,
        'caseId': case_id,
        'channelsDispatched': channels,
    }
    db.notifications.insert_one(user_notif)

    # Notify assigned Commission State Counsel + Commission Admins immediately
    try:
        comm_db = get_commission_db()
        notified_ids = set()
        assigned_id = _find_staff_id_by_name(existing.get('assignedCounsel', ''))
        if assigned_id:
            _create_staff_notification(
                recipient_id=assigned_id,
                title=f'Case Abandoned by Complainant: {case_id}',
                message=f'{actor} abandoned complaint {case_id} against {existing.get("advocateName", "Advocate")}. Reason: {reason}',
                notif_type='warning',
                case_id=case_id,
            )
            notified_ids.add(assigned_id)
        for s in comm_db.staff.find({}):
            sid = s.get('id', '')
            if not sid or sid in notified_ids or s.get('status', 'active') != 'active':
                continue
            if bool(s.get('is_main_admin')) or s.get('access_level') == 'full':
                _create_staff_notification(
                    recipient_id=sid,
                    title=f'Case Abandoned by Complainant: {case_id}',
                    message=f'{actor} abandoned complaint {case_id} against {existing.get("advocateName", "Advocate")}. Reason: {reason}',
                    notif_type='warning',
                    case_id=case_id,
                )
    except Exception:
        pass

    _record_audit(
        actor=actor,
        portal='citizen',
        action='COMPLAINT_ABANDONED',
        case_id=case_id,
        summary=f'{actor} abandoned/withdrew complaint {case_id} against {existing.get("advocateName", "Advocate")}. Reason: {reason}',
    )

    return JsonResponse({
        'complaint': updated,
        'notification': strip_mongo_id(user_notif),
        'channelsDispatched': channels,
    })


@csrf_exempt
def complaint_detail_view(request, case_id: str):
    db = get_db()
    existing = strip_mongo_id(db.complaints.find_one({'id': case_id}))
    if not existing:
        return JsonResponse({'error': f'Case {case_id} not found'}, status=404)

    if request.method == 'GET':
        return JsonResponse({'complaint': existing})

    if request.method in ('PATCH', 'PUT'):
        body = _json_body(request)
        now = _now_iso()
        comm_user = extract_bearer_user(request)
        portal = body.get('portal') or ('commission' if comm_user else 'citizen')

        if existing.get('abandonedByComplainant'):
            return JsonResponse(
                {'error': 'This complaint was abandoned/withdrawn by the complainant and cannot be progressed further.'},
                status=400,
            )

        # Citizens may only edit during Phase 1 (stageIndex == 0) AND before the Commission has acted
        if portal == 'citizen' and _has_commission_acted(existing):
            return JsonResponse(
                {'error': 'Editing is locked: this complaint is already in progress or has been acted upon by the Commission.'},
                status=403,
            )

        actor = (
            body.get('actor')
            or (comm_user.get('name') if comm_user else None)
            or (existing.get('complainantName') + ' (Complainant)')
        )

        updates = {'updatedAt': now}
        if portal == 'commission':
            updates['commissionActed'] = True
        editable_fields = [
            'title', 'advocateName', 'advocateLskNumber', 'lawFirmName',
            'category', 'legalMatterType', 'claimedAmountKes', 'recoveredAmountKes',
            'narrative', 'stageIndex', 'status', 'urgency', 'assignedCounsel',
            'adrEligible', 'adrStatus', 'aiSummaryBrief', 'evidence', 'helpFormDetails',
            'intakeChannel', 'currentDivision', 'reviewOutcome', 'approvalStatus', 'approvedBy',
            'approvalNote', 'ihadrSession', 'tribunalRecord',
        ]
        for field in editable_fields:
            if field in body and body[field] is not None:
                updates[field] = body[field]

        # Auto-sync currentDivision when stageIndex or reviewOutcome changes without explicit division
        if 'currentDivision' not in body:
            next_stage = int(updates.get('stageIndex', existing.get('stageIndex', 0)))
            next_outcome = updates.get('reviewOutcome', existing.get('reviewOutcome', ''))
            if next_stage == 4 or next_outcome == 'Reject Complaint':
                updates['currentDivision'] = 'Closed / Archived'
            elif next_stage == 3 or next_outcome == 'Refer to Prosecution':
                updates['currentDivision'] = 'Prosecution Division'
            elif next_stage == 2 or next_outcome == 'Refer to IHADR':
                updates['currentDivision'] = 'IHADR Division'
            elif next_stage <= 1:
                updates['currentDivision'] = 'Review & Investigation Division'

        # If Tribunal sanction is Suspension or Strike Off, sync advocate standing in registry
        trib = updates.get('tribunalRecord')
        if isinstance(trib, dict):
            sanction = str(trib.get('sanctionType') or '').lower()
            if 'suspension' in sanction or 'strike off' in sanction:
                target_lsk = str(existing.get('advocateLskNumber') or '').strip().lower()
                target_name = str(existing.get('advocateName') or '').replace('Adv.', '').strip().lower()
                for adv in db.advocates.find({}):
                    a_lsk = str(adv.get('lskNumber') or '').strip().lower()
                    a_name = str(adv.get('name') or '').replace('Adv.', '').strip().lower()
                    if (target_lsk and target_lsk != 'lsk/pending' and a_lsk == target_lsk) or (
                        target_name and target_name in a_name
                    ):
                        db.advocates.update_one(
                            {'id': adv['id']},
                            {'$set': {'practisingStatus': 'Suspended', 'riskLevel': 'High Risk (Pattern Detected)'}},
                        )
                        break

        if 'stageIndex' in updates and 'status' not in body:
            idx = max(0, min(4, int(updates['stageIndex'])))
            updates['stageIndex'] = idx
            updates['status'] = STAGE_LABELS[idx]

        profile = strip_mongo_id(db.profiles.find_one({'user_id': 'dejury_portal_guest'})) or INITIAL_CITIZEN_PROFILE
        channels = _active_channels_for_profile(profile)

        timeline = list(existing.get('timeline') or [])
        notify_reason = body.get('notifyReason') or ''
        timeline_note = (body.get('timelineNote') or '').strip()

        if 'timeline' in body and isinstance(body['timeline'], list):
            timeline = body['timeline']
        else:
            stage_for_event = int(updates.get('stageIndex', existing.get('stageIndex', 0)))
            event_title = body.get('timelineTitle') or (
                f"ACC Commission Update: {updates.get('status', existing.get('status'))}"
                if portal == 'commission'
                else 'Complainant Updated Case Particulars & Exhibits'
            )
            event_desc = timeline_note or notify_reason or (
                f"Stage: {updates.get('status', existing.get('status'))} • Assigned: "
                f"{updates.get('assignedCounsel', existing.get('assignedCounsel'))} • "
                f"Recovered: {format_kes(updates.get('recoveredAmountKes', existing.get('recoveredAmountKes', 0)))}."
            )
            timeline.append({
                'id': f'tl-{int(time.time() * 1000)}',
                'stageIndex': stage_for_event,
                'title': event_title,
                'description': event_desc,
                'timestamp': now,
                'actor': actor,
                'channelNotified': channels,
            })
            if not notify_reason:
                notify_reason = f'{event_title} — {event_desc}'

        updates['timeline'] = timeline

        # Re-run AI summary brief if narrative or claimed amount changed without explicit brief
        if ('narrative' in body or 'claimedAmountKes' in body) and 'aiSummaryBrief' not in body:
            advocates = [strip_mongo_id(a) for a in db.advocates.find({})]
            re_triage = run_juri_triage(
                narrative=updates.get('narrative', existing.get('narrative', '')),
                claimed_amount_kes=float(updates.get('claimedAmountKes', existing.get('claimedAmountKes', 0))),
                advocate_name=updates.get('advocateName', existing.get('advocateName', '')),
                advocate_lsk_number=updates.get('advocateLskNumber', existing.get('advocateLskNumber', '')),
                legal_matter_type=updates.get('legalMatterType', existing.get('legalMatterType', '')),
                evidence_count=len(updates.get('evidence', existing.get('evidence', []))),
                advocates=advocates,
                help_form_details=updates.get('helpFormDetails', existing.get('helpFormDetails')),
            )
            updates['aiSummaryBrief'] = re_triage['executiveBrief']

        db.complaints.update_one({'id': case_id}, {'$set': updates})
        updated_doc = strip_mongo_id(db.complaints.find_one({'id': case_id}))

        notif_title = (
            f'Commission Action on {case_id}: {updated_doc["status"]}'
            if portal == 'commission'
            else f'Case Progress & Audit Update ({case_id})'
        )
        notif_message = notify_reason or f'Case {case_id} updated by {actor}.'
        upd_notif_id = f'notif-upd-{int(time.time() * 1000)}'
        dispatch_result = dispatch_case_updated_notifications(
            updated_doc,
            title=notif_title,
            message=notif_message,
            actor=actor,
            profile=profile,
            notification_id=upd_notif_id,
        )
        dispatched_channels = dispatch_result.get('channelsDispatched') or channels

        notif = {
            'id': upd_notif_id,
            'recipientUserId': existing.get('ownerUserId') or '',
            'title': notif_title,
            'message': notif_message,
            'time': now,
            'type': 'success' if int(updated_doc.get('stageIndex', 0)) == 4 else 'info',
            'read': False,
            'caseId': case_id,
            'channelsDispatched': dispatched_channels,
            'deliveryReport': dispatch_result.get('deliveryReport', {}),
        }
        db.notifications.insert_one(notif)

        # Notify the specifically assigned Commission staff member (isolated to their account)
        assigned_staff_id = _find_staff_id_by_name(updated_doc.get('assignedCounsel', ''))
        actor_staff_id = (comm_user or {}).get('id') or ''
        if assigned_staff_id and assigned_staff_id != actor_staff_id:
            _create_staff_notification(
                recipient_id=assigned_staff_id,
                title=f'Case Updated ({case_id}): {updated_doc["status"]}',
                message=notif_message,
                notif_type='success' if int(updated_doc.get('stageIndex', 0)) == 4 else 'info',
                case_id=case_id,
            )

        _record_audit(
            actor=actor,
            portal=portal,
            action='CASE_UPDATED',
            case_id=case_id,
            summary=notify_reason or f'Updated case {case_id} ({updated_doc["status"]}).',
        )

        return JsonResponse({'complaint': updated_doc, 'notification': strip_mongo_id(notif)})

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def dispatch_complaint_notice_view(request, case_id: str):
    """POST /api/complaints/<case_id>/dispatch-notice — Send official ACC notice/summons to advocate (Email/SMS) + optional complainant CC."""
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    staff = _get_authenticated_staff(request)
    if not staff:
        return JsonResponse({'error': 'Commission authentication required'}, status=401)

    db = get_db()
    existing = db.complaints.find_one({'id': case_id})
    if not existing:
        return JsonResponse({'error': 'Complaint not found'}, status=404)

    body = _parse_json(request)
    notice_type = (body.get('noticeType') or 'Official Notice').strip()
    subject = (body.get('subject') or f'ACC Official Notice — {case_id}').strip()
    letter_body = (body.get('body') or '').strip()
    sms_text = (body.get('smsText') or '').strip()
    send_email = bool(body.get('sendEmail', True))
    send_sms = bool(body.get('sendSms', True))
    cc_complainant = bool(body.get('ccComplainant', False))

    hf = existing.get('helpFormDetails') or {}
    advocate_email = (body.get('advocateEmail') if body.get('advocateEmail') is not None else hf.get('advocateEmail') or '').strip()
    advocate_phone = (
        body.get('advocatePhone')
        if body.get('advocatePhone') is not None
        else (hf.get('advocateMobilePhone') or hf.get('advocateOfficePhone') or '')
    ).strip()
    complainant_email = (body.get('complainantEmail') if body.get('complainantEmail') is not None else existing.get('complainantEmail') or '').strip()
    complainant_phone = (body.get('complainantPhone') if body.get('complainantPhone') is not None else existing.get('complainantPhone') or '').strip()

    if not send_email and not send_sms:
        return JsonResponse({'error': 'Select at least one dispatch channel (Email or SMS).'}, status=400)
    if send_email and not advocate_email and not (cc_complainant and complainant_email):
        return JsonResponse({'error': 'Enter a valid email address before dispatching via Email.'}, status=400)
    if send_sms and not advocate_phone and not (cc_complainant and complainant_phone):
        return JsonResponse({'error': 'Enter a valid phone number before dispatching via SMS.'}, status=400)

    if not sms_text:
        sms_text = (
            f"ACC Official Notice ({case_id}): {subject}. "
            f"Check your email or contact ACC (20th Flr Coop Bank Hse, Nairobi / acc@ag.go.ke) quoting {case_id}."
        )

    dispatch_res = dispatch_official_notice_sync(
        case_id=case_id,
        subject=subject,
        body_text=letter_body or subject,
        sms_summary=sms_text,
        advocate_email=advocate_email,
        advocate_phone=advocate_phone,
        send_email=send_email,
        send_sms=send_sms,
        cc_complainant=cc_complainant,
        complainant_email=complainant_email,
        complainant_phone=complainant_phone,
    )

    delivery_report = dispatch_res.get('deliveryReport', {})
    channels_used = dispatch_res.get('channelsDispatched', [])
    status_parts = []
    for key, label in [
        ('advocateEmail', 'Advocate Email'),
        ('advocateSms', 'Advocate SMS'),
        ('complainantCcEmail', 'Complainant CC Email'),
        ('complainantCcSms', 'Complainant CC SMS'),
    ]:
        entry = delivery_report.get(key)
        if not entry or entry.get('skipped'):
            continue
        state = 'Delivered' if entry.get('success') else f"Queued/Retry ({entry.get('error') or 'pending'})"
        status_parts.append(f"{label} [{entry.get('recipient', '')}]: {state}")

    status_summary = '; '.join(status_parts) if status_parts else 'Dispatch attempted'
    actor = f"{staff['name']} ({staff['role']})"
    now = _now_iso()

    timeline_event = {
        'id': f'tl-{int(time.time() * 1000)}',
        'stageIndex': int(existing.get('stageIndex', 0)),
        'title': f'Official {notice_type} Dispatched to Respondent Advocate',
        'description': f'Subject: "{subject}". Delivery status — {status_summary}.',
        'timestamp': now,
        'actor': actor,
        'channelNotified': channels_used or (['Email'] if send_email else []) + (['SMS'] if send_sms else []),
    }

    update_fields: Dict[str, Any] = {
        'updatedAt': now,
        'commissionActed': True,
    }
    # Persist updated/manually entered advocate contacts back onto helpFormDetails
    if advocate_email or advocate_phone:
        next_hf = dict(hf) if isinstance(hf, dict) else {}
        if advocate_email:
            next_hf['advocateEmail'] = advocate_email
        if advocate_phone:
            next_hf['advocateMobilePhone'] = advocate_phone
        update_fields['helpFormDetails'] = next_hf

    db.complaints.update_one(
        {'id': case_id},
        {
            '$set': update_fields,
            '$push': {'timeline': timeline_event},
        },
    )

    if cc_complainant:
        db.notifications.insert_one({
            'id': f'notif-{int(time.time() * 1000)}',
            'recipientUserId': existing.get('ownerUserId') or '',
            'title': f'Copy of Official {notice_type} — {case_id}',
            'message': f'The Commission dispatched "{subject}" to {existing.get("advocateName", "the respondent advocate")} ({status_summary}).',
            'time': now,
            'type': 'info',
            'read': False,
            'caseId': case_id,
            'channelsDispatched': ['In-App'] + channels_used,
            'deliveryReport': delivery_report,
        })

    _record_audit(
        actor=actor,
        portal='commission',
        action='ADVOCATE_NOTICE_DISPATCHED',
        case_id=case_id,
        summary=f'Dispatched {notice_type} for {case_id}: {status_summary}',
    )

    updated_doc = strip_mongo_id(db.complaints.find_one({'id': case_id}))
    return JsonResponse({
        'complaint': updated_doc,
        'deliveryReport': delivery_report,
        'channelsDispatched': channels_used,
        'summary': status_summary,
    })


# ==============================================================================
# 3. PERSISTENT EVIDENCE FILE UPLOAD & MEDIA SERVING (STORED IN MONGODB)
# ==============================================================================
MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB per file
MAX_ATTACHMENTS_PER_COMPLAINT = 10


@csrf_exempt
def upload_evidence_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    uploaded = request.FILES.get('file')
    if not uploaded:
        return JsonResponse({'error': 'No file uploaded'}, status=400)

    doc_category = request.POST.get('documentCategory', 'Supporting Exhibit')
    mime = (uploaded.content_type or '').lower()
    fname = uploaded.name or ''
    fname_low = fname.lower()

    is_pdf = fname_low.endswith('.pdf') or mime == 'application/pdf'
    is_png = fname_low.endswith('.png') or mime == 'image/png'
    if not is_pdf and not is_png:
        return JsonResponse(
            {'error': 'Only PDF documents (.pdf) and PNG images (.png) are permitted.'},
            status=400,
        )

    raw_bytes = uploaded.read()
    if len(raw_bytes) > MAX_ATTACHMENT_SIZE_BYTES:
        return JsonResponse(
            {'error': 'File exceeds the maximum allowed size of 5 MB.'},
            status=400,
        )

    # Verify file signature magic bytes to prevent renamed unsupported files
    if is_pdf and not raw_bytes.startswith(b'%PDF-'):
        return JsonResponse({'error': 'Invalid PDF file. Please upload a valid .pdf document.'}, status=400)
    if is_png and not raw_bytes.startswith(b'\x89PNG\r\n\x1a\n'):
        return JsonResponse({'error': 'Invalid PNG image. Please upload a valid .png image.'}, status=400)

    file_type = 'image' if is_png else 'pdf'
    canonical_mime = 'image/png' if is_png else 'application/pdf'

    media_id = f'media-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}'
    now = _now_iso()

    db = get_db()
    db.media_files.insert_one({
        'id': media_id,
        'name': fname,
        'mimeType': canonical_mime,
        'sizeBytes': len(raw_bytes),
        'data_b64': base64.b64encode(raw_bytes).decode('ascii'),
        'uploadedAt': now,
    })

    host = request.build_absolute_uri('/').rstrip('/')
    media_url = f'{host}/api/media/{media_id}'

    attachment = {
        'id': f'ev-{media_id}',
        'name': fname,
        'type': file_type,
        'mimeType': canonical_mime,
        'sizeBytes': len(raw_bytes),
        'uploadedAt': now,
        'url': media_url,
        'documentCategory': doc_category,
        'ocrVerified': True,
        'ocrExtractedSummary': f'Attached Copy ({doc_category})',
    }
    return JsonResponse({'attachment': attachment}, status=201)


def _extract_signature_png_from_pil_image(img) -> bytes:
    """Isolate ink strokes on light paper, make background transparent, tightly crop, and resize cleanly."""
    import io
    import numpy as np
    from PIL import Image

    rgba = img.convert('RGBA')
    # Downscale huge scans for fast processing
    max_dim = 1800
    if max(rgba.size) > max_dim:
        rgba.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

    arr = np.array(rgba, dtype=np.uint8)
    r = arr[:, :, 0].astype(np.float32)
    g = arr[:, :, 1].astype(np.float32)
    b = arr[:, :, 2].astype(np.float32)
    a = arr[:, :, 3]

    # Luminance and color saturation (catches blue/black/purple/red ink pens)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    max_rgb = np.maximum(np.maximum(r, g), b)
    min_rgb = np.minimum(np.minimum(r, g), b)
    chroma = max_rgb - min_rgb

    # Estimate paper brightness from 80th percentile of opaque pixels
    opaque_mask = a > 30
    if not np.any(opaque_mask):
        raise ValueError('Uploaded image appears empty.')

    bg_lum = float(np.percentile(lum[opaque_mask], 80))
    # Adaptive threshold: ink is noticeably darker than paper OR noticeably colored (e.g., blue ballpoint ink)
    ink_threshold = min(215.0, max(125.0, bg_lum - 32.0))
    is_ink = opaque_mask & ((lum < ink_threshold) | ((chroma > 35.0) & (lum < bg_lum - 12.0)))

    # If very few pixels detected, relax threshold slightly
    if int(np.sum(is_ink)) < 25:
        is_ink = opaque_mask & (lum < min(230.0, bg_lum - 18.0))

    ys, xs = np.where(is_ink)
    if len(xs) < 10:
        raise ValueError('Could not detect a clear signature stroke in the uploaded file.')

    # Tight crop around signature ink with small padding
    h, w = arr.shape[:2]
    pad_x = max(8, int((xs.max() - xs.min()) * 0.05))
    pad_y = max(8, int((ys.max() - ys.min()) * 0.12))
    x0 = max(0, int(xs.min()) - pad_x)
    y0 = max(0, int(ys.min()) - pad_y)
    x1 = min(w, int(xs.max()) + pad_x + 1)
    y1 = min(h, int(ys.max()) + pad_y + 1)

    cropped = arr[y0:y1, x0:x1].copy()
    crop_ink = is_ink[y0:y1, x0:x1]
    crop_lum = lum[y0:y1, x0:x1]

    # Build crisp transparent output: paper becomes alpha=0, ink becomes dark crisp stroke
    out = np.zeros_like(cropped)
    # Soft alpha ramp so edges stay smooth and anti-aliased
    strength = np.clip((ink_threshold - crop_lum) / max(30.0, ink_threshold - 40.0), 0.35, 1.0)
    out[:, :, 0] = np.where(crop_ink, np.minimum(cropped[:, :, 0], 45), 0)
    out[:, :, 1] = np.where(crop_ink, np.minimum(cropped[:, :, 1], 38), 0)
    out[:, :, 2] = np.where(crop_ink, np.minimum(cropped[:, :, 2], 55), 0)
    out[:, :, 3] = np.where(crop_ink, (strength * 255).astype(np.uint8), 0)

    sig_img = Image.fromarray(out, mode='RGBA')
    # Place cleanly centered on a 640x160 transparent canvas
    canvas_w, canvas_h = 640, 160
    sig_img.thumbnail((canvas_w - 32, canvas_h - 24), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (canvas_w, canvas_h), (255, 255, 255, 0))
    paste_x = (canvas_w - sig_img.width) // 2
    paste_y = (canvas_h - sig_img.height) // 2
    canvas.paste(sig_img, (paste_x, paste_y), sig_img)

    buf = io.BytesIO()
    canvas.save(buf, format='PNG', optimize=True)
    return buf.getvalue()


@csrf_exempt
def extract_signature_view(request):
    """Extract a clean transparent PNG signature from an uploaded image (PNG/JPG/WEBP) or PDF file."""
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    uploaded = request.FILES.get('file')
    if not uploaded:
        return JsonResponse({'error': 'No signature file uploaded'}, status=400)

    fname = uploaded.name or 'signature'
    mime = (uploaded.content_type or '').lower()
    raw_bytes = uploaded.read()

    try:
        import io
        from PIL import Image

        if mime == 'application/pdf' or fname.lower().endswith('.pdf'):
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(raw_bytes))
            candidate_images = []
            # Scan pages in reverse (signatures usually appear on the last page)
            for page in reversed(reader.pages):
                try:
                    for img_file in getattr(page, 'images', []):
                        try:
                            pil_img = Image.open(io.BytesIO(img_file.data))
                            w, h = pil_img.size
                            if w >= 40 and h >= 20:
                                candidate_images.append(pil_img)
                        except Exception:
                            continue
                except Exception:
                    continue

            if not candidate_images:
                return JsonResponse(
                    {
                        'error': (
                            'No embedded signature image was found in this PDF. '
                            'Please upload a photo/scan of your signature (PNG or JPG) or draw your signature.'
                        )
                    },
                    status=422,
                )

            extracted_png = None
            last_err = None
            for cand in candidate_images:
                try:
                    extracted_png = _extract_signature_png_from_pil_image(cand)
                    break
                except Exception as exc:
                    last_err = exc
                    continue

            if not extracted_png:
                return JsonResponse(
                    {'error': str(last_err or 'Could not isolate signature strokes from the PDF.')},
                    status=422,
                )

            data_url = 'data:image/png;base64,' + base64.b64encode(extracted_png).decode('ascii')
            return JsonResponse({
                'signatureDataUrl': data_url,
                'sourceFileName': fname,
                'method': 'pdf_signature_extraction',
            })

        # Standard image upload (PNG / JPG / WEBP / BMP / GIF)
        pil_img = Image.open(io.BytesIO(raw_bytes))
        extracted_png = _extract_signature_png_from_pil_image(pil_img)
        data_url = 'data:image/png;base64,' + base64.b64encode(extracted_png).decode('ascii')
        return JsonResponse({
            'signatureDataUrl': data_url,
            'sourceFileName': fname,
            'method': 'image_ink_extraction',
        })
    except Exception as exc:
        return JsonResponse(
            {'error': f'Could not extract signature from "{fname}": {exc}'},
            status=422,
        )


@xframe_options_exempt
def serve_media_view(request, media_id: str):
    db = get_db()
    doc = db.media_files.find_one({'id': media_id})
    if not doc:
        return JsonResponse({'error': 'Media not found'}, status=404)
    raw_bytes = base64.b64decode(doc['data_b64'])
    resp = HttpResponse(raw_bytes, content_type=doc.get('mimeType', 'application/octet-stream'))
    resp['Content-Disposition'] = f'inline; filename="{doc.get("name", "exhibit")}"'
    resp['Access-Control-Allow-Origin'] = '*'
    return resp


# ==============================================================================
# 4. LSK / ACC ADVOCATES REGISTRY
# ==============================================================================
@csrf_exempt
def advocates_collection_view(request):
    db = get_db()
    if request.method == 'GET':
        items = [strip_mongo_id(a) for a in db.advocates.find({})]
        return JsonResponse({'advocates': items})

    if request.method == 'POST':
        body = _json_body(request)
        raw_name = (body.get('name') or '').strip()
        raw_lsk = (body.get('lskNumber') or '').strip()
        if not raw_name:
            return JsonResponse({'error': 'Advocate name is required.'}, status=400)

        existing_advs = [strip_mongo_id(a) for a in db.advocates.find({})]
        all_complaints = [strip_mongo_id(c) for c in db.complaints.find({})]
        lsk_info = _lookup_advocate_via_lsk_curl(raw_name, raw_lsk, complaints=all_complaints)

        candidate_lsks = {
            _normalize_lsk_code(raw_lsk),
            _normalize_lsk_code(lsk_info.get('p105Number', '')),
            _normalize_lsk_code(lsk_info.get('practiceNumber', '')),
            _normalize_lsk_code(lsk_info.get('lskNumber', '')),
        }
        candidate_lsks.discard('')
        candidate_names = {
            _normalize_advocate_name(raw_name),
            _normalize_advocate_name(lsk_info.get('matchedName', '')),
        }
        candidate_names.discard('')

        for existing_adv in existing_advs:
            ex_lsk = _normalize_lsk_code(existing_adv.get('lskNumber', ''))
            ex_name = _normalize_advocate_name(existing_adv.get('name', ''))
            if (ex_lsk and ex_lsk in candidate_lsks) or (ex_name and ex_name in candidate_names):
                return JsonResponse(
                    {
                        'error': (
                            f"Duplicate advocate record: {existing_adv.get('name')} "
                            f"({existing_adv.get('lskNumber')}) is already registered in the ACC/LSK ledger."
                        ),
                        'existingAdvocate': existing_adv,
                    },
                    status=409,
                )

        adv_id = body.get('id') or f'adv-{uuid.uuid4().hex[:6]}'
        resolved_lsk = raw_lsk or lsk_info.get('p105Number') or lsk_info.get('lskNumber') or 'LSK/PENDING'
        resolved_firm = (body.get('lawFirm') or '').strip() or lsk_info.get('lawFirm') or 'Not specified'
        resolved_county = (body.get('county') or '').strip() or lsk_info.get('town') or 'Nairobi'
        resolved_specs = body.get('specialties') or lsk_info.get('specialties') or ['General Practice']
        new_adv = {
            'id': adv_id,
            'name': raw_name,
            'lskNumber': resolved_lsk,
            'lawFirm': resolved_firm,
            'county': resolved_county,
            'practisingStatus': body.get('practisingStatus') or (
                f"Valid {lsk_info.get('practicingYear') or '2026'}"
                if str(lsk_info.get('practicingStatus') or '').lower() == 'active'
                else 'Valid 2026'
            ),
            'admissionYear': int(body.get('admissionYear') or 2020),
            'specialties': resolved_specs,
            'activeComplaintsCount': int(body.get('activeComplaintsCount') or 0),
            'resolvedComplaintsCount': int(body.get('resolvedComplaintsCount') or 0),
            'repeatOffenderFlag': bool(body.get('repeatOffenderFlag', False)),
            'riskLevel': body.get('riskLevel') or 'Low',
            'patternNote': body.get('patternNote') or 'Registered in ACC / LSK verification ledger.',
            'lskVerification': lsk_info,
        }
        db.advocates.insert_one(new_adv)
        _record_audit(
            actor=body.get('actor', 'ACC Registry Officer'),
            portal='commission',
            action='ADVOCATE_ADDED',
            summary=f"Added {new_adv['name']} ({new_adv['lskNumber']}) to LSK/ACC registry.",
        )
        return JsonResponse({'advocate': strip_mongo_id(new_adv), 'lskVerification': lsk_info}, status=201)

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def advocate_detail_view(request, adv_id: str):
    db = get_db()
    existing = strip_mongo_id(db.advocates.find_one({'id': adv_id}))
    if not existing:
        return JsonResponse({'error': 'Advocate not found'}, status=404)

    if request.method in ('PATCH', 'PUT'):
        body = _json_body(request)
        comm_user = extract_bearer_user(request)
        allowed = [
            'name', 'lskNumber', 'lawFirm', 'county', 'practisingStatus',
            'admissionYear', 'specialties', 'activeComplaintsCount',
            'resolvedComplaintsCount', 'repeatOffenderFlag', 'riskLevel', 'patternNote',
        ]
        updates = {k: body[k] for k in allowed if k in body}
        db.advocates.update_one({'id': adv_id}, {'$set': updates})
        updated = strip_mongo_id(db.advocates.find_one({'id': adv_id}))
        _record_audit(
            actor=(comm_user or {}).get('name', 'ACC Commission Counsel'),
            portal='commission',
            action='ADVOCATE_STATUS_UPDATED',
            summary=f"Updated {updated['name']} ({updated['lskNumber']}) status to {updated['practisingStatus']}.",
        )
        return JsonResponse({'advocate': updated})

    return JsonResponse({'advocate': existing})


@csrf_exempt
def lsk_live_search_view(request):
    """Live proxy search against the Law Society of Kenya (online.lsk.or.ke) public directory."""
    if request.method != 'GET':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    keyword = (request.GET.get('q') or request.GET.get('keyword') or '').strip()
    try:
        page = int(request.GET.get('page') or 1)
    except ValueError:
        page = 1

    db = get_db()
    complaints = [strip_mongo_id(c) for c in db.complaints.find({})]
    try:
        payload, status_code = search_lsk_advocates_live(keyword=keyword, page=page, complaints=complaints)
        return JsonResponse(payload, status=status_code)
    except Exception as exc:
        return JsonResponse(
            {
                'error': f'Unable to reach the Law Society of Kenya live directory right now: {exc}',
                'source': 'Law Society of Kenya (online.lsk.or.ke)',
                'advocates': [],
                'total': 0,
                'page': page,
                'lastPage': 1,
            },
            status=502,
        )


# ==============================================================================
# 5. CITIZEN NOTIFICATIONS & PROFILE SETTINGS
# ==============================================================================
@csrf_exempt
def notifications_collection_view(request):
    db = get_db()
    if request.method == 'GET':
        authed_citizen = _extract_citizen_user(request)
        q_filter = {'recipientUserId': authed_citizen['user_id']} if authed_citizen else {}
        items = [strip_mongo_id(n) for n in db.notifications.find(q_filter).sort('time', -1)]
        return JsonResponse({'notifications': items})
    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def notification_detail_view(request, notif_id: str):
    db = get_db()
    existing = strip_mongo_id(db.notifications.find_one({'id': notif_id}))
    if not existing:
        return JsonResponse({'error': 'Notification not found'}, status=404)

    authed_citizen = _extract_citizen_user(request)
    if authed_citizen and existing.get('recipientUserId') != authed_citizen['user_id']:
        return JsonResponse({'error': 'Forbidden'}, status=403)

    if request.method == 'PATCH':
        body = _json_body(request)
        new_read = body.get('read', not existing.get('read', False))
        db.notifications.update_one({'id': notif_id}, {'$set': {'read': bool(new_read)}})
        return JsonResponse({'notification': strip_mongo_id(db.notifications.find_one({'id': notif_id}))})

    if request.method == 'DELETE':
        db.notifications.delete_one({'id': notif_id})
        return JsonResponse({'deleted': True})

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def notifications_mark_all_read_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    db = get_db()
    authed_citizen = _extract_citizen_user(request)
    q_filter = {'recipientUserId': authed_citizen['user_id']} if authed_citizen else {}
    db.notifications.update_many(q_filter, {'$set': {'read': True}})
    return JsonResponse({'ok': True})


@csrf_exempt
def notifications_clear_view(request):
    if request.method != 'DELETE':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    db = get_db()
    authed_citizen = _extract_citizen_user(request)
    q_filter = {'recipientUserId': authed_citizen['user_id']} if authed_citizen else {}
    db.notifications.delete_many(q_filter)
    return JsonResponse({'ok': True})


def notifications_status_view(request):
    if request.method != 'GET':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    return JsonResponse({'channels': get_notification_channels_status()})


@csrf_exempt
def notifications_undelivered_view(request):
    if request.method != 'GET':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    channel = (request.GET.get('channel') or '').strip().lower() or None
    if channel not in (None, 'email', 'sms'):
        return JsonResponse({'error': 'Invalid channel. Use email or sms.'}, status=400)
    items = list_undelivered_notifications(channel=channel)
    return JsonResponse({
        'count': len(items),
        'channel': channel or 'all',
        'undelivered': items,
    })


@csrf_exempt
def notifications_retry_undelivered_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    body = _json_body(request)
    channel = (body.get('channel') or request.GET.get('channel') or '').strip().lower() or None
    outbox_id = (body.get('id') or body.get('outboxId') or '').strip() or None
    if channel not in (None, 'email', 'sms'):
        return JsonResponse({'error': 'Invalid channel. Use email or sms.'}, status=400)
    summary = retry_undelivered_notifications(channel=channel, outbox_id=outbox_id)
    return JsonResponse(summary)


@csrf_exempt
def notifications_test_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    db = get_db()
    body = _json_body(request)
    settings_obj = body.get('settings') or {}
    profile = strip_mongo_id(db.profiles.find_one({'user_id': 'dejury_portal_guest'})) or INITIAL_CITIZEN_PROFILE

    top_case = strip_mongo_id(next(iter(db.complaints.find({}).sort('submittedAt', -1)), None))
    cid = (top_case or {}).get('id', 'General Alert')
    st_idx = int((top_case or {}).get('stageIndex', 0)) + 1
    st_label = (top_case or {}).get('status', 'Active Registry')

    dispatch_res = dispatch_test_notifications_sync(
        settings_obj=settings_obj,
        profile=profile,
        case_id=cid,
        stage_num=st_idx,
        status_label=st_label,
    )
    active = dispatch_res.get('channelsDispatched') or ['In-App']
    delivery_report = dispatch_res.get('deliveryReport') or {}
    target_phone = dispatch_res.get('targetPhone') or 'registered phone'
    target_email = dispatch_res.get('targetEmail') or 'registered email'

    notif = {
        'id': f'notif-test-{int(time.time() * 1000)}',
        'title': f'Multi-Channel Progress Alert ({cid})',
        'message': (
            f"[{settings_obj.get('language', 'English')}] Case {cid} is at Stage {st_idx}/5 "
            f"({st_label}). Dispatched via {', '.join(active)} "
            f"({target_phone} / {target_email})."
        ),
        'time': _now_iso(),
        'type': 'success',
        'read': False,
        'caseId': cid,
        'channelsDispatched': active,
        'deliveryReport': delivery_report,
    }
    db.notifications.insert_one(notif)
    return JsonResponse(
        {'notification': strip_mongo_id(notif), 'deliveryReport': delivery_report},
        status=201,
    )


@csrf_exempt
def _sanitize_citizen_user(user_doc: dict) -> dict:
    return {
        'user_id': user_doc.get('user_id', ''),
        'name': user_doc.get('name', ''),
        'email': user_doc.get('email', ''),
        'phone': user_doc.get('phone', ''),
        'national_id': user_doc.get('national_id', ''),
        'county': user_doc.get('county', 'Nairobi'),
        'role': user_doc.get('role', 'Citizen Complainant'),
        'emailVerified': bool(user_doc.get('emailVerified', False)),
        'phoneVerified': bool(user_doc.get('phoneVerified', False)),
        'createdAt': user_doc.get('createdAt', ''),
    }


def _extract_citizen_user(request):
    claims = extract_bearer_user(request)
    if not claims or claims.get('portal') != 'citizen':
        return None
    db = get_db()
    uid = claims.get('user_id') or claims.get('id')
    user_doc = strip_mongo_id(db.citizen_users.find_one({'user_id': uid})) if uid else None
    if not user_doc and claims.get('email'):
        user_doc = strip_mongo_id(db.citizen_users.find_one({'email': claims['email'].lower()}))
    return user_doc


def _validate_citizen_password(password: str) -> str:
    if len(password) < 8:
        return 'Password must be at least 8 characters long.'
    if not re.search(r'[A-Z]', password):
        return 'Password must contain at least one uppercase letter.'
    if not re.search(r'[0-9]', password):
        return 'Password must contain at least one number.'
    return ''


def _generate_six_digit_otp() -> str:
    return f'{secrets.randbelow(900000) + 100000}'


def _hash_otp(code: str) -> str:
    return hashlib.sha256(str(code or '').strip().encode('utf-8')).hexdigest()


def _issue_and_send_citizen_otps(db, user_doc: dict, channel: str = 'both') -> dict:
    """
    Generate and dispatch:
    - Email verification clickable link (1-hour expiry)
    - Phone SMS 6-digit OTP (15-minute expiry)
    """
    email = (user_doc.get('email') or '').strip().lower()
    phone = (user_doc.get('phone') or '').strip()
    name = user_doc.get('name') or 'Citizen'
    now_ts = int(time.time())

    updates = {'updatedAt': _now_iso()}
    dev_email_token = None
    dev_phone_otp = None

    if channel in ('both', 'email') and not bool(user_doc.get('emailVerified', False)):
        raw_email_token = secrets.token_urlsafe(32)
        updates['emailVerifyTokenHash'] = _hash_otp(raw_email_token)
        updates['emailVerifyExpiresAt'] = now_ts + 3600  # 1 hour
        frontend_url = (os.getenv('FRONTEND_URL') or 'http://localhost:5173').strip().rstrip('/')
        verify_link = f'{frontend_url}/?view=verify-account&emailToken={raw_email_token}&email={email}'
        email_status = get_email_service_status()
        if email_status.get('configured') and email and '@' in email:
            send_generic_email(
                to_email=email,
                subject='Verify Your ACC Citizen Portal Email Address',
                message_text=(
                    f'Hello {name},\n\n'
                    'Please verify your email address to activate your Advocates Complaints Commission (ACC) Citizen Portal account.\n\n'
                    f'Click this link (valid for 1 hour):\n{verify_link}\n\n'
                    'If you did not create this account, you can safely ignore this email.'
                ),
                message_html=(
                    f'<p>Hello <strong>{name}</strong>,</p>'
                    '<p>Please verify your email address to activate your Advocates Complaints Commission (ACC) Citizen Portal account.</p>'
                    '<p>Click the button below within <strong>1 hour</strong> to confirm your email address.</p>'
                ),
                portal_label='ACC Citizen Portal',
                cta_url=verify_link,
                cta_text='Verify Email Address',
                background=True,
            )
        else:
            dev_email_token = raw_email_token

    if channel in ('both', 'phone') and not bool(user_doc.get('phoneVerified', False)):
        phone_otp = _generate_six_digit_otp()
        updates['phoneOtpHash'] = _hash_otp(phone_otp)
        updates['otpExpiresAt'] = now_ts + 900  # 15 minutes
        sms_status = get_sms_service_status()
        phone_norm = normalize_kenyan_phone(phone) if phone else ''
        if sms_status.get('configured') and len(phone_norm) >= 9:
            dispatch_with_outbox(
                channel='sms',
                kind='sms_text',
                recipient=phone_norm,
                payload={
                    'message': f'ACC Citizen Portal phone verification OTP: {phone_otp}. Expires in 15 minutes.'
                },
                background=True,
            )
        else:
            dev_phone_otp = phone_otp

    db.citizen_users.update_one({'user_id': user_doc['user_id']}, {'$set': updates})
    return {
        'devEmailToken': dev_email_token,
        'devPhoneOtp': dev_phone_otp,
    }


@csrf_exempt
def citizen_register_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    name = (body.get('fullName') or body.get('name') or '').strip()
    email = (body.get('email') or '').strip().lower()
    phone = (body.get('phoneNumber') or body.get('phone') or '').strip()
    national_id = (body.get('nationalId') or body.get('national_id') or '').strip()
    county = (body.get('county') or 'Nairobi').strip() or 'Nairobi'
    password = (body.get('password') or '').strip()

    if len(name) < 2:
        return JsonResponse({'error': 'Please enter your full name.'}, status=400)
    if not email or not EMAIL_REGEX.match(email):
        return JsonResponse({'error': 'Please enter a valid email address.'}, status=400)
    phone_digits = re.sub(r'\D', '', phone)
    if len(phone_digits) < 9:
        return JsonResponse({'error': 'Please enter a valid mobile phone number for SMS OTP verification.'}, status=400)
    pwd_err = _validate_citizen_password(password)
    if pwd_err:
        return JsonResponse({'error': pwd_err}, status=400)

    db = get_db()
    if db.citizen_users.find_one({'email': email}):
        return JsonResponse({'error': 'An account with this email address already exists.'}, status=409)

    now = _now_iso()
    user_id = f'cit-{uuid.uuid4().hex[:10]}'
    user_doc = {
        'user_id': user_id,
        'name': name,
        'email': email,
        'phone': phone,
        'national_id': national_id,
        'county': county,
        'role': 'Citizen Complainant',
        'password_hash': hash_password(password),
        'emailVerified': False,
        'phoneVerified': False,
        'createdAt': now,
        'updatedAt': now,
    }
    db.citizen_users.insert_one(user_doc)

    # Create linked CitizenProfile isolated to this user_id
    base_profile = dict(INITIAL_CITIZEN_PROFILE)
    base_profile.update({
        'user_id': user_id,
        'name': name,
        'email': email,
        'phone': phone,
        'national_id': national_id,
        'county': county,
    })
    db.profiles.update_one({'user_id': user_id}, {'$set': base_profile}, upsert=True)

    otp_meta = _issue_and_send_citizen_otps(db, user_doc, channel='both')

    _record_audit(
        actor=name,
        portal='citizen',
        action='CITIZEN_REGISTER',
        summary=f'{name} ({email}) registered a Citizen Portal account (pending Email link & SMS OTP verification).',
    )
    resp = {
        'requiresVerification': True,
        'email': email,
        'phone': phone,
        'emailVerified': False,
        'phoneVerified': False,
        'message': 'Account created. Please verify your email via the link sent to your inbox and verify your phone using the 6-digit SMS OTP.',
    }
    if otp_meta.get('devEmailToken'):
        resp['devEmailToken'] = otp_meta['devEmailToken']
    if otp_meta.get('devPhoneOtp'):
        resp['devPhoneOtp'] = otp_meta['devPhoneOtp']
    return JsonResponse(resp, status=201)


@csrf_exempt
def citizen_verify_email_link_view(request):
    """Verify citizen email address using the link token emailed to them."""
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    email = (body.get('email') or '').strip().lower()
    raw_token = (body.get('token') or body.get('emailToken') or '').strip()
    if not email or not raw_token:
        return JsonResponse({'error': 'Email address and verification link token are required.'}, status=400)

    db = get_db()
    user_doc = strip_mongo_id(db.citizen_users.find_one({'email': email}))
    if not user_doc:
        return JsonResponse({'error': 'Account not found.'}, status=404)

    if not bool(user_doc.get('emailVerified', False)):
        now_ts = int(time.time())
        if int(user_doc.get('emailVerifyExpiresAt') or 0) < now_ts:
            return JsonResponse({'error': 'Email verification link has expired. Please request a new link.'}, status=400)
        if not hmac.compare_digest(_hash_otp(raw_token), str(user_doc.get('emailVerifyTokenHash') or '')):
            return JsonResponse({'error': 'Invalid email verification link.'}, status=400)
        db.citizen_users.update_one(
            {'user_id': user_doc['user_id']},
            {
                '$set': {'emailVerified': True, 'updatedAt': _now_iso()},
                '$unset': {'emailVerifyTokenHash': '', 'emailVerifyExpiresAt': ''},
            },
        )
        user_doc['emailVerified'] = True

    phone_verified = bool(user_doc.get('phoneVerified', False))
    public_user = _sanitize_citizen_user(user_doc)

    if phone_verified:
        token = create_commission_jwt({**public_user, 'id': public_user['user_id'], 'portal': 'citizen'})
        prof = strip_mongo_id(db.profiles.find_one({'user_id': public_user['user_id']})) or {
            **INITIAL_CITIZEN_PROFILE,
            **public_user,
        }
        return JsonResponse({
            'verified': True,
            'emailVerified': True,
            'phoneVerified': True,
            'token': token,
            'user': public_user,
            'profile': prof,
            'message': 'Email and phone verified! Signing you in.',
        })

    return JsonResponse({
        'verified': False,
        'emailVerified': True,
        'phoneVerified': False,
        'email': public_user['email'],
        'phone': public_user['phone'],
        'message': 'Email verified! Now enter your 6-digit Phone SMS OTP to complete verification.',
    })


@csrf_exempt
def citizen_verify_otp_view(request):
    """Verify citizen phone number via 6-digit SMS OTP."""
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    email = (body.get('email') or '').strip().lower()
    phone_otp = (body.get('phoneOtp') or '').strip()

    if not email:
        return JsonResponse({'error': 'Email address is required.'}, status=400)

    db = get_db()
    user_doc = strip_mongo_id(db.citizen_users.find_one({'email': email}))
    if not user_doc:
        return JsonResponse({'error': 'Account not found.'}, status=404)

    email_verified = bool(user_doc.get('emailVerified', False))
    phone_verified = bool(user_doc.get('phoneVerified', False))

    if not phone_verified:
        now_ts = int(time.time())
        if int(user_doc.get('otpExpiresAt') or 0) < now_ts:
            return JsonResponse({'error': 'Phone SMS OTP has expired. Please request a new code.'}, status=400)
        if not phone_otp:
            return JsonResponse({'error': 'Please enter the 6-digit Phone SMS OTP code.'}, status=400)
        if not hmac.compare_digest(_hash_otp(phone_otp), str(user_doc.get('phoneOtpHash') or '')):
            return JsonResponse({'error': 'Invalid Phone SMS OTP code.'}, status=400)
        db.citizen_users.update_one(
            {'user_id': user_doc['user_id']},
            {
                '$set': {'phoneVerified': True, 'updatedAt': _now_iso()},
                '$unset': {'phoneOtpHash': '', 'otpExpiresAt': ''},
            },
        )
        user_doc['phoneVerified'] = True
        phone_verified = True

    public_user = _sanitize_citizen_user(user_doc)
    if email_verified and phone_verified:
        token = create_commission_jwt({**public_user, 'id': public_user['user_id'], 'portal': 'citizen'})
        prof = strip_mongo_id(db.profiles.find_one({'user_id': public_user['user_id']})) or {
            **INITIAL_CITIZEN_PROFILE,
            **public_user,
        }
        _record_audit(
            actor=public_user['name'],
            portal='citizen',
            action='CITIZEN_VERIFIED',
            summary=f"{public_user['name']} completed Email link & Phone SMS OTP verification.",
        )
        return JsonResponse({
            'verified': True,
            'emailVerified': True,
            'phoneVerified': True,
            'token': token,
            'user': public_user,
            'profile': prof,
            'message': 'Phone and email verified! Signing you in.',
        })

    return JsonResponse({
        'verified': False,
        'emailVerified': email_verified,
        'phoneVerified': True,
        'email': public_user['email'],
        'phone': public_user['phone'],
        'message': 'Phone number verified! Please click the verification link sent to your email to finish.',
    })


@csrf_exempt
def citizen_resend_otp_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    email = (body.get('email') or '').strip().lower()
    channel = (body.get('channel') or 'both').strip().lower()
    if channel not in ('both', 'email', 'phone'):
        channel = 'both'

    if not email:
        return JsonResponse({'error': 'Email address is required.'}, status=400)

    db = get_db()
    user_doc = strip_mongo_id(db.citizen_users.find_one({'email': email}))
    if not user_doc:
        return JsonResponse({'message': 'If an account exists, fresh verification instructions have been sent.'})

    otp_meta = _issue_and_send_citizen_otps(db, user_doc, channel=channel)
    resp = {
        'message': (
            'Fresh email verification link sent.'
            if channel == 'email'
            else 'Fresh SMS OTP sent to your phone.'
            if channel == 'phone'
            else 'Fresh email verification link and SMS OTP sent.'
        ),
        'emailVerified': bool(user_doc.get('emailVerified', False)),
        'phoneVerified': bool(user_doc.get('phoneVerified', False)),
    }
    if otp_meta.get('devEmailToken'):
        resp['devEmailToken'] = otp_meta['devEmailToken']
    if otp_meta.get('devPhoneOtp'):
        resp['devPhoneOtp'] = otp_meta['devPhoneOtp']
    return JsonResponse(resp)


@csrf_exempt
def citizen_login_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    email = (body.get('email') or '').strip().lower()
    password = (body.get('password') or '').strip()

    if not email or not EMAIL_REGEX.match(email):
        return JsonResponse({'error': 'Please enter a valid email address.'}, status=400)
    if not password:
        return JsonResponse({'error': 'Password is required.'}, status=400)

    db = get_db()
    user_doc = strip_mongo_id(db.citizen_users.find_one({'email': email}))
    if not user_doc or not verify_password(password, user_doc.get('password_hash', '')):
        return JsonResponse({'error': 'Invalid email address or password.'}, status=401)

    email_verified = bool(user_doc.get('emailVerified', False))
    phone_verified = bool(user_doc.get('phoneVerified', False))
    if not email_verified or not phone_verified:
        otp_meta = _issue_and_send_citizen_otps(db, user_doc, channel='both')
        resp = {
            'error': 'Please verify your email address (via link) and phone number (via SMS OTP) before continuing.',
            'requiresVerification': True,
            'email': user_doc.get('email', email),
            'phone': user_doc.get('phone', ''),
            'emailVerified': email_verified,
            'phoneVerified': phone_verified,
        }
        if otp_meta.get('devEmailToken'):
            resp['devEmailToken'] = otp_meta['devEmailToken']
        if otp_meta.get('devPhoneOtp'):
            resp['devPhoneOtp'] = otp_meta['devPhoneOtp']
        return JsonResponse(resp, status=403)

    public_user = _sanitize_citizen_user(user_doc)
    token = create_commission_jwt({**public_user, 'id': public_user['user_id'], 'portal': 'citizen'})

    prof = strip_mongo_id(db.profiles.find_one({'user_id': public_user['user_id']}))
    if not prof:
        prof = {**INITIAL_CITIZEN_PROFILE, **public_user}
        db.profiles.update_one({'user_id': public_user['user_id']}, {'$set': prof}, upsert=True)

    _record_audit(
        actor=public_user['name'],
        portal='citizen',
        action='CITIZEN_LOGIN',
        summary=f"{public_user['name']} signed in to the ACC Citizen Portal.",
    )
    return JsonResponse({'token': token, 'user': public_user, 'profile': prof})


def citizen_me_view(request):
    if request.method != 'GET':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    user_doc = _extract_citizen_user(request)
    if not user_doc:
        return JsonResponse({'error': 'Unauthorized'}, status=401)
    public_user = _sanitize_citizen_user(user_doc)
    db = get_db()
    prof = strip_mongo_id(db.profiles.find_one({'user_id': public_user['user_id']})) or {
        **INITIAL_CITIZEN_PROFILE,
        **public_user,
    }
    return JsonResponse({'user': public_user, 'profile': prof})


@csrf_exempt
def citizen_password_reset_request_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    email = (body.get('email') or '').strip().lower()
    if not email or not EMAIL_REGEX.match(email):
        return JsonResponse({'error': 'Please enter a valid email address.'}, status=400)

    db = get_db()
    user_doc = strip_mongo_id(db.citizen_users.find_one({'email': email}))
    dev_reset_token = None

    if user_doc:
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode('utf-8')).hexdigest()
        expires_at = int(time.time()) + 3600  # 1 hour
        db.password_resets.delete_many({'email': email})
        db.password_resets.insert_one({
            'email': email,
            'user_id': user_doc['user_id'],
            'token_hash': token_hash,
            'expires_at': expires_at,
            'createdAt': _now_iso(),
        })

        frontend_url = (os.getenv('FRONTEND_URL') or 'http://localhost:5173').strip().rstrip('/')
        reset_link = f'{frontend_url}/?view=reset-password&token={raw_token}&email={email}'
        email_status = get_email_service_status()
        if email_status.get('configured'):
            send_generic_email(
                to_email=email,
                subject='Reset Your ACC Citizen Portal Password',
                message_text=(
                    f"Hello {user_doc.get('name', 'Citizen')},\n\n"
                    'We received a request to reset your Advocates Complaints Commission (ACC) Citizen Portal password.\n'
                    f'Use this link within 1 hour to set a new password:\n{reset_link}\n\n'
                    'If you did not request this reset, you can safely ignore this email.'
                ),
                message_html=(
                    f"<p>Hello <strong>{user_doc.get('name', 'Citizen')}</strong>,</p>"
                    '<p>We received a request to reset your Advocates Complaints Commission (ACC) Citizen Portal password.</p>'
                    '<p>This secure reset link expires in <strong>1 hour</strong>. If you did not request a reset, you may safely ignore this email.</p>'
                ),
                portal_label='ACC Citizen Portal',
                cta_url=reset_link,
                cta_text='Reset Password',
                background=True,
            )
        else:
            dev_reset_token = raw_token

    resp = {
        'message': 'If an account exists for that email address, a password reset link has been sent.',
    }
    if dev_reset_token:
        resp['devResetToken'] = dev_reset_token
    return JsonResponse(resp)


@csrf_exempt
def citizen_password_reset_confirm_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    raw_token = (body.get('token') or '').strip()
    new_password = (body.get('newPassword') or body.get('password') or '').strip()

    if not raw_token:
        return JsonResponse({'error': 'Reset token is required.'}, status=400)
    pwd_err = _validate_citizen_password(new_password)
    if pwd_err:
        return JsonResponse({'error': pwd_err}, status=400)

    token_hash = hashlib.sha256(raw_token.encode('utf-8')).hexdigest()
    db = get_db()
    reset_doc = strip_mongo_id(db.password_resets.find_one({'token_hash': token_hash}))
    if not reset_doc or int(reset_doc.get('expires_at', 0)) < int(time.time()):
        return JsonResponse(
            {'error': 'Invalid or expired reset link. Please request a new password reset.'},
            status=400,
        )

    db.citizen_users.update_one(
        {'user_id': reset_doc['user_id']},
        {'$set': {'password_hash': hash_password(new_password), 'updatedAt': _now_iso()}},
    )
    db.password_resets.delete_many({'user_id': reset_doc['user_id']})

    _record_audit(
        actor=reset_doc.get('email', 'Citizen'),
        portal='citizen',
        action='CITIZEN_PASSWORD_RESET',
        summary=f"Password reset completed for {reset_doc.get('email', 'citizen account')}.",
    )
    return JsonResponse({'message': 'Your password has been updated successfully. You can now sign in.'})


@csrf_exempt
def citizen_profile_view(request):
    db = get_db()
    authed = _extract_citizen_user(request)
    target_uid = authed['user_id'] if authed else 'dejury_portal_guest'

    if request.method == 'GET':
        prof = strip_mongo_id(db.profiles.find_one({'user_id': target_uid}))
        if not prof:
            prof = {**INITIAL_CITIZEN_PROFILE, **(_sanitize_citizen_user(authed) if authed else {})}
        return JsonResponse({'profile': prof})

    if request.method in ('PUT', 'PATCH'):
        body = _json_body(request)
        body['user_id'] = target_uid
        if authed:
            # Verified email and phone remain read-only on profile edits
            body['email'] = authed.get('email', body.get('email', ''))
            body['phone'] = authed.get('phone', body.get('phone', ''))
            user_sync = {}
            if body.get('name'):
                user_sync['name'] = str(body['name']).strip()
            if body.get('national_id') is not None:
                user_sync['national_id'] = str(body['national_id']).strip()
            if body.get('county'):
                user_sync['county'] = str(body['county']).strip()
            if user_sync:
                user_sync['updatedAt'] = _now_iso()
                db.citizen_users.update_one({'user_id': target_uid}, {'$set': user_sync})
        db.profiles.update_one({'user_id': target_uid}, {'$set': body}, upsert=True)
        prof = strip_mongo_id(db.profiles.find_one({'user_id': target_uid}))
        return JsonResponse({'profile': prof})

    return JsonResponse({'error': 'Method not allowed'}, status=405)


EMAIL_REGEX = re.compile(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$')


def _create_staff_notification(
    recipient_id: str,
    title: str,
    message: str,
    notif_type: str = 'info',
    case_id: str = '',
) -> dict:
    """Create a notification strictly scoped to a single Commission staff member."""
    comm_db = get_commission_db()
    doc = {
        'id': f'snotif-{int(time.time() * 1000)}-{uuid.uuid4().hex[:5]}',
        'recipientId': recipient_id,
        'title': title,
        'message': message,
        'time': _now_iso(),
        'type': notif_type,
        'read': False,
        'caseId': case_id,
    }
    comm_db.staff_notifications.insert_one(doc)
    return strip_mongo_id(doc)


def _find_staff_id_by_name(name_hint: str) -> str:
    hint = (name_hint or '').strip().lower()
    if not hint:
        return ''
    comm_db = get_commission_db()
    for s in comm_db.staff.find({}):
        sname = (s.get('name') or '').strip().lower()
        if sname and (sname == hint or sname in hint or hint in sname):
            return s.get('id', '')
    return ''


def _sanitize_staff(staff: dict) -> dict:
    is_main = bool(staff.get('is_main_admin')) or staff.get('id') == 'staff-root-admin'
    perms = staff.get('permissions')
    if is_main or not isinstance(perms, list):
        perms = list(ALL_COMMISSION_PERMISSIONS) if is_main else ['overview', 'cases']
    return {
        'id': staff.get('id', ''),
        'email': staff.get('email', ''),
        'name': staff.get('name', ''),
        'phone': staff.get('phone', ''),
        'role': staff.get('role', 'State Counsel'),
        'department': staff.get('department', 'Complaints & Investigations'),
        'access_level': staff.get('access_level', 'full' if is_main else 'standard'),
        'is_main_admin': is_main,
        'permissions': perms,
        'status': staff.get('status', 'active'),
        'createdAt': staff.get('createdAt', ''),
        'assignedBy': staff.get('assignedBy', ''),
    }


def _require_commission_admin(request):
    user = extract_bearer_user(request)
    if not user:
        return None, JsonResponse({'error': 'Unauthorized'}, status=401)
    comm_db = get_commission_db()
    live = strip_mongo_id(comm_db.staff.find_one({'id': user.get('id')})) or strip_mongo_id(
        comm_db.staff.find_one({'email': (user.get('email') or '').lower()})
    )
    if not live or live.get('status') == 'suspended':
        return None, JsonResponse({'error': 'Account inactive or suspended.'}, status=403)
    sanitized = _sanitize_staff(live)
    if not sanitized['is_main_admin'] and 'team' not in sanitized['permissions']:
        return None, JsonResponse(
            {'error': 'Administrator permission required to manage roles and staff.'},
            status=403,
        )
    return sanitized, None


# ==============================================================================
# 6. COMMISSION PORTAL AUTHENTICATION, RBAC ROLES & ADMIN STAFF ASSIGNMENT
# ==============================================================================
@csrf_exempt
def commission_login_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    email = (body.get('email') or '').strip().lower()
    password = (body.get('password') or '').strip()

    if not email or not EMAIL_REGEX.match(email):
        return JsonResponse({'error': 'Please enter a valid email address.'}, status=400)
    if not password:
        return JsonResponse({'error': 'Password is required.'}, status=400)

    comm_db = get_commission_db()
    staff = strip_mongo_id(comm_db.staff.find_one({'email': email}))
    if not staff or not verify_password(password, staff.get('password_hash', '')):
        return JsonResponse({'error': 'Invalid Commission email or password.'}, status=401)

    if staff.get('status') == 'suspended':
        return JsonResponse(
            {'error': 'This staff account has been suspended by the Commission Administrator.'},
            status=403,
        )

    public_staff = _sanitize_staff(staff)
    token = create_commission_jwt(public_staff)

    _record_audit(
        actor=public_staff['name'],
        portal='commission',
        action='STAFF_LOGIN',
        summary=f"{public_staff['name']} ({public_staff['role']}) signed in to the ACC Commission Portal.",
    )
    return JsonResponse({'token': token, 'staff': public_staff})


@csrf_exempt
def commission_register_view(request):
    """Public self-registration is disabled; only the Commission Administrator can assign accounts."""
    return JsonResponse(
        {
            'error': (
                'Public self-registration is disabled for the ACC Commission Portal. '
                'Please contact the Commission Administrator to be assigned a role and account.'
            )
        },
        status=403,
    )


def commission_me_view(request):
    user = extract_bearer_user(request)
    if not user:
        return JsonResponse({'error': 'Unauthorized'}, status=401)
    comm_db = get_commission_db()
    live = strip_mongo_id(comm_db.staff.find_one({'id': user.get('id')})) or strip_mongo_id(
        comm_db.staff.find_one({'email': (user.get('email') or '').lower()})
    )
    if not live or live.get('status') == 'suspended':
        return JsonResponse({'error': 'Unauthorized or account suspended'}, status=401)
    return JsonResponse({'staff': _sanitize_staff(live)})


@csrf_exempt
def commission_roles_view(request):
    comm_db = get_commission_db()
    if request.method == 'GET':
        user = extract_bearer_user(request)
        if not user:
            return JsonResponse({'error': 'Unauthorized'}, status=401)
        roles = [strip_mongo_id(r) for r in comm_db.roles.find({})]
        return JsonResponse({'roles': roles, 'allPermissions': ALL_COMMISSION_PERMISSIONS})

    if request.method == 'POST':
        admin, err_resp = _require_commission_admin(request)
        if err_resp:
            return err_resp
        body = _json_body(request)
        name = (body.get('name') or '').strip()
        description = (body.get('description') or '').strip()
        access_level = (body.get('access_level') or 'standard').strip().lower()
        raw_perms = body.get('permissions') or ['overview', 'cases']
        perms = [p for p in raw_perms if p in ALL_COMMISSION_PERMISSIONS] or ['overview']

        if len(name) < 2:
            return JsonResponse({'error': 'Role name must be at least 2 characters.'}, status=400)
        if access_level not in ('readonly', 'standard', 'manager', 'full'):
            access_level = 'standard'

        existing = [r for r in comm_db.roles.find({}) if (r.get('name') or '').lower() == name.lower()]
        if existing:
            return JsonResponse({'error': f'Role "{name}" already exists.'}, status=409)

        role_doc = {
            'id': f'role-{uuid.uuid4().hex[:8]}',
            'name': name,
            'description': description or f'Custom Commission role ({access_level} access).',
            'access_level': access_level,
            'permissions': perms,
            'is_system': False,
            'createdBy': admin['name'],
            'createdAt': _now_iso(),
        }
        comm_db.roles.insert_one(role_doc)
        _record_audit(
            actor=admin['name'],
            portal='commission',
            action='ROLE_CREATED',
            summary=f"Created role '{name}' ({access_level}) with permissions: {', '.join(perms)}.",
        )
        return JsonResponse({'role': strip_mongo_id(role_doc)}, status=201)

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def commission_role_detail_view(request, role_id: str):
    admin, err_resp = _require_commission_admin(request)
    if err_resp:
        return err_resp
    comm_db = get_commission_db()
    existing = strip_mongo_id(comm_db.roles.find_one({'id': role_id}))
    if not existing:
        return JsonResponse({'error': 'Role not found'}, status=404)

    if request.method in ('PATCH', 'PUT'):
        body = _json_body(request)
        updates = {}
        if 'name' in body and (body.get('name') or '').strip():
            updates['name'] = body['name'].strip()
        if 'description' in body:
            updates['description'] = (body.get('description') or '').strip()
        if 'access_level' in body and body['access_level'] in ('readonly', 'standard', 'manager', 'full'):
            updates['access_level'] = body['access_level']
        if 'permissions' in body and isinstance(body['permissions'], list):
            updates['permissions'] = [p for p in body['permissions'] if p in ALL_COMMISSION_PERMISSIONS]
        if updates:
            comm_db.roles.update_one({'id': role_id}, {'$set': updates})
        updated = strip_mongo_id(comm_db.roles.find_one({'id': role_id}))
        _record_audit(
            actor=admin['name'],
            portal='commission',
            action='ROLE_UPDATED',
            summary=f"Updated role '{updated['name']}' permissions.",
        )
        return JsonResponse({'role': updated})

    if request.method == 'DELETE':
        if existing.get('is_system'):
            return JsonResponse({'error': 'System roles cannot be deleted.'}, status=400)
        comm_db.roles.delete_one({'id': role_id})
        _record_audit(
            actor=admin['name'],
            portal='commission',
            action='ROLE_DELETED',
            summary=f"Deleted custom role '{existing['name']}'.",
        )
        return JsonResponse({'deleted': True})

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def commission_staff_collection_view(request):
    admin, err_resp = _require_commission_admin(request)
    if err_resp:
        return err_resp
    comm_db = get_commission_db()

    if request.method == 'GET':
        items = [_sanitize_staff(strip_mongo_id(s)) for s in comm_db.staff.find({})]
        return JsonResponse({'staff': items})

    if request.method == 'POST':
        body = _json_body(request)
        name = (body.get('name') or '').strip()
        email = (body.get('email') or '').strip().lower()
        phone = (body.get('phone') or '').strip()
        password = (body.get('password') or '').strip()
        role_name = (body.get('role') or 'State Counsel').strip()
        department = (body.get('department') or 'Complaints & Investigations').strip()
        access_level = (body.get('access_level') or 'standard').strip().lower()
        raw_perms = body.get('permissions')

        if len(name) < 2:
            return JsonResponse({'error': 'Staff full name must be at least 2 characters.'}, status=400)
        if not email or not EMAIL_REGEX.match(email):
            return JsonResponse({'error': 'Please enter a valid email address.'}, status=400)
        if len(password) < 8:
            return JsonResponse({'error': 'Initial password must be at least 8 characters.'}, status=400)

        if comm_db.staff.find_one({'email': email}):
            return JsonResponse({'error': 'A Commission staff account with this email already exists.'}, status=409)

        # Inherit permissions from matching role if not explicitly passed
        matched_role = next(
            (r for r in comm_db.roles.find({}) if (r.get('name') or '').lower() == role_name.lower()),
            None,
        )
        if isinstance(raw_perms, list) and raw_perms:
            perms = [p for p in raw_perms if p in ALL_COMMISSION_PERMISSIONS]
        elif matched_role:
            perms = list(matched_role.get('permissions') or ['overview', 'cases'])
            access_level = matched_role.get('access_level', access_level)
        else:
            perms = ['overview', 'cases']

        staff_doc = {
            'id': f'staff-{uuid.uuid4().hex[:8]}',
            'email': email,
            'name': name,
            'phone': phone,
            'role': role_name,
            'department': department,
            'access_level': access_level,
            'is_main_admin': False,
            'permissions': perms,
            'status': 'active',
            'password_hash': hash_password(password),
            'assignedBy': admin['name'],
            'createdAt': _now_iso(),
        }
        comm_db.staff.insert_one(staff_doc)
        public_staff = _sanitize_staff(staff_doc)

        # Notify newly assigned staff member via Email API + TalkSasa SMS + personal in-app notification
        dispatch_staff_welcome_notification(public_staff)
        _create_staff_notification(
            recipient_id=public_staff['id'],
            title=f'Welcome to ACC Commission Portal ({role_name})',
            message=f"Your account has been assigned the '{role_name}' role in {department} by {admin['name']}.",
            notif_type='success',
        )

        _record_audit(
            actor=admin['name'],
            portal='commission',
            action='STAFF_ASSIGNED',
            summary=f"Administrator assigned account to {name} ({email}) as '{role_name}'.",
        )
        return JsonResponse({'staff': public_staff}, status=201)

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def commission_staff_detail_view(request, staff_id: str):
    admin, err_resp = _require_commission_admin(request)
    if err_resp:
        return err_resp
    comm_db = get_commission_db()
    existing = strip_mongo_id(comm_db.staff.find_one({'id': staff_id}))
    if not existing:
        return JsonResponse({'error': 'Staff account not found'}, status=404)

    is_root = bool(existing.get('is_main_admin')) or existing.get('id') == 'staff-root-admin'

    if request.method in ('PATCH', 'PUT'):
        body = _json_body(request)
        updates = {}
        if 'name' in body and (body.get('name') or '').strip():
            updates['name'] = body['name'].strip()
        if 'phone' in body:
            updates['phone'] = (body.get('phone') or '').strip()
        if 'department' in body and (body.get('department') or '').strip():
            updates['department'] = body['department'].strip()
        if not is_root:
            if 'role' in body and (body.get('role') or '').strip():
                updates['role'] = body['role'].strip()
            if 'access_level' in body and body['access_level'] in ('readonly', 'standard', 'manager', 'full'):
                updates['access_level'] = body['access_level']
            if 'permissions' in body and isinstance(body['permissions'], list):
                updates['permissions'] = [p for p in body['permissions'] if p in ALL_COMMISSION_PERMISSIONS]
            if 'status' in body and body['status'] in ('active', 'suspended'):
                updates['status'] = body['status']
            if 'new_password' in body and len((body.get('new_password') or '').strip()) >= 8:
                updates['password_hash'] = hash_password(body['new_password'].strip())
        if updates:
            comm_db.staff.update_one({'id': staff_id}, {'$set': updates})
        updated = _sanitize_staff(strip_mongo_id(comm_db.staff.find_one({'id': staff_id})))
        if 'role' in updates or 'permissions' in updates or 'status' in updates:
            _create_staff_notification(
                recipient_id=staff_id,
                title='Your Commission Role / Access Was Updated',
                message=f"Updated by {admin['name']}: Role is now '{updated['role']}' ({updated['status']}).",
                notif_type='info',
            )
        _record_audit(
            actor=admin['name'],
            portal='commission',
            action='STAFF_ROLE_UPDATED',
            summary=f"Updated {updated['name']} ({updated['email']}) → role: {updated['role']}, status: {updated['status']}.",
        )
        return JsonResponse({'staff': updated})

    if request.method == 'DELETE':
        if is_root:
            return JsonResponse({'error': 'The primary .env Commission Administrator cannot be deleted.'}, status=400)
        comm_db.staff.delete_one({'id': staff_id})
        _record_audit(
            actor=admin['name'],
            portal='commission',
            action='STAFF_REMOVED',
            summary=f"Removed Commission staff account {existing.get('name')} ({existing.get('email')}).",
        )
        return JsonResponse({'deleted': True})

    return JsonResponse({'error': 'Method not allowed'}, status=405)


# ==============================================================================
# 6B. PER-STAFF ISOLATED COMMISSION NOTIFICATIONS
# ==============================================================================
@csrf_exempt
def commission_notifications_collection_view(request):
    user = extract_bearer_user(request)
    if not user:
        return JsonResponse({'error': 'Unauthorized'}, status=401)
    staff_id = user.get('id') or ''
    comm_db = get_commission_db()

    if request.method == 'GET':
        items = [
            strip_mongo_id(n)
            for n in comm_db.staff_notifications.find({'recipientId': staff_id}).sort('time', -1)
        ]
        return JsonResponse({'notifications': items})

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def commission_notification_detail_view(request, notif_id: str):
    user = extract_bearer_user(request)
    if not user:
        return JsonResponse({'error': 'Unauthorized'}, status=401)
    staff_id = user.get('id') or ''
    comm_db = get_commission_db()
    existing = strip_mongo_id(
        comm_db.staff_notifications.find_one({'id': notif_id, 'recipientId': staff_id})
    )
    if not existing:
        return JsonResponse({'error': 'Notification not found'}, status=404)

    if request.method == 'PATCH':
        body = _json_body(request)
        new_read = body.get('read', not existing.get('read', False))
        comm_db.staff_notifications.update_one(
            {'id': notif_id, 'recipientId': staff_id},
            {'$set': {'read': bool(new_read)}},
        )
        updated = strip_mongo_id(
            comm_db.staff_notifications.find_one({'id': notif_id, 'recipientId': staff_id})
        )
        return JsonResponse({'notification': updated})

    if request.method == 'DELETE':
        comm_db.staff_notifications.delete_one({'id': notif_id, 'recipientId': staff_id})
        return JsonResponse({'deleted': True})

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def commission_notifications_mark_all_read_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    user = extract_bearer_user(request)
    if not user:
        return JsonResponse({'error': 'Unauthorized'}, status=401)
    staff_id = user.get('id') or ''
    comm_db = get_commission_db()
    comm_db.staff_notifications.update_many({'recipientId': staff_id}, {'$set': {'read': True}})
    return JsonResponse({'ok': True})


@csrf_exempt
def commission_notifications_clear_view(request):
    if request.method != 'DELETE':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    user = extract_bearer_user(request)
    if not user:
        return JsonResponse({'error': 'Unauthorized'}, status=401)
    staff_id = user.get('id') or ''
    comm_db = get_commission_db()
    comm_db.staff_notifications.delete_many({'recipientId': staff_id})
    return JsonResponse({'ok': True})


def commission_analytics_view(request):
    db = get_db()
    comm_db = get_commission_db()

    complaints = [strip_mongo_id(c) for c in db.complaints.find({})]
    advocates = [strip_mongo_id(a) for a in db.advocates.find({})]
    audits = [strip_mongo_id(a) for a in comm_db.audit_logs.find({}).sort('timestamp', -1).limit(40)]

    total_cases = len(complaints)
    active_cases = sum(1 for c in complaints if int(c.get('stageIndex', 0)) < 4)
    resolved_cases = sum(1 for c in complaints if int(c.get('stageIndex', 0)) == 4)
    critical_cases = sum(1 for c in complaints if c.get('urgency') == 'Critical' and int(c.get('stageIndex', 0)) < 4)
    adr_eligible_cases = sum(1 for c in complaints if c.get('adrEligible'))
    total_claimed_kes = sum(float(c.get('claimedAmountKes', 0)) for c in complaints)
    total_recovered_kes = sum(float(c.get('recoveredAmountKes', 0)) for c in complaints)
    repeat_offenders = sum(1 for a in advocates if a.get('repeatOffenderFlag'))

    stage_distribution = []
    for st in CASE_STAGES:
        cnt = sum(1 for c in complaints if int(c.get('stageIndex', 0)) == st['index'])
        stage_distribution.append({
            'stageIndex': st['index'],
            'label': st['label'],
            'shortLabel': st['shortLabel'],
            'count': cnt,
        })

    # Case Ageing Buckets (for active/open complaints)
    now_dt = datetime.now(timezone.utc)
    ageing = {'0-30 days': 0, '31-60 days': 0, '61-90 days': 0, '90+ days': 0}
    by_county: dict = {}
    by_category: dict = {}
    counsel_workload: dict = {}
    ihadr_scheduled = 0
    ihadr_settled = 0
    tribunal_filed = 0

    for c in complaints:
        county = (c.get('complainantCounty') or 'Unspecified').strip() or 'Unspecified'
        by_county[county] = by_county.get(county, 0) + 1

        cat = (c.get('category') or 'Other').strip() or 'Other'
        by_category[cat] = by_category.get(cat, 0) + 1

        counsel = (c.get('assignedCounsel') or 'Unassigned').strip()
        if counsel not in counsel_workload:
            counsel_workload[counsel] = {'counsel': counsel, 'active': 0, 'resolved': 0, 'total': 0}
        counsel_workload[counsel]['total'] += 1
        if int(c.get('stageIndex', 0)) < 4:
            counsel_workload[counsel]['active'] += 1
            try:
                sub_dt = datetime.fromisoformat(str(c.get('submittedAt') or '').replace('Z', '+00:00'))
                age_days = max(0, (now_dt - sub_dt).days)
            except Exception:
                age_days = 0
            if age_days <= 30:
                ageing['0-30 days'] += 1
            elif age_days <= 60:
                ageing['31-60 days'] += 1
            elif age_days <= 90:
                ageing['61-90 days'] += 1
            else:
                ageing['90+ days'] += 1
        else:
            counsel_workload[counsel]['resolved'] += 1

        if c.get('ihadrSession'):
            ihadr_scheduled += 1
        if c.get('adrStatus') == 'ADR Settlement Reached':
            ihadr_settled += 1
        if c.get('tribunalRecord') and (c['tribunalRecord'].get('dtcCaseNumber') or c['tribunalRecord'].get('disposition')):
            tribunal_filed += 1

    certs = [strip_mongo_id(x) for x in db.certificates.find({})]
    good_standing_stats = {
        'totalRequests': len(certs),
        'approved': sum(1 for x in certs if x.get('status') == 'Approved'),
        'declined': sum(1 for x in certs if x.get('status') == 'Declined'),
        'pending': sum(1 for x in certs if x.get('status') == 'Pending'),
    }

    return JsonResponse({
        'kpis': {
            'totalCases': total_cases,
            'activeCases': active_cases,
            'resolvedCases': resolved_cases,
            'criticalCases': critical_cases,
            'adrEligibleCases': adr_eligible_cases,
            'ihadrScheduled': ihadr_scheduled,
            'ihadrSettled': ihadr_settled,
            'tribunalFiled': tribunal_filed,
            'totalClaimedKes': total_claimed_kes,
            'totalRecoveredKes': total_recovered_kes,
            'repeatOffendersCount': repeat_offenders,
        },
        'stageDistribution': stage_distribution,
        'ageingBuckets': [{'bucket': k, 'count': v} for k, v in ageing.items()],
        'counselWorkload': sorted(counsel_workload.values(), key=lambda r: r['active'], reverse=True),
        'byCounty': sorted([{'county': k, 'count': v} for k, v in by_county.items()], key=lambda r: r['count'], reverse=True),
        'byMisconductCategory': sorted([{'category': k, 'count': v} for k, v in by_category.items()], key=lambda r: r['count'], reverse=True),
        'goodStandingStats': good_standing_stats,
        'auditLogs': audits,
    })


# ==============================================================================
# 6B. CERTIFICATES OF GOOD STANDING (AUTOMATED & VERIFIABLE)
# ==============================================================================
def _notify_commission_staff_for_certificate(
    title: str,
    message: str,
    notif_type: str = 'info',
    cert_id: str = '',
) -> None:
    """Create In-App staff notifications for active Commission staff handling Good Standing / Advocates."""
    try:
        comm_db = get_commission_db()
        for s in comm_db.staff.find({}):
            if s.get('status', 'active') != 'active':
                continue
            is_main = bool(s.get('is_main_admin')) or s.get('id') == 'staff-root-admin'
            perms = s.get('permissions') or []
            if is_main or s.get('access_level') == 'full' or 'advocates' in perms:
                _create_staff_notification(
                    recipient_id=s.get('id', ''),
                    title=title,
                    message=message,
                    notif_type=notif_type,
                    case_id=cert_id,
                )
    except Exception:
        pass


@csrf_exempt
def certificates_collection_view(request):
    db = get_db()
    if request.method == 'GET':
        items = list(db.certificates.find({}).sort('requestedAt', -1))
        return JsonResponse({'certificates': [strip_mongo_id(i) for i in items]})

    if request.method == 'POST':
        body = _json_body(request)
        advocate_name = (body.get('advocateName') or '').strip()
        lsk_number = (body.get('lskNumber') or '').strip()
        email = (body.get('email') or '').strip()
        phone = (body.get('phone') or '').strip()
        purpose = (body.get('purpose') or 'General Professional Standing / Practicing Renewal').strip()
        law_firm = (body.get('lawFirm') or '').strip()

        if not advocate_name or not lsk_number:
            return JsonResponse({'error': 'Advocate name and LSK / P.105 number are required.'}, status=400)

        complaints = [strip_mongo_id(c) for c in db.complaints.find({})]

        # 1. Live LSK curl check for canonical advocate information (P.105, practice no, law firm, status)
        lsk_info = _lookup_advocate_via_lsk_curl(advocate_name, lsk_number, complaints=complaints)
        if lsk_info.get('verified'):
            if not law_firm and lsk_info.get('lawFirm'):
                law_firm = lsk_info['lawFirm']

        # Build canonical identifiers for strict duplicate-lawyer prevention
        candidate_lsks = {
            _normalize_lsk_code(lsk_number),
            _normalize_lsk_code(lsk_info.get('p105Number', '')),
            _normalize_lsk_code(lsk_info.get('practiceNumber', '')),
            _normalize_lsk_code(lsk_info.get('lskNumber', '')),
        }
        candidate_lsks.discard('')
        candidate_names = {
            _normalize_advocate_name(advocate_name),
            _normalize_advocate_name(lsk_info.get('matchedName', '')),
        }
        candidate_names.discard('')

        # 2. Prevent duplicate Pending / Approved submissions for the same lawyer
        existing_certs = [strip_mongo_id(x) for x in db.certificates.find({})]
        for ex in existing_certs:
            ex_status = str(ex.get('status') or '')
            if ex_status not in ('Pending', 'Approved'):
                continue
            ex_lsk_meta = ex.get('lskVerification') or {}
            ex_lsks = {
                _normalize_lsk_code(ex.get('lskNumber', '')),
                _normalize_lsk_code(ex_lsk_meta.get('p105Number', '')),
                _normalize_lsk_code(ex_lsk_meta.get('practiceNumber', '')),
                _normalize_lsk_code(ex_lsk_meta.get('lskNumber', '')),
            }
            ex_lsks.discard('')
            ex_names = {
                _normalize_advocate_name(ex.get('advocateName', '')),
                _normalize_advocate_name(ex_lsk_meta.get('matchedName', '')),
            }
            ex_names.discard('')

            same_lsk = bool(candidate_lsks and ex_lsks and (candidate_lsks & ex_lsks))
            same_name = bool(candidate_names and ex_names and (candidate_names & ex_names))
            if same_lsk or same_name:
                return JsonResponse(
                    {
                        'error': (
                            f"Duplicate submission blocked: A {ex_status} Certificate of Good Standing "
                            f"({ex.get('id')}, Verification Code: {ex.get('verificationCode')}) already exists for "
                            f"{ex.get('advocateName')} ({ex.get('lskNumber')})."
                        ),
                        'duplicateCertificate': ex,
                        'lskVerification': lsk_info,
                    },
                    status=409,
                )

        # 3. Automated ACC screening against active complaints & Tribunal sanctions (using both submitted + LSK canonical IDs)
        matching_cases = []
        for c in complaints:
            c_lsk_meta = c.get('lskVerification') or {}
            c_lsks = {
                _normalize_lsk_code(c.get('advocateLskNumber', '')),
                _normalize_lsk_code(c_lsk_meta.get('p105Number', '')),
                _normalize_lsk_code(c_lsk_meta.get('practiceNumber', '')),
            }
            c_lsks.discard('')
            c_name = _normalize_advocate_name(c.get('advocateName', ''))
            if (candidate_lsks and c_lsks and (candidate_lsks & c_lsks)) or (
                c_name and any(cn and (cn in c_name or c_name in cn) for cn in candidate_names)
            ):
                matching_cases.append(c)

        active_complaints = [c for c in matching_cases if int(c.get('stageIndex') or 0) < 4]
        sanctioned = [
            c for c in matching_cases
            if isinstance(c.get('tribunalRecord'), dict)
            and any(k in str(c['tribunalRecord'].get('sanctionType') or '').lower() for k in ('suspension', 'strike off'))
        ]

        clearance_eligible = len(active_complaints) == 0 and len(sanctioned) == 0
        lsk_firm = (lsk_info.get('lawFirm') or '').strip()
        lsk_firm_suffix = f' • {lsk_firm}' if lsk_firm else ''
        lsk_status_note = (
            f" LSK Live Roll: {lsk_info.get('practicingStatus')} ({lsk_info.get('practicingYear') or 'current'}){lsk_firm_suffix}."
            if lsk_info.get('verified')
            else ' LSK Live Roll: No direct match returned; verify practising status manually.'
        )
        screening_note = (
            'Clear: No pending ACC complaints or active Disciplinary Tribunal sanctions on record.' + lsk_status_note
            if clearance_eligible
            else f'Hold for Counsel Review: {len(active_complaints)} active complaint(s) and {len(sanctioned)} Tribunal sanction(s) found.' + lsk_status_note
        )

        now = _now_iso()
        cert_id = f"CGS-2026-{int(time.time()) % 9000 + 1000}"
        verification_code = f"ACC-CGS-2026-{uuid.uuid4().hex[:6].upper()}"
        authed_citizen = _extract_citizen_user(request)
        cert_owner_uid = authed_citizen['user_id'] if authed_citizen else ''
        cert_doc = {
            'id': cert_id,
            'ownerUserId': cert_owner_uid,
            'verificationCode': verification_code,
            'advocateName': advocate_name,
            'lskNumber': lsk_number,
            'lawFirm': law_firm,
            'email': email,
            'phone': phone,
            'purpose': purpose,
            'status': 'Pending',
            'autoScreeningEligible': clearance_eligible,
            'autoScreeningNote': screening_note,
            'activeComplaintsCount': len(active_complaints),
            'activeCaseIds': [c.get('id') for c in active_complaints],
            'lskVerification': lsk_info,
            'requestedAt': now,
            'updatedAt': now,
            'issuedAt': None,
            'reviewedBy': None,
            'reviewNote': '',
        }
        db.certificates.insert_one(cert_doc)

        # 4. Wire In-App (User + Commission), Email, and SMS notifications
        profile_uid = cert_owner_uid or 'dejury_portal_guest'
        profile = strip_mongo_id(db.profiles.find_one({'user_id': profile_uid})) or INITIAL_CITIZEN_PROFILE

        notif_id = f'notif-cgs-{int(time.time() * 1000)}'
        dispatch_res = dispatch_certificate_requested_notifications(
            cert=cert_doc,
            profile=profile,
            notification_id=notif_id,
        )
        channels_dispatched = dispatch_res.get('channelsDispatched') or ['In-App']

        user_notif = {
            'id': notif_id,
            'recipientUserId': cert_owner_uid,
            'title': f'Certificate of Good Standing Requested — {cert_id}',
            'message': (
                f'Request for {advocate_name} ({lsk_number}) received. '
                f'Verification Code: {verification_code}. {screening_note}'
            ),
            'time': now,
            'type': 'info' if clearance_eligible else 'warning',
            'read': False,
            'caseId': cert_id,
            'channelsDispatched': channels_dispatched,
        }
        db.notifications.insert_one(user_notif)

        _notify_commission_staff_for_certificate(
            title=f'New Good Standing Request: {cert_id}',
            message=f'{advocate_name} ({lsk_number}) requested a Certificate of Good Standing. {screening_note}',
            notif_type='info' if clearance_eligible else 'warning',
            cert_id=cert_id,
        )

        _record_audit(
            actor=advocate_name,
            portal='citizen',
            action='GOOD_STANDING_REQUESTED',
            summary=f'Requested Certificate of Good Standing ({cert_id}) for {advocate_name} ({lsk_number}). {screening_note}',
        )
        return JsonResponse(
            {
                'certificate': strip_mongo_id(cert_doc),
                'notification': strip_mongo_id(user_notif),
                'channelsDispatched': channels_dispatched,
                'lskVerification': lsk_info,
            },
            status=201,
        )

    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def certificate_detail_view(request, cert_id: str):
    db = get_db()
    existing = strip_mongo_id(db.certificates.find_one({'id': cert_id}))
    if not existing:
        return JsonResponse({'error': f'Certificate request {cert_id} not found'}, status=404)

    if request.method == 'GET':
        return JsonResponse({'certificate': existing})

    if request.method in ('PATCH', 'PUT'):
        body = _json_body(request)
        comm_user = extract_bearer_user(request)
        status = (body.get('status') or existing.get('status')).strip()
        if status not in ('Pending', 'Approved', 'Declined'):
            return JsonResponse({'error': 'Invalid status'}, status=400)
        now = _now_iso()
        reviewer = body.get('reviewedBy') or (comm_user.get('name') if comm_user else 'ACC State Counsel')
        updates = {
            'status': status,
            'reviewedBy': reviewer,
            'reviewNote': (body.get('reviewNote') or '').strip(),
            'updatedAt': now,
        }
        if status == 'Approved' and not existing.get('issuedAt'):
            updates['issuedAt'] = now
        db.certificates.update_one({'id': cert_id}, {'$set': updates})
        updated = strip_mongo_id(db.certificates.find_one({'id': cert_id}))

        # Wire In-App (User + Commission), Email, and SMS notifications on Approved / Declined
        cert_owner_uid = existing.get('ownerUserId') or ''
        profile = strip_mongo_id(db.profiles.find_one({'user_id': cert_owner_uid or 'dejury_portal_guest'})) or INITIAL_CITIZEN_PROFILE
        notif_id = f'notif-cgs-dec-{int(time.time() * 1000)}'
        dispatch_res = dispatch_certificate_decision_notifications(
            cert=updated,
            reviewer=reviewer,
            profile=profile,
            notification_id=notif_id,
        )
        channels_dispatched = dispatch_res.get('channelsDispatched') or ['In-App']

        user_notif = {
            'id': notif_id,
            'recipientUserId': cert_owner_uid,
            'title': f'Certificate of Good Standing {status} — {cert_id}',
            'message': (
                f'Your Certificate of Good Standing for {updated.get("advocateName")} ({updated.get("lskNumber")}) '
                f'has been {status} by {reviewer}. '
                f'{("Verification Code: " + str(updated.get("verificationCode")) + ". ") if status == "Approved" else ""}'
                f'{updated.get("reviewNote") or ""}'
            ).strip(),
            'time': now,
            'type': 'success' if status == 'Approved' else 'warning',
            'read': False,
            'caseId': cert_id,
            'channelsDispatched': channels_dispatched,
        }
        db.notifications.insert_one(user_notif)

        _notify_commission_staff_for_certificate(
            title=f'Good Standing {status}: {cert_id}',
            message=f'{reviewer} marked {updated.get("advocateName")} ({updated.get("lskNumber")}) as {status}.',
            notif_type='success' if status == 'Approved' else 'warning',
            cert_id=cert_id,
        )

        _record_audit(
            actor=reviewer,
            portal='commission',
            action=f'GOOD_STANDING_{status.upper()}',
            summary=f'{reviewer} marked Certificate {cert_id} ({updated.get("advocateName")}) as {status}.',
        )
        return JsonResponse({
            'certificate': updated,
            'channelsDispatched': channels_dispatched,
        })

    return JsonResponse({'error': 'Method not allowed'}, status=405)


def verify_certificate_view(request, code: str):
    """Public verification endpoint for ACC Certificates of Good Standing (eCitizen / LSK / Courts)."""
    db = get_db()
    clean = (code or '').strip().upper()
    cert = db.certificates.find_one({'verificationCode': clean}) or db.certificates.find_one({'id': clean})
    if not cert:
        return JsonResponse({'valid': False, 'message': f'No ACC Certificate of Good Standing found for "{code}".'}, status=404)
    doc = strip_mongo_id(cert)
    is_valid = doc.get('status') == 'Approved'
    return JsonResponse({
        'valid': is_valid,
        'status': doc.get('status'),
        'certificate': {
            'id': doc.get('id'),
            'verificationCode': doc.get('verificationCode'),
            'advocateName': doc.get('advocateName'),
            'lskNumber': doc.get('lskNumber'),
            'lawFirm': doc.get('lawFirm'),
            'purpose': doc.get('purpose'),
            'issuedAt': doc.get('issuedAt'),
            'reviewedBy': doc.get('reviewedBy'),
        },
        'message': (
            f"VERIFIED: Authentic ACC Certificate of Good Standing issued to {doc.get('advocateName')} ({doc.get('lskNumber')})."
            if is_valid
            else f"Certificate request {doc.get('id')} is currently {doc.get('status')} and not valid for good standing."
        ),
    })


# ==============================================================================
# 6C. OAG AGGREGATE STATS INTEGRATION & OPENAPI 3.0 DOCUMENTATION (SLIDE 10)
# ==============================================================================
def oag_aggregate_stats_view(request):
    """Aggregate-only statistics endpoint for OAG LCMS / OAG Dashboard (strictly zero PII or case-level data)."""
    db = get_db()
    complaints = [strip_mongo_id(c) for c in db.complaints.find({})]
    certs = [strip_mongo_id(x) for x in db.certificates.find({})]
    by_category: dict = {}
    by_county: dict = {}
    for c in complaints:
        cat = (c.get('category') or 'Other').strip()
        by_category[cat] = by_category.get(cat, 0) + 1
        cty = (c.get('complainantCounty') or 'Unspecified').strip()
        by_county[cty] = by_county.get(cty, 0) + 1

    return JsonResponse({
        'source': 'ACCMIS (Advocates Complaints Commission)',
        'dataClassification': 'AGGREGATE_ONLY_NO_PII',
        'generatedAt': _now_iso(),
        'summary': {
            'totalComplaints': len(complaints),
            'runningFiles': sum(1 for c in complaints if int(c.get('stageIndex') or 0) < 4),
            'resolvedFiles': sum(1 for c in complaints if int(c.get('stageIndex') or 0) == 4),
            'ihadrEligible': sum(1 for c in complaints if c.get('adrEligible')),
            'ihadrSettled': sum(1 for c in complaints if c.get('adrStatus') == 'ADR Settlement Reached'),
            'tribunalMatters': sum(1 for c in complaints if c.get('tribunalRecord') and c['tribunalRecord'].get('dtcCaseNumber')),
            'totalRecoveredKes': sum(float(c.get('recoveredAmountKes') or 0) for c in complaints),
            'certificatesRequested': len(certs),
            'certificatesIssued': sum(1 for x in certs if x.get('status') == 'Approved'),
        },
        'byMisconductCategory': by_category,
        'byCounty': by_county,
    })


def openapi_spec_view(request):
    """API-first OpenAPI 3.0 specification for ACCMIS & external government integrations."""
    host = request.build_absolute_uri('/').rstrip('/')
    spec = {
        'openapi': '3.0.3',
        'info': {
            'title': 'ACCMIS — Advocates Complaints Commission Management Information System API',
            'version': '2.0.0',
            'description': (
                'API-first REST interface for Kenya Advocates Complaints Commission (Cap 16, Section 53). '
                'Supports eCitizen online intake, LSK verification, verifiable Certificates of Good Standing, '
                'IHADR/Tribunal tracking, and aggregate-only OAG LCMS statistics (no direct DB-to-DB links).'
            ),
            'contact': {'name': 'Advocates Complaints Commission (OAG)', 'email': 'acc@ag.go.ke'},
        },
        'servers': [{'url': f'{host}/api'}],
        'paths': {
            '/health': {'get': {'summary': 'System health & storage status', 'responses': {'200': {'description': 'OK'}}}},
            '/complaints': {
                'get': {'summary': 'List registered complaints', 'responses': {'200': {'description': 'Complaint list'}}},
                'post': {'summary': 'Register a new complaint (Online / Walk-In / Email / Outreach) with duplicate check, workload allocation, and Juri AI intake review', 'responses': {'201': {'description': 'Created'}}},
            },
            '/complaints/check-duplicate': {'post': {'summary': 'Check for duplicate complaints by Complainant ID & Advocate LSK/Name', 'responses': {'200': {'description': 'Duplicate check result'}}}},
            '/complaints/{case_id}': {
                'get': {'summary': 'Get complaint particulars', 'responses': {'200': {'description': 'Complaint detail'}}},
                'patch': {'summary': 'Update complaint stage, supervisory approval, IHADR session, or Tribunal sanction', 'responses': {'200': {'description': 'Updated'}}},
            },
            '/complaints/{case_id}/refresh-brief': {'post': {'summary': 'Run Juri Citizen + Juri Counsel verification & brief curation', 'responses': {'200': {'description': 'Refreshed brief'}}}},
            '/complaints/extract-signature': {'post': {'summary': 'Extract clean transparent PNG signature from uploaded image or PDF', 'responses': {'200': {'description': 'Extracted signature'}}}},
            '/certificates': {
                'get': {'summary': 'List Certificate of Good Standing requests', 'responses': {'200': {'description': 'Certificate list'}}},
                'post': {'summary': 'Request a Certificate of Good Standing with automated ACC clearance check', 'responses': {'201': {'description': 'Request created'}}},
            },
            '/certificates/{cert_id}': {'patch': {'summary': 'Approve or decline a Certificate of Good Standing request', 'responses': {'200': {'description': 'Updated'}}}},
            '/certificates/verify/{code}': {'get': {'summary': 'Publicly verify a Certificate of Good Standing by verification code', 'responses': {'200': {'description': 'Verification result'}}}},
            '/advocates/lsk-search': {'get': {'summary': 'Live Law Society of Kenya (LSK) practising certificate verification', 'responses': {'200': {'description': 'LSK search results'}}}},
            '/commission/analytics': {'get': {'summary': 'Commission KPIs, Case Ageing, Counsel Workload, County & Misconduct Analytics', 'responses': {'200': {'description': 'Analytics payload'}}}},
            '/integrations/oag-stats': {'get': {'summary': 'Aggregate-only statistics for OAG LCMS / OAG Dashboard (zero PII)', 'responses': {'200': {'description': 'Aggregate stats'}}}},
        },
    }
    return JsonResponse(spec)


def openapi_docs_view(request):
    """Lightweight interactive OpenAPI viewer at /api/docs."""
    html = """<!doctype html>
<html><head><title>ACCMIS OpenAPI Docs</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" /></head>
<body style="margin:0"><div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: '/api/openapi.json', dom_id: '#swagger-ui' });</script>
</body></html>"""
    return HttpResponse(html, content_type='text/html')


# ==============================================================================
# 7. SERVER-SIDE JURI AI AGENT & ELEVENLABS VOICE BROKER
# ==============================================================================
@csrf_exempt
def agent_chat_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    query = body.get('query') or ''
    portal = body.get('portal') or 'citizen'
    requested_model = body.get('model') or None
    history = body.get('history') if isinstance(body.get('history'), list) else []

    db = get_db()
    complaints = [strip_mongo_id(c) for c in db.complaints.find({}).sort('submittedAt', -1)]
    advocates = [strip_mongo_id(a) for a in db.advocates.find({})]
    user = dict(strip_mongo_id(db.profiles.find_one({'user_id': 'dejury_portal_guest'})) or INITIAL_CITIZEN_PROFILE)
    requested_lang = (body.get('language') or '').strip()
    if requested_lang in ('English', 'Kiswahili', 'Bilingual (EN + SW)'):
        ns = dict(user.get('notification_settings') or {})
        ns['language'] = requested_lang
        user['notification_settings'] = ns

    response = process_juri_chat_query(
        query=query,
        portal=portal,
        user=user,
        complaints=complaints,
        advocates=advocates,
        requested_model=requested_model,
        history=history,
        media_loader=lambda mid: db.media_files.find_one({'id': mid}),
    )
    return JsonResponse(response)


def agent_a2a_messages_view(request):
    """Inspect Agent-to-Agent (Juri Citizen <-> Juri Counsel) handoff messages."""
    if request.method != 'GET':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    recipient = (request.GET.get('recipient') or '').strip() or None
    case_id = (request.GET.get('case_id') or '').strip() or None
    msgs = a2a_bus.get_messages(recipient=recipient, case_id=case_id, limit=25)
    return JsonResponse({'messages': msgs, 'count': len(msgs)})


def agent_mcp_tools_view(request):
    """MCP Tool Discovery endpoint listing all registered tools for Juri Citizen & Juri Counsel."""
    if request.method != 'GET':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    owner = (request.GET.get('owner') or '').strip() or None
    tools = list_mcp_tools(owner=owner)
    return JsonResponse({'tools': tools, 'count': len(tools)})


def agent_models_view(request):
    if request.method != 'GET':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    return JsonResponse({
        'active_model': get_active_model(),
        'available_models': list_available_models(),
        'llm_configured': has_llm_api_key(),
    })


@csrf_exempt
def agent_select_model_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    body = _json_body(request)
    model_id = (body.get('model') or '').strip()
    if not model_id:
        return JsonResponse({'error': 'Model ID is required.'}, status=400)
    try:
        updated = set_active_model(model_id)
        return JsonResponse({'success': True, **updated})
    except ValueError as exc:
        return JsonResponse({'error': str(exc)}, status=400)


@csrf_exempt
def agent_triage_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    db = get_db()
    advocates = [strip_mongo_id(a) for a in db.advocates.find({})]
    analysis = run_juri_triage(
        narrative=body.get('narrative', ''),
        claimed_amount_kes=float(body.get('claimedAmountKes') or 0),
        advocate_name=body.get('advocateName', ''),
        advocate_lsk_number=body.get('advocateLskNumber', ''),
        legal_matter_type=body.get('legalMatterType', 'Conveyancing / Land Sale Proceeds'),
        evidence_count=int(body.get('evidenceCount') or 0),
        advocates=advocates,
    )
    return JsonResponse({'analysis': analysis})


def agent_voice_session_view(request):
    payload = get_elevenlabs_voice_session()
    return JsonResponse(payload)

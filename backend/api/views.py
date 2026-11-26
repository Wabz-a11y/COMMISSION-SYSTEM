import base64
import json
import re
import time
import uuid
from datetime import datetime, timezone
from django.http import HttpResponse, JsonResponse
from django.views.decorators.csrf import csrf_exempt

from .agent_service import (
    format_kes,
    get_active_model,
    get_elevenlabs_voice_session,
    has_llm_api_key,
    list_available_models,
    process_juri_chat_query,
    run_juri_triage,
    set_active_model,
)
from .auth_utils import create_commission_jwt, extract_bearer_user, hash_password, verify_password
from .database import get_commission_db, get_db, get_storage_mode, strip_mongo_id
from .seed_data import CASE_STAGES, INITIAL_CITIZEN_PROFILE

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


# ==============================================================================
# 2. COMPLAINTS CRUD (SHARED BY USER FRONTEND & COMMISSION PORTAL)
# ==============================================================================
@csrf_exempt
def complaints_collection_view(request):
    db = get_db()

    if request.method == 'GET':
        items = list(db.complaints.find({}).sort('submittedAt', -1))
        cleaned = [strip_mongo_id(i) for i in items]
        return JsonResponse({'complaints': cleaned})

    if request.method == 'POST':
        body = _json_body(request)
        advocates = [strip_mongo_id(a) for a in db.advocates.find({})]
        profile = strip_mongo_id(db.profiles.find_one({'user_id': 'dejury_portal_guest'})) or INITIAL_CITIZEN_PROFILE

        now = _now_iso()
        case_id = body.get('id') or f"ACC-2026-{4200 + int(time.time()) % 5500}"
        claimed = float(body.get('claimedAmountKes') or 0)
        narrative = (body.get('narrative') or '').strip()
        advocate_name = (body.get('advocateName') or '').strip()
        advocate_lsk = (body.get('advocateLskNumber') or 'LSK/PENDING').strip()
        matter_type = body.get('legalMatterType') or 'Conveyancing / Land Sale Proceeds'
        evidence = body.get('evidence') or []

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

        new_case = {
            'id': case_id,
            'title': (body.get('title') or f'{category} — {advocate_name}').strip(),
            'complainantName': complainant_name,
            'complainantIdNumber': (body.get('complainantIdNumber') or '').strip(),
            'complainantPhone': (body.get('complainantPhone') or '').strip(),
            'complainantEmail': (body.get('complainantEmail') or '').strip(),
            'complainantCounty': (body.get('complainantCounty') or '').strip(),
            'advocateName': advocate_name,
            'advocateLskNumber': advocate_lsk,
            'lawFirmName': (body.get('lawFirmName') or f'{advocate_name} Advocates').strip(),
            'legalMatterType': matter_type,
            'category': category,
            'claimedAmountKes': claimed,
            'recoveredAmountKes': float(body.get('recoveredAmountKes') or 0),
            'incidentDate': body.get('incidentDate') or now[:10],
            'submittedAt': now,
            'updatedAt': now,
            'stageIndex': 0,
            'status': 'Intake & OCR Triage',
            'urgency': urgency,
            'assignedCounsel': (
                'Lydia Ochako (ACC Deputy Chief State Counsel)'
                if urgency == 'Critical'
                else 'ACC Intake & ADR Triage Desk'
            ),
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
                'description': f'Classified under "{category}" ({urgency} urgency • {format_kes(claimed)}). {adr_status}.',
                'timestamp': now,
                'actor': complainant_name,
                'channelNotified': channels,
            }],
        }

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
                {'user_id': 'dejury_portal_guest'},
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

        notif = {
            'id': f'notif-{int(time.time() * 1000)}',
            'title': f'Complaint Filed & Digitized: {case_id}',
            'message': (
                f'Your ACC Help Form complaint "{new_case["title"]}" against {advocate_name} '
                f'({format_kes(claimed)}) passed Juri Triage ({urgency} urgency). {adr_status}.'
            ),
            'time': now,
            'type': 'success',
            'read': False,
            'caseId': case_id,
            'channelsDispatched': channels,
        }
        db.notifications.insert_one(notif)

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
        actor = (
            body.get('actor')
            or (comm_user.get('name') if comm_user else None)
            or (existing.get('complainantName') + ' (Complainant)')
        )

        updates = {'updatedAt': now}
        editable_fields = [
            'title', 'advocateName', 'advocateLskNumber', 'lawFirmName',
            'category', 'legalMatterType', 'claimedAmountKes', 'recoveredAmountKes',
            'narrative', 'stageIndex', 'status', 'urgency', 'assignedCounsel',
            'adrEligible', 'adrStatus', 'aiSummaryBrief', 'evidence', 'helpFormDetails',
        ]
        for field in editable_fields:
            if field in body and body[field] is not None:
                updates[field] = body[field]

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

        notif = {
            'id': f'notif-upd-{int(time.time() * 1000)}',
            'title': (
                f'Commission Action on {case_id}: {updated_doc["status"]}'
                if portal == 'commission'
                else f'Case Progress & Audit Update ({case_id})'
            ),
            'message': notify_reason or f'Case {case_id} updated by {actor}.',
            'time': now,
            'type': 'success' if int(updated_doc.get('stageIndex', 0)) == 4 else 'info',
            'read': False,
            'caseId': case_id,
            'channelsDispatched': channels,
        }
        db.notifications.insert_one(notif)

        _record_audit(
            actor=actor,
            portal=portal,
            action='CASE_UPDATED',
            case_id=case_id,
            summary=notify_reason or f'Updated case {case_id} ({updated_doc["status"]}).',
        )

        return JsonResponse({'complaint': updated_doc, 'notification': strip_mongo_id(notif)})

    return JsonResponse({'error': 'Method not allowed'}, status=405)


# ==============================================================================
# 3. PERSISTENT EVIDENCE FILE UPLOAD & MEDIA SERVING (STORED IN MONGODB)
# ==============================================================================
@csrf_exempt
def upload_evidence_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    uploaded = request.FILES.get('file')
    if not uploaded:
        return JsonResponse({'error': 'No file uploaded'}, status=400)

    doc_category = request.POST.get('documentCategory', 'Supporting Exhibit')
    mime = uploaded.content_type or 'application/octet-stream'
    fname = uploaded.name

    file_type = 'pdf'
    if mime.startswith('image/') or fname.lower().endswith(('.png', '.jpg', '.jpeg', '.webp', '.gif')):
        file_type = 'image'
    elif mime.startswith('video/') or fname.lower().endswith(('.mp4', '.webm', '.mov')):
        file_type = 'video'

    raw_bytes = uploaded.read()
    media_id = f'media-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}'
    now = _now_iso()

    db = get_db()
    db.media_files.insert_one({
        'id': media_id,
        'name': fname,
        'mimeType': mime,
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
        'mimeType': mime,
        'sizeBytes': len(raw_bytes),
        'uploadedAt': now,
        'url': media_url,
        'documentCategory': doc_category,
        'ocrVerified': True,
        'ocrExtractedSummary': f'Juri OCR Verified Copy ({doc_category} • {file_type.upper()})',
    }
    return JsonResponse({'attachment': attachment}, status=201)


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
        adv_id = body.get('id') or f'adv-{uuid.uuid4().hex[:6]}'
        new_adv = {
            'id': adv_id,
            'name': (body.get('name') or '').strip(),
            'lskNumber': (body.get('lskNumber') or '').strip(),
            'lawFirm': (body.get('lawFirm') or '').strip(),
            'county': (body.get('county') or 'Nairobi').strip(),
            'practisingStatus': body.get('practisingStatus') or 'Valid 2026',
            'admissionYear': int(body.get('admissionYear') or 2020),
            'specialties': body.get('specialties') or ['General Practice'],
            'activeComplaintsCount': int(body.get('activeComplaintsCount') or 0),
            'resolvedComplaintsCount': int(body.get('resolvedComplaintsCount') or 0),
            'repeatOffenderFlag': bool(body.get('repeatOffenderFlag', False)),
            'riskLevel': body.get('riskLevel') or 'Low',
            'patternNote': body.get('patternNote') or 'Registered in ACC / LSK verification ledger.',
        }
        db.advocates.insert_one(new_adv)
        _record_audit(
            actor=body.get('actor', 'ACC Registry Officer'),
            portal='commission',
            action='ADVOCATE_ADDED',
            summary=f"Added {new_adv['name']} ({new_adv['lskNumber']}) to LSK/ACC registry.",
        )
        return JsonResponse({'advocate': strip_mongo_id(new_adv)}, status=201)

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


# ==============================================================================
# 5. CITIZEN NOTIFICATIONS & PROFILE SETTINGS
# ==============================================================================
@csrf_exempt
def notifications_collection_view(request):
    db = get_db()
    if request.method == 'GET':
        items = [strip_mongo_id(n) for n in db.notifications.find({}).sort('time', -1)]
        return JsonResponse({'notifications': items})
    return JsonResponse({'error': 'Method not allowed'}, status=405)


@csrf_exempt
def notification_detail_view(request, notif_id: str):
    db = get_db()
    existing = strip_mongo_id(db.notifications.find_one({'id': notif_id}))
    if not existing:
        return JsonResponse({'error': 'Notification not found'}, status=404)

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
    db.notifications.update_many({}, {'$set': {'read': True}})
    return JsonResponse({'ok': True})


@csrf_exempt
def notifications_clear_view(request):
    if request.method != 'DELETE':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    db = get_db()
    db.notifications.delete_many({})
    return JsonResponse({'ok': True})


@csrf_exempt
def notifications_test_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)
    db = get_db()
    body = _json_body(request)
    settings_obj = body.get('settings') or {}
    channels_map = settings_obj.get('channels') or {'in_app': True}
    active = [('In-App' if k == 'in_app' else k.upper()) for k, v in channels_map.items() if v]

    top_case = strip_mongo_id(next(iter(db.complaints.find({}).sort('submittedAt', -1)), None))
    cid = (top_case or {}).get('id', 'General Alert')
    st_idx = int((top_case or {}).get('stageIndex', 0)) + 1
    st_label = (top_case or {}).get('status', 'Active Registry')

    notif = {
        'id': f'notif-test-{int(time.time() * 1000)}',
        'title': f'Multi-Channel Progress Alert ({cid})',
        'message': (
            f"[{settings_obj.get('language', 'English')}] Case {cid} is at Stage {st_idx}/5 "
            f"({st_label}). Dispatched to {settings_obj.get('phone_number') or 'registered phone'} "
            f"& {settings_obj.get('custom_email') or 'registered email'}."
        ),
        'time': _now_iso(),
        'type': 'success',
        'read': False,
        'caseId': cid,
        'channelsDispatched': active,
    }
    db.notifications.insert_one(notif)
    return JsonResponse({'notification': strip_mongo_id(notif)}, status=201)


@csrf_exempt
def citizen_profile_view(request):
    db = get_db()
    if request.method == 'GET':
        prof = strip_mongo_id(db.profiles.find_one({'user_id': 'dejury_portal_guest'})) or INITIAL_CITIZEN_PROFILE
        return JsonResponse({'profile': prof})

    if request.method in ('PUT', 'PATCH'):
        body = _json_body(request)
        body['user_id'] = 'dejury_portal_guest'
        db.profiles.update_one({'user_id': 'dejury_portal_guest'}, {'$set': body}, upsert=True)
        prof = strip_mongo_id(db.profiles.find_one({'user_id': 'dejury_portal_guest'}))
        return JsonResponse({'profile': prof})

    return JsonResponse({'error': 'Method not allowed'}, status=405)


EMAIL_REGEX = re.compile(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$')


# ==============================================================================
# 6. COMMISSION PORTAL AUTHENTICATION, ANALYTICS & AUDIT LOGS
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

    public_staff = {k: v for k, v in staff.items() if k != 'password_hash'}
    token = create_commission_jwt(public_staff)

    _record_audit(
        actor=public_staff['name'],
        portal='commission',
        action='STAFF_LOGIN',
        summary=f"{public_staff['name']} signed in to the ACC Commission Portal.",
    )
    return JsonResponse({'token': token, 'staff': public_staff})


@csrf_exempt
def commission_register_view(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Method not allowed'}, status=405)

    body = _json_body(request)
    name = (body.get('name') or '').strip()
    email = (body.get('email') or '').strip().lower()
    role = (body.get('role') or 'State Counsel').strip() or 'State Counsel'
    department = (body.get('department') or 'Complaints & Investigations').strip() or 'Complaints & Investigations'
    password = (body.get('password') or '').strip()

    if len(name) < 2:
        return JsonResponse({'error': 'Full name must be at least 2 characters.'}, status=400)
    if not email or not EMAIL_REGEX.match(email):
        return JsonResponse({'error': 'Please enter a valid email address.'}, status=400)
    if len(password) < 8 or not re.search(r'[A-Za-z]', password) or not re.search(r'\d', password):
        return JsonResponse(
            {'error': 'Password must be at least 8 characters and include both letters and numbers.'},
            status=400,
        )

    comm_db = get_commission_db()
    existing = comm_db.staff.find_one({'email': email})
    if existing:
        return JsonResponse({'error': 'An account with this email is already registered.'}, status=409)

    staff_doc = {
        'id': f'staff-{uuid.uuid4().hex[:8]}',
        'email': email,
        'name': name,
        'role': role,
        'department': department,
        'password_hash': hash_password(password),
        'createdAt': _now_iso(),
    }
    comm_db.staff.insert_one(staff_doc)

    public_staff = {k: v for k, v in staff_doc.items() if k not in ('password_hash', '_id')}
    token = create_commission_jwt(public_staff)

    _record_audit(
        actor=public_staff['name'],
        portal='commission',
        action='STAFF_REGISTER',
        summary=f"New Commission staff account registered: {public_staff['name']} ({public_staff['role']}).",
    )
    return JsonResponse({'token': token, 'staff': public_staff}, status=201)


def commission_me_view(request):
    user = extract_bearer_user(request)
    if not user:
        return JsonResponse({'error': 'Unauthorized'}, status=401)
    return JsonResponse({'staff': user})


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

    return JsonResponse({
        'kpis': {
            'totalCases': total_cases,
            'activeCases': active_cases,
            'resolvedCases': resolved_cases,
            'criticalCases': critical_cases,
            'adrEligibleCases': adr_eligible_cases,
            'totalClaimedKes': total_claimed_kes,
            'totalRecoveredKes': total_recovered_kes,
            'repeatOffendersCount': repeat_offenders,
        },
        'stageDistribution': stage_distribution,
        'auditLogs': audits,
    })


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
    user = strip_mongo_id(db.profiles.find_one({'user_id': 'dejury_portal_guest'})) or INITIAL_CITIZEN_PROFILE

    response = process_juri_chat_query(
        query=query,
        portal=portal,
        user=user,
        complaints=complaints,
        advocates=advocates,
        requested_model=requested_model,
        history=history,
    )
    return JsonResponse(response)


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

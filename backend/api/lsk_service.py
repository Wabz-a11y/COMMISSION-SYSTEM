import json
import shutil
import subprocess
import time
from typing import Any, Dict, List, Optional, Tuple

LSK_BASE_URL = 'https://lskerp.lsk.or.ke/api/member'
_TOKEN_CACHE: Dict[str, Any] = {'token': None, 'fetched_at': 0.0}
_TOKEN_TTL_SECONDS = 600  # 10 minutes


def _curl_post_json(url: str, payload: Dict[str, Any], timeout_s: int = 15) -> Dict[str, Any]:
    """Execute an HTTPS JSON POST using system curl (reliable across Windows & Linux/Render)."""
    curl_bin = shutil.which('curl.exe') or shutil.which('curl') or 'curl'
    raw_payload = json.dumps(payload)
    cmd = [
        curl_bin,
        '-sS',
        '--max-time',
        str(timeout_s),
        '-X',
        'POST',
        url,
        '-H',
        'Content-Type: application/json',
        '-H',
        'Accept: application/json',
        '-d',
        raw_payload,
    ]
    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
        timeout=timeout_s + 3,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or f'curl exited with code {proc.returncode}')
    body = (proc.stdout or '').strip()
    if not body:
        raise RuntimeError('Empty response from LSK server')
    return json.loads(body)


def _get_lsk_business_token(force_refresh: bool = False) -> str:
    now = time.time()
    cached = _TOKEN_CACHE.get('token')
    if not force_refresh and cached and (now - float(_TOKEN_CACHE.get('fetched_at', 0))) < _TOKEN_TTL_SECONDS:
        return str(cached)

    resp = _curl_post_json(f'{LSK_BASE_URL}/get-business-token', {})
    token = ((resp.get('data') or {}).get('business_token') or '').strip()
    if not token:
        raise RuntimeError(resp.get('message') or 'LSK did not return a public business token')

    _TOKEN_CACHE['token'] = token
    _TOKEN_CACHE['fetched_at'] = now
    return token


def _extract_specialties(item: Dict[str, Any]) -> List[str]:
    cats_by_year = item.get('practice_categories_by_year') or []
    if not isinstance(cats_by_year, list) or not cats_by_year:
        return []
    latest = cats_by_year[0] if isinstance(cats_by_year[0], dict) else {}
    out: List[str] = []
    for entry in latest.get('data') or []:
        if isinstance(entry, dict) and entry.get('category'):
            pct = entry.get('percent')
            label = f"{entry['category']} ({pct}%)" if pct else str(entry['category'])
            out.append(label)
    return out[:6]


def _extract_history(item: Dict[str, Any]) -> List[Dict[str, Any]]:
    reqs = item.get('get_all_member_requests') or []
    if not isinstance(reqs, list):
        return []
    history: List[Dict[str, Any]] = []
    for r in reqs[:8]:
        if not isinstance(r, dict):
            continue
        approved = str(r.get('approve_status') or '').lower() == 'approved'
        history.append({
            'year': str(r.get('year') or (r.get('created_at') or '')[:4] or ''),
            'status': 'Active' if approved else 'Inactive',
            'practiceRefNo': r.get('practice_ref_no') or '',
            'cpdPoints': r.get('total_cpd_points') if r.get('total_cpd_points') is not None else 0,
            'placeOfWork': r.get('place_of_work') or '',
        })
    return history


def _normalize_lsk_advocate(item: Dict[str, Any], complaints: List[Dict[str, Any]]) -> Dict[str, Any]:
    full_name = (
        item.get('full_name')
        or ' '.join(p for p in [item.get('name'), item.get('other_name')] if p)
        or 'Unknown Advocate'
    ).strip()

    p105_no = (item.get('p105_no') or '').strip()
    practice_no = (item.get('practice_number') or '').strip()
    primary_lsk = practice_no or p105_no or 'N/A'

    # Derive law firm / place of work cleanly
    history = _extract_history(item)
    hist_firm = next((h['placeOfWork'] for h in history if h.get('placeOfWork')), '')
    law_firm = (
        item.get('place_of_work')
        or item.get('area')
        or (item.get('partner_account') or {}).get('area')
        or hist_firm
        or 'Not specified'
    )
    law_firm = str(law_firm).strip()

    # Cross-check live ACC complaints in our database for repeat-offender visibility
    full_lower = full_name.lower()
    p105_lower = p105_no.lower()
    prac_lower = practice_no.lower()
    active_acc = 0
    resolved_acc = 0
    for c in complaints:
        c_lsk = (c.get('advocateLskNumber') or '').strip().lower()
        c_name = (c.get('advocateName') or '').strip().lower().replace('adv.', '').strip()
        matched = (
            (p105_lower and c_lsk == p105_lower)
            or (prac_lower and c_lsk == prac_lower)
            or (full_lower and c_name and (full_lower in c_name or c_name in full_lower))
        )
        if matched:
            if int(c.get('stageIndex', 0)) >= 4:
                resolved_acc += 1
            else:
                active_acc += 1

    return {
        'id': f"lsk-{item.get('id') or primary_lsk}",
        'name': full_name,
        'otherName': (item.get('other_name') or '').strip(),
        'p105Number': p105_no or '-',
        'lskNumber': primary_lsk,
        'practiceNumber': practice_no or '-',
        'lawFirm': law_firm,
        'town': (item.get('town') or '').strip() or 'Kenya',
        'physicalAddress': (item.get('physical_address') or '').strip() or '-',
        'building': (item.get('name_of_building') or '').strip(),
        'street': (item.get('street') or '').strip(),
        'postalAddress': (item.get('postal_address') or '').strip() or '-',
        'postalCode': str(item.get('postal_code') or '').strip(),
        'practicingYear': item.get('practicing_year') or '',
        'practicingStatus': (item.get('practicing_status') or 'Unknown').strip(),
        'specialDesignation': (item.get('special_designation') or '').strip(),
        'thumb': item.get('thumb') or '',
        'specialties': _extract_specialties(item),
        'certificateHistory': history,
        'accActiveComplaints': active_acc,
        'accResolvedComplaints': resolved_acc,
        'repeatOffenderFlag': active_acc >= 3,
    }


def search_lsk_advocates_live(
    keyword: str,
    page: int = 1,
    complaints: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[Dict[str, Any], int]:
    q = (keyword or '').strip()
    if len(q) < 2:
        return {
            'source': 'Law Society of Kenya (online.lsk.or.ke)',
            'query': q,
            'page': 1,
            'total': 0,
            'lastPage': 1,
            'advocates': [],
            'message': 'Enter at least 2 characters (name, P.105 number, or practice number) to search LSK.',
        }, 200

    page_num = max(1, int(page or 1))
    token = _get_lsk_business_token()
    resp = _curl_post_json(
        f'{LSK_BASE_URL}/get-advocates?page={page_num}',
        {'business_token': token, 'keyword': q, 'page': page_num},
    )

    # Retry once with a fresh business token if expired
    if not resp.get('status'):
        token = _get_lsk_business_token(force_refresh=True)
        resp = _curl_post_json(
            f'{LSK_BASE_URL}/get-advocates?page={page_num}',
            {'business_token': token, 'keyword': q, 'page': page_num},
        )

    data_block = resp.get('data') or {}
    raw_items = data_block.get('data') or []
    total = int(data_block.get('total') or len(raw_items))
    current_page = int(data_block.get('current_page') or page_num)
    last_page = int(data_block.get('last_page') or 1)
    complaints_list = complaints or []

    normalized = [_normalize_lsk_advocate(item, complaints_list) for item in raw_items if isinstance(item, dict)]

    return {
        'source': 'Law Society of Kenya',
        'query': q,
        'page': current_page,
        'total': total,
        'lastPage': last_page,
        'advocates': normalized,
    }, 200

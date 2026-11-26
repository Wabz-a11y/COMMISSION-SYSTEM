CASE_STAGES = [
    {
        'index': 0,
        'label': 'Intake & OCR Triage',
        'shortLabel': '1. Intake & OCR',
        'description': 'Sworn affidavit, receipts, and evidence digitized via OCR and classified by Juri NLP.',
    },
    {
        'index': 1,
        'label': 'Preliminary Assessment',
        'shortLabel': '2. Assessment',
        'description': 'ACC State Counsel verifies jurisdiction under Section 53(1) of the Advocates Act (Cap 16).',
    },
    {
        'index': 2,
        'label': 'ADR Routing & Advocate Response',
        'shortLabel': '3. ADR / Response',
        'description': '21-day notice issued to respondent advocate; eligible disputes fast-tracked to Early ADR.',
    },
    {
        'index': 3,
        'label': 'Investigation & Tribunal Hearing',
        'shortLabel': '4. Investigation',
        'description': 'Forensic audit of client account ledger or prosecution before the Advocates Disciplinary Tribunal.',
    },
    {
        'index': 4,
        'label': 'Resolved / Funds Recovered',
        'shortLabel': '5. Determination',
        'description': 'Withheld client funds restituted or disciplinary order enforced with immutable audit sign-off.',
    },
]

STATUTORY_MANDATE = 'Section 53(1) of the Advocates Act (Cap 16 Laws of Kenya)'

INITIAL_CITIZEN_PROFILE = {
    'user_id': 'dejury_portal_guest',
    'name': 'Complainant',
    'national_id': '',
    'email': '',
    'phone': '',
    'county': '',
    'role': 'Complainant Portal',
    'theme': 'light',
    'notification_settings': {
        'enabled': True,
        'channels': {
            'in_app': True,
            'sms': True,
            'email': True,
            'whatsapp': False,
            'ussd': False,
        },
        'phone_number': '',
        'whatsapp_number': '',
        'email_mode': 'custom',
        'custom_email': '',
        'ussd_code': '*384*53#',
        'language': 'Bilingual (EN + SW)',
        'frequency': 'instant',
        'triggers': {
            'stage_change': True,
            'advocate_response': True,
            'adr_hearing': True,
            'ocr_verification': True,
            'funds_recovery': True,
        },
    },
}

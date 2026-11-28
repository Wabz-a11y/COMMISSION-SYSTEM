CASE_STAGES = [
    {
        'index': 0,
        'label': 'Registry Intake & File Opening',
        'shortLabel': '1. Registry',
        'description': 'Complaint received at Registry, File Reference & Tracking Number allocated, and assigned to State Counsel.',
    },
    {
        'index': 1,
        'label': 'Review & Investigation Division',
        'shortLabel': '2. Review & Inv.',
        'description': 'State Counsel reviews merits, seeks written explanation from the advocate, and determines whether misconduct is established.',
    },
    {
        'index': 2,
        'label': 'IHADR Division (Reconciliation)',
        'shortLabel': '3. IHADR / ADR',
        'description': 'Parties invited to IHADR session on Division Diary to execute a settlement agreement and verify compliance.',
    },
    {
        'index': 3,
        'label': 'Prosecution Division (Tribunal)',
        'shortLabel': '4. Prosecution',
        'description': 'Affidavit of Charge drafted & filed at Advocates Disciplinary Tribunal (DTC No., plea taking, hearing & judgment).',
    },
    {
        'index': 4,
        'label': 'Resolved / Orders Complied',
        'shortLabel': '5. Closed',
        'description': 'Complaint amicably settled, rejected with notice, or Disciplinary Tribunal orders/restitution complied with.',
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

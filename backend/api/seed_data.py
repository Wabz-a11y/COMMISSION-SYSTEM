import os
from .auth_utils import hash_password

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

ACC_GAZETTE_BENCHMARKS = {
    'gazetteNotice': 'Gazette Notice No. 17640 (Q3 2026: July–September 2026)',
    'totalHandledQ3': 3747,
    'carriedForwardQ3': 3331,
    'newComplaintsQ3': 416,
    'disposedQ3': 314,
    'pendingQ3': 3433,
    'pendingQ3_2024': 3141,
    'twoYearRecoveredKes': 120000000,
    'singleQuarterRecoveredKes': 23000000,
    'chairperson': 'Hon. Moses Cheboi (ACC Chairperson)',
    'deputyChiefCounsel': 'Lydia Ochako (ACC Deputy Chief State Counsel)',
    'statutoryMandate': 'Section 53(1) of the Advocates Act (Cap 16 Laws of Kenya)',
}

INITIAL_CITIZEN_PROFILE = {
    'user_id': 'dejury_portal_guest',
    'name': 'Wanjiku Mwangi',
    'national_id': '32894105',
    'email': 'wanjiku.mwangi@citizen.go.ke',
    'phone': '+254 712 345 678',
    'county': 'Nairobi County',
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
        'phone_number': '+254 712 345 678',
        'whatsapp_number': '',
        'email_mode': 'custom',
        'custom_email': 'wanjiku.mwangi@citizen.go.ke',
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

KENYA_ADVOCATES_REGISTRY = [
    {
        'id': 'adv-01',
        'name': 'Adv. Victor K. Mutua',
        'lskNumber': 'LSK/2014/08942',
        'lawFirm': 'Mutua & Associates Advocates',
        'county': 'Nairobi',
        'practisingStatus': 'Under ACC Investigation',
        'admissionYear': 2014,
        'specialties': ['Insurance Payouts', 'Personal Injury Litigation'],
        'activeComplaintsCount': 7,
        'resolvedComplaintsCount': 2,
        'repeatOffenderFlag': True,
        'riskLevel': 'High Risk (Pattern Detected)',
        'patternNote': 'Juri Predictive Alert: 7 complaints filed in 2025–2026 involving withheld motor-vehicle insurance compensation payouts.',
    },
    {
        'id': 'adv-02',
        'name': 'Adv. Brenda N. Ochieng',
        'lskNumber': 'LSK/2017/11205',
        'lawFirm': 'Ochieng, Kamau & Co. Advocates',
        'county': 'Kiambu / Nairobi',
        'practisingStatus': 'Valid 2026',
        'admissionYear': 2017,
        'specialties': ['Conveyancing', 'Real Estate & Land Transfers'],
        'activeComplaintsCount': 1,
        'resolvedComplaintsCount': 4,
        'repeatOffenderFlag': False,
        'riskLevel': 'Moderate',
        'patternNote': 'Holds valid 2026 LSK Practising Certificate. High historical cooperation rate in Early ADR mediation.',
    },
    {
        'id': 'adv-03',
        'name': 'Adv. Titus M. Kiprop',
        'lskNumber': 'LSK/2011/05419',
        'lawFirm': 'Kiprop Chambers',
        'county': 'Nakuru',
        'practisingStatus': 'Suspended',
        'admissionYear': 2011,
        'specialties': ['Probate & Succession', 'Environment & Land'],
        'activeComplaintsCount': 5,
        'resolvedComplaintsCount': 1,
        'repeatOffenderFlag': True,
        'riskLevel': 'High Risk (Pattern Detected)',
        'patternNote': 'Practising certificate suspended in Q3 2026 Gazette Notice No. 17640 due to failure to account for estate proceeds.',
    },
    {
        'id': 'adv-04',
        'name': 'Adv. Amina H. Abdullahi',
        'lskNumber': 'LSK/2019/14890',
        'lawFirm': 'Abdullahi & Partners LLP',
        'county': 'Mombasa',
        'practisingStatus': 'Valid 2026',
        'admissionYear': 2019,
        'specialties': ['Commercial Law', 'Maritime & Trade'],
        'activeComplaintsCount': 0,
        'resolvedComplaintsCount': 1,
        'repeatOffenderFlag': False,
        'riskLevel': 'Low',
        'patternNote': 'Verified valid 2026 Practising Certificate. Zero pending disciplinary actions.',
    },
    {
        'id': 'adv-05',
        'name': 'Adv. Godfrey S. Wekesa',
        'lskNumber': 'LSK/2015/09731',
        'lawFirm': 'Wekesa Legal Consultants',
        'county': 'Kisumu',
        'practisingStatus': 'Valid 2026',
        'admissionYear': 2015,
        'specialties': ['Employment & Labor', 'Civil Litigation'],
        'activeComplaintsCount': 2,
        'resolvedComplaintsCount': 3,
        'repeatOffenderFlag': False,
        'riskLevel': 'Moderate',
        'patternNote': 'Valid 2026 Practising Certificate. 2 active fee-assessment disputes suitable for ADR.',
    },
]

INITIAL_COMPLAINTS = [
    {
        'id': 'ACC-2026-4161',
        'title': 'Withheld Motor Vehicle Insurance Settlement Payout (Invesco / Directline Claim)',
        'complainantName': 'Wanjiku Mwangi',
        'complainantIdNumber': '32894105',
        'complainantPhone': '+254 712 345 678',
        'complainantEmail': 'wanjiku.mwangi@citizen.go.ke',
        'complainantCounty': 'Nairobi County',
        'advocateName': 'Adv. Victor K. Mutua',
        'advocateLskNumber': 'LSK/2014/08942',
        'lawFirmName': 'Mutua & Associates Advocates',
        'legalMatterType': 'Insurance Payout / Personal Injury',
        'category': 'Withholding Client Funds',
        'claimedAmountKes': 1850000,
        'recoveredAmountKes': 450000,
        'incidentDate': '2026-06-14',
        'submittedAt': '2026-10-08T09:15:00.000Z',
        'updatedAt': '2026-11-22T14:30:00.000Z',
        'stageIndex': 2,
        'status': 'ADR Routing & Advocate Response',
        'urgency': 'Critical',
        'assignedCounsel': 'Lydia Ochako (ACC Deputy Chief State Counsel)',
        'narrative': (
            'Following judgment in Milimani CMCC No. 412 of 2024, the insurer disbursed KES 1,850,000 into '
            'the respondent advocate’s client account on 14th June 2026. Despite multiple visits to his '
            'chambers and written demand letters, Adv. Victor K. Mutua only remitted KES 450,000 via RTGS '
            'and has withheld the balance of KES 1,400,000 without rendering a fee note or statement of account.'
        ),
        'adrEligible': True,
        'adrStatus': 'In ADR Mediation',
        'aiSummaryBrief': (
            '• **Core Issue:** Respondent advocate received KES 1,850,000 judgment award on 14 June 2026; '
            'remitted KES 450,000 and continues to withhold KES 1,400,000.\n'
            '• **OCR Evidence Verification:** Bank RTGS advice & decree verified (100% match on sum of KES 1,850,000).\n'
            '• **Systemic Pattern Alert:** Respondent (LSK/2014/08942) has 6 other similar insurance payout complaints.\n'
            '• **Recommended Action:** Fast-track compulsory ADR reconciliation hearing within 14 days.'
        ),
        'evidence': [
            {
                'id': 'ev-101',
                'name': 'Sworn_Affidavit_Wanjiku_Mwangi_Cap16.pdf',
                'type': 'pdf',
                'mimeType': 'application/pdf',
                'sizeBytes': 428500,
                'uploadedAt': '2026-10-08T09:15:00.000Z',
                'url': '#pdf-affidavit-preview',
                'documentCategory': 'Sworn Affidavit',
                'ocrVerified': True,
                'ocrExtractedSummary': 'OCR Verified: Sworn before Commissioner for Oaths on 07 Oct 2026 • Deponent ID: 32894105 • Claim: KES 1,850,000',
            },
            {
                'id': 'ev-102',
                'name': 'Insurer_RTGS_Disbursement_Voucher_June2026.png',
                'type': 'image',
                'mimeType': 'image/png',
                'sizeBytes': 312400,
                'uploadedAt': '2026-10-08T09:16:00.000Z',
                'url': 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=800&q=80',
                'documentCategory': 'Bank / M-Pesa Receipt',
                'ocrVerified': True,
                'ocrExtractedSummary': 'OCR Extracted: KCB Client A/C Credit KES 1,850,000.00 • Payee: Mutua & Associates Advocates • Ref: FT26165K982',
            },
        ],
        'timeline': [
            {
                'id': 'tl-1',
                'stageIndex': 0,
                'title': 'Digital Intake & Juri OCR Triage Completed',
                'description': 'Complaint filed via Dejury Citizen Portal. Exhibits verified via OCR/NLP. Flagged as CRITICAL urgency.',
                'timestamp': '2026-10-08T09:16:30.000Z',
                'actor': 'Juri AI Triage Engine',
                'channelNotified': ['In-App', 'SMS', 'Email'],
            },
            {
                'id': 'tl-2',
                'stageIndex': 1,
                'title': 'Preliminary Assessment & Counsel Assignment',
                'description': 'Verified under Section 53(1) of the Advocates Act. Assigned to ACC State Counsel Lydia Ochako.',
                'timestamp': '2026-10-15T11:05:00.000Z',
                'actor': 'ACC State Counsel Desk',
                'channelNotified': ['In-App', 'SMS'],
            },
            {
                'id': 'tl-3',
                'stageIndex': 2,
                'title': 'Routed to Fast-Track ADR & Partial Recovery (KES 450,000)',
                'description': '21-day Show Cause & ADR summons served on Adv. Victor K. Mutua. Initial partial restitution of KES 450,000 deposited.',
                'timestamp': '2026-11-22T14:30:00.000Z',
                'actor': 'ACC ADR Mediation Panel',
                'channelNotified': ['In-App', 'SMS', 'Email'],
            },
        ],
    },
    {
        'id': 'ACC-2026-3892',
        'title': 'Delayed Conveyancing Title Deed & Unaccounted Land Sale Stamp Duty Deposit',
        'complainantName': 'Wanjiku Mwangi',
        'complainantIdNumber': '32894105',
        'complainantPhone': '+254 712 345 678',
        'complainantEmail': 'wanjiku.mwangi@citizen.go.ke',
        'complainantCounty': 'Nairobi County',
        'advocateName': 'Adv. Brenda N. Ochieng',
        'advocateLskNumber': 'LSK/2017/11205',
        'lawFirmName': 'Ochieng, Kamau & Co. Advocates',
        'legalMatterType': 'Conveyancing / Land Sale Proceeds',
        'category': 'Failure to Account',
        'claimedAmountKes': 620000,
        'recoveredAmountKes': 0,
        'incidentDate': '2026-08-03',
        'submittedAt': '2026-11-05T15:40:00.000Z',
        'updatedAt': '2026-11-19T10:12:00.000Z',
        'stageIndex': 1,
        'status': 'Preliminary Assessment',
        'urgency': 'High',
        'assignedCounsel': 'State Counsel Peter Njoroge',
        'narrative': (
            'I instructed Ochieng, Kamau & Co. Advocates in August 2026 to handle the transfer of Title No. '
            'Ruiru/Ruiru East Block 2/4812 and paid KES 620,000 covering legal fees, valuation, and ArdhiSasa '
            'stamp duty assessment. Three months later, no stamp duty payment receipt has been furnished.'
        ),
        'adrEligible': True,
        'adrStatus': 'Recommended for Early ADR',
        'aiSummaryBrief': (
            '• **Core Issue:** Complainant deposited KES 620,000 on 03 Aug 2026 for land transfer & stamp duty; no receipt rendered.\n'
            '• **Advocate Status:** Adv. Brenda N. Ochieng (LSK/2017/11205) holds a valid 2026 practising certificate.\n'
            '• **ADR Eligibility:** 94% match for Early ADR Mediation.'
        ),
        'evidence': [
            {
                'id': 'ev-201',
                'name': 'Retainer_Fee_Agreement_Ruiru_Plot.pdf',
                'type': 'pdf',
                'mimeType': 'application/pdf',
                'sizeBytes': 512000,
                'uploadedAt': '2026-11-05T15:40:00.000Z',
                'url': '#pdf-retainer-preview',
                'documentCategory': 'Fee Agreement',
                'ocrVerified': True,
                'ocrExtractedSummary': 'OCR Verified: Retainer dated 03 Aug 2026 • Total Deposit: KES 620,000',
            },
        ],
        'timeline': [
            {
                'id': 'tl-201',
                'stageIndex': 0,
                'title': 'Complaint & Conveyancing Exhibits Digitized',
                'description': 'Fee agreement scanned via Juri OCR. Categorized under Failure to Account.',
                'timestamp': '2026-11-05T15:42:00.000Z',
                'actor': 'Juri AI Triage Engine',
                'channelNotified': ['In-App', 'Email'],
            },
            {
                'id': 'tl-202',
                'stageIndex': 1,
                'title': 'Preliminary Legal Assessment & ADR Eligibility Confirmed',
                'description': 'State Counsel Peter Njoroge reviewed file brief. Flagged as eligible for Early ADR diversion.',
                'timestamp': '2026-11-19T10:12:00.000Z',
                'actor': 'State Counsel Peter Njoroge',
                'channelNotified': ['In-App', 'SMS'],
            },
        ],
    },
    {
        'id': 'ACC-2026-2910',
        'title': 'Overcharging & Unauthorized Deduction from Commercial Lease Deposit',
        'complainantName': 'Wanjiku Mwangi',
        'complainantIdNumber': '32894105',
        'complainantPhone': '+254 712 345 678',
        'complainantEmail': 'wanjiku.mwangi@citizen.go.ke',
        'complainantCounty': 'Nairobi County',
        'advocateName': 'Adv. Godfrey S. Wekesa',
        'advocateLskNumber': 'LSK/2015/09731',
        'lawFirmName': 'Wekesa Legal Consultants',
        'legalMatterType': 'Commercial / Civil Litigation',
        'category': 'Overcharging / Fee Dispute',
        'claimedAmountKes': 340000,
        'recoveredAmountKes': 340000,
        'incidentDate': '2026-03-10',
        'submittedAt': '2026-07-12T08:00:00.000Z',
        'updatedAt': '2026-09-28T16:45:00.000Z',
        'stageIndex': 4,
        'status': 'Resolved / Funds Recovered',
        'urgency': 'Medium',
        'assignedCounsel': 'State Counsel Grace Wambui',
        'narrative': (
            'The advocate unilaterally deducted KES 340,000 above the Advocates Remuneration Order scale from '
            'a commercial lease security deposit refund without taxation or client consent.'
        ),
        'adrEligible': True,
        'adrStatus': 'ADR Settlement Reached',
        'aiSummaryBrief': (
            '• **Core Issue:** Fee deduction exceeded Advocates Remuneration Order scale by KES 340,000.\n'
            '• **Resolution:** Diverted to Early ADR. Consent agreement signed and full KES 340,000 refunded.'
        ),
        'evidence': [
            {
                'id': 'ev-301',
                'name': 'Signed_ADR_Consent_Settlement_Order.pdf',
                'type': 'pdf',
                'mimeType': 'application/pdf',
                'sizeBytes': 390120,
                'uploadedAt': '2026-09-28T16:40:00.000Z',
                'url': '#pdf-adr-settlement',
                'documentCategory': 'Demand Letter / Court Order',
                'ocrVerified': True,
                'ocrExtractedSummary': 'OCR Verified: ACC ADR Consent Settlement • Full Restitution of KES 340,000 Confirmed',
            },
        ],
        'timeline': [
            {
                'id': 'tl-301',
                'stageIndex': 0,
                'title': 'Digital Intake & Remuneration Order Audit',
                'description': 'Juri AI compared fee note against Advocates Remuneration Order scale and confirmed KES 340,000 overcharge.',
                'timestamp': '2026-07-12T08:02:00.000Z',
                'actor': 'Juri AI Triage Engine',
                'channelNotified': ['In-App', 'SMS'],
            },
            {
                'id': 'tl-303',
                'stageIndex': 4,
                'title': 'Case Resolved — Full KES 340,000 Restituted',
                'description': 'Advocate refunded KES 340,000 via Bank transfer. File closed under Q3 2026 Gazette Notice No. 17640 disposals.',
                'timestamp': '2026-09-28T16:45:00.000Z',
                'actor': 'ACC Chairperson Desk',
                'channelNotified': ['In-App', 'SMS', 'Email'],
            },
        ],
    },
]

INITIAL_NOTIFICATIONS = [
    {
        'id': 'notif-acc-1',
        'title': 'Stage 3 Update: Partial Restitution & ADR Hearing (ACC-2026-4161)',
        'message': 'Adv. Victor K. Mutua remitted KES 450,000 toward your KES 1,850,000 insurance claim. Compulsory ADR hearing for the remaining KES 1,400,000 is scheduled for 04 Dec 2026.',
        'time': '2026-11-22T14:30:00.000Z',
        'type': 'success',
        'read': False,
        'caseId': 'ACC-2026-4161',
        'channelsDispatched': ['In-App', 'SMS', 'Email'],
    },
    {
        'id': 'notif-acc-2',
        'title': 'Early ADR Eligibility Confirmed (ACC-2026-3892)',
        'message': 'Juri AI & State Counsel Peter Njoroge confirmed your conveyancing complaint against Adv. Brenda N. Ochieng qualifies for Fast-Track ADR Mediation.',
        'time': '2026-11-19T10:12:00.000Z',
        'type': 'info',
        'read': False,
        'caseId': 'ACC-2026-3892',
        'channelsDispatched': ['In-App', 'SMS'],
    },
    {
        'id': 'notif-acc-3',
        'title': 'Repeat Offender Alert Linked to Case ACC-2026-4161',
        'message': 'Juri Predictive Analytics linked your complaint against Adv. Victor K. Mutua (LSK/2014/08942) to a cluster of 7 withheld insurance payout cases for priority enforcement.',
        'time': '2026-11-15T09:00:00.000Z',
        'type': 'warning',
        'read': False,
        'caseId': 'ACC-2026-4161',
        'channelsDispatched': ['In-App', 'Email'],
    },
]


def get_default_commission_staff():
    admin_email = os.getenv('COMMISSION_ADMIN_EMAIL', 'counsel@ag.go.ke').strip().lower()
    admin_pw = os.getenv('COMMISSION_ADMIN_PASSWORD', 'acc2026').strip()
    admin_name = os.getenv('COMMISSION_ADMIN_NAME', 'Lydia Ochako (ACC Deputy Chief State Counsel)').strip()
    return [
        {
            'id': 'staff-01',
            'email': admin_email,
            'name': admin_name,
            'role': 'Deputy Chief State Counsel',
            'department': 'Intake, Investigation & ADR',
            'password_hash': hash_password(admin_pw),
        },
        {
            'id': 'staff-02',
            'email': 'chairperson@ag.go.ke',
            'name': 'Hon. Moses Cheboi (ACC Chairperson)',
            'role': 'Commission Chairperson',
            'department': 'Executive & Tribunal Determinations',
            'password_hash': hash_password(admin_pw),
        },
        {
            'id': 'staff-03',
            'email': 'adr@ag.go.ke',
            'name': 'State Counsel Peter Njoroge',
            'role': 'ADR Mediation Counsel',
            'department': 'Early ADR & Restitution Desk',
            'password_hash': hash_password(admin_pw),
        },
    ]

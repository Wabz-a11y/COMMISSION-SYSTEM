import { AdvocateRecord, CitizenProfile, ComplaintCase, SystemNotification } from '../types';

export const CASE_STAGES: { index: number; label: string; shortLabel: string; description: string; icon: string }[] = [
  {
    index: 0,
    label: 'Intake & OCR Triage',
    shortLabel: '1. Intake & OCR',
    description: 'Sworn affidavit, receipts, and evidence digitized via OCR and classified by Juri NLP.',
    icon: 'fa-file-Waveform'
  },
  {
    index: 1,
    label: 'Preliminary Assessment',
    shortLabel: '2. Assessment',
    description: 'ACC State Counsel verifies jurisdiction under Section 53(1) of the Advocates Act (Cap 16).',
    icon: 'fa-scale-balanced'
  },
  {
    index: 2,
    label: 'ADR Routing & Advocate Response',
    shortLabel: '3. ADR / Response',
    description: '21-day notice issued to respondent advocate; eligible disputes fast-tracked to Early ADR.',
    icon: 'fa-handshake-simple'
  },
  {
    index: 3,
    label: 'Investigation & Tribunal Hearing',
    shortLabel: '4. Investigation',
    description: 'Forensic audit of client account ledger or prosecution before the Advocates Disciplinary Tribunal.',
    icon: 'fa-gavel'
  },
  {
    index: 4,
    label: 'Resolved / Funds Recovered',
    shortLabel: '5. Determination',
    description: 'Withheld client funds restituted or disciplinary order enforced with immutable audit sign-off.',
    icon: 'fa-circle-check'
  }
];

export const INITIAL_CITIZEN_PROFILE: CitizenProfile = {
  user_id: 'dejury_portal_guest',
  name: 'Complainant',
  national_id: '',
  email: '',
  phone: '',
  county: 'Nairobi County',
  role: 'Complainant Portal',
  theme: 'light',
  notification_settings: {
    enabled: true,
    channels: {
      in_app: true,
      sms: true,
      email: true,
      whatsapp: false,
      ussd: false
    },
    phone_number: '',
    whatsapp_number: '',
    email_mode: 'custom',
    custom_email: '',
    ussd_code: '*384*53#',
    language: 'Bilingual (EN + SW)',
    frequency: 'instant',
    triggers: {
      stage_change: true,
      advocate_response: true,
      adr_hearing: true,
      ocr_verification: true,
      funds_recovery: true
    }
  }
};

export const KENYA_ADVOCATES_REGISTRY: AdvocateRecord[] = [
  {
    id: 'adv-01',
    name: 'Adv. Victor K. Mutua',
    lskNumber: 'LSK/2014/08942',
    lawFirm: 'Mutua & Associates Advocates',
    county: 'Nairobi',
    practisingStatus: 'Under ACC Investigation',
    admissionYear: 2014,
    specialties: ['Insurance Payouts', 'Personal Injury Litigation'],
    activeComplaintsCount: 7,
    resolvedComplaintsCount: 2,
    repeatOffenderFlag: true,
    riskLevel: 'High Risk (Pattern Detected)',
    patternNote: 'Juri Predictive Alert: 7 complaints filed in 2025–2026 involving withheld motor-vehicle insurance compensation payouts.'
  },
  {
    id: 'adv-02',
    name: 'Adv. Brenda N. Ochieng',
    lskNumber: 'LSK/2017/11205',
    lawFirm: 'Ochieng, Kamau & Co. Advocates',
    county: 'Kiambu / Nairobi',
    practisingStatus: 'Valid 2026',
    admissionYear: 2017,
    specialties: ['Conveyancing', 'Real Estate & Land Transfers'],
    activeComplaintsCount: 1,
    resolvedComplaintsCount: 4,
    repeatOffenderFlag: false,
    riskLevel: 'Moderate',
    patternNote: 'Holds valid 2026 LSK Practising Certificate. High historical cooperation rate in Early ADR mediation.'
  },
  {
    id: 'adv-03',
    name: 'Adv. Titus M. Kiprop',
    lskNumber: 'LSK/2011/05419',
    lawFirm: 'Kiprop Chambers',
    county: 'Nakuru',
    practisingStatus: 'Suspended',
    admissionYear: 2011,
    specialties: ['Probate & Succession', 'Environment & Land'],
    activeComplaintsCount: 5,
    resolvedComplaintsCount: 1,
    repeatOffenderFlag: true,
    riskLevel: 'High Risk (Pattern Detected)',
    patternNote: 'Practising certificate suspended in Q3 2026 Gazette Notice No. 17640 due to failure to account for estate proceeds.'
  },
  {
    id: 'adv-04',
    name: 'Adv. Amina H. Abdullahi',
    lskNumber: 'LSK/2019/14890',
    lawFirm: 'Abdullahi & Partners LLP',
    county: 'Mombasa',
    practisingStatus: 'Valid 2026',
    admissionYear: 2019,
    specialties: ['Commercial Law', 'Maritime & Trade'],
    activeComplaintsCount: 0,
    resolvedComplaintsCount: 1,
    repeatOffenderFlag: false,
    riskLevel: 'Low',
    patternNote: 'Verified valid 2026 Practising Certificate. Zero pending disciplinary actions.'
  },
  {
    id: 'adv-05',
    name: 'Adv. Godfrey S. Wekesa',
    lskNumber: 'LSK/2015/09731',
    lawFirm: 'Wekesa Legal Consultants',
    county: 'Kisumu',
    practisingStatus: 'Valid 2026',
    admissionYear: 2015,
    specialties: ['Employment & Labor', 'Civil Litigation'],
    activeComplaintsCount: 2,
    resolvedComplaintsCount: 3,
    repeatOffenderFlag: false,
    riskLevel: 'Moderate',
    patternNote: 'Valid 2026 Practising Certificate. 2 active fee-assessment disputes suitable for ADR.'
  }
];

export const INITIAL_COMPLAINTS: ComplaintCase[] = [
  {
    id: 'ACC-2026-4161',
    title: 'Withheld Motor Vehicle Insurance Settlement Payout (Invesco / Directline Claim)',
    complainantName: 'Wanjiku Mwangi',
    complainantIdNumber: '32894105',
    complainantPhone: '+254 712 345 678',
    complainantEmail: 'wanjiku.mwangi@citizen.go.ke',
    complainantCounty: 'Nairobi County',
    advocateName: 'Adv. Victor K. Mutua',
    advocateLskNumber: 'LSK/2014/08942',
    lawFirmName: 'Mutua & Associates Advocates',
    legalMatterType: 'Insurance Payout / Personal Injury',
    category: 'Withholding Client Funds',
    claimedAmountKes: 1850000,
    recoveredAmountKes: 450000,
    incidentDate: '2026-06-14',
    submittedAt: '2026-10-08T09:15:00.000Z',
    updatedAt: '2026-11-22T14:30:00.000Z',
    stageIndex: 2,
    status: 'ADR Routing & Advocate Response',
    urgency: 'Critical',
    assignedCounsel: 'Lydia Ochako (ACC Deputy Chief State Counsel)',
    narrative:
      'Following judgment in Milimani CMCC No. 412 of 2024, the insurer disbursed KES 1,850,000 into the respondent advocate’s client account on 14th June 2026. Despite multiple visits to his chambers and written demand letters, Adv. Victor K. Mutua only remitted KES 450,000 via RTGS and has withheld the balance of KES 1,400,000 without rendering a fee note or statement of account.',
    adrEligible: true,
    adrStatus: 'In ADR Mediation',
    aiSummaryBrief:
      '• **Core Issue:** Respondent advocate received KES 1,850,000 judgment award on 14 June 2026; remitted KES 450,000 and continues to withhold KES 1,400,000.\n• **OCR Evidence Verification:** Bank RTGS advice & decree verified (100% match on sum of KES 1,850,000).\n• **Systemic Pattern Alert:** Respondent (LSK/2014/08942) has 6 other similar insurance payout complaints flagged by Juri Predictive Analytics.\n• **Recommended Action:** Fast-track compulsory ADR reconciliation hearing with mandatory client-account bank statement production within 14 days.',
    evidence: [
      {
        id: 'ev-101',
        name: 'Sworn_Affidavit_Wanjiku_Mwangi_Cap16.pdf',
        type: 'pdf',
        mimeType: 'application/pdf',
        sizeBytes: 428500,
        uploadedAt: '2026-10-08T09:15:00.000Z',
        url: '#pdf-affidavit-preview',
        documentCategory: 'Sworn Affidavit',
        ocrVerified: true,
        ocrExtractedSummary: 'OCR Verified: Sworn before Commissioner for Oaths on 07 Oct 2026 • Deponent ID: 32894105 • Claim: KES 1,850,000'
      },
      {
        id: 'ev-102',
        name: 'Insurer_RTGS_Disbursement_Voucher_June2026.png',
        type: 'image',
        mimeType: 'image/png',
        sizeBytes: 312400,
        uploadedAt: '2026-10-08T09:16:00.000Z',
        url: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=800&q=80',
        documentCategory: 'Bank / M-Pesa Receipt',
        ocrVerified: true,
        ocrExtractedSummary: 'OCR Extracted: KCB Client A/C Credit KES 1,850,000.00 • Payee: Mutua & Associates Advocates • Ref: FT26165K982'
      },
      {
        id: 'ev-103',
        name: 'Chambers_Visit_Demand_Recording.mp4',
        type: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 4820000,
        uploadedAt: '2026-10-12T11:20:00.000Z',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        documentCategory: 'Video / Audio Recording',
        ocrVerified: true,
        ocrExtractedSummary: 'Audio-Transcript Indexed: Advocate acknowledges receipt of settlement funds and promises disbursement within 7 days.'
      }
    ],
    timeline: [
      {
        id: 'tl-1',
        stageIndex: 0,
        title: 'Digital Intake & Juri OCR Triage Completed',
        description: 'Complaint filed via Dejury (Digital Evidence & Justice Registry). 3 evidence files (PDF affidavit, RTGS image, video clip) verified via OCR/NLP. Flagged as CRITICAL urgency.',
        timestamp: '2026-10-08T09:16:30.000Z',
        actor: 'Juri AI Triage Engine',
        channelNotified: ['In-App', 'SMS', 'Email']
      },
      {
        id: 'tl-2',
        stageIndex: 1,
        title: 'Preliminary Assessment & Counsel Assignment',
        description: 'Verified under Section 53(1) of the Advocates Act. Assigned to ACC State Counsel Lydia Ochako. Repeat-offender cluster linked.',
        timestamp: '2026-10-15T11:05:00.000Z',
        actor: 'ACC State Counsel Desk',
        channelNotified: ['In-App', 'SMS', 'WhatsApp']
      },
      {
        id: 'tl-3',
        stageIndex: 2,
        title: 'Routed to Fast-Track ADR & Partial Recovery (KES 450,000)',
        description: '21-day Show Cause & ADR summons served on Adv. Victor K. Mutua. Initial partial restitution of KES 450,000 deposited. Final balance hearing set for 04 Dec 2026.',
        timestamp: '2026-11-22T14:30:00.000Z',
        actor: 'ACC ADR Mediation Panel',
        channelNotified: ['In-App', 'SMS', 'Email', 'WhatsApp']
      }
    ]
  },
  {
    id: 'ACC-2026-3892',
    title: 'Delayed Conveyancing Title Deed & Unaccounted Land Sale Stamp Duty Deposit',
    complainantName: 'Wanjiku Mwangi',
    complainantIdNumber: '32894105',
    complainantPhone: '+254 712 345 678',
    complainantEmail: 'wanjiku.mwangi@citizen.go.ke',
    complainantCounty: 'Nairobi County',
    advocateName: 'Adv. Brenda N. Ochieng',
    advocateLskNumber: 'LSK/2017/11205',
    lawFirmName: 'Ochieng, Kamau & Co. Advocates',
    legalMatterType: 'Conveyancing / Land Sale Proceeds',
    category: 'Failure to Account',
    claimedAmountKes: 620000,
    recoveredAmountKes: 0,
    incidentDate: '2026-08-03',
    submittedAt: '2026-11-05T15:40:00.000Z',
    updatedAt: '2026-11-19T10:12:00.000Z',
    stageIndex: 1,
    status: 'Preliminary Assessment',
    urgency: 'High',
    assignedCounsel: 'State Counsel Peter Njoroge',
    narrative:
      'I instructed Ochieng, Kamau & Co. Advocates in August 2026 to handle the transfer of Title No. Ruiru/Ruiru East Block 2/4812 and paid KES 620,000 covering legal fees, valuation, and ArdhiSasa stamp duty assessment. Three months later, no stamp duty payment receipt has been furnished and the advocate has failed to render a statement of account.',
    adrEligible: true,
    adrStatus: 'Recommended for Early ADR',
    aiSummaryBrief:
      '• **Core Issue:** Complainant deposited KES 620,000 on 03 Aug 2026 for land transfer & stamp duty; no ArdhiSasa receipt or account rendered.\n• **Advocate Status:** Adv. Brenda N. Ochieng (LSK/2017/11205) holds a valid 2026 practising certificate.\n• **ADR Eligibility:** 94% match for Early ADR Mediation (straightforward conveyancing accounting & fee reconciliation).',
    evidence: [
      {
        id: 'ev-201',
        name: 'Retainer_Fee_Agreement_Ruiru_Plot.pdf',
        type: 'pdf',
        mimeType: 'application/pdf',
        sizeBytes: 512000,
        uploadedAt: '2026-11-05T15:40:00.000Z',
        url: '#pdf-retainer-preview',
        documentCategory: 'Fee Agreement',
        ocrVerified: true,
        ocrExtractedSummary: 'OCR Verified: Retainer dated 03 Aug 2026 • Parcel: Ruiru/Ruiru East Block 2/4812 • Total Deposit: KES 620,000'
      },
      {
        id: 'ev-202',
        name: 'MPesa_ & _Bank_Transfer_Receipts_620K.jpg',
        type: 'image',
        mimeType: 'image/jpeg',
        sizeBytes: 284000,
        uploadedAt: '2026-11-05T15:41:00.000Z',
        url: 'https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=800&q=80',
        documentCategory: 'Bank / M-Pesa Receipt',
        ocrVerified: true,
        ocrExtractedSummary: 'OCR Extracted: Equity Bank EFT KES 620,000.00 to Ochieng, Kamau & Co. Client A/C'
      }
    ],
    timeline: [
      {
        id: 'tl-201',
        stageIndex: 0,
        title: 'Complaint & Conveyancing Exhibits Digitized',
        description: 'Fee agreement and bank transfer receipt scanned via Juri OCR. Categorized under Failure to Account.',
        timestamp: '2026-11-05T15:42:00.000Z',
        actor: 'Juri AI Triage Engine',
        channelNotified: ['In-App', 'Email']
      },
      {
        id: 'tl-202',
        stageIndex: 1,
        title: 'Preliminary Legal Assessment & ADR Eligibility Confirmed',
        description: 'State Counsel Peter Njoroge reviewed file brief. Flagged as 94% eligible for Early ADR diversion to avoid protracted tribunal hearings.',
        timestamp: '2026-11-19T10:12:00.000Z',
        actor: 'State Counsel Peter Njoroge',
        channelNotified: ['In-App', 'SMS']
      }
    ]
  },
  {
    id: 'ACC-2026-2910',
    title: 'Overcharging & Unauthorized Deduction from Commercial Lease Deposit',
    complainantName: 'Wanjiku Mwangi',
    complainantIdNumber: '32894105',
    complainantPhone: '+254 712 345 678',
    complainantEmail: 'wanjiku.mwangi@citizen.go.ke',
    complainantCounty: 'Nairobi County',
    advocateName: 'Adv. Godfrey S. Wekesa',
    advocateLskNumber: 'LSK/2015/09731',
    lawFirmName: 'Wekesa Legal Consultants',
    legalMatterType: 'Commercial / Civil Litigation',
    category: 'Overcharging / Fee Dispute',
    claimedAmountKes: 340000,
    recoveredAmountKes: 340000,
    incidentDate: '2026-03-10',
    submittedAt: '2026-07-12T08:00:00.000Z',
    updatedAt: '2026-09-28T16:45:00.000Z',
    stageIndex: 4,
    status: 'Resolved / Funds Recovered',
    urgency: 'Medium',
    assignedCounsel: 'State Counsel Grace Wambui',
    narrative:
      'The advocate unilaterally deducted KES 340,000 above the Advocates Remuneration Order scale from a commercial lease security deposit refund without taxation or client consent.',
    adrEligible: true,
    adrStatus: 'ADR Settlement Reached',
    aiSummaryBrief:
      '• **Core Issue:** Fee deduction exceeded Advocates Remuneration Order (Cap 16) Schedule by KES 340,000.\n• **Resolution:** Diverted to Dejury Early ADR. Consent agreement signed and full KES 340,000 refunded to complainant within 38 days.',
    evidence: [
      {
        id: 'ev-301',
        name: 'Signed_ADR_Consent_Settlement_Order.pdf',
        type: 'pdf',
        mimeType: 'application/pdf',
        sizeBytes: 390120,
        uploadedAt: '2026-09-28T16:40:00.000Z',
        url: '#pdf-adr-settlement',
        documentCategory: 'Demand Letter / Court Order',
        ocrVerified: true,
        ocrExtractedSummary: 'OCR Verified: ACC ADR Consent Settlement • Full Restitution of KES 340,000Confirmed'
      }
    ],
    timeline: [
      {
        id: 'tl-301',
        stageIndex: 0,
        title: 'Digital Intake & Remuneration Order Audit',
        description: 'Juri AI compared fee note against Advocates Remuneration Order scale and confirmed KES 340,000 overcharge.',
        timestamp: '2026-07-12T08:02:00.000Z',
        actor: 'Juri AI Triage Engine',
        channelNotified: ['In-App', 'SMS']
      },
      {
        id: 'tl-302',
        stageIndex: 2,
        title: 'Early ADR Mediation Session Convened',
        description: 'Virtual ADR session held between complainant and Adv. Godfrey S. Wekesa.',
        timestamp: '2026-08-19T14:00:00.000Z',
        actor: 'ACC ADR Mediation Panel',
        channelNotified: ['In-App', 'SMS', 'Email']
      },
      {
        id: 'tl-303',
        stageIndex: 4,
        title: 'Case Resolved — Full KES 340,000 Restituted',
        description: 'Advocate refunded KES 340,000 via M-Pesa/Bank transfer. File closed under Q3 2026 Gazette Notice No. 17640 disposals.',
        timestamp: '2026-09-28T16:45:00.000Z',
        actor: 'ACC Chairperson Desk',
        channelNotified: ['In-App', 'SMS', 'Email', 'WhatsApp']
      }
    ]
  }
];

export const INITIAL_NOTIFICATIONS: SystemNotification[] = [
  {
    id: 'notif-acc-1',
    title: 'Stage 3 Update: Partial Restitution & ADR Hearing (ACC-2026-4161)',
    message: 'Adv. Victor K. Mutua remitted KES 450,000 toward your KES 1,850,000 insurance claim. Compulsory ADR hearing for the remaining KES 1,400,000 is scheduled for 04 Dec 2026.',
    time: '2026-11-22T14:30:00.000Z',
    type: 'success',
    read: false,
    caseId: 'ACC-2026-4161',
    channelsDispatched: ['In-App', 'SMS', 'WhatsApp', 'Email']
  },
  {
    id: 'notif-acc-2',
    title: 'Early ADR Eligibility Confirmed (ACC-2026-3892)',
    message: 'Juri AI & State Counsel Peter Njoroge confirmed your conveyancing complaint against Adv. Brenda N. Ochieng qualifies for Fast-Track ADR Mediation.',
    time: '2026-11-19T10:12:00.000Z',
    type: 'info',
    read: false,
    caseId: 'ACC-2026-3892',
    channelsDispatched: ['In-App', 'SMS']
  },
  {
    id: 'notif-acc-3',
    title: 'Repeat Offender Alert Linked to Case ACC-2026-4161',
    message: 'Juri Predictive Analytics linked your complaint against Adv. Victor K. Mutua (LSK/2014/08942) to a cluster of 7 withheld insurance payout cases for priority enforcement.',
    time: '2026-11-15T09:00:00.000Z',
    type: 'warning',
    read: false,
    caseId: 'ACC-2026-4161',
    channelsDispatched: ['In-App', 'Email']
  }
];

export const ACC_GAZETTE_BENCHMARKS = {
  gazetteNotice: 'Gazette Notice No. 17640 (Q3 2026: July–September 2026)',
  totalHandledQ3: 3747,
  carriedForwardQ3: 3331,
  newComplaintsQ3: 416,
  disposedQ3: 314,
  pendingQ3: 3433,
  pendingQ3_2024: 3141,
  twoYearRecoveredKes: 120000000,
  singleQuarterRecoveredKes: 23000000,
  chairperson: 'Hon. Moses Cheboi (ACC Chairperson)',
  deputyChiefCounsel: 'Lydia Ochako (ACC Deputy Chief State Counsel)',
  statutoryMandate: 'Section 53(1) of the Advocates Act (Cap 16 Laws of Kenya)'
};

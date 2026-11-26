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
  county: '',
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

export const KENYA_ADVOCATES_REGISTRY: AdvocateRecord[] = [];

export const INITIAL_COMPLAINTS: ComplaintCase[] = [];

export const INITIAL_NOTIFICATIONS: SystemNotification[] = [];

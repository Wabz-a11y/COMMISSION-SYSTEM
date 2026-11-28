import { AdvocateRecord, CitizenProfile } from '../types';

export const CASE_STAGES: { index: number; label: string; shortLabel: string; description: string; icon: string }[] = [
  {
    index: 0,
    label: 'Registry Intake & File Opening',
    shortLabel: '1. Registry',
    description: 'Complaint logged at ACC Registry, allocated a File Reference Number and Tracking Number, and assigned to State Counsel.',
    icon: 'fa-file-lines'
  },
  {
    index: 1,
    label: 'Review & Investigation Division',
    shortLabel: '2. Review & Inv.',
    description: 'State Counsel reviews merits under the ACC mandate, writes to the advocate for explanation, and forwards established misconduct to IHADR or Prosecution.',
    icon: 'fa-scale-balanced'
  },
  {
    index: 2,
    label: 'IHADR Division (Reconciliation)',
    shortLabel: '3. IHADR / ADR',
    description: 'Issues for determination identified; parties invited on the Division Diary to execute a Settlement Agreement (defaults referred to Prosecution).',
    icon: 'fa-handshake-simple'
  },
  {
    index: 3,
    label: 'Prosecution Division (Tribunal)',
    shortLabel: '4. Prosecution',
    description: 'Affidavit of Charge drafted and filed at the Advocates Disciplinary Tribunal; plea taking, hearing, judgment, and order compliance follow-up.',
    icon: 'fa-gavel'
  },
  {
    index: 4,
    label: 'Resolved / Orders Complied',
    shortLabel: '5. Closed',
    description: 'Amicably settled via IHADR, Tribunal orders complied with, or file closed with written determination issued to the complainant.',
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

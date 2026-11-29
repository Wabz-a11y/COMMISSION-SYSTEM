export type NavTab =
  | 'dashboard'
  | 'submit'
  | 'cases'
  | 'advocates'
  | 'profile';

export type MisconductCategory =
  | 'Withholding Client Funds'
  | 'Failure to Account'
  | 'Failure to Render Professional Services'
  | 'Failure to Keep Client Informed'
  | 'Withholding Clients’ Documents'
  | 'Professional Negligence'
  | 'Acting Without Instructions'
  | 'Overcharging / Fee Dispute'
  | 'Dishonoring Professional Undertaking'
  | 'Issuing a Dishonoured Cheque'
  | 'Practising Without a Licence'
  | 'Failure to Act with Integrity'
  | 'Conflict of Interest'
  | 'Breach of Confidentiality'
  | 'Failure to Maintain Separate Client Account / Co-mingling'
  | 'Undercutting'
  | 'Improper Advertising / Marketing'
  | 'Inappropriate Use of Social Media'
  | 'Failure to Respond to Commission Correspondence'
  | 'Delay / Failure to Prosecute Matter'
  | 'Other'
  | (string & {});

export type LegalMatterType =
  | 'Insurance Payout / Personal Injury'
  | 'Conveyancing / Land Sale Proceeds'
  | 'Probate & Succession Estate'
  | 'Commercial / Civil Litigation'
  | 'Employment / Labor Award'
  | 'Matrimonial / Family Property'
  | 'Criminal Defence / Appeal'
  | 'Other'
  | (string & {});

export type CaseStageIndex = 0 | 1 | 2 | 3 | 4;

export type CaseStatusLabel =
  | 'Registry Intake & File Opening'
  | 'Review & Investigation Division'
  | 'IHADR Division (Reconciliation)'
  | 'Prosecution Division (Tribunal)'
  | 'Resolved / Orders Complied'
  | 'Intake & Initial Review'
  | 'Intake & OCR Triage'
  | 'Preliminary Assessment'
  | 'ADR Routing & Advocate Response'
  | 'Investigation & Tribunal Hearing'
  | 'Resolved / Funds Recovered'
  | (string & {});

export type AccDivision =
  | 'Registry Division'
  | 'Review & Investigation Division'
  | 'IHADR Division'
  | 'Prosecution Division'
  | 'Closed / Archived';

export type UrgencyLevel = 'Critical' | 'High' | 'Medium' | 'Standard';

export type DocumentExhibitCategory =
  | 'National ID / Passport Copy'
  | 'Written Authorization'
  | 'Instruction Notes'
  | 'Bank / M-Pesa Receipt'
  | 'Correspondence Copy'
  | 'Police Abstract'
  | 'Title Documents'
  | 'Contractual Agreement'
  | 'Demand Letter / Court Order'
  | 'Fee Agreement'
  | 'Sworn Affidavit'
  | 'Video / Audio Recording'
  | 'Supporting Exhibit'
  | 'Other'
  | (string & {});

export interface EvidenceAttachment {
  id: string;
  name: string;
  type: 'pdf' | 'image' | 'video';
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  url: string;
  documentCategory: DocumentExhibitCategory;
  ocrVerified: boolean;
  ocrExtractedSummary?: string;
}

export interface CaseTimelineEvent {
  id: string;
  stageIndex: number;
  title: string;
  description: string;
  timestamp: string;
  actor: string;
  channelNotified?: string[];
}

export interface AITriageAnalysis {
  suggestedCategory: MisconductCategory;
  urgency: UrgencyLevel;
  confidenceScore: number;
  adrEligible: boolean;
  adrReason: string;
  executiveBrief: string;
  repeatOffenderFlag: boolean;
  priorComplaintsAgainstAdvocate: number;
  estimatedResolutionDays: number;
}

/**
 * Structured data captured from the Official ACC Help Form (Questions 1–23 + Declaration)
 */
export interface AccHelpFormDetails {
  // Section 1: Personal Details
  titlePrefix: string;
  titleOtherText?: string;
  surname: string;
  firstName: string;
  otherNames: string;
  idOrPassportNumber: string;
  postalAddress: string;
  physicalAddress: string;
  town: string;
  county: string;
  subCounty: string;
  division: string;
  location: string;
  subLocation: string;
  mobilePhone: string;
  officePhone: string;
  homePhone: string;
  email: string;
  onBehalfOfAnother: boolean;
  representedPersonNameAndPostal?: string;
  reasonForComplainingOnBehalf?: string;
  authorisedOnBehalf?: 'Yes' | 'No';

  // Section 2: Advocate & Prior Raising / Fees / New Advocate
  respondentType?: 'Advocate' | 'Law Firm' | 'Employee of Law Firm' | 'Other';
  respondentTypeOtherText?: string;
  advocateSurname: string;
  advocateFirstName: string;
  advocateOtherName: string;
  advocateFirmSize: 'Sole Practitioner' | '2-10' | 'Above 11' | 'Unknown';
  advocatePostalAddress: string;
  advocatePostcode: string;
  advocateTown: string;
  advocateBuilding: string;
  advocateStreet: string;
  advocatePhysicalTown: string;
  advocateOfficePhone: string;
  advocateMobilePhone: string;
  advocateEmail: string;
  relationshipToAdvocate:
  | 'I am a client'
  | 'I am a former client'
  | 'I am an opposing party'
  | 'I am an opposing advocate'
  | 'Other';
  relationshipOtherText?: string;
  firstContactDate?: string;
  lastContactDate?: string;
  raisedInWriting: boolean;
  raisedWithWhom?: string;
  correspondenceStatus?: 'Enclosed' | 'Not Enclosed';
  reasonNotRaisedInWriting?: string;
  advocateFileRefNumber?: string;
  dateFirstRaisedComplaint?: string;
  advocateCeasedActing: boolean;
  lastContactDetailsAndOccurrence?: string;
  receivedFeeNote: boolean;
  hadWrittenFeeAgreement: boolean;
  feeUnderstandingExplanation?: string;
  paidAnyFee: boolean;
  amountFeePaidKes?: number;
  issuedWithReceipts?: boolean;
  suedForUnpaidFees: 'Yes' | 'No' | 'I do not know';
  suedCommencementDate?: string;
  alreadyBeforeCourtOrTribunal?: 'Yes' | 'No' | 'I do not know';
  alreadyBeforeCourtDetails?: string;
  instructedNewAdvocate: boolean;
  newAdvocateSurname?: string;
  newAdvocateMiddleName?: string;
  newAdvocateOtherName?: string;
  newAdvocateFullName?: string;
  newAdvocateFirm?: string;
  newAdvocatePostalAddress?: string;
  newAdvocatePostcode?: string;
  newAdvocateBuilding?: string;
  newAdvocateStreet?: string;
  newAdvocateTown?: string;
  newAdvocateOfficePhone?: string;
  newAdvocateMobilePhone?: string;
  newAdvocateEmail?: string;
  newAdvocateContacts?: string;
  newAdvocateInstructedDate?: string;
  canContactNewAdvocate?: boolean;

  // Section 3: Kind of Work Involved
  legalMatterOtherText?: string;
  conductOccurrenceDate?: string;
  workInstructedDescription: string;
  workStatusSoFar: string;
  suitFiled?: boolean;
  suitNumber?: string;
  suitCourt?: string;
  suitParties?: string;
  suitStage?: string;
  courtDocsEnclosed?: 'Enclosed' | 'Not Enclosed';
  suitParticulars?: string;

  // Section 4: Estate / Road Accident Further Information
  involvesDeceasedEstate: boolean;
  deceasedName?: string;
  dateOfDeath?: string;
  estateAdministratorsDetails?: string;
  isEstateBeneficiary?: boolean;
  otherBeneficiariesDetails?: string;

  involvesRoadAccident: boolean;
  policeAbstractEnclosed?: 'Enclosed' | 'Not Enclosed';
  injuredOrKilledDetails?: string;
  insuredDefendantDetails?: string;
  insurerDetails?: string;
  insurancePolicyNumber?: string;
  insuranceClaimNumber?: string;
  compensationAwardedKes?: number;
  amountPaidToComplainantKes?: number;

  // Section 5 & 6: Dissatisfaction & Remedies Sought
  misconductOtherText?: string;
  dissatisfactionDetails: string;
  remediesSought: string[];
  documentsToBeReturned?: string;
  otherRemedySpecification?: string;
  attachedDocumentsList?: string;

  // Declaration & E-Signature
  dataProtectionConsent?: boolean;
  signatureName: string;
  signatureDate: string;
  signatureDataUrl?: string;
}

export interface JuriCitizenAssessment {
  accJurisdictionValid: boolean;
  jurisdictionVerdict: string;
  priorityTier: UrgencyLevel;
  priorityScore: number;
  priorityReason: string;
  summary: string;
  evidenceReviewed: string[];
  keyFindings: string[];
  nextStepsForComplainant: string[];
  referralBody?: string | null;
  admissibilityFlags?: string[];
  assessedAt: string;
  assessedBy: string;
}

export interface JuriCounselBrief {
  executiveSummary: string;
  verificationVerdict: string;
  agreedWithCitizenAgent: boolean;
  priorityTier: UrgencyLevel;
  adrEligible?: boolean;
  recommendedTrack: string;
  recommendedActions: string[];
  riskFlags: string[];
  reviewedAt: string;
  reviewedBy: string;
}

export interface ComplaintCase {
  id: string; // e.g., ACC-2026-4161 (File Reference Number)
  trackingNumber?: string; // e.g., TRK-2026-841920
  currentDivision?: AccDivision;
  title: string;
  complainantName: string;
  complainantIdNumber: string;
  complainantPhone: string;
  complainantEmail: string;
  complainantCounty: string;
  advocateName: string;
  advocateLskNumber: string;
  lawFirmName: string;
  legalMatterType: LegalMatterType;
  category: MisconductCategory;
  claimedAmountKes: number;
  recoveredAmountKes: number;
  incidentDate: string;
  submittedAt: string;
  updatedAt: string;
  stageIndex: CaseStageIndex;
  status: CaseStatusLabel;
  urgency: UrgencyLevel;
  assignedCounsel: string;
  narrative: string;
  adrEligible: boolean;
  adrStatus:
    | 'Recommended for Early ADR'
    | 'In ADR Mediation'
    | 'Formal Investigation Required'
    | 'ADR Settlement Reached'
    | 'Jurisdictional Review Required';
  aiSummaryBrief: string;
  juriCitizenAssessment?: JuriCitizenAssessment;
  juriCounselBrief?: JuriCounselBrief;
  commissionActed?: boolean;
  abandonedByComplainant?: boolean;
  abandonedAt?: string;
  abandonReason?: string;
  intakeChannel?: 'Online' | 'Walk-In' | 'Email' | 'Outreach';
  duplicateWarning?: {
    possibleDuplicateOf: string;
    reason: string;
  } | null;
  reviewOutcome?:
    | 'Pending Review'
    | 'Refer to IHADR'
    | 'Refer to Prosecution'
    | 'Reject Complaint'
    | 'Advise Alternative Recourse';
  approvalStatus?: 'Draft' | 'Pending Supervisor Approval' | 'Approved' | 'Returned for Revision';
  approvedBy?: string;
  approvalNote?: string;
  ihadrSession?: {
    scheduledDate?: string;
    mode?: 'In-Person' | 'Virtual';
    venueOrLink?: string;
    mediator?: string;
    issuesForDetermination?: string;
    settlementExecuted?: boolean;
    outcome?: 'Pending' | 'Settled' | 'Non-Settlement';
    complianceDueDate?: string;
    notes?: string;
  };
  tribunalRecord?: {
    dtcCaseNumber?: string;
    prosecutionStage?:
      | 'Drafting Affidavit of Charge'
      | 'Filed at Tribunal (Awaiting Prima Facie)'
      | 'Plea Taking Listed'
      | 'Hearing in Progress'
      | 'Judgment Delivered'
      | 'Sentence / Order Compliance Follow-up';
    complianceStatus?: 'Pending' | 'In Progress' | 'Complied' | 'Defaulted';
    hearingDate?: string;
    disposition?: 'Pending' | 'Settled' | 'Conviction' | 'Withdrawn' | 'Abated' | 'Dismissed / Acquittal';
    sanctionType?:
      | 'None'
      | 'Admonishment'
      | 'Suspension (6 months – 5 years)'
      | 'Strike Off from Roll of Advocates'
      | 'Fine (up to KES 1M)'
      | 'Reimbursement / Compensation (up to KES 5M)'
      | 'Combination of Orders';
    sanctionDetail?: string;
    fineKes?: number;
    compensationKes?: number;
    effectiveDate?: string;
  };
  evidence: EvidenceAttachment[];
  timeline: CaseTimelineEvent[];
  helpFormDetails?: AccHelpFormDetails;
}

export interface AdvocateRecord {
  id: string;
  name: string;
  otherName?: string;
  lskNumber: string;
  p105Number?: string;
  lawFirm: string;
  county: string;
  town?: string;
  postalAddress?: string;
  postalCode?: string;
  physicalAddress?: string;
  building?: string;
  street?: string;
  practisingStatus: 'Valid 2026' | 'Suspended' | 'Inactive / Expired' | 'Under ACC Investigation';
  admissionYear: number;
  specialties: string[];
  activeComplaintsCount: number;
  resolvedComplaintsCount: number;
  repeatOffenderFlag: boolean;
  riskLevel: 'Low' | 'Moderate' | 'High Risk (Pattern Detected)';
  patternNote?: string;
}

export interface DeliveryChannelSettings {
  enabled: boolean;
  channels: {
    in_app: boolean;
    sms: boolean;
    email: boolean;
    whatsapp: boolean;
    ussd: boolean;
  };
  phone_number: string;
  whatsapp_number: string;
  email_mode: 'profile' | 'custom';
  custom_email: string;
  ussd_code: string;
  language: 'English' | 'Kiswahili' | 'Bilingual (EN + SW)';
  frequency: 'instant' | 'daily_digest' | 'weekly_summary';
  triggers: {
    stage_change: boolean;
    advocate_response: boolean;
    adr_hearing: boolean;
    ocr_verification: boolean;
    funds_recovery: boolean;
  };
}

export interface CitizenProfile {
  user_id: string;
  name: string;
  national_id: string;
  email: string;
  phone: string;
  county: string;
  role: string;
  theme: 'dark' | 'light' | 'system';
  notification_settings: DeliveryChannelSettings;
}

export interface SystemNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  type: 'warning' | 'success' | 'info';
  read: boolean;
  caseId?: string;
  channelsDispatched?: string[];
}

export interface ToolExecutionRecord {
  toolName: string;
  args: Record<string, any>;
  resultSummary: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  suggestions?: string[];
  toolsUsed?: ToolExecutionRecord[];
}

export interface ChatSession {
  id: string;
  title: string;
  timestamp: string;
  messages: ChatMessage[];
}

export interface ComplaintDraft {
  id: string;
  updatedAt: string;
  currentStep: number;
  titlePreview: string;
  advocatePreview: string;
  data: Record<string, any>;
}

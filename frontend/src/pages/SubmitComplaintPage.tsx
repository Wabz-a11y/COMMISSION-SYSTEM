import React, { useState, useRef, useEffect } from 'react';
import {
  AccHelpFormDetails,
  AdvocateRecord,
  CitizenProfile,
  ComplaintCase,
  ComplaintDraft,
  DocumentExhibitCategory,
  EvidenceAttachment,
  LegalMatterType,
  MisconductCategory
} from '../types';
import { formatFileSize, formatKes, runJuriAITriage } from '../utils/triageEngine';
import { tr } from '../utils/i18n';
import { uploadEvidenceFileApi } from '../api/client';
import { ConfirmDialog, ConfirmDialogState } from '../components/ConfirmDialog';
import { SignaturePad } from '../components/SignaturePad';

interface SubmitComplaintPageProps {
  user: CitizenProfile;
  advocates: AdvocateRecord[];
  preselectedAdvocate?: AdvocateRecord | null;
  activeDraft?: ComplaintDraft | null;
  onSaveDraft: (draft: ComplaintDraft) => void;
  onDraftSubmitted: (draftId: string) => void;
  onSubmitComplaint: (newCase: ComplaintCase) => Promise<ComplaintCase | void> | void;
  onCancel?: () => void;
  onGoToCases?: () => void;
  onOpenAdvocateVerify?: () => void;
  onClearPreselectedAdvocate?: () => void;
}

const FORM_STEPS = [
  { num: 1, title: 'Personal Details', swTitle: 'Sehemu ya 1: Maelezo ya Binafsi' },
  { num: 2, title: 'Advocate Details', swTitle: 'Sehemu ya 2: Wakili Unayemlalamikia' },
  { num: 3, title: 'Prior Steps & Fees', swTitle: 'Hatua za Awali na Ada' },
  { num: 4, title: 'Work Involved', swTitle: 'Sehemu ya 3–4: Aina ya Kazi Husika' },
  { num: 5, title: 'Complaint & Remedy', swTitle: 'Sehemu ya 5–6: Malalamiko na Suluhu' },
  { num: 6, title: 'Documents & Declaration', swTitle: 'Nyaraka na Tamko' }
];

const LEGAL_MATTER_TYPES: LegalMatterType[] = [
  'Conveyancing / Land Sale Proceeds',
  'Insurance Payout / Personal Injury',
  'Probate & Succession Estate',
  'Commercial / Civil Litigation',
  'Employment / Labor Award',
  'Matrimonial / Family Property',
  'Criminal Defence / Appeal',
  'Other'
];

const MISCONDUCT_CATEGORIES: MisconductCategory[] = [
  'Withholding Client Funds',
  'Failure to Account',
  'Failure to Render Professional Services',
  'Failure to Keep Client Informed',
  'Withholding Clients’ Documents',
  'Professional Negligence',
  'Acting Without Instructions',
  'Overcharging / Fee Dispute',
  'Dishonoring Professional Undertaking',
  'Issuing a Dishonoured Cheque',
  'Practising Without a Licence',
  'Failure to Act with Integrity',
  'Conflict of Interest',
  'Breach of Confidentiality',
  'Failure to Maintain Separate Client Account / Co-mingling',
  'Undercutting',
  'Improper Advertising / Marketing',
  'Inappropriate Use of Social Media',
  'Failure to Respond to Commission Correspondence',
  'Delay / Failure to Prosecute Matter',
  'Other'
];

const DOC_CATEGORIES: DocumentExhibitCategory[] = [
  'National ID / Passport Copy',
  'Written Authorization',
  'Instruction Notes',
  'Bank / M-Pesa Receipt',
  'Correspondence Copy',
  'Police Abstract',
  'Title Documents',
  'Contractual Agreement',
  'Demand Letter / Court Order',
  'Fee Agreement',
  'Sworn Affidavit',
  'Supporting Exhibit',
  'Other'
];

const MAX_ATTACHMENT_COUNT = 10;
const MAX_ATTACHMENT_SIZE_MB = 5;
const MAX_ATTACHMENT_SIZE_BYTES = MAX_ATTACHMENT_SIZE_MB * 1024 * 1024;
const MAX_TOTAL_ATTACHMENTS_MB = 25;
const MAX_TOTAL_ATTACHMENTS_BYTES = MAX_TOTAL_ATTACHMENTS_MB * 1024 * 1024;

type UploadMediaKind = 'document' | 'image';

const UPLOAD_MEDIA_OPTIONS: {
  id: UploadMediaKind;
  label: string;
  sublabel: string;
  icon: string;
  accept: string;
  buttonLabel: string;
}[] = [
  {
    id: 'document',
    label: 'PDF Document',
    sublabel: 'PDF only (.pdf) • Max 5 MB',
    icon: 'fa-file-pdf',
    accept: '.pdf,application/pdf',
    buttonLabel: 'Select PDF File(s)'
  },
  {
    id: 'image',
    label: 'PNG Image',
    sublabel: 'PNG only (.png) • Max 5 MB',
    icon: 'fa-file-image',
    accept: '.png,image/png',
    buttonLabel: 'Select PNG Image(s)'
  }
];

const REMEDY_OPTIONS = [
  'Have my documents/file returned to me',
  'Improve my communication with the advocate',
  'Improve the service provided with the advocate',
  'Receive an apology',
  'Resolve my dispute about fees',
  'Resolve my dispute with the advocate',
  'Other'
];

interface FieldValidationIssue {
  step: number;
  fieldId: string;
  message: string;
}

const splitName = (fullName: string) => {
  const cleaned = fullName.replace(/^Adv\.?\s*/i, '').trim();
  if (!cleaned) return { firstName: '', otherName: '', surname: '' };
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return { firstName: '', otherName: '', surname: parts[0] };
  if (parts.length === 2) return { firstName: parts[0], otherName: '', surname: parts[1] };
  return {
    firstName: parts[0],
    otherName: parts.slice(1, -1).join(' '),
    surname: parts[parts.length - 1]
  };
};

const cleanPrefillValue = (value?: string, disallowKenya = false): string => {
  const s = (value || '').trim();
  if (!s) return '';
  const low = s.toLowerCase();
  if (low === '-' || low === 'n/a' || low === 'not specified' || low === 'unknown') return '';
  if (disallowKenya && low === 'kenya') return '';
  return s;
};

const extractAdvocatePrefill = (adv?: AdvocateRecord | null) => {
  if (!adv) {
    return {
      surname: '',
      firstName: '',
      otherName: '',
      lskNumber: '',
      lawFirm: '',
      postalAddress: '',
      postcode: '',
      town: '',
      building: '',
      street: '',
      physicalTown: ''
    };
  }
  const sp = splitName(adv.name || '');
  const explicitOther = cleanPrefillValue(adv.otherName);
  const otherName =
    sp.otherName ||
    (explicitOther &&
    explicitOther.toLowerCase() !== sp.firstName.toLowerCase() &&
    explicitOther.toLowerCase() !== sp.surname.toLowerCase()
      ? explicitOther
      : '');

  const postalAddress = cleanPrefillValue(adv.postalAddress);
  let postcode = cleanPrefillValue(adv.postalCode);
  if (!postcode && postalAddress) {
    const match = postalAddress.match(/\b(\d{5})\b/);
    if (match) postcode = match[1];
  }

  const town =
    cleanPrefillValue(adv.town, true) ||
    cleanPrefillValue((adv.county || '').replace(/\s*County$/i, ''), true);
  const building = cleanPrefillValue(adv.building) || cleanPrefillValue(adv.physicalAddress);
  const street = cleanPrefillValue(adv.street);

  return {
    surname: sp.surname,
    firstName: sp.firstName,
    otherName,
    lskNumber: cleanPrefillValue(adv.lskNumber) || cleanPrefillValue(adv.p105Number),
    lawFirm: cleanPrefillValue(adv.lawFirm),
    postalAddress,
    postcode,
    town,
    building,
    street,
    physicalTown: town
  };
};

export const SubmitComplaintPage: React.FC<SubmitComplaintPageProps> = ({
  user,
  advocates,
  preselectedAdvocate,
  activeDraft,
  onSaveDraft,
  onDraftSubmitted,
  onSubmitComplaint,
  onCancel,
  onGoToCases,
  onOpenAdvocateVerify,
  onClearPreselectedAdvocate
}) => {
  const lang = user.notification_settings.language;
  const t = (en: string, sw: string) => tr(lang, en, sw);
  const d = activeDraft?.data || {};
  const [draftId] = useState<string>(() => activeDraft?.id || `draft-${Date.now()}`);
  const [currentStep, setCurrentStep] = useState<number>(() => activeDraft?.currentStep || 1);
  const [validationIssues, setValidationIssues] = useState<FieldValidationIssue[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(activeDraft?.updatedAt || null);
  const [showScopeNotice, setShowScopeNotice] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submittedReceipt, setSubmittedReceipt] = useState<ComplaintCase | null>(null);
  const [uploadingCategory, setUploadingCategory] = useState<DocumentExhibitCategory | null>(null);
  const [uploadingCount, setUploadingCount] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // =========================================================================
  // STEP 1: PERSONAL DETAILS (PDF Section One: Q1–Q7)
  // Auto-filled from registered Citizen Profile (fully editable by user)
  // =========================================================================
  const isRealCitizen = Boolean(user?.user_id && user.user_id !== 'dejury_portal_guest');
  const parsedUserName = (() => {
    if (!isRealCitizen || !user?.name) return { firstName: '', otherNames: '', surname: '' };
    const parts = user.name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return { firstName: parts[0], otherNames: '', surname: '' };
    if (parts.length === 2) return { firstName: parts[0], otherNames: '', surname: parts[1] };
    return {
      firstName: parts[0],
      otherNames: parts.slice(1, -1).join(' '),
      surname: parts[parts.length - 1]
    };
  })();

  const [titlePrefix, setTitlePrefix] = useState<string>(d.titlePrefix || 'Mr');
  const [titleOtherText, setTitleOtherText] = useState<string>(d.titleOtherText || '');
  const [surname, setSurname] = useState<string>(d.surname ?? parsedUserName.surname);
  const [firstName, setFirstName] = useState<string>(d.firstName ?? parsedUserName.firstName);
  const [otherNames, setOtherNames] = useState<string>(d.otherNames ?? parsedUserName.otherNames);
  const [idNumber, setIdNumber] = useState<string>(d.idNumber ?? (isRealCitizen ? user.national_id || '' : ''));
  const [postalAddress, setPostalAddress] = useState<string>(d.postalAddress || d.address || '');
  const [physicalAddress, setPhysicalAddress] = useState<string>(d.physicalAddress || '');
  const [town, setTown] = useState<string>(d.town || '');
  const [county, setCounty] = useState<string>(d.county ?? (isRealCitizen ? user.county || '' : ''));
  const [subCounty, setSubCounty] = useState<string>(d.subCounty || '');
  const [division, setDivision] = useState<string>(d.division || '');
  const [location, setLocation] = useState<string>(d.location || '');
  const [subLocation, setSubLocation] = useState<string>(d.subLocation || '');
  const [mobilePhone, setMobilePhone] = useState<string>(d.mobilePhone ?? (isRealCitizen ? user.phone || '' : ''));
  const [officePhone, setOfficePhone] = useState<string>(d.officePhone || '');
  const [homePhone, setHomePhone] = useState<string>(d.homePhone || '');
  const [email, setEmail] = useState<string>(d.email ?? (isRealCitizen ? user.email || '' : ''));
  const [onBehalfOfAnother, setOnBehalfOfAnother] = useState<boolean>(Boolean(d.onBehalfOfAnother));
  const [representedPerson, setRepresentedPerson] = useState<string>(d.representedPerson || '');
  const [reasonOnBehalf, setReasonOnBehalf] = useState<string>(d.reasonOnBehalf || '');
  const [authorisedOnBehalf, setAuthorisedOnBehalf] = useState<'Yes' | 'No'>(d.authorisedOnBehalf || 'Yes');

  // =========================================================================
  // STEP 2: ADVOCATE / FIRM DETAILS (PDF Section Two A: Q8–Q10)
  // =========================================================================
  const initAdv = extractAdvocatePrefill(preselectedAdvocate);
  const [respondentType, setRespondentType] = useState<'Advocate' | 'Law Firm' | 'Employee of Law Firm' | 'Other'>(
    d.respondentType || 'Advocate'
  );
  const [respondentTypeOtherText, setRespondentTypeOtherText] = useState<string>(d.respondentTypeOtherText || '');
  const [advocateSurname, setAdvocateSurname] = useState<string>(d.advocateSurname ?? initAdv.surname);
  const [advocateFirstName, setAdvocateFirstName] = useState<string>(d.advocateFirstName ?? initAdv.firstName);
  const [advocateOtherName, setAdvocateOtherName] = useState<string>(d.advocateOtherName ?? initAdv.otherName);
  const [advocateLskNumber, setAdvocateLskNumber] = useState<string>(
    d.advocateLskNumber ?? initAdv.lskNumber
  );
  const [lawFirmName, setLawFirmName] = useState<string>(d.lawFirmName ?? initAdv.lawFirm);
  const [advocateFirmSize, setAdvocateFirmSize] = useState<'Sole Practitioner' | '2-10' | 'Above 11' | 'Unknown'>(
    d.advocateFirmSize || 'Unknown'
  );
  const [advocatePostalAddress, setAdvocatePostalAddress] = useState<string>(
    d.advocatePostalAddress ?? initAdv.postalAddress
  );
  const [advocatePostcode, setAdvocatePostcode] = useState<string>(
    d.advocatePostcode ?? initAdv.postcode
  );
  const [advocateTown, setAdvocateTown] = useState<string>(
    d.advocateTown ?? initAdv.town
  );
  const [advocateBuilding, setAdvocateBuilding] = useState<string>(
    d.advocateBuilding ?? initAdv.building
  );
  const [advocateStreet, setAdvocateStreet] = useState<string>(
    d.advocateStreet ?? initAdv.street
  );
  const [advocatePhysicalTown, setAdvocatePhysicalTown] = useState<string>(
    d.advocatePhysicalTown ?? initAdv.physicalTown
  );
  const [advocateOfficePhone, setAdvocateOfficePhone] = useState<string>(
    d.advocateOfficePhone || d.advocateContacts || ''
  );
  const [advocateMobilePhone, setAdvocateMobilePhone] = useState<string>(d.advocateMobilePhone || '');
  const [advocateEmail, setAdvocateEmail] = useState<string>(d.advocateEmail || '');
  const [relationshipToAdvocate, setRelationshipToAdvocate] = useState<
    'I am a client' | 'I am a former client' | 'I am an opposing party' | 'I am an opposing advocate' | 'Other'
  >(d.relationshipToAdvocate || 'I am a client');
  const [relationshipOtherText, setRelationshipOtherText] = useState<string>(d.relationshipOtherText || '');
  const [firstContactDate, setFirstContactDate] = useState<string>(d.firstContactDate || '');
  const [lastContactDate, setLastContactDate] = useState<string>(d.lastContactDate || '');

  // =========================================================================
  // STEP 3: PRIOR STEPS, FEES & NEW ADVOCATE (PDF Section Two B: Q11–Q14)
  // =========================================================================
  const [raisedInWriting, setRaisedInWriting] = useState<'Yes' | 'No'>(d.raisedInWriting || 'Yes');
  const [raisedWithWhom, setRaisedWithWhom] = useState<string>(
    d.raisedWithWhom || (d.raisedInWriting !== 'No' ? d.raisedDetailsOrReason || '' : '')
  );
  const [correspondenceStatus, setCorrespondenceStatus] = useState<'Enclosed' | 'Not Enclosed'>(
    d.correspondenceStatus || 'Not Enclosed'
  );
  const [reasonNotRaisedInWriting, setReasonNotRaisedInWriting] = useState<string>(
    d.reasonNotRaisedInWriting || (d.raisedInWriting === 'No' ? d.raisedDetailsOrReason || '' : '')
  );
  const [advocateFileRef, setAdvocateFileRef] = useState<string>(d.advocateFileRef || '');
  const [dateFirstRaisedComplaint, setDateFirstRaisedComplaint] = useState<string>(d.dateFirstRaisedComplaint || '');
  const [advocateCeasedActing, setAdvocateCeasedActing] = useState<'Yes' | 'No'>(d.advocateCeasedActing || 'No');
  const [lastContactDetailsAndOccurrence, setLastContactDetailsAndOccurrence] = useState<string>(
    d.lastContactDetailsAndOccurrence || ''
  );
  const [receivedFeeNote, setReceivedFeeNote] = useState<'Yes' | 'No'>(d.receivedFeeNote || 'No');
  const [hadWrittenFeeAgreement, setHadWrittenFeeAgreement] = useState<'Yes' | 'No'>(d.hadWrittenFeeAgreement || 'Yes');
  const [feeUnderstandingExplanation, setFeeUnderstandingExplanation] = useState<string>(
    d.feeUnderstandingExplanation || ''
  );
  const [paidAnyFee, setPaidAnyFee] = useState<'Yes' | 'No'>(d.paidAnyFee || 'No');
  const [amountFeePaidKes, setAmountFeePaidKes] = useState<string>(d.amountFeePaidKes || '');
  const [issuedWithReceipts, setIssuedWithReceipts] = useState<'Yes' | 'No'>(d.issuedWithReceipts || 'No');
  const [suedForUnpaidFees, setSuedForUnpaidFees] = useState<'No' | 'Yes' | 'I do not know'>(
    d.suedForUnpaidFees || 'No'
  );
  const [suedCommencementDate, setSuedCommencementDate] = useState<string>(d.suedCommencementDate || '');
  const [alreadyBeforeCourtOrTribunal, setAlreadyBeforeCourtOrTribunal] = useState<'No' | 'Yes' | 'I do not know'>(
    d.alreadyBeforeCourtOrTribunal || 'No'
  );
  const [alreadyBeforeCourtDetails, setAlreadyBeforeCourtDetails] = useState<string>(
    d.alreadyBeforeCourtDetails || ''
  );
  const [instructedNewAdvocate, setInstructedNewAdvocate] = useState<'No' | 'Yes'>(d.instructedNewAdvocate || 'No');
  const [newAdvocateSurname, setNewAdvocateSurname] = useState<string>(d.newAdvocateSurname || '');
  const [newAdvocateMiddleName, setNewAdvocateMiddleName] = useState<string>(d.newAdvocateMiddleName || '');
  const [newAdvocateOtherName, setNewAdvocateOtherName] = useState<string>(d.newAdvocateOtherName || '');
  const [newAdvocateFirm, setNewAdvocateFirm] = useState<string>(d.newAdvocateFirm || '');
  const [newAdvocatePostalAddress, setNewAdvocatePostalAddress] = useState<string>(d.newAdvocatePostalAddress || '');
  const [newAdvocatePostcode, setNewAdvocatePostcode] = useState<string>(d.newAdvocatePostcode || '');
  const [newAdvocateBuilding, setNewAdvocateBuilding] = useState<string>(d.newAdvocateBuilding || '');
  const [newAdvocateStreet, setNewAdvocateStreet] = useState<string>(d.newAdvocateStreet || '');
  const [newAdvocateTown, setNewAdvocateTown] = useState<string>(d.newAdvocateTown || '');
  const [newAdvocateOfficePhone, setNewAdvocateOfficePhone] = useState<string>(d.newAdvocateOfficePhone || '');
  const [newAdvocateMobilePhone, setNewAdvocateMobilePhone] = useState<string>(d.newAdvocateMobilePhone || '');
  const [newAdvocateEmail, setNewAdvocateEmail] = useState<string>(d.newAdvocateEmail || '');
  const [newAdvocateInstructedDate, setNewAdvocateInstructedDate] = useState<string>(
    d.newAdvocateInstructedDate || ''
  );
  const [canContactNewAdvocate, setCanContactNewAdvocate] = useState<'Yes' | 'No'>(d.canContactNewAdvocate || 'Yes');

  // =========================================================================
  // STEP 4: WORK INVOLVED & FURTHER INFORMATION (PDF Sections Three & Four: Q15–Q21)
  // =========================================================================
  const [legalMatterType, setLegalMatterType] = useState<LegalMatterType>(
    d.legalMatterType || 'Conveyancing / Land Sale Proceeds'
  );
  const [legalMatterOtherText, setLegalMatterOtherText] = useState<string>(d.legalMatterOtherText || '');
  const [claimedAmountKes, setClaimedAmountKes] = useState<string>(d.claimedAmountKes || '');
  const [conductOccurrenceDate, setConductOccurrenceDate] = useState<string>(d.conductOccurrenceDate || '');
  const [workInstructedDescription, setWorkInstructedDescription] = useState<string>(
    d.workInstructedDescription || ''
  );
  const [workStatusSoFar, setWorkStatusSoFar] = useState<string>(d.workStatusSoFar || '');
  const [suitFiled, setSuitFiled] = useState<'No' | 'Yes'>(d.suitFiled || (d.suitParticulars ? 'Yes' : 'No'));
  const [suitNumber, setSuitNumber] = useState<string>(d.suitNumber || '');
  const [suitCourt, setSuitCourt] = useState<string>(d.suitCourt || '');
  const [suitParties, setSuitParties] = useState<string>(d.suitParties || '');
  const [suitStage, setSuitStage] = useState<string>(d.suitStage || d.suitParticulars || '');
  const [courtDocsEnclosed, setCourtDocsEnclosed] = useState<'Enclosed' | 'Not Enclosed'>(
    d.courtDocsEnclosed || 'Not Enclosed'
  );

  // Section 4A: Probate / Deceased Estate (Q16–Q20)
  const [involvesDeceasedEstate, setInvolvesDeceasedEstate] = useState<boolean>(
    Boolean(d.involvesDeceasedEstate || d.legalMatterType === 'Probate & Succession Estate')
  );
  const [deceasedName, setDeceasedName] = useState<string>(d.deceasedName || '');
  const [dateOfDeath, setDateOfDeath] = useState<string>(d.dateOfDeath || '');
  const [estateAdministratorsDetails, setEstateAdministratorsDetails] = useState<string>(
    d.estateAdministratorsDetails || ''
  );
  const [isEstateBeneficiary, setIsEstateBeneficiary] = useState<'Yes' | 'No'>(d.isEstateBeneficiary || 'No');
  const [otherBeneficiariesDetails, setOtherBeneficiariesDetails] = useState<string>(
    d.otherBeneficiariesDetails || ''
  );

  // Section 4B: Road Accident / Insurance (Q21a–g)
  const [involvesRoadAccident, setInvolvesRoadAccident] = useState<boolean>(
    Boolean(d.involvesRoadAccident || d.legalMatterType === 'Insurance Payout / Personal Injury')
  );
  const [policeAbstractEnclosed, setPoliceAbstractEnclosed] = useState<'Enclosed' | 'Not Enclosed'>(
    d.policeAbstractEnclosed || 'Not Enclosed'
  );
  const [injuredOrKilledDetails, setInjuredOrKilledDetails] = useState<string>(d.injuredOrKilledDetails || '');
  const [insuredDefendantDetails, setInsuredDefendantDetails] = useState<string>(d.insuredDefendantDetails || '');
  const [insurerDetails, setInsurerDetails] = useState<string>(
    d.insurerDetails || d.accidentInsurerAndClaimNo || ''
  );
  const [insurancePolicyNumber, setInsurancePolicyNumber] = useState<string>(d.insurancePolicyNumber || '');
  const [insuranceClaimNumber, setInsuranceClaimNumber] = useState<string>(d.insuranceClaimNumber || '');
  const [compensationAwardedKes, setCompensationAwardedKes] = useState<string>(d.compensationAwardedKes || '');
  const [amountPaidToComplainantKes, setAmountPaidToComplainantKes] = useState<string>(
    d.amountPaidToComplainantKes || ''
  );

  // =========================================================================
  // STEP 5: COMPLAINT & REMEDY (PDF Sections Five & Six: Q22–Q23)
  // =========================================================================
  const [complaintTitle, setComplaintTitle] = useState<string>(d.complaintTitle || '');
  const [category, setCategory] = useState<MisconductCategory>(d.category || 'Withholding Client Funds');
  const [misconductOtherText, setMisconductOtherText] = useState<string>(d.misconductOtherText || '');
  const [dissatisfactionDetails, setDissatisfactionDetails] = useState<string>(d.dissatisfactionDetails || '');
  const [remediesSought, setRemediesSought] = useState<string[]>(() => {
    const base = Array.isArray(d.remediesSought) ? [...d.remediesSought] : [];
    if (d.otherRemedySpecification && !base.includes('Other')) {
      base.push('Other');
    }
    return base;
  });
  const [documentsToBeReturned, setDocumentsToBeReturned] = useState<string>(d.documentsToBeReturned || '');
  const [otherRemedySpecification, setOtherRemedySpecification] = useState<string>(d.otherRemedySpecification || '');

  // =========================================================================
  // STEP 6: DOCUMENTS, DATA PROTECTION, DECLARATION & E-SIGNATURE
  // =========================================================================
  const [evidenceList, setEvidenceList] = useState<EvidenceAttachment[]>(
    Array.isArray(d.evidenceList) ? d.evidenceList : []
  );
  const [attachedDocumentsList, setAttachedDocumentsList] = useState<string>(d.attachedDocumentsList || '');
  const [selectedDocCategory, setSelectedDocCategory] = useState<DocumentExhibitCategory>('Correspondence Copy');
  const [docCategoryOtherText, setDocCategoryOtherText] = useState<string>(d.docCategoryOtherText || '');
  const [uploadMediaKind, setUploadMediaKind] = useState<UploadMediaKind>('document');
  const [activeFileAccept, setActiveFileAccept] = useState<string>('.pdf,.doc,.docx,.txt');
  const [previewEvidence, setPreviewEvidence] = useState<EvidenceAttachment | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [dataProtectionConsent, setDataProtectionConsent] = useState<boolean>(Boolean(d.dataProtectionConsent));
  const [swornDeclaration, setSwornDeclaration] = useState<boolean>(Boolean(d.swornDeclaration));
  const [signatureName, setSignatureName] = useState<string>(d.signatureName || '');
  const [signatureDate, setSignatureDate] = useState<string>(
    d.signatureDate || new Date().toISOString().slice(0, 10)
  );
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>(d.signatureDataUrl || '');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inlineFileCategoryRef = useRef<DocumentExhibitCategory | null>(null);
  const formBodyRef = useRef<HTMLDivElement | null>(null);
  const submittedRef = useRef<boolean>(false);

  // Auto-toggle estate/road-accident blocks when Legal Matter changes
  useEffect(() => {
    if (legalMatterType === 'Probate & Succession Estate') {
      setInvolvesDeceasedEstate(true);
    }
    if (legalMatterType === 'Insurance Payout / Personal Injury') {
      setInvolvesRoadAccident(true);
    }
  }, [legalMatterType]);

  // Auto-save draft continuously
  useEffect(() => {
    if (submittedRef.current) return;
    const hasStarted = Boolean(
      surname.trim() ||
        firstName.trim() ||
        idNumber.trim() ||
        mobilePhone.trim() ||
        email.trim() ||
        advocateSurname.trim() ||
        advocateFirstName.trim() ||
        lawFirmName.trim() ||
        workInstructedDescription.trim() ||
        dissatisfactionDetails.trim() ||
        complaintTitle.trim() ||
        claimedAmountKes.trim() ||
        evidenceList.length > 0 ||
        currentStep > 1
    );
    if (!hasStarted) return;

    const now = new Date().toISOString();
    const advLabel =
      [advocateFirstName, advocateSurname].filter(Boolean).length > 0
        ? `Adv. ${[advocateFirstName, advocateSurname].filter(Boolean).join(' ')}`
        : lawFirmName.trim() || 'Advocate details pending';
    const displayCategory =
      category === 'Other' && misconductOtherText.trim() ? misconductOtherText.trim() : category;
    const titlePreview =
      complaintTitle.trim() ||
      (dissatisfactionDetails.trim() ? dissatisfactionDetails.trim().slice(0, 64) : `${displayCategory} Draft`);

    onSaveDraft({
      id: draftId,
      updatedAt: now,
      currentStep,
      titlePreview,
      advocatePreview: advLabel,
      data: {
        titlePrefix,
        titleOtherText,
        surname,
        firstName,
        otherNames,
        idNumber,
        postalAddress,
        physicalAddress,
        town,
        county,
        subCounty,
        division,
        location,
        subLocation,
        mobilePhone,
        officePhone,
        homePhone,
        email,
        onBehalfOfAnother,
        representedPerson,
        reasonOnBehalf,
        authorisedOnBehalf,
        respondentType,
        respondentTypeOtherText,
        advocateSurname,
        advocateFirstName,
        advocateOtherName,
        advocateLskNumber,
        lawFirmName,
        advocateFirmSize,
        advocatePostalAddress,
        advocatePostcode,
        advocateTown,
        advocateBuilding,
        advocateStreet,
        advocatePhysicalTown,
        advocateOfficePhone,
        advocateMobilePhone,
        advocateEmail,
        relationshipToAdvocate,
        relationshipOtherText,
        firstContactDate,
        lastContactDate,
        raisedInWriting,
        raisedWithWhom,
        correspondenceStatus,
        reasonNotRaisedInWriting,
        advocateFileRef,
        dateFirstRaisedComplaint,
        advocateCeasedActing,
        lastContactDetailsAndOccurrence,
        receivedFeeNote,
        hadWrittenFeeAgreement,
        feeUnderstandingExplanation,
        paidAnyFee,
        amountFeePaidKes,
        issuedWithReceipts,
        suedForUnpaidFees,
        suedCommencementDate,
        alreadyBeforeCourtOrTribunal,
        alreadyBeforeCourtDetails,
        instructedNewAdvocate,
        newAdvocateSurname,
        newAdvocateMiddleName,
        newAdvocateOtherName,
        newAdvocateFirm,
        newAdvocatePostalAddress,
        newAdvocatePostcode,
        newAdvocateBuilding,
        newAdvocateStreet,
        newAdvocateTown,
        newAdvocateOfficePhone,
        newAdvocateMobilePhone,
        newAdvocateEmail,
        newAdvocateInstructedDate,
        canContactNewAdvocate,
        legalMatterType,
        legalMatterOtherText,
        claimedAmountKes,
        conductOccurrenceDate,
        workInstructedDescription,
        workStatusSoFar,
        suitFiled,
        suitNumber,
        suitCourt,
        suitParties,
        suitStage,
        courtDocsEnclosed,
        involvesDeceasedEstate,
        deceasedName,
        dateOfDeath,
        estateAdministratorsDetails,
        isEstateBeneficiary,
        otherBeneficiariesDetails,
        involvesRoadAccident,
        policeAbstractEnclosed,
        injuredOrKilledDetails,
        insuredDefendantDetails,
        insurerDetails,
        insurancePolicyNumber,
        insuranceClaimNumber,
        compensationAwardedKes,
        amountPaidToComplainantKes,
        complaintTitle,
        category,
        misconductOtherText,
        dissatisfactionDetails,
        remediesSought,
        documentsToBeReturned,
        otherRemedySpecification,
        evidenceList,
        attachedDocumentsList,
        docCategoryOtherText,
        dataProtectionConsent,
        swornDeclaration,
        signatureName,
        signatureDate,
        signatureDataUrl
      }
    });
    setDraftSavedAt(now);
  }, [
    draftId,
    currentStep,
    titlePrefix,
    titleOtherText,
    surname,
    firstName,
    otherNames,
    idNumber,
    postalAddress,
    physicalAddress,
    town,
    county,
    subCounty,
    division,
    location,
    subLocation,
    mobilePhone,
    officePhone,
    homePhone,
    email,
    onBehalfOfAnother,
    representedPerson,
    reasonOnBehalf,
    authorisedOnBehalf,
    respondentType,
    respondentTypeOtherText,
    advocateSurname,
    advocateFirstName,
    advocateOtherName,
    advocateLskNumber,
    lawFirmName,
    advocateFirmSize,
    advocatePostalAddress,
    advocatePostcode,
    advocateTown,
    advocateBuilding,
    advocateStreet,
    advocatePhysicalTown,
    advocateOfficePhone,
    advocateMobilePhone,
    advocateEmail,
    relationshipToAdvocate,
    relationshipOtherText,
    firstContactDate,
    lastContactDate,
    raisedInWriting,
    raisedWithWhom,
    correspondenceStatus,
    reasonNotRaisedInWriting,
    advocateFileRef,
    dateFirstRaisedComplaint,
    advocateCeasedActing,
    lastContactDetailsAndOccurrence,
    receivedFeeNote,
    hadWrittenFeeAgreement,
    feeUnderstandingExplanation,
    paidAnyFee,
    amountFeePaidKes,
    issuedWithReceipts,
    suedForUnpaidFees,
    suedCommencementDate,
    alreadyBeforeCourtOrTribunal,
    alreadyBeforeCourtDetails,
    instructedNewAdvocate,
    newAdvocateSurname,
    newAdvocateMiddleName,
    newAdvocateOtherName,
    newAdvocateFirm,
    newAdvocatePostalAddress,
    newAdvocatePostcode,
    newAdvocateBuilding,
    newAdvocateStreet,
    newAdvocateTown,
    newAdvocateOfficePhone,
    newAdvocateMobilePhone,
    newAdvocateEmail,
    newAdvocateInstructedDate,
    canContactNewAdvocate,
    legalMatterType,
    legalMatterOtherText,
    claimedAmountKes,
    conductOccurrenceDate,
    workInstructedDescription,
    workStatusSoFar,
    suitFiled,
    suitNumber,
    suitCourt,
    suitParties,
    suitStage,
    courtDocsEnclosed,
    involvesDeceasedEstate,
    deceasedName,
    dateOfDeath,
    estateAdministratorsDetails,
    isEstateBeneficiary,
    otherBeneficiariesDetails,
    involvesRoadAccident,
    policeAbstractEnclosed,
    injuredOrKilledDetails,
    insuredDefendantDetails,
    insurerDetails,
    insurancePolicyNumber,
    insuranceClaimNumber,
    compensationAwardedKes,
    amountPaidToComplainantKes,
    complaintTitle,
    category,
    misconductOtherText,
    dissatisfactionDetails,
    remediesSought,
    documentsToBeReturned,
    otherRemedySpecification,
    evidenceList,
    attachedDocumentsList,
    docCategoryOtherText,
    dataProtectionConsent,
    swornDeclaration,
    signatureName,
    signatureDate,
    signatureDataUrl
  ]);

  useEffect(() => {
    if (preselectedAdvocate) {
      const prefill = extractAdvocatePrefill(preselectedAdvocate);
      setRespondentType('Advocate');
      setAdvocateSurname(prefill.surname);
      setAdvocateFirstName(prefill.firstName);
      setAdvocateOtherName(prefill.otherName);
      setAdvocateLskNumber(prefill.lskNumber);
      setLawFirmName(prefill.lawFirm);
      setAdvocatePostalAddress(prefill.postalAddress);
      setAdvocatePostcode(prefill.postcode);
      setAdvocateTown(prefill.town);
      setAdvocateBuilding(prefill.building);
      setAdvocateStreet(prefill.street);
      setAdvocatePhysicalTown(prefill.physicalTown);
    }
  }, [preselectedAdvocate]);

  const scrollTop = () => {
    const vp = document.querySelector('.content-viewport');
    if (vp) vp.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const clearFieldError = (fieldId: string) => {
    if (fieldErrors[fieldId]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[fieldId];
        return next;
      });
    }
  };

  const handleSelectAdvocateRegistry = (lsk: string) => {
    const found = advocates.find((a) => a.lskNumber === lsk);
    if (found) {
      const prefill = extractAdvocatePrefill(found);
      setRespondentType('Advocate');
      setAdvocateSurname(prefill.surname);
      setAdvocateFirstName(prefill.firstName);
      setAdvocateOtherName(prefill.otherName);
      setAdvocateLskNumber(prefill.lskNumber);
      setLawFirmName(prefill.lawFirm);
      setAdvocatePostalAddress(prefill.postalAddress);
      setAdvocatePostcode(prefill.postcode);
      setAdvocateTown(prefill.town);
      setAdvocateBuilding(prefill.building);
      setAdvocateStreet(prefill.street);
      setAdvocatePhysicalTown(prefill.physicalTown);
    }
  };

  const toggleRemedy = (rem: string) => {
    clearFieldError('remedies-group');
    setRemediesSought((prev) =>
      prev.includes(rem) ? prev.filter((r) => r !== rem) : [...prev, rem]
    );
  };

  const openFilePickerSync = (acceptValue: string, docCat: DocumentExhibitCategory | null) => {
    inlineFileCategoryRef.current = docCat;
    if (docCat) setSelectedDocCategory(docCat);
    setActiveFileAccept(acceptValue);
    const input = fileInputRef.current;
    if (input) {
      input.accept = acceptValue;
      input.value = '';
      input.click();
    }
  };

  const triggerInlineUpload = (docCat: DocumentExhibitCategory) => {
    openFilePickerSync('.pdf,.png,application/pdf,image/png', docCat);
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const selectedFiles = Array.from(files);
    const resolvedSelectedCat: DocumentExhibitCategory =
      selectedDocCategory === 'Other'
        ? (docCategoryOtherText.trim() || 'Other')
        : selectedDocCategory;
    const activeCat = inlineFileCategoryRef.current || resolvedSelectedCat;
    inlineFileCategoryRef.current = null;
    if (fileInputRef.current) fileInputRef.current.value = '';
    setUploadError(null);

    const remainingSlots = MAX_ATTACHMENT_COUNT - evidenceList.length;
    if (remainingSlots <= 0) {
      setUploadError(
        `Maximum of ${MAX_ATTACHMENT_COUNT} attachments reached. Remove an existing file to upload another.`
      );
      return;
    }

    const currentTotalBytes = evidenceList.reduce((acc, item) => acc + (item.sizeBytes || 0), 0);
    let runningBytes = currentTotalBytes;
    const validFiles: File[] = [];
    const rejectedReasons: string[] = [];

    for (const file of selectedFiles) {
      const lowerName = (file.name || '').toLowerCase();
      const mime = (file.type || '').toLowerCase();
      const isPdf = lowerName.endsWith('.pdf') || mime === 'application/pdf';
      const isPng = lowerName.endsWith('.png') || mime === 'image/png';

      if (!isPdf && !isPng) {
        rejectedReasons.push(`"${file.name}" skipped (only PDF documents and PNG images are allowed).`);
        continue;
      }
      if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
        rejectedReasons.push(`"${file.name}" exceeds the ${MAX_ATTACHMENT_SIZE_MB} MB per-file limit.`);
        continue;
      }
      if (validFiles.length >= remainingSlots) {
        rejectedReasons.push(`"${file.name}" skipped (maximum of ${MAX_ATTACHMENT_COUNT} attachments per complaint).`);
        continue;
      }
      if (runningBytes + file.size > MAX_TOTAL_ATTACHMENTS_BYTES) {
        rejectedReasons.push(`"${file.name}" exceeds the ${MAX_TOTAL_ATTACHMENTS_MB} MB total attachment limit.`);
        continue;
      }
      runningBytes += file.size;
      validFiles.push(file);
    }

    if (rejectedReasons.length > 0) {
      setUploadError(rejectedReasons.join(' '));
    }
    if (validFiles.length === 0) return;

    setUploadingCategory(activeCat);
    setUploadingCount(validFiles.length);

    try {
      const added: EvidenceAttachment[] = [];
      for (const file of validFiles) {
        const localPreviewUrl = URL.createObjectURL(file);
        const isPng = file.name.toLowerCase().endsWith('.png') || file.type === 'image/png';
        const inferredType: 'pdf' | 'image' = isPng ? 'image' : 'pdf';
        try {
          const uploaded = await uploadEvidenceFileApi(file, activeCat);
          added.push({
            ...uploaded,
            type: uploaded.type || inferredType,
            url: uploaded.url && uploaded.url !== '#' ? uploaded.url : localPreviewUrl
          });
        } catch (err: any) {
          setUploadError((prev) =>
            prev ? `${prev} ${err?.message || `Failed to upload ${file.name}.`}` : err?.message || `Failed to upload ${file.name}.`
          );
        }
      }

      if (added.length > 0) {
        setEvidenceList((prev) => {
          const next = [...prev, ...added];
          if (activeCat === 'Correspondence Copy') setCorrespondenceStatus('Enclosed');
          if (activeCat === 'Demand Letter / Court Order') setCourtDocsEnclosed('Enclosed');
          if (activeCat === 'Police Abstract') setPoliceAbstractEnclosed('Enclosed');
          const addedLines = added.map((a) => `- ${a.name} (${a.documentCategory})`).join('\n');
          setAttachedDocumentsList((curr) => (curr.trim() ? `${curr.trim()}\n${addedLines}` : addedLines));
          return next;
        });
      }
    } finally {
      setUploadingCategory(null);
      setUploadingCount(0);
    }
  };

  const renderAnimatedEllipses = () => (
    <span className="acc-upload-dots" aria-hidden="true">
      <span>.</span>
      <span>.</span>
      <span>.</span>
    </span>
  );

  const renderInlineUploads = (docCat: DocumentExhibitCategory) => {
    const items = evidenceList.filter((ev) => ev.documentCategory === docCat);
    const isThisUploading = uploadingCategory === docCat;
    if (!isThisUploading && items.length === 0) return null;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
        {isThisUploading && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 12px',
              borderRadius: '8px',
              background: 'var(--acc-accent-soft)',
              border: '1px solid var(--acc-accent-border)',
              color: 'var(--acc-accent)',
              fontSize: '0.8rem',
              fontWeight: 700
            }}
          >
            <i className="fa-solid fa-cloud-arrow-up"></i>
            <span>
              Uploading {uploadingCount} file{uploadingCount > 1 ? 's' : ''}
              {renderAnimatedEllipses()}
            </span>
          </div>
        )}
        {items.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {items.map((ev) => (
              <div
                key={ev.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '6px 10px',
                  borderRadius: '8px',
                  background: 'var(--bg-surface-lowest)',
                  border: '1px solid var(--subtle-border)',
                  fontSize: '0.76rem',
                  maxWidth: '100%'
                }}
              >
                {ev.type === 'image' && ev.url && ev.url !== '#' ? (
                  <img
                    src={ev.url}
                    alt={ev.name}
                    onClick={() => setPreviewEvidence(ev)}
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '6px',
                      objectFit: 'cover',
                      border: '1px solid var(--acc-accent-border)',
                      cursor: 'pointer',
                      flexShrink: 0
                    }}
                  />
                ) : (
                  <div
                    onClick={() => setPreviewEvidence(ev)}
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '6px',
                      background: 'var(--acc-accent-soft)',
                      color: 'var(--acc-accent)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0
                    }}
                  >
                    <i className={`fa-solid ${ev.type === 'video' ? 'fa-film' : 'fa-file-pdf'}`}></i>
                  </div>
                )}
                <div style={{ minWidth: 0, maxWidth: '180px' }}>
                  <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {ev.name}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                    {formatFileSize(ev.sizeBytes)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewEvidence(ev)}
                  style={{
                    background: 'var(--acc-accent-soft)',
                    border: '1px solid var(--acc-accent-border)',
                    color: 'var(--acc-accent)',
                    borderRadius: '6px',
                    padding: '3px 8px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEvidenceList((prev) => prev.filter((x) => x.id !== ev.id));
                    if (previewEvidence?.id === ev.id) setPreviewEvidence(null);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--acc-red-text)',
                    cursor: 'pointer',
                    padding: '2px 4px'
                  }}
                  title="Remove file"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Comprehensive validation across all 6 steps (enforced on Submit; Next/Back remain non-blocking)
  const collectStepIssues = (step: number): FieldValidationIssue[] => {
    const issues: FieldValidationIssue[] = [];
    if (step === 1) {
      if (titlePrefix === 'Other' && !titleOtherText.trim()) {
        issues.push({ step: 1, fieldId: 'field-title-other', message: 'Please specify your title.' });
      }
      if (!surname.trim()) {
        issues.push({ step: 1, fieldId: 'field-surname', message: 'Surname is required.' });
      }
      if (!firstName.trim()) {
        issues.push({ step: 1, fieldId: 'field-first-name', message: 'First name is required.' });
      }
      if (!idNumber.trim()) {
        issues.push({
          step: 1,
          fieldId: 'field-id-number',
          message: 'Personal identification number (ID / Passport / Driving Licence) is required.'
        });
      }
      if (!mobilePhone.trim()) {
        issues.push({ step: 1, fieldId: 'field-mobile-phone', message: 'Mobile telephone number is required.' });
      }
      if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
        issues.push({ step: 1, fieldId: 'field-email', message: 'A valid email address is required.' });
      }
      if (!county.trim()) {
        issues.push({ step: 1, fieldId: 'field-county', message: 'County is required.' });
      }
      if (onBehalfOfAnother) {
        if (!representedPerson.trim()) {
          issues.push({
            step: 1,
            fieldId: 'field-represented-person',
            message: 'Complainant’s full name and postal address is required when filing on behalf of another person.'
          });
        }
        if (!reasonOnBehalf.trim()) {
          issues.push({
            step: 1,
            fieldId: 'field-reason-on-behalf',
            message: 'Reason for complaining on behalf of someone else is required.'
          });
        }
      }
    }
    if (step === 2) {
      if (respondentType === 'Other' && !respondentTypeOtherText.trim()) {
        issues.push({
          step: 2,
          fieldId: 'field-respondent-type-other',
          message: 'Please specify who the subject of your complaint is.'
        });
      }
      if (respondentType === 'Law Firm') {
        if (!lawFirmName.trim()) {
          issues.push({ step: 2, fieldId: 'field-law-firm', message: 'Please enter the Law Firm name.' });
        }
      } else {
        if (!advocateSurname.trim()) {
          issues.push({
            step: 2,
            fieldId: 'field-adv-surname',
            message: 'Advocate’s / Respondent’s Surname is required.'
          });
        }
        if (!advocateFirstName.trim()) {
          issues.push({
            step: 2,
            fieldId: 'field-adv-first-name',
            message: 'Advocate’s / Respondent’s First Name is required.'
          });
        }
      }
      if (!advocateMobilePhone.trim() && !advocateOfficePhone.trim()) {
        issues.push({
          step: 2,
          fieldId: 'field-adv-mobile-phone',
          message: 'Please enter the Advocate’s Mobile or Office telephone number.'
        });
      }
      if (!advocateEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(advocateEmail.trim())) {
        issues.push({
          step: 2,
          fieldId: 'field-adv-email',
          message: 'A valid Advocate’s / Law Firm Email Address is required (Q8g).'
        });
      }
      if (relationshipToAdvocate === 'Other' && !relationshipOtherText.trim()) {
        issues.push({
          step: 2,
          fieldId: 'field-relationship-other',
          message: 'Please specify your relationship to the advocate.'
        });
      }
    }
    if (step === 3) {
      if (raisedInWriting === 'Yes' && !raisedWithWhom.trim()) {
        issues.push({
          step: 3,
          fieldId: 'field-raised-with-whom',
          message: 'Please state who you raised the complaint with in writing.'
        });
      }
      if (raisedInWriting === 'No' && !reasonNotRaisedInWriting.trim()) {
        issues.push({
          step: 3,
          fieldId: 'field-reason-not-raised',
          message: 'Please briefly advise why you have not raised the matter in writing.'
        });
      }
      if (hadWrittenFeeAgreement === 'No' && !feeUnderstandingExplanation.trim()) {
        issues.push({
          step: 3,
          fieldId: 'field-fee-understanding',
          message: 'Please explain your understanding regarding payment of fees, expenses, and costs.'
        });
      }
      if (suedForUnpaidFees === 'Yes' && !suedCommencementDate) {
        issues.push({
          step: 3,
          fieldId: 'field-sued-date',
          message: 'Please indicate when the advocate commenced legal proceedings for unpaid fees.'
        });
      }
    }
    if (step === 4) {
      if (legalMatterType === 'Other' && !legalMatterOtherText.trim()) {
        issues.push({
          step: 4,
          fieldId: 'field-matter-other',
          message: 'Please specify the nature of the legal matter.'
        });
      }
      if (!workInstructedDescription.trim()) {
        issues.push({
          step: 4,
          fieldId: 'field-work-instructed',
          message: 'Please state what kind of legal work you instructed the advocate to do (Q15a).'
        });
      }
      if (!workStatusSoFar.trim()) {
        issues.push({
          step: 4,
          fieldId: 'field-work-status',
          message: 'Please state the status of the legal work done so far (Q15b).'
        });
      }
    }
    if (step === 5) {
      if (category === 'Other' && !misconductOtherText.trim()) {
        issues.push({
          step: 5,
          fieldId: 'field-misconduct-other',
          message: 'Please specify the misconduct type.'
        });
      }
      if (!dissatisfactionDetails.trim()) {
        issues.push({
          step: 5,
          fieldId: 'field-dissatisfaction',
          message: 'Please describe what you are dissatisfied with and what the advocate did wrong or failed to do (Q22).'
        });
      }
      if (remediesSought.length === 0 && !otherRemedySpecification.trim()) {
        issues.push({
          step: 5,
          fieldId: 'remedies-group',
          message: 'Please select at least one desired remedy or specify another remedy (Q23).'
        });
      }
      if (remediesSought.includes('Other') && !otherRemedySpecification.trim()) {
        issues.push({
          step: 5,
          fieldId: 'field-other-remedy',
          message: 'Please specify the other remedy you would like done (Q23).'
        });
      }
      if (
        remediesSought.includes('Have my documents/file returned to me') &&
        !documentsToBeReturned.trim()
      ) {
        issues.push({
          step: 5,
          fieldId: 'field-docs-returned',
          message: 'Please specify the documents you want returned (Q23).'
        });
      }
    }
    if (step === 6) {
      if (!dataProtectionConsent) {
        issues.push({
          step: 6,
          fieldId: 'field-dp-consent',
          message: 'Please acknowledge the Kenya Data Protection Act (2019) notice and consent.'
        });
      }
      if (!swornDeclaration) {
        issues.push({
          step: 6,
          fieldId: 'field-declaration',
          message: 'Please check the Declaration box confirming truth and disclosure to the advocate.'
        });
      }
      if (!signatureDataUrl) {
        issues.push({
          step: 6,
          fieldId: 'field-signature-pad',
          message: 'Please draw your signature in the signature box (ACC requires a duly signed Help Form).'
        });
      }
      if (!signatureName.trim()) {
        issues.push({
          step: 6,
          fieldId: 'field-signature-name',
          message: 'Please enter your full name alongside your signature.'
        });
      }
      if (!signatureDate) {
        issues.push({
          step: 6,
          fieldId: 'field-signature-date',
          message: 'Please enter the signature date.'
        });
      }
    }
    return issues;
  };

  const isStepComplete = (step: number) => collectStepIssues(step).length === 0;

  // Enforce sequential step completion: previous/current step must be filled before advancing
  const handleNext = () => {
    const stepIssues = collectStepIssues(currentStep);
    if (stepIssues.length > 0) {
      setValidationIssues(stepIssues);
      jumpToField(currentStep, stepIssues[0].fieldId);
      return;
    }
    setValidationIssues([]);
    const next = Math.min(FORM_STEPS.length, currentStep + 1);
    if (next === 6 && !signatureName.trim() && (firstName.trim() || surname.trim())) {
      setSignatureName(`${firstName} ${otherNames} ${surname}`.replace(/\s+/g, ' ').trim().toUpperCase());
    }
    setCurrentStep(next);
    scrollTop();
  };

  const handleBack = () => {
    setValidationIssues([]);
    setCurrentStep((prev) => Math.max(1, prev - 1));
    scrollTop();
  };

  const handleStepClick = (targetStep: number) => {
    if (targetStep > currentStep) {
      for (let s = 1; s < targetStep; s++) {
        const issues = collectStepIssues(s);
        if (issues.length > 0) {
          setValidationIssues(issues);
          jumpToField(s, issues[0].fieldId);
          return;
        }
      }
    }
    setValidationIssues([]);
    if (targetStep === 6 && !signatureName.trim() && (firstName.trim() || surname.trim())) {
      setSignatureName(`${firstName} ${otherNames} ${surname}`.replace(/\s+/g, ' ').trim().toUpperCase());
    }
    setCurrentStep(targetStep);
    scrollTop();
  };

  const jumpToField = (step: number, fieldId: string) => {
    setCurrentStep(step);
    setTimeout(() => {
      const el = document.getElementById(fieldId);
      if (el) {
        el.focus?.();
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        scrollTop();
      }
    }, 90);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const allIssues: FieldValidationIssue[] = [];
    for (let s = 1; s <= FORM_STEPS.length; s++) {
      allIssues.push(...collectStepIssues(s));
    }

    if (allIssues.length > 0) {
      setValidationIssues(allIssues);
      const errMap: Record<string, string> = {};
      for (const issue of allIssues) {
        if (!errMap[issue.fieldId]) errMap[issue.fieldId] = issue.message;
      }
      setFieldErrors(errMap);
      jumpToField(allIssues[0].step, allIssues[0].fieldId);
      return;
    }

    setValidationIssues([]);
    setFieldErrors({});
    setConfirmDialog({
      title: 'Confirm Complaint Submission',
      message:
        'Please confirm that all details and supporting documents you have provided are correct. After submission, no further edits will be allowed once the Advocates Complaints Commission begins acting on your complaint.',
      confirmLabel: 'Confirm & Submit',
      cancelLabel: 'Review Details',
      variant: 'primary',
      onConfirm: () => {
        void executeSubmit();
      }
    });
  };

  const executeSubmit = async () => {
    setIsSubmitting(true);
    submittedRef.current = true;
    onDraftSubmitted(draftId);

    const resolvedTitle = titlePrefix === 'Other' ? titleOtherText.trim() : titlePrefix;
    const complainantFullName = `${resolvedTitle} ${firstName} ${otherNames} ${surname}`
      .replace(/\s+/g, ' ')
      .trim();
    const advocateFullName =
      [advocateFirstName, advocateOtherName, advocateSurname].filter(Boolean).length > 0
        ? `${respondentType === 'Advocate' ? 'Adv. ' : ''}${[advocateFirstName, advocateOtherName, advocateSurname]
            .filter(Boolean)
            .join(' ')}`
        : lawFirmName.trim();

    const combinedSuitParticulars =
      suitFiled === 'Yes'
        ? [
            suitNumber.trim() ? `Suit No: ${suitNumber.trim()}` : '',
            suitCourt.trim() ? `Court: ${suitCourt.trim()}` : '',
            suitParties.trim() ? `Parties: ${suitParties.trim()}` : '',
            suitStage.trim() ? `Stage: ${suitStage.trim()}` : ''
          ]
            .filter(Boolean)
            .join(' | ')
        : undefined;

    const newAdvFullName = [newAdvocateSurname, newAdvocateMiddleName, newAdvocateOtherName]
      .filter(Boolean)
      .join(' ')
      .trim();

    const newAdvContactsSummary = [
      newAdvocateOfficePhone.trim() ? `Office: ${newAdvocateOfficePhone.trim()}` : '',
      newAdvocateMobilePhone.trim() ? `Mobile: ${newAdvocateMobilePhone.trim()}` : '',
      newAdvocateEmail.trim() ? `Email: ${newAdvocateEmail.trim()}` : ''
    ]
      .filter(Boolean)
      .join(' • ');

    const resolvedLegalMatter: LegalMatterType =
      legalMatterType === 'Other' && legalMatterOtherText.trim()
        ? legalMatterOtherText.trim()
        : legalMatterType;

    const numericClaim = Number(claimedAmountKes || 0);
    const triage = runJuriAITriage({
      narrative: `${dissatisfactionDetails} ${workInstructedDescription}`,
      claimedAmountKes: numericClaim,
      advocateName: advocateFullName,
      advocateLskNumber,
      legalMatterType: resolvedLegalMatter,
      evidenceCount: evidenceList.length,
      suedForUnpaidFees,
      alreadyBeforeCourtOrTribunal
    });

    const newCaseId = `ACC-2026-${Math.floor(4200 + Math.random() * 5000)}`;
    const nowIso = new Date().toISOString();
    const activeChannels = Object.entries(user.notification_settings.channels)
      .filter(([_, active]) => active)
      .map(([k]) => (k === 'in_app' ? 'In-App' : k.toUpperCase()));

    const helpFormDetails: AccHelpFormDetails = {
      titlePrefix: resolvedTitle,
      titleOtherText: titlePrefix === 'Other' ? titleOtherText.trim() : undefined,
      surname: surname.trim(),
      firstName: firstName.trim(),
      otherNames: otherNames.trim(),
      idOrPassportNumber: idNumber.trim(),
      postalAddress: postalAddress.trim(),
      physicalAddress: physicalAddress.trim(),
      town: town.trim() || county.trim(),
      county: county.trim(),
      subCounty: subCounty.trim(),
      division: division.trim(),
      location: location.trim(),
      subLocation: subLocation.trim(),
      mobilePhone: mobilePhone.trim(),
      officePhone: officePhone.trim(),
      homePhone: homePhone.trim(),
      email: email.trim(),
      onBehalfOfAnother,
      representedPersonNameAndPostal: onBehalfOfAnother ? representedPerson.trim() : undefined,
      reasonForComplainingOnBehalf: onBehalfOfAnother ? reasonOnBehalf.trim() : undefined,
      authorisedOnBehalf: onBehalfOfAnother ? authorisedOnBehalf : undefined,

      respondentType,
      respondentTypeOtherText: respondentType === 'Other' ? respondentTypeOtherText.trim() : undefined,
      advocateSurname: advocateSurname.trim(),
      advocateFirstName: advocateFirstName.trim(),
      advocateOtherName: advocateOtherName.trim(),
      advocateFirmSize,
      advocatePostalAddress: advocatePostalAddress.trim(),
      advocatePostcode: advocatePostcode.trim(),
      advocateTown: advocateTown.trim(),
      advocateBuilding: advocateBuilding.trim(),
      advocateStreet: advocateStreet.trim(),
      advocatePhysicalTown: advocatePhysicalTown.trim() || advocateTown.trim(),
      advocateOfficePhone: advocateOfficePhone.trim(),
      advocateMobilePhone: advocateMobilePhone.trim(),
      advocateEmail: advocateEmail.trim(),
      relationshipToAdvocate,
      relationshipOtherText: relationshipToAdvocate === 'Other' ? relationshipOtherText.trim() : undefined,
      firstContactDate: firstContactDate || undefined,
      lastContactDate: lastContactDate || undefined,
      raisedInWriting: raisedInWriting === 'Yes',
      raisedWithWhom: raisedInWriting === 'Yes' ? raisedWithWhom.trim() : undefined,
      correspondenceStatus: raisedInWriting === 'Yes' ? correspondenceStatus : undefined,
      reasonNotRaisedInWriting: raisedInWriting === 'No' ? reasonNotRaisedInWriting.trim() : undefined,
      advocateFileRefNumber: advocateFileRef.trim() || undefined,
      dateFirstRaisedComplaint: dateFirstRaisedComplaint || undefined,
      advocateCeasedActing: advocateCeasedActing === 'Yes',
      lastContactDetailsAndOccurrence: lastContactDetailsAndOccurrence.trim() || undefined,
      receivedFeeNote: receivedFeeNote === 'Yes',
      hadWrittenFeeAgreement: hadWrittenFeeAgreement === 'Yes',
      feeUnderstandingExplanation:
        hadWrittenFeeAgreement === 'No' ? feeUnderstandingExplanation.trim() || undefined : undefined,
      paidAnyFee: paidAnyFee === 'Yes',
      amountFeePaidKes: paidAnyFee === 'Yes' ? Number(amountFeePaidKes || 0) : undefined,
      issuedWithReceipts: paidAnyFee === 'Yes' ? issuedWithReceipts === 'Yes' : undefined,
      suedForUnpaidFees,
      suedCommencementDate: suedForUnpaidFees === 'Yes' ? suedCommencementDate || undefined : undefined,
      alreadyBeforeCourtOrTribunal,
      alreadyBeforeCourtDetails:
        alreadyBeforeCourtOrTribunal === 'Yes' ? alreadyBeforeCourtDetails.trim() || undefined : undefined,
      instructedNewAdvocate: instructedNewAdvocate === 'Yes',
      newAdvocateSurname: instructedNewAdvocate === 'Yes' ? newAdvocateSurname.trim() || undefined : undefined,
      newAdvocateMiddleName: instructedNewAdvocate === 'Yes' ? newAdvocateMiddleName.trim() || undefined : undefined,
      newAdvocateOtherName: instructedNewAdvocate === 'Yes' ? newAdvocateOtherName.trim() || undefined : undefined,
      newAdvocateFullName: instructedNewAdvocate === 'Yes' ? newAdvFullName || undefined : undefined,
      newAdvocateFirm: instructedNewAdvocate === 'Yes' ? newAdvocateFirm.trim() || undefined : undefined,
      newAdvocatePostalAddress:
        instructedNewAdvocate === 'Yes' ? newAdvocatePostalAddress.trim() || undefined : undefined,
      newAdvocatePostcode: instructedNewAdvocate === 'Yes' ? newAdvocatePostcode.trim() || undefined : undefined,
      newAdvocateBuilding: instructedNewAdvocate === 'Yes' ? newAdvocateBuilding.trim() || undefined : undefined,
      newAdvocateStreet: instructedNewAdvocate === 'Yes' ? newAdvocateStreet.trim() || undefined : undefined,
      newAdvocateTown: instructedNewAdvocate === 'Yes' ? newAdvocateTown.trim() || undefined : undefined,
      newAdvocateOfficePhone:
        instructedNewAdvocate === 'Yes' ? newAdvocateOfficePhone.trim() || undefined : undefined,
      newAdvocateMobilePhone:
        instructedNewAdvocate === 'Yes' ? newAdvocateMobilePhone.trim() || undefined : undefined,
      newAdvocateEmail: instructedNewAdvocate === 'Yes' ? newAdvocateEmail.trim() || undefined : undefined,
      newAdvocateContacts: instructedNewAdvocate === 'Yes' ? newAdvContactsSummary || undefined : undefined,
      newAdvocateInstructedDate:
        instructedNewAdvocate === 'Yes' ? newAdvocateInstructedDate || undefined : undefined,
      canContactNewAdvocate: instructedNewAdvocate === 'Yes' ? canContactNewAdvocate === 'Yes' : undefined,

      legalMatterOtherText: legalMatterType === 'Other' ? legalMatterOtherText.trim() : undefined,
      conductOccurrenceDate: conductOccurrenceDate || undefined,
      workInstructedDescription: workInstructedDescription.trim(),
      workStatusSoFar: workStatusSoFar.trim(),
      suitFiled: suitFiled === 'Yes',
      suitNumber: suitFiled === 'Yes' ? suitNumber.trim() || undefined : undefined,
      suitCourt: suitFiled === 'Yes' ? suitCourt.trim() || undefined : undefined,
      suitParties: suitFiled === 'Yes' ? suitParties.trim() || undefined : undefined,
      suitStage: suitFiled === 'Yes' ? suitStage.trim() || undefined : undefined,
      courtDocsEnclosed: suitFiled === 'Yes' ? courtDocsEnclosed : undefined,
      suitParticulars: combinedSuitParticulars,

      involvesDeceasedEstate,
      deceasedName: involvesDeceasedEstate ? deceasedName.trim() || undefined : undefined,
      dateOfDeath: involvesDeceasedEstate ? dateOfDeath || undefined : undefined,
      estateAdministratorsDetails: involvesDeceasedEstate
        ? estateAdministratorsDetails.trim() || undefined
        : undefined,
      isEstateBeneficiary: involvesDeceasedEstate ? isEstateBeneficiary === 'Yes' : undefined,
      otherBeneficiariesDetails: involvesDeceasedEstate
        ? otherBeneficiariesDetails.trim() || undefined
        : undefined,

      involvesRoadAccident,
      policeAbstractEnclosed: involvesRoadAccident ? policeAbstractEnclosed : undefined,
      injuredOrKilledDetails: involvesRoadAccident ? injuredOrKilledDetails.trim() || undefined : undefined,
      insuredDefendantDetails: involvesRoadAccident ? insuredDefendantDetails.trim() || undefined : undefined,
      insurerDetails: involvesRoadAccident ? insurerDetails.trim() || undefined : undefined,
      insurancePolicyNumber: involvesRoadAccident ? insurancePolicyNumber.trim() || undefined : undefined,
      insuranceClaimNumber: involvesRoadAccident ? insuranceClaimNumber.trim() || undefined : undefined,
      compensationAwardedKes:
        involvesRoadAccident && compensationAwardedKes ? Number(compensationAwardedKes) : undefined,
      amountPaidToComplainantKes:
        involvesRoadAccident && amountPaidToComplainantKes ? Number(amountPaidToComplainantKes) : undefined,

      misconductOtherText: category === 'Other' ? misconductOtherText.trim() : undefined,
      dissatisfactionDetails: dissatisfactionDetails.trim(),
      remediesSought: remediesSought.filter((r) => r !== 'Other'),
      documentsToBeReturned: remediesSought.includes('Have my documents/file returned to me')
        ? documentsToBeReturned.trim()
        : undefined,
      otherRemedySpecification:
        remediesSought.includes('Other') || otherRemedySpecification.trim()
          ? otherRemedySpecification.trim() || undefined
          : undefined,
      attachedDocumentsList: attachedDocumentsList.trim() || undefined,

      dataProtectionConsent,
      signatureName: signatureName.trim(),
      signatureDate,
      signatureDataUrl
    };

    const resolvedCategory: MisconductCategory =
      category === 'Other' && misconductOtherText.trim()
        ? misconductOtherText.trim()
        : category || triage.suggestedCategory;
    const newComplaint: ComplaintCase = {
      id: newCaseId,
      title:
        complaintTitle.trim() ||
        `${resolvedCategory} (${resolvedLegalMatter})`,
      complainantName: complainantFullName,
      complainantIdNumber: idNumber.trim(),
      complainantPhone: mobilePhone.trim(),
      complainantEmail: email.trim(),
      complainantCounty: county.trim(),
      advocateName: advocateFullName,
      advocateLskNumber: advocateLskNumber.trim() || 'LSK/PENDING',
      lawFirmName: lawFirmName.trim() || `${advocateSurname.trim() || 'Respondent'} Advocates`,
      legalMatterType: resolvedLegalMatter,
      category: resolvedCategory,
      claimedAmountKes: numericClaim,
      recoveredAmountKes: 0,
      incidentDate: conductOccurrenceDate || firstContactDate || signatureDate,
      submittedAt: nowIso,
      updatedAt: nowIso,
      stageIndex: 0,
      status: 'Intake & Initial Review',
      urgency: triage.urgency,
      assignedCounsel:
        triage.urgency === 'Critical'
          ? 'Lydia Ochako (ACC Deputy Chief State Counsel)'
          : 'ACC Intake & ADR Triage Desk',
      narrative: dissatisfactionDetails.trim(),
      adrEligible: triage.adrEligible,
      adrStatus: triage.adrEligible ? 'Recommended for Early ADR' : 'Formal Investigation Required',
      aiSummaryBrief: triage.executiveBrief,
      helpFormDetails,
      evidence:
        evidenceList.length > 0
          ? evidenceList
          : [
              {
                id: `ev-auto-${Date.now()}`,
                name: 'ACC_Help_Form_Signed.pdf',
                type: 'pdf',
                mimeType: 'application/pdf',
                sizeBytes: 210000,
                uploadedAt: nowIso,
                url: '#signed-form',
                documentCategory: 'Sworn Affidavit',
                ocrVerified: true,
                ocrExtractedSummary: `Signed ACC Help Form (${signatureName.trim()})`
              }
            ],
      timeline: [
        {
          id: `tl-${Date.now()}`,
          stageIndex: 0,
          title: 'Complaint Submitted via Official ACC Help Form',
          description: `Classified under "${resolvedCategory}" (${formatKes(numericClaim)}).`,
          timestamp: nowIso,
          actor: complainantFullName,
          channelNotified: activeChannels
        }
      ]
    };

    try {
      if (onClearPreselectedAdvocate) onClearPreselectedAdvocate();
      const saved = await onSubmitComplaint(newComplaint);
      setSubmittedReceipt((saved as ComplaintCase) || newComplaint);
      scrollTop();
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderFieldError = (fieldId: string) =>
    fieldErrors[fieldId] ? (
      <div
        role="alert"
        style={{
          color: 'var(--acc-red-text)',
          fontSize: '0.75rem',
          fontWeight: 600,
          marginTop: '4px'
        }}
      >
        {fieldErrors[fieldId]}
      </div>
    ) : null;

  const countAttachments = (cat: DocumentExhibitCategory) =>
    evidenceList.filter((e) => e.documentCategory === cat).length;

  const pickerDateProps = (onClear: () => void) => ({
    onClick: (e: React.MouseEvent<HTMLInputElement>) => {
      try {
        (e.currentTarget as any).showPicker?.();
      } catch {}
    },
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => {
      try {
        (e.currentTarget as any).showPicker?.();
      } catch {}
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Backspace' || e.key === 'Delete') {
        onClear();
        e.preventDefault();
      } else if (e.key !== 'Tab' && e.key !== 'Escape') {
        e.preventDefault();
      }
    },
    style: { cursor: 'pointer', caretColor: 'transparent' } as React.CSSProperties
  });

  const activeStepMeta = FORM_STEPS[currentStep - 1];

  // =========================================================================
  // POST-SUBMISSION ACKNOWLEDGEMENT RECEIPT (Printable / Saveable as PDF)
  // =========================================================================
  if (submittedReceipt) {
    const hf = submittedReceipt.helpFormDetails;
    return (
      <div className="tab-view active">
        <div className="acc-form-shell" style={{ maxWidth: '860px', margin: '0 auto' }}>
          <div
            className="glass-card"
            style={{
              padding: '28px',
              borderTop: '4px solid var(--acc-green-text)',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
              <div>
                <span className="pill-tag green" style={{ marginBottom: '8px', display: 'inline-flex' }}>
                  <i className="fa-solid fa-circle-check"></i> Complaint Filed & Digitally Signed
                </span>
                <h2 style={{ margin: '6px 0 4px', color: 'var(--acc-brand-heading)' }}>
                  Official Submission Acknowledgement
                </h2>
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                  Keep your File Reference / Tracking Number safe. The Advocates Complaints Commission will notify you of its decision in writing.
                </p>
              </div>
              <div
                style={{
                  padding: '12px 18px',
                  borderRadius: '10px',
                  background: 'var(--acc-accent-soft)',
                  border: '1px solid var(--acc-accent-border)',
                  textAlign: 'right'
                }}
              >
                <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 700, color: 'var(--text-muted)' }}>
                  ACC File Reference No.
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 900, fontFamily: 'JetBrains Mono', color: 'var(--acc-accent)' }}>
                  {submittedReceipt.id}
                </div>
                {submittedReceipt.trackingNumber && (
                  <div style={{ fontSize: '0.74rem', fontFamily: 'JetBrains Mono', fontWeight: 700, color: 'var(--text-muted)', marginTop: '4px' }}>
                    Tracking No.: <strong style={{ color: 'var(--text-main)' }}>{submittedReceipt.trackingNumber}</strong>
                  </div>
                )}
              </div>
            </div>

            {(hf?.suedForUnpaidFees === 'Yes' || hf?.alreadyBeforeCourtOrTribunal === 'Yes') && (
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: '8px',
                  background: 'var(--acc-red-soft)',
                  border: '1px solid var(--acc-red-border)',
                  color: 'var(--acc-red-text)',
                  fontSize: '0.82rem',
                  lineHeight: 1.5
                }}
              >
                <strong>Jurisdictional Review Flagged:</strong> Because you indicated that{' '}
                {hf?.suedForUnpaidFees === 'Yes'
                  ? 'the advocate has already commenced legal proceedings for unpaid fees'
                  : 'this matter is already before a court or the Advocates Disciplinary Tribunal'}
                , ACC State Counsel will review jurisdiction first during Preliminary Assessment and notify you in writing.
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', fontSize: '0.84rem' }}>
              <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Complainant</div>
                <strong>{submittedReceipt.complainantName}</strong>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  ID: {submittedReceipt.complainantIdNumber} • {submittedReceipt.complainantPhone}
                </div>
              </div>
              <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  Respondent (
                  {hf?.respondentType === 'Other' && hf?.respondentTypeOtherText
                    ? hf.respondentTypeOtherText
                    : hf?.respondentType || 'Advocate'}
                  )
                </div>
                <strong>{submittedReceipt.advocateName}</strong>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {submittedReceipt.lawFirmName} • {submittedReceipt.advocateLskNumber}
                </div>
              </div>
              <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Classification & Priority</div>
                <strong>{submittedReceipt.category}</strong>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {submittedReceipt.urgency} Priority • {submittedReceipt.evidence.length} exhibit(s)
                </div>
              </div>
            </div>

            {submittedReceipt.juriCitizenAssessment && (
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: '10px',
                  background: submittedReceipt.juriCitizenAssessment.accJurisdictionValid
                    ? 'var(--acc-accent-soft)'
                    : 'var(--acc-red-soft)',
                  border: submittedReceipt.juriCitizenAssessment.accJurisdictionValid
                    ? '1px solid var(--acc-accent-border)'
                    : '1px solid var(--acc-red-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  fontSize: '0.82rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ color: 'var(--acc-brand-heading)' }}>
                    <i className="fa-solid fa-scale-balanced" style={{ marginRight: '6px', color: 'var(--acc-accent)' }}></i>
                    Juri Intake Review &amp; Recommended Next Steps
                  </strong>
                  <span
                    className={`pill-tag ${submittedReceipt.juriCitizenAssessment.accJurisdictionValid ? 'green' : 'danger'}`}
                    style={{ fontSize: '0.7rem' }}
                  >
                    {submittedReceipt.juriCitizenAssessment.accJurisdictionValid
                      ? `ACC Eligible • ${submittedReceipt.juriCitizenAssessment.priorityTier} Priority`
                      : 'Jurisdiction Alert'}
                  </span>
                </div>
                <div style={{ lineHeight: 1.5, color: 'var(--text-main)' }}>
                  {submittedReceipt.juriCitizenAssessment.summary}
                </div>
                {submittedReceipt.juriCitizenAssessment.nextStepsForComplainant?.length > 0 && (
                  <ul style={{ margin: '0 0 0 18px', padding: 0, lineHeight: 1.5, color: 'var(--text-main)' }}>
                    {submittedReceipt.juriCitizenAssessment.nextStepsForComplainant.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {hf?.signatureDataUrl && (
              <div style={{ padding: '12px 14px', borderRadius: '8px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                  RECORDED ELECTRONIC SIGNATURE
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                  <img
                    src={hf.signatureDataUrl}
                    alt="Complainant Signature"
                    style={{ height: '56px', background: '#fff', borderRadius: '6px', border: '1px solid var(--subtle-border)', padding: '4px' }}
                  />
                  <div style={{ fontSize: '0.8rem' }}>
                    <div><strong>Signed by:</strong> {hf.signatureName}</div>
                    <div><strong>Date:</strong> {hf.signatureDate}</div>
                  </div>
                </div>
              </div>
            )}

            <div style={{ padding: '14px 16px', borderRadius: '8px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)', fontSize: '0.82rem', lineHeight: 1.55 }}>
              <strong style={{ color: 'var(--acc-brand-heading)' }}>What Happens Next (ACC Statutory Process — Free of Charge):</strong>
              <ol style={{ margin: '8px 0 0 18px', padding: 0 }}>
                <li><strong>Registry &amp; File Opening:</strong> Your complaint is allocated a File Reference Number and Tracking Number and assigned to a State Counsel.</li>
                <li><strong>Review &amp; Investigation Division:</strong> State Counsel reviews merits under the ACC mandate and writes to the advocate for an explanation. Established misconduct is forwarded to the IHADR Division or Prosecution Division.</li>
                <li><strong>IHADR Division (Alternative Dispute Resolution):</strong> Issues for determination are identified and parties invited on the Division Diary to execute a Settlement Agreement. Advocate default is referred to Prosecution.</li>
                <li><strong>Prosecution Division (Disciplinary Tribunal):</strong> An Affidavit of Charge is drafted and filed at the Advocates Disciplinary Tribunal for prima facie review, plea taking, hearing, judgment, and order compliance follow-up.</li>
              </ol>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="action-btn-secondary"
                onClick={() => window.print()}
              >
                <i className="fa-solid fa-print"></i>
                <span>Print / Save PDF Receipt</span>
              </button>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {onGoToCases && (
                  <button type="button" className="action-btn-primary" onClick={onGoToCases}>
                    <i className="fa-solid fa-folder-open"></i>
                    <span>Track My Complaints</span>
                  </button>
                )}
                {onCancel && (
                  <button type="button" className="acc-back-btn" onClick={onCancel}>
                    Return to Dashboard
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="tab-view active">
      <div className="acc-form-shell">
        {/* Top Bar */}
        <div className="acc-form-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <h2>
              {tr(
                user.notification_settings.language,
                'Complaint Application (ACC Help Form)',
                'Maombi ya Malalamiko (Fomu ya Msaada ya ACC)'
              )}
            </h2>
            {draftSavedAt && (
              <span className="pill-tag bronze" style={{ fontSize: '0.7rem' }}>
                <i className="fa-solid fa-cloud-arrow-up"></i>
                {tr(user.notification_settings.language, 'Draft Saved', 'Rasimu Imehifadhiwa')}
              </span>
            )}
          </div>
          {onCancel && (
            <button type="button" className="acc-cancel-btn" onClick={onCancel}>
              {tr(user.notification_settings.language, 'Save & Exit', 'Hifadhi na Ondoka')}
            </button>
          )}
        </div>

        {/* Statutory Scope, Free-of-Charge & Expectations Notice */}
        <div
          style={{
            marginBottom: '16px',
            padding: '14px 18px',
            borderRadius: '10px',
            background: 'var(--subtle-surface)',
            border: '1px solid var(--acc-accent-border)',
            borderLeft: '4px solid #94510d',
            fontSize: '0.82rem',
            lineHeight: 1.55
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
            <strong style={{ color: 'var(--acc-brand-heading)', fontSize: '0.86rem' }}>
              <i className="fa-solid fa-scale-balanced" style={{ color: 'var(--acc-accent)', marginRight: '8px' }}></i>
              {tr(
                user.notification_settings.language,
                'Before You File — Important Statutory Notice (Advocates Act, Cap 16, s.53(1) & s.60)',
                'Kabla ya Kuwasilisha — Ilani Muhimu ya Kisheria (Sheria ya Mawakili, Sura 16, Kifungu 53(1) na 60)'
              )}
            </strong>
            <button
              type="button"
              onClick={() => setShowScopeNotice((v) => !v)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--acc-accent)',
                fontWeight: 700,
                fontSize: '0.76rem',
                cursor: 'pointer'
              }}
            >
              {showScopeNotice
                ? tr(user.notification_settings.language, 'Hide Notice', 'Ficha Ilani')
                : tr(user.notification_settings.language, 'Show Notice', 'Onyesha Ilani')}
            </button>
          </div>
          {showScopeNotice && (
            <ul style={{ margin: '8px 0 0 18px', padding: 0, color: 'var(--text-main)' }}>
              <li>
                <strong>
                  {tr(user.notification_settings.language, 'Services Are Free of Charge:', 'Huduma ni za Bure:')}
                </strong>{' '}
                {tr(
                  user.notification_settings.language,
                  'Filing a complaint with the Advocates Complaints Commission (ACC) costs nothing. Do not pay anyone to submit this form.',
                  'Huduma zinazotolewa na Tume ya Kupokea Malalamiko dhidi ya Mawakili (ACC) ni za bure. Usimlipe mtu yeyote ili kuwasilisha fomu hii.'
                )}
              </li>
              <li>
                <strong>
                  {tr(user.notification_settings.language, 'Complaints NOT Handled by ACC:', 'Malalamiko Yasiyoshughulikiwa na Tume:')}
                </strong>{' '}
                {tr(
                  user.notification_settings.language,
                  'ACC investigates professional misconduct by Advocates, Law Firms, and their employees only. The Commission does not deal with complaints relating to a State Counsel, Court Staff, Judges, or Magistrates (contact the Judicial Service Commission), Police (IPOA), or ordinary civil/land/contract disputes (Courts).',
                  'Tume inashughulikia utovu wa maadili ya kitaaluma wa Mawakili, Kampuni za Mawakili na wafanyakazi wao pekee. Tume haishughulikii malalamiko dhidi ya Wakili wa Serikali (State Counsel), Wafanyakazi wa Mahakama, Majaji au Mahakimu (wasiliana na JSC), Polisi (IPOA), au migogoro ya kawaida ya kiraia/ardhi/mikataba (Mahakama).'
                )}
              </li>
              <li>
                <strong>
                  {tr(user.notification_settings.language, 'No Court Compensation Orders:', 'Tume Sio Mahakama ya Kutoa Fidia:')}
                </strong>{' '}
                {tr(
                  user.notification_settings.language,
                  'ACC conducts In-House Dispute Resolution (IHDR)/ADR and prosecutes misconduct before the Advocates Disciplinary Tribunal, but it is not a court and cannot order an advocate to pay damages or compensation.',
                  'Tume huendesha usuluhishi wa ndani (IHADR/ADR) na kuleta mashtaka mbele ya Mahakama ya Nidhamu ya Mawakili, lakini sio mahakama ya kawaida na haiwezi kumwamuru wakili kulipa fidia ya madhara.'
                )}
              </li>
              <li>
                <strong>
                  {tr(user.notification_settings.language, 'Copies Only & Written Decision:', 'Tuma Nakala Tu na Uamuzi kwa Barua:')}
                </strong>{' '}
                {tr(
                  user.notification_settings.language,
                  'Send copies only (and attach a signed Authorization Letter if lodging on behalf of another person). All documents received become the property of the Commission. The Commission will assess your complaint and notify you of its decision in writing.',
                  'Unapotoa hati kwa Tume, tuma nakala tu (na ambatanisha idhini ya maandishi iwapo unalalamika kwa niaba ya mtu mwingine). Hati zote zinazopokelewa zitabakia kuwa mali ya Tume. Tume ya Kupokea Malalamiko dhidi ya Mawakili itatathmini malalamiko yako na kukufahamisha uamuzi wetu kwa barua.'
                )}
              </li>
            </ul>
          )}
        </div>

        {/* Hidden shared file input for both inline section uploads and Step 6 uploads */}
        <style>{`
          @keyframes accUploadDotPulse {
            0%, 20% { opacity: 0.2; }
            50% { opacity: 1; }
            100% { opacity: 0.2; }
          }
          .acc-upload-dots {
            display: inline-flex;
            margin-left: 1px;
          }
          .acc-upload-dots span {
            animation: accUploadDotPulse 1.2s infinite;
            font-weight: 900;
          }
          .acc-upload-dots span:nth-child(2) {
            animation-delay: 0.2s;
          }
          .acc-upload-dots span:nth-child(3) {
            animation-delay: 0.4s;
          }
        `}</style>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={activeFileAccept}
          onChange={handleFilesSelected}
          style={{ position: 'fixed', width: 1, height: 1, opacity: 0, pointerEvents: 'none', top: -100, left: -100 }}
        />

        {/* Two-Pane Split Form Card */}
        <div className="acc-split-card">
          {/* Left Pane: FORM NAVIGATION */}
          <aside className="acc-split-nav" aria-label="Form Navigation">
            <div className="acc-split-nav-title">
              {tr(user.notification_settings.language, 'Form Navigation', 'Sehemu za Fomu')}
            </div>
            <div className="acc-step-list">
              {FORM_STEPS.map((st, idx) => {
                const isActive = st.num === currentStep;
                const isCompleted = isStepComplete(st.num);
                const stepHasErrors = validationIssues.some((i) => i.step === st.num);
                return (
                  <div key={st.num} className="acc-step-item-wrap">
                    <button
                      type="button"
                      onClick={() => handleStepClick(st.num)}
                      className={`acc-step-nav-btn ${isActive ? 'active' : isCompleted ? 'completed' : ''}`}
                    >
                      <span className="acc-step-dot-outer">
                        <span className="acc-step-dot-inner" />
                      </span>
                      <span>
                        {tr(user.notification_settings.language, st.title, st.swTitle)}
                        {stepHasErrors && (
                          <span style={{ color: 'var(--acc-red-text)', marginLeft: '6px', fontWeight: 800 }}>!</span>
                        )}
                      </span>
                    </button>
                    {idx < FORM_STEPS.length - 1 && (
                      <div className={`acc-step-connector ${isCompleted || isActive ? 'done' : ''}`} />
                    )}
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Right Pane: Current Step Fields */}
          <form id="dejury-complaint-form" className="acc-split-body" onSubmit={handleSubmit} noValidate>
            <div className="acc-split-body-header">
              <h3>{tr(user.notification_settings.language, activeStepMeta.title, activeStepMeta.swTitle)}</h3>
              <span className="acc-split-step-count">
                {tr(user.notification_settings.language, 'Step', 'Hatua')} <strong>{currentStep} / {FORM_STEPS.length}</strong>
              </span>
            </div>

            <div className="acc-split-fields" ref={formBodyRef}>
              {/* Validation Summary Banner (shown when Submit catches missing required fields) */}
              {validationIssues.length > 0 && (
                <div
                  role="alert"
                  style={{
                    padding: '12px 16px',
                    borderRadius: '8px',
                    background: 'var(--acc-red-soft)',
                    border: '1px solid var(--acc-red-border)',
                    color: 'var(--acc-red-text)',
                    fontSize: '0.82rem'
                  }}
                >
                  <div style={{ fontWeight: 800, marginBottom: '6px' }}>
                    <i className="fa-solid fa-circle-exclamation" style={{ marginRight: '6px' }}></i>
                    Please complete {validationIssues.length} required item(s) before submitting:
                  </div>
                  <ul style={{ margin: '0 0 0 18px', padding: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {validationIssues.slice(0, 8).map((iss, idx) => (
                      <li key={idx}>
                        <button
                          type="button"
                          onClick={() => jumpToField(iss.step, iss.fieldId)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            color: 'inherit',
                            textDecoration: 'underline',
                            cursor: 'pointer',
                            textAlign: 'left',
                            fontSize: '0.8rem'
                          }}
                        >
                          Step {iss.step} ({FORM_STEPS[iss.step - 1]?.title}): {iss.message}
                        </button>
                      </li>
                    ))}
                    {validationIssues.length > 8 && (
                      <li>...and {validationIssues.length - 8} more item(s).</li>
                    )}
                  </ul>
                </div>
              )}

              {preselectedAdvocate && (currentStep === 1 || currentStep === 2) && (
                <div
                  style={{
                    marginBottom: '16px',
                    padding: '12px 16px',
                    borderRadius: '10px',
                    background: 'var(--acc-green-soft)',
                    border: '1px solid var(--acc-green-border)',
                    color: 'var(--acc-green-text)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                    fontSize: '0.84rem'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 280px' }}>
                    <i className="fa-solid fa-user-check" style={{ fontSize: '1rem' }}></i>
                    <div>
                      <strong>Advocate details pre-filled:</strong> {preselectedAdvocate.name}
                      {preselectedAdvocate.lskNumber ? ` (${preselectedAdvocate.lskNumber})` : ''}
                      {preselectedAdvocate.lawFirm ? ` · ${preselectedAdvocate.lawFirm}` : ''}
                      {currentStep === 1 && (
                        <span style={{ display: 'block', fontSize: '0.78rem', opacity: 0.9, marginTop: '2px' }}>
                          Their name, admission number, firm, and address have already been filled in under Step 2 (Advocate Details).
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {currentStep === 1 && (
                      <button
                        type="button"
                        className="acc-back-btn"
                        style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                        onClick={() => {
                          setCurrentStep(2);
                          scrollTop();
                        }}
                      >
                        View Step 2
                      </button>
                    )}
                    {onClearPreselectedAdvocate && (
                      <button
                        type="button"
                        className="acc-back-btn"
                        style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                        onClick={() => onClearPreselectedAdvocate()}
                        title="Dismiss pre-filled notice"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* ================================================================= */}
              {/* STEP 1: PERSONAL DETAILS (PDF SECTION ONE: Q1–Q7)                 */}
              {/* ================================================================= */}
              {currentStep === 1 && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr 1fr 1fr', gap: '12px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-title">{t('Title *', 'Cheo *')}</label>
                      <select
                        id="field-title"
                        className="form-select"
                        required
                        value={titlePrefix}
                        onChange={(e) => {
                          setTitlePrefix(e.target.value);
                          clearFieldError('field-title-other');
                        }}
                      >
                        <option value="Mr">{t('Mr', 'Bw')}</option>
                        <option value="Mrs">{t('Mrs', 'Bi')}</option>
                        <option value="Miss">{t('Miss', 'Binti')}</option>
                        <option value="Ms">{t('Ms', 'Bi.')}</option>
                        <option value="Dr">{t('Dr', 'Dkt')}</option>
                        <option value="Other">{t('Other', 'Nyingine')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-surname">{t('Surname *', 'Jina la Ukoo *')}</label>
                      <input
                        id="field-surname"
                        type="text"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-surname'])}
                        value={surname}
                        onChange={(e) => {
                          setSurname(e.target.value);
                          clearFieldError('field-surname');
                        }}
                      />
                      {renderFieldError('field-surname')}
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-first-name">{t('First Name *', 'Jina la Kwanza *')}</label>
                      <input
                        id="field-first-name"
                        type="text"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-first-name'])}
                        value={firstName}
                        onChange={(e) => {
                          setFirstName(e.target.value);
                          clearFieldError('field-first-name');
                        }}
                      />
                      {renderFieldError('field-first-name')}
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-other-names">{t('Other Name(s)', 'Majina Mengine')}</label>
                      <input
                        id="field-other-names"
                        type="text"
                        className="form-input"
                        placeholder={t('Middle / other name', 'Jina la kati / jingine')}
                        value={otherNames}
                        onChange={(e) => setOtherNames(e.target.value)}
                      />
                    </div>
                  </div>

                  {titlePrefix === 'Other' && (
                    <div>
                      <label className="form-label" htmlFor="field-title-other">{t('Specify Other Title *', 'Taja Cheo Kingine *')}</label>
                      <input
                        id="field-title-other"
                        type="text"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-title-other'])}
                        placeholder={t('e.g. Prof., Rev., Hon.', 'mf. Prof., Mch., Mhe.')}
                        value={titleOtherText}
                        onChange={(e) => {
                          setTitleOtherText(e.target.value);
                          clearFieldError('field-title-other');
                        }}
                      />
                      {renderFieldError('field-title-other')}
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-id-number">
                        {t(
                          'Personal ID Number (National ID / Passport / Driving Licence) *',
                          'Nambari ya Kitambulisho, Pasipoti au Leseni ya Kuendesha Gari *'
                        )}
                      </label>
                      <input
                        id="field-id-number"
                        type="text"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-id-number'])}
                        placeholder={t(
                          'Enter National ID, Passport, or Driving Licence No.',
                          'Weka Nambari ya Kitambulisho, Pasipoti, au Leseni'
                        )}
                        value={idNumber}
                        onChange={(e) => {
                          setIdNumber(e.target.value);
                          clearFieldError('field-id-number');
                        }}
                      />
                      {renderFieldError('field-id-number')}
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-email">{t('Email Address *', 'Anwani ya Barua Pepe *')}</label>
                      <input
                        id="field-email"
                        type="email"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-email'])}
                        placeholder="name@example.com"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          clearFieldError('field-email');
                        }}
                      />
                      {renderFieldError('field-email')}
                    </div>
                  </div>

                  {/* Q4: Separate Telephone Numbers */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-mobile-phone">{t('Mobile Telephone *', 'Simu ya Mkono *')}</label>
                      <input
                        id="field-mobile-phone"
                        type="tel"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-mobile-phone'])}
                        placeholder="+254 7XX XXX XXX"
                        value={mobilePhone}
                        onChange={(e) => {
                          setMobilePhone(e.target.value);
                          clearFieldError('field-mobile-phone');
                        }}
                      />
                      {renderFieldError('field-mobile-phone')}
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-office-phone">{t('Office Telephone', 'Simu ya Ofisi')}</label>
                      <input
                        id="field-office-phone"
                        type="tel"
                        className="form-input"
                        placeholder={t('Optional', 'Si lazima')}
                        value={officePhone}
                        onChange={(e) => setOfficePhone(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-home-phone">{t('Home Telephone', 'Simu ya Nyumbani')}</label>
                      <input
                        id="field-home-phone"
                        type="tel"
                        className="form-input"
                        placeholder={t('Optional', 'Si lazima')}
                        value={homePhone}
                        onChange={(e) => setHomePhone(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Q2: Postal Address (separate from physical) */}
                  <div>
                    <label className="form-label" htmlFor="field-postal-address">{t('Your Postal Address (Q2)', 'Anwani Yako ya Posta (S2)')}</label>
                    <input
                      id="field-postal-address"
                      type="text"
                      className="form-input"
                      placeholder={t('e.g. P.O. Box 12345 - 00100, Nairobi', 'mf. S.L.P. 12345 - 00100, Nairobi')}
                      value={postalAddress}
                      onChange={(e) => setPostalAddress(e.target.value)}
                    />
                  </div>

                  {/* Q3: Physical Address Hierarchy */}
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      background: 'var(--subtle-surface)',
                      border: '1px solid var(--subtle-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px'
                    }}
                  >
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--acc-brand-heading)' }}>
                      {t('Physical Address Details (Q3)', 'Maelezo ya Makazi (S3)')}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                      <div>
                        <label className="form-label" htmlFor="field-physical-address">{t('Physical Address / Estate / Street', 'Makazi / Mtaa')}</label>
                        <input
                          id="field-physical-address"
                          type="text"
                          className="form-input"
                          value={physicalAddress}
                          onChange={(e) => setPhysicalAddress(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label" htmlFor="field-town">{t('Town', 'Mji')}</label>
                        <input
                          id="field-town"
                          type="text"
                          className="form-input"
                          value={town}
                          onChange={(e) => setTown(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label" htmlFor="field-county">{t('County *', 'Kaunti *')}</label>
                        <input
                          id="field-county"
                          type="text"
                          className="form-input"
                          required
                          aria-invalid={Boolean(fieldErrors['field-county'])}
                          placeholder={t('e.g. Nairobi', 'mf. Nairobi')}
                          value={county}
                          onChange={(e) => {
                            setCounty(e.target.value);
                            clearFieldError('field-county');
                          }}
                        />
                        {renderFieldError('field-county')}
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
                      <div>
                        <label className="form-label" htmlFor="field-subcounty">{t('Sub-County', 'Kaunti Ndogo')}</label>
                        <input
                          id="field-subcounty"
                          type="text"
                          className="form-input"
                          value={subCounty}
                          onChange={(e) => setSubCounty(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label" htmlFor="field-division">{t('Division', 'Divisheni')}</label>
                        <input
                          id="field-division"
                          type="text"
                          className="form-input"
                          value={division}
                          onChange={(e) => setDivision(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label" htmlFor="field-location">{t('Location', 'Lokesheni')}</label>
                        <input
                          id="field-location"
                          type="text"
                          className="form-input"
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label" htmlFor="field-sublocation">{t('Sub-Location', 'Lokesheni Ndogo')}</label>
                        <input
                          id="field-sublocation"
                          type="text"
                          className="form-input"
                          value={subLocation}
                          onChange={(e) => setSubLocation(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Q6 & Q7: Filing on behalf of another person */}
                  <div>
                    <label className="form-label" htmlFor="field-on-behalf">
                      {t(
                        'Q6. Are you making this complaint on behalf of another person such as a client or relative? *',
                        'S6. Je, unafanya malalamiko haya kwa niaba ya mtu mwingine kama vile mteja wa wakili au jamaa? *'
                      )}
                    </label>
                    <select
                      id="field-on-behalf"
                      className="form-select"
                      value={onBehalfOfAnother ? 'Yes' : 'No'}
                      onChange={(e) => setOnBehalfOfAnother(e.target.value === 'Yes')}
                    >
                      <option value="No">{t('No — Filing on my own behalf', 'La — Ninawasilisha kwa niaba yangu mwenyewe')}</option>
                      <option value="Yes">{t('Yes — Filing on behalf of a client or relative', 'Ndiyo — Ninawasilisha kwa niaba ya mteja au jamaa')}</option>
                    </select>
                  </div>

                  {onBehalfOfAnother && (
                    <div
                      style={{
                        padding: '14px',
                        borderRadius: '8px',
                        background: 'var(--subtle-surface)',
                        border: '1px solid var(--acc-accent-border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px'
                      }}
                    >
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                        <div>
                          <label className="form-label" htmlFor="field-represented-person">
                            {t('Q7(a). Complainant’s Full Name & Postal Address *', 'S7(a). Jina Kamili na Anwani ya Posta ya Mtu Unayemwakilisha *')}
                          </label>
                          <input
                            id="field-represented-person"
                            type="text"
                            className="form-input"
                            required
                            aria-invalid={Boolean(fieldErrors['field-represented-person'])}
                            value={representedPerson}
                            onChange={(e) => {
                              setRepresentedPerson(e.target.value);
                              clearFieldError('field-represented-person');
                            }}
                          />
                          {renderFieldError('field-represented-person')}
                        </div>
                        <div>
                          <label className="form-label" htmlFor="field-reason-on-behalf">
                            {t('Q7(b). Reason for Complaining on Behalf of Someone Else *', 'S7(b). Sababu ya Kulalamika kwa Niaba ya Mtu Mwingine *')}
                          </label>
                          <input
                            id="field-reason-on-behalf"
                            type="text"
                            className="form-input"
                            required
                            aria-invalid={Boolean(fieldErrors['field-reason-on-behalf'])}
                            value={reasonOnBehalf}
                            onChange={(e) => {
                              setReasonOnBehalf(e.target.value);
                              clearFieldError('field-reason-on-behalf');
                            }}
                          />
                          {renderFieldError('field-reason-on-behalf')}
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '12px', alignItems: 'end' }}>
                        <div>
                          <label className="form-label" htmlFor="field-authorised-on-behalf">
                            {t('Q7(c). Are you authorised to make this complaint on behalf of this person? *', 'S7(c). Je, una ruhusa ya kufanya malalamiko kwa niaba ya mtu huyu? *')}
                          </label>
                          <select
                            id="field-authorised-on-behalf"
                            className="form-select"
                            value={authorisedOnBehalf}
                            onChange={(e) => setAuthorisedOnBehalf(e.target.value as 'Yes' | 'No')}
                          >
                            <option value="Yes">{t('Yes — I have written authorization (attach copy)', 'Ndiyo — Nina idhini ya maandishi (ambatanisha nakala)')}</option>
                            <option value="No">{t('No — I do not yet have written authorization', 'La — Bado sina idhini ya maandishi')}</option>
                          </select>
                        </div>
                        {authorisedOnBehalf === 'Yes' && (
                          <button
                            type="button"
                            className="acc-back-btn"
                            disabled={uploadingCategory === 'Written Authorization'}
                            onClick={() => triggerInlineUpload('Written Authorization')}
                            style={{ height: '41px' }}
                          >
                            <i className="fa-solid fa-paperclip" style={{ marginRight: '6px' }}></i>
                            {uploadingCategory === 'Written Authorization' ? (
                              <>{t('Uploading', 'Inapakia')}{renderAnimatedEllipses()}</>
                            ) : (
                              <>{t('Attach Authorization', 'Ambatanisha Idhini')} ({countAttachments('Written Authorization')})</>
                            )}
                          </button>
                        )}
                      </div>
                      {authorisedOnBehalf === 'Yes' && renderInlineUploads('Written Authorization')}

                      {authorisedOnBehalf === 'No' && (
                        <div
                          style={{
                            padding: '10px 12px',
                            borderRadius: '6px',
                            background: 'var(--acc-red-soft)',
                            border: '1px solid var(--acc-red-border)',
                            color: 'var(--acc-red-text)',
                            fontSize: '0.8rem'
                          }}
                        >
                          <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '6px' }}></i>
                          <strong>{t('Written Authorization Required:', 'Idhini ya Maandishi Inahitajika:')}</strong>{' '}
                          {t(
                            'Please seek written authorization from the person you are representing. Without written authorization, the Commission may not be able to process the complaint.',
                            'Tafadhali tafuta idhini ya maandishi kutoka kwa mtu unayemwakilisha. Bila idhini ya maandishi, Tume inaweza isishughulikie malalamiko haya.'
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* ================================================================= */}
              {/* STEP 2: ADVOCATE / FIRM DETAILS (PDF SECTION TWO A: Q8–Q10)       */}
              {/* ================================================================= */}
              {currentStep === 2 && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-respondent-type">
                        {t('Who Is the Subject of Your Complaint? (s.53(1)) *', 'Unamlalamikia Nani? (Kifungu 53(1)) *')}
                      </label>
                      <select
                        id="field-respondent-type"
                        className="form-select"
                        value={respondentType}
                        onChange={(e) => {
                          setRespondentType(e.target.value as any);
                          clearFieldError('field-respondent-type-other');
                        }}
                      >
                        <option value="Advocate">{t('An Individual Advocate', 'Wakili Binafsi')}</option>
                        <option value="Law Firm">{t('A Law Firm', 'Kampuni ya Mawakili')}</option>
                        <option value="Employee of Law Firm">{t('An Employee of a Law Firm', 'Mfanyakazi wa Kampuni ya Mawakili')}</option>
                        <option value="Other">{t('Other', 'Mwingine')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-adv-lsk">
                        {t('LSK Admission / Practising No. (Optional)', 'Nambari ya LSK ya Wakili (Si lazima)')}
                      </label>
                      <input
                        id="field-adv-lsk"
                        type="text"
                        className="form-input"
                        placeholder="e.g. LSK/2017/11205"
                        value={advocateLskNumber}
                        onChange={(e) => setAdvocateLskNumber(e.target.value)}
                      />
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        {t('Unsure of the advocate’s status? Check the', 'Huna uhakika na hali ya wakili? Angalia')}{' '}
                        <button
                          type="button"
                          onClick={() => onOpenAdvocateVerify?.()}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            color: 'var(--acc-accent)',
                            fontWeight: 700,
                            cursor: 'pointer',
                            textDecoration: 'underline',
                            fontSize: 'inherit'
                          }}
                        >
                          {t('LSK Practising Certificate & Verification Search ↗', 'Uthibitisho wa Cheti cha LSK ↗')}
                        </button>
                      </div>
                    </div>
                  </div>

                  {respondentType === 'Other' && (
                    <div>
                      <label className="form-label" htmlFor="field-respondent-type-other">
                        {t('Please Specify Subject of Complaint *', 'Tafadhali Taja Mtu Unayemlalamikia *')}
                      </label>
                      <input
                        id="field-respondent-type-other"
                        type="text"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-respondent-type-other'])}
                        placeholder={t('e.g. Pupil, Legal Clerk, Paralegal, Managing Partner', 'mf. Karani wa Sheria, Mwanafunzi wa Sheria')}
                        value={respondentTypeOtherText}
                        onChange={(e) => {
                          setRespondentTypeOtherText(e.target.value);
                          clearFieldError('field-respondent-type-other');
                        }}
                      />
                      {renderFieldError('field-respondent-type-other')}
                    </div>
                  )}

                  {advocates.length > 0 && (
                    <div>
                      <label className="form-label">{t('Quick-Fill from ACC Local Registry (Optional)', 'Jaza Haraka kutoka Sajili ya ACC (Si lazima)')}</label>
                      <select
                        className="form-select"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) handleSelectAdvocateRegistry(e.target.value);
                        }}
                      >
                        <option value="">{t('Choose an advocate or type manually below...', 'Chagua wakili au andika hapa chini...')}</option>
                        {advocates.map((a) => (
                          <option key={a.id} value={a.lskNumber}>
                            {a.name} ({a.lskNumber}) — {a.lawFirm}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Q8: Advocate Name including Other Name */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-adv-surname">
                        {respondentType === 'Employee of Law Firm'
                          ? t('Employee’s Surname *', 'Jina la Ukoo la Mfanyakazi *')
                          : respondentType === 'Other'
                            ? t('Respondent’s Surname *', 'Jina la Ukoo la Mlalamikiwa *')
                            : t('Advocate’s Surname *', 'Jina la Ukoo la Wakili *')}
                      </label>
                      <input
                        id="field-adv-surname"
                        type="text"
                        className="form-input"
                        aria-invalid={Boolean(fieldErrors['field-adv-surname'])}
                        value={advocateSurname}
                        onChange={(e) => {
                          setAdvocateSurname(e.target.value);
                          clearFieldError('field-adv-surname');
                        }}
                      />
                      {renderFieldError('field-adv-surname')}
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-adv-first">
                        {respondentType === 'Employee of Law Firm'
                          ? t('Employee’s First Name', 'Jina la Kwanza la Mfanyakazi')
                          : respondentType === 'Other'
                            ? t('Respondent’s First Name', 'Jina la Kwanza la Mlalamikiwa')
                            : t('Advocate’s First Name', 'Jina la Kwanza la Wakili')}
                      </label>
                      <input
                        id="field-adv-first"
                        type="text"
                        className="form-input"
                        value={advocateFirstName}
                        onChange={(e) => setAdvocateFirstName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-adv-other">{t('Other Name', 'Jina Jingine')}</label>
                      <input
                        id="field-adv-other"
                        type="text"
                        className="form-input"
                        value={advocateOtherName}
                        onChange={(e) => setAdvocateOtherName(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Q8(a) & Q8(b): Firm Name & Number of Advocates */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-law-firm">
                        {t(
                          `Q8(a). Name of the Advocate’s Law Firm ${respondentType === 'Law Firm' ? '*' : '(If Applicable)'}`,
                          `S8(a). Jina la Kampuni ya Wakili ${respondentType === 'Law Firm' ? '*' : '(Kama inatumika)'}`
                        )}
                      </label>
                      <input
                        id="field-law-firm"
                        type="text"
                        className="form-input"
                        aria-invalid={Boolean(fieldErrors['field-law-firm'])}
                        value={lawFirmName}
                        onChange={(e) => {
                          setLawFirmName(e.target.value);
                          clearFieldError('field-law-firm');
                        }}
                      />
                      {renderFieldError('field-law-firm')}
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-firm-size">
                        {t('Q8(b). Number of Advocates in the Law Firm', 'S8(b). Idadi ya Mawakili katika Kampuni')}
                      </label>
                      <select
                        id="field-firm-size"
                        className="form-select"
                        value={advocateFirmSize}
                        onChange={(e) => setAdvocateFirmSize(e.target.value as any)}
                      >
                        <option value="Sole Practitioner">{t('Sole Practitioner', 'Wakili Mmoja')}</option>
                        <option value="2-10">{t('2 – 10 Advocates', 'Mawakili 2 – 10')}</option>
                        <option value="Above 11">{t('Above 11 Advocates', 'Zaidi ya Mawakili 11')}</option>
                        <option value="Unknown">{t('Unknown', 'Haijulikani')}</option>
                      </select>
                    </div>
                  </div>

                  {/* Q8(c)–(e): Postal & Physical Address Breakdown */}
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '12px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-adv-postal">{t('Q8(c). Advocate’s Postal Address', 'S8(c). Anwani ya Posta ya Wakili')}</label>
                      <input
                        id="field-adv-postal"
                        type="text"
                        className="form-input"
                        placeholder={t('P.O. Box...', 'S.L.P...')}
                        value={advocatePostalAddress}
                        onChange={(e) => setAdvocatePostalAddress(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-adv-postcode">{t('Postcode', 'Msimbo wa Posta')}</label>
                      <input
                        id="field-adv-postcode"
                        type="text"
                        className="form-input"
                        placeholder="e.g. 00100"
                        value={advocatePostcode}
                        onChange={(e) => setAdvocatePostcode(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-adv-town">{t('Q8(d). Town', 'S8(d). Mji')}</label>
                      <input
                        id="field-adv-town"
                        type="text"
                        className="form-input"
                        value={advocateTown}
                        onChange={(e) => setAdvocateTown(e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-adv-building">{t('Q8(e). Physical Address — Building', 'S8(e). Eneo la Ofisi — Jengo')}</label>
                      <input
                        id="field-adv-building"
                        type="text"
                        className="form-input"
                        value={advocateBuilding}
                        onChange={(e) => setAdvocateBuilding(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-adv-street">{t('Street', 'Barabara / Mtaa')}</label>
                      <input
                        id="field-adv-street"
                        type="text"
                        className="form-input"
                        value={advocateStreet}
                        onChange={(e) => setAdvocateStreet(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-adv-phys-town">{t('Town', 'Mji')}</label>
                      <input
                        id="field-adv-phys-town"
                        type="text"
                        className="form-input"
                        value={advocatePhysicalTown}
                        onChange={(e) => setAdvocatePhysicalTown(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Q8(f)–(g): Separate Office, Mobile & Email */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-adv-office-phone">{t('Q8(f). Office Telephone', 'S8(f). Simu ya Ofisi')}</label>
                      <input
                        id="field-adv-office-phone"
                        type="tel"
                        className="form-input"
                        value={advocateOfficePhone}
                        onChange={(e) => setAdvocateOfficePhone(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-adv-mobile-phone">{t('Mobile Telephone *', 'Simu ya Mkono *')}</label>
                      <input
                        id="field-adv-mobile-phone"
                        type="tel"
                        className="form-input"
                        placeholder="e.g., +254712345678"
                        value={advocateMobilePhone}
                        onChange={(e) => {
                          setAdvocateMobilePhone(e.target.value);
                          clearFieldError('field-adv-mobile-phone');
                        }}
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-adv-email">{t('Q8(g). Advocate’s Email Address *', 'S8(g). Anwani ya Barua Pepe ya Wakili *')}</label>
                      <input
                        id="field-adv-email"
                        type="email"
                        required
                        className="form-input"
                        placeholder="e.g., advocate@lawfirm.co.ke"
                        value={advocateEmail}
                        onChange={(e) => {
                          setAdvocateEmail(e.target.value);
                          clearFieldError('field-adv-email');
                        }}
                      />
                    </div>
                  </div>

                  {/* Q9: Relationship */}
                  <div>
                    <label className="form-label" htmlFor="field-relationship">
                      {t('Q9. Describe Your Relationship to the Advocate *', 'S9. Eleza Uhusiano Wako na Wakili Unayemlalamikia *')}
                    </label>
                    <select
                      id="field-relationship"
                      className="form-select"
                      value={relationshipToAdvocate}
                      onChange={(e) => {
                        setRelationshipToAdvocate(e.target.value as any);
                        clearFieldError('field-relationship-other');
                      }}
                    >
                      <option value="I am a client">{t('I am a client', 'Mimi ni mteja wake')}</option>
                      <option value="I am a former client">{t('I am a former client', 'Nilikuwa mteja wake zamani')}</option>
                      <option value="I am an opposing party">{t('I am an opposing party', 'Mimi ni upande pinzani')}</option>
                      <option value="I am an opposing advocate">{t('I am an opposing advocate', 'Mimi ni wakili wa upande pinzani')}</option>
                      <option value="Other">{t('Other', 'Nyingine')}</option>
                    </select>
                  </div>

                  {relationshipToAdvocate === 'Other' && (
                    <div>
                      <label className="form-label" htmlFor="field-relationship-other">
                        {t('Please Specify Your Relationship *', 'Tafadhali Eleza Uhusiano Wako *')}
                      </label>
                      <input
                        id="field-relationship-other"
                        type="text"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-relationship-other'])}
                        placeholder={t('e.g. Beneficiary of estate, witness, guarantor', 'mf. Mrithi wa mali, shahidi, mdhamini')}
                        value={relationshipOtherText}
                        onChange={(e) => {
                          setRelationshipOtherText(e.target.value);
                          clearFieldError('field-relationship-other');
                        }}
                      />
                      {renderFieldError('field-relationship-other')}
                    </div>
                  )}

                  {/* Q10: Client Dates of Contact */}
                  {(relationshipToAdvocate === 'I am a client' || relationshipToAdvocate === 'I am a former client') && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                      <div>
                        <label className="form-label" htmlFor="field-first-contact">{t('Q10. Date of First Contact with Advocate', 'S10. Tarehe ya Kwanza Kuwasiliana na Wakili')}</label>
                        <input
                          id="field-first-contact"
                          type="date"
                          className="form-input"
                          value={firstContactDate}
                          max={new Date().toISOString().slice(0, 10)}
                          onChange={(e) => setFirstContactDate(e.target.value)}
                          {...pickerDateProps(() => setFirstContactDate(''))}
                        />
                      </div>
                      <div>
                        <label className="form-label" htmlFor="field-last-contact">{t('Date of Last Contact with Advocate', 'Tarehe ya Mwisho Kuwasiliana na Wakili')}</label>
                        <input
                          id="field-last-contact"
                          type="date"
                          className="form-input"
                          value={lastContactDate}
                          min={firstContactDate || undefined}
                          max={new Date().toISOString().slice(0, 10)}
                          onChange={(e) => setLastContactDate(e.target.value)}
                          {...pickerDateProps(() => setLastContactDate(''))}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ================================================================= */}
              {/* STEP 3: PRIOR STEPS, FEES & NEW ADVOCATE (Q11a–Q11i, Q12–Q14)     */}
              {/* ================================================================= */}
              {currentStep === 3 && (
                <>
                  {/* Q11(a) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-raised-writing">
                        {t(
                          'Q11(a). Have you raised your complaint in writing with the advocate or a senior partner? *',
                          'S11(a). Je, umemweleza wakili wako malalamiko yako kwa maandishi au mawakili wengine katika kampuni yake? *'
                        )}
                      </label>
                      <select
                        id="field-raised-writing"
                        className="form-select"
                        value={raisedInWriting}
                        onChange={(e) => setRaisedInWriting(e.target.value as 'Yes' | 'No')}
                      >
                        <option value="Yes">{t('Yes', 'Ndiyo')}</option>
                        <option value="No">{t('No', 'La')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-adv-file-ref">
                        {t('Q11(a)(iv). Advocate’s File Reference Number (If Known)', 'S11(a)(iv). Namba ya Kumbukumbu ya Faili ya Wakili (Kama Unajua)')}
                      </label>
                      <input
                        id="field-adv-file-ref"
                        type="text"
                        className="form-input"
                        value={advocateFileRef}
                        onChange={(e) => setAdvocateFileRef(e.target.value)}
                      />
                    </div>
                  </div>

                  {raisedInWriting === 'Yes' ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '12px', alignItems: 'end' }}>
                      <div>
                        <label className="form-label" htmlFor="field-raised-with-whom">
                          {t('Q11(a)(i). If so, who did you raise it with? *', 'S11(a)(i). Kama umemwambia mtu, andika jina lake *')}
                        </label>
                        <input
                          id="field-raised-with-whom"
                          type="text"
                          className="form-input"
                          required
                          aria-invalid={Boolean(fieldErrors['field-raised-with-whom'])}
                          value={raisedWithWhom}
                          onChange={(e) => {
                            setRaisedWithWhom(e.target.value);
                            clearFieldError('field-raised-with-whom');
                          }}
                        />
                        {renderFieldError('field-raised-with-whom')}
                      </div>
                      <div>
                        <label className="form-label" htmlFor="field-correspondence-status">
                          {t('Q11(a)(ii). Relevant Correspondence Copies', 'S11(a)(ii). Nakala za Nyaraka za Mawasiliano')}
                        </label>
                        <select
                          id="field-correspondence-status"
                          className="form-select"
                          value={correspondenceStatus}
                          onChange={(e) => setCorrespondenceStatus(e.target.value as 'Enclosed' | 'Not Enclosed')}
                        >
                          <option value="Enclosed">{t('Enclosed', 'Zimeambatishwa')}</option>
                          <option value="Not Enclosed">{t('Not Enclosed', 'Hazijaambatishwa')}</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        className="acc-back-btn"
                        disabled={uploadingCategory === 'Correspondence Copy'}
                        onClick={() => triggerInlineUpload('Correspondence Copy')}
                        style={{ height: '41px' }}
                      >
                        <i className="fa-solid fa-paperclip" style={{ marginRight: '6px' }}></i>
                        {uploadingCategory === 'Correspondence Copy' ? (
                          <>{t('Uploading', 'Inapakia')}{renderAnimatedEllipses()}</>
                        ) : (
                          <>{t('Attach', 'Ambatanisha')} ({countAttachments('Correspondence Copy')})</>
                        )}
                      </button>
                      <div style={{ gridColumn: '1 / -1' }}>
                        {renderInlineUploads('Correspondence Copy')}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="form-label" htmlFor="field-reason-not-raised">
                        {t(
                          'Q11(a)(iii). If no, please briefly advise why you have not raised the matter in writing *',
                          'S11(a)(iii). Kama hujalalamika kwa maandishi, eleza sababu zako kwa ufupi *'
                        )}
                      </label>
                      <textarea
                        id="field-reason-not-raised"
                        className="form-textarea"
                        rows={2}
                        required
                        aria-invalid={Boolean(fieldErrors['field-reason-not-raised'])}
                        value={reasonNotRaisedInWriting}
                        onChange={(e) => {
                          setReasonNotRaisedInWriting(e.target.value);
                          clearFieldError('field-reason-not-raised');
                        }}
                      />
                      {renderFieldError('field-reason-not-raised')}
                    </div>
                  )}

                  {/* Q11(b) & Q11(c) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-date-first-raised">
                        {t('Q11(b). When did you first raise your complaint with your advocate(s)?', 'S11(b). Ni lini ulipomlalamikia wakili wako kwa mara ya kwanza?')}
                      </label>
                      <input
                        id="field-date-first-raised"
                        type="date"
                        className="form-input"
                        max={new Date().toISOString().slice(0, 10)}
                        value={dateFirstRaisedComplaint}
                        onChange={(e) => setDateFirstRaisedComplaint(e.target.value)}
                        {...pickerDateProps(() => setDateFirstRaisedComplaint(''))}
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-ceased-acting">
                        {t('Q11(c). Have the advocates told you they will no longer act for you?', 'S11(c). Je, wakili amekwambia kuwa hatakuwakilisha tena?')}
                      </label>
                      <select
                        id="field-ceased-acting"
                        className="form-select"
                        value={advocateCeasedActing}
                        onChange={(e) => setAdvocateCeasedActing(e.target.value as 'Yes' | 'No')}
                      >
                        <option value="No">{t('No', 'La')}</option>
                        <option value="Yes">{t('Yes', 'Ndiyo')}</option>
                      </select>
                    </div>
                  </div>

                  {/* Q11(d) */}
                  <div>
                    <label className="form-label" htmlFor="field-last-contact-occurrence">
                      {t(
                        'Q11(d). When was the last time you were in contact with the advocate and what occurred at that time?',
                        'S11(d). Ni lini mara ya mwisho uliwasiliana na wakili na nini kilitokea wakati huo?'
                      )}
                    </label>
                    <textarea
                      id="field-last-contact-occurrence"
                      className="form-textarea"
                      rows={2}
                      placeholder={t('State the date and summarize what was discussed or occurred...', 'Taja tarehe na muhtasari wa yaliyojadiliwa au kutokea...')}
                      value={lastContactDetailsAndOccurrence}
                      onChange={(e) => setLastContactDetailsAndOccurrence(e.target.value)}
                    />
                  </div>

                  {/* Q11(e) & Q11(f) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-fee-note">
                        {t('Q11(e). If finalised, have you received a fee note / invoice / bill of costs?', 'S11(e). Kama imekamilishwa, umepokea taarifa ya ada (fee note)?')}
                      </label>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <select
                          id="field-fee-note"
                          className="form-select"
                          value={receivedFeeNote}
                          onChange={(e) => setReceivedFeeNote(e.target.value as 'Yes' | 'No')}
                        >
                          <option value="No">{t('No', 'La')}</option>
                          <option value="Yes">{t('Yes (Attach copy if available)', 'Ndiyo (Ambatanisha nakala)')}</option>
                        </select>
                        {receivedFeeNote === 'Yes' && (
                          <button
                            type="button"
                            className="acc-back-btn"
                            disabled={uploadingCategory === 'Supporting Exhibit'}
                            onClick={() => triggerInlineUpload('Supporting Exhibit')}
                            style={{ whiteSpace: 'nowrap' }}
                            title="Attach Fee Note"
                          >
                            <i className="fa-solid fa-paperclip" style={{ marginRight: '4px' }}></i>
                            {uploadingCategory === 'Supporting Exhibit' ? (
                              <>{t('Uploading', 'Inapakia')}{renderAnimatedEllipses()}</>
                            ) : (
                              <>{t('Attach', 'Ambatanisha')} ({countAttachments('Supporting Exhibit')})</>
                            )}
                          </button>
                        )}
                      </div>
                      {receivedFeeNote === 'Yes' && renderInlineUploads('Supporting Exhibit')}
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-written-fee">
                        {t('Q11(f). Written fee agreement duly executed between you and your advocate(s)? *', 'S11(f). Makubaliano juu ya ada kati yako na wakili wako yameandikwa? *')}
                      </label>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <select
                          id="field-written-fee"
                          className="form-select"
                          value={hadWrittenFeeAgreement}
                          onChange={(e) => setHadWrittenFeeAgreement(e.target.value as 'Yes' | 'No')}
                        >
                          <option value="Yes">{t('Yes (Attach copy of agreement)', 'Ndiyo (Ambatanisha nakala ya makubaliano)')}</option>
                          <option value="No">{t('No', 'La')}</option>
                        </select>
                        {hadWrittenFeeAgreement === 'Yes' && (
                          <button
                            type="button"
                            className="acc-back-btn"
                            disabled={uploadingCategory === 'Fee Agreement'}
                            onClick={() => triggerInlineUpload('Fee Agreement')}
                            style={{ whiteSpace: 'nowrap' }}
                            title="Attach Fee Agreement"
                          >
                            <i className="fa-solid fa-paperclip" style={{ marginRight: '4px' }}></i>
                            {uploadingCategory === 'Fee Agreement' ? (
                              <>{t('Uploading', 'Inapakia')}{renderAnimatedEllipses()}</>
                            ) : (
                              <>{t('Attach', 'Ambatanisha')} ({countAttachments('Fee Agreement')})</>
                            )}
                          </button>
                        )}
                      </div>
                      {hadWrittenFeeAgreement === 'Yes' && renderInlineUploads('Fee Agreement')}
                    </div>
                  </div>

                  {/* Q11(g): Explanation if NO written fee agreement */}
                  {hadWrittenFeeAgreement === 'No' && (
                    <div>
                      <label className="form-label" htmlFor="field-fee-understanding">
                        {t(
                          'Q11(g). Since there was no written fee agreement, please explain your understanding regarding payment of fees, expenses, costs, etc. *',
                          'S11(g). Kama hakuna maandishi kuthibitisha mkataba wenu, tafadhali eleza ulivyoelewa kuhusu malipo ya ada na gharama *'
                        )}
                      </label>
                      <textarea
                        id="field-fee-understanding"
                        className="form-textarea"
                        rows={3}
                        required
                        aria-invalid={Boolean(fieldErrors['field-fee-understanding'])}
                        value={feeUnderstandingExplanation}
                        onChange={(e) => {
                          setFeeUnderstandingExplanation(e.target.value);
                          clearFieldError('field-fee-understanding');
                        }}
                      />
                      {renderFieldError('field-fee-understanding')}
                    </div>
                  )}

                  {/* Q11(h): Paid Any Fee + Amount + Receipts */}
                  <div style={{ display: 'grid', gridTemplateColumns: paidAnyFee === 'Yes' ? '1fr 1fr 1fr auto' : '1fr', gap: '12px', alignItems: 'end' }}>
                    <div>
                      <label className="form-label" htmlFor="field-paid-fee">
                        {t('Q11(h). Have you paid any fee to your advocate(s)? *', 'S11(h). Je, umemlipa wakili wako ada yoyote? *')}
                      </label>
                      <select
                        id="field-paid-fee"
                        className="form-select"
                        value={paidAnyFee}
                        onChange={(e) => setPaidAnyFee(e.target.value as 'Yes' | 'No')}
                      >
                        <option value="No">{t('No', 'La')}</option>
                        <option value="Yes">{t('Yes', 'Ndiyo')}</option>
                      </select>
                    </div>
                    {paidAnyFee === 'Yes' && (
                      <>
                        <div>
                          <label className="form-label" htmlFor="field-amount-paid">
                            {t('Q11(h)(i). How much have you paid (KES)?', 'S11(h)(i). Ni kiasi gani umemlipa (KES)?')}
                          </label>
                          <input
                            id="field-amount-paid"
                            type="number"
                            className="form-input"
                            min={0}
                            value={amountFeePaidKes}
                            onChange={(e) => setAmountFeePaidKes(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label" htmlFor="field-receipts-issued">
                            {t('Q11(h)(ii). Were you issued with receipts?', 'S11(h)(ii). Ulipatiwa risiti?')}
                          </label>
                          <select
                            id="field-receipts-issued"
                            className="form-select"
                            value={issuedWithReceipts}
                            onChange={(e) => setIssuedWithReceipts(e.target.value as 'Yes' | 'No')}
                          >
                            <option value="No">{t('No', 'La')}</option>
                            <option value="Yes">{t('Yes (Attach copy)', 'Ndiyo (Ambatanisha nakala ya risiti)')}</option>
                          </select>
                        </div>
                        {issuedWithReceipts === 'Yes' && (
                          <button
                            type="button"
                            className="acc-back-btn"
                            disabled={uploadingCategory === 'Bank / M-Pesa Receipt'}
                            onClick={() => triggerInlineUpload('Bank / M-Pesa Receipt')}
                            style={{ height: '41px' }}
                          >
                            <i className="fa-solid fa-paperclip" style={{ marginRight: '5px' }}></i>
                            {uploadingCategory === 'Bank / M-Pesa Receipt' ? (
                              <>{t('Uploading', 'Inapakia')}{renderAnimatedEllipses()}</>
                            ) : (
                              <>{t('Attach', 'Ambatanisha')} ({countAttachments('Bank / M-Pesa Receipt')})</>
                            )}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  {paidAnyFee === 'Yes' && issuedWithReceipts === 'Yes' && renderInlineUploads('Bank / M-Pesa Receipt')}

                  {/* Q11(i): Advocate sued for unpaid legal fees + Date + Statutory Warning */}
                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '8px',
                      background: suedForUnpaidFees === 'Yes' ? 'var(--acc-red-soft)' : 'var(--subtle-surface)',
                      border:
                        suedForUnpaidFees === 'Yes'
                          ? '1px solid var(--acc-red-border)'
                          : '1px solid var(--subtle-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px'
                    }}
                  >
                    <div style={{ display: 'grid', gridTemplateColumns: suedForUnpaidFees === 'Yes' ? '1fr 1fr' : '1fr', gap: '14px' }}>
                      <div>
                        <label className="form-label" htmlFor="field-sued-fees">
                          {t(
                            'Q11(i). Has the advocate taken you to court for unpaid legal fees? *',
                            'S11(i). Je, wakili amekuchukua mahakamani kwa ajili ya ada kutolipwa? *'
                          )}
                        </label>
                        <select
                          id="field-sued-fees"
                          className="form-select"
                          value={suedForUnpaidFees}
                          onChange={(e) => {
                            setSuedForUnpaidFees(e.target.value as any);
                            clearFieldError('field-sued-date');
                          }}
                        >
                          <option value="No">{t('No', 'La')}</option>
                          <option value="Yes">{t('Yes', 'Ndiyo')}</option>
                          <option value="I do not know">{t('I do not know', 'Sijui')}</option>
                        </select>
                      </div>
                      {suedForUnpaidFees === 'Yes' && (
                        <div>
                          <label className="form-label" htmlFor="field-sued-date">
                            {t('When did the advocate commence the legal proceedings? *', 'Ni lini wakili alianza kesi mahakamani? *')}
                          </label>
                          <input
                            id="field-sued-date"
                            type="date"
                            className="form-input"
                            required
                            aria-invalid={Boolean(fieldErrors['field-sued-date'])}
                            max={new Date().toISOString().slice(0, 10)}
                            value={suedCommencementDate}
                            onChange={(e) => {
                              setSuedCommencementDate(e.target.value);
                              clearFieldError('field-sued-date');
                            }}
                            {...pickerDateProps(() => setSuedCommencementDate(''))}
                          />
                          {renderFieldError('field-sued-date')}
                        </div>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '0.8rem',
                        color: suedForUnpaidFees === 'Yes' ? 'var(--acc-red-text)' : 'var(--text-muted)',
                        fontWeight: suedForUnpaidFees === 'Yes' ? 700 : 500
                      }}
                    >
                      <i className="fa-solid fa-circle-info" style={{ marginRight: '6px' }}></i>
                      {t(
                        'Please note: Generally, the Advocates Complaints Commission (ACC) cannot handle a complaint if the advocate has commenced legal proceedings to recover the unpaid costs.',
                        'Tafadhali kumbuka kuwa Tume haiwezi kushughulikia malalamiko kama wakili amechukua hatua za kisheria mahakamani ili kulipwa gharama zake.'
                      )}
                    </div>
                  </div>

                  {/* Jurisdictional Sub Judice Check */}
                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '8px',
                      background:
                        alreadyBeforeCourtOrTribunal === 'Yes' ? 'var(--acc-red-soft)' : 'var(--subtle-surface)',
                      border:
                        alreadyBeforeCourtOrTribunal === 'Yes'
                          ? '1px solid var(--acc-red-border)'
                          : '1px solid var(--subtle-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px'
                    }}
                  >
                    <div>
                      <label className="form-label" htmlFor="field-before-court">
                        {t(
                          'Is this complaint or dispute already before a Court or the Advocates Disciplinary Tribunal? *',
                          'Je, malalamiko au mgogoro huu tayari uko mbele ya Mahakama au Mahakama ya Nidhamu ya Mawakili? *'
                        )}
                      </label>
                      <select
                        id="field-before-court"
                        className="form-select"
                        value={alreadyBeforeCourtOrTribunal}
                        onChange={(e) => setAlreadyBeforeCourtOrTribunal(e.target.value as any)}
                      >
                        <option value="No">{t('No', 'La')}</option>
                        <option value="Yes">{t('Yes', 'Ndiyo')}</option>
                        <option value="I do not know">{t('I do not know', 'Sijui')}</option>
                      </select>
                    </div>
                    {alreadyBeforeCourtOrTribunal === 'Yes' && (
                      <>
                        <div>
                          <label className="form-label" htmlFor="field-before-court-details">
                            {t('Court / Tribunal Name & Case Reference Number', 'Jina la Mahakama na Namba ya Kesi')}
                          </label>
                          <input
                            id="field-before-court-details"
                            type="text"
                            className="form-input"
                            placeholder="e.g. Advocates Disciplinary Tribunal Cause No. ... or High Court Misc. ..."
                            value={alreadyBeforeCourtDetails}
                            onChange={(e) => setAlreadyBeforeCourtDetails(e.target.value)}
                          />
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--acc-red-text)', fontWeight: 700 }}>
                          <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '6px' }}></i>
                          {t(
                            'Note: The ACC generally cannot intervene in matters already pending before a court of law or the Advocates Disciplinary Tribunal.',
                            'Kumbuka: Kwa kawaida Tume haiwezi kuingilia masuala ambayo tayari yako mbele ya mahakama au Mahakama ya Nidhamu.'
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Q12–Q14: New Advocate */}
                  <div>
                    <label className="form-label" htmlFor="field-new-adv">
                      {t('Q12. Have you instructed a new advocate to act for you in the same matter?', 'S12. Je, umemwajiri wakili mpya kukuwakilisha katika kesi yako?')}
                    </label>
                    <select
                      id="field-new-adv"
                      className="form-select"
                      value={instructedNewAdvocate}
                      onChange={(e) => setInstructedNewAdvocate(e.target.value as 'Yes' | 'No')}
                    >
                      <option value="No">{t('No', 'La')}</option>
                      <option value="Yes">{t('Yes', 'Ndiyo')}</option>
                    </select>
                  </div>

                  {instructedNewAdvocate === 'Yes' && (
                    <div
                      style={{
                        padding: '14px',
                        borderRadius: '8px',
                        background: 'var(--subtle-surface)',
                        border: '1px solid var(--acc-accent-border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px'
                      }}
                    >
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--acc-brand-heading)' }}>
                        Particulars of Your New Advocate (Q12–Q14 — We may contact them at no charge to you)
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Q12(a). Surname</label>
                          <input
                            type="text"
                            className="form-input"
                            value={newAdvocateSurname}
                            onChange={(e) => setNewAdvocateSurname(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Middle Name</label>
                          <input
                            type="text"
                            className="form-input"
                            value={newAdvocateMiddleName}
                            onChange={(e) => setNewAdvocateMiddleName(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Other Name</label>
                          <input
                            type="text"
                            className="form-input"
                            value={newAdvocateOtherName}
                            onChange={(e) => setNewAdvocateOtherName(e.target.value)}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Q12(b). New Advocate’s Law Firm</label>
                          <input
                            type="text"
                            className="form-input"
                            value={newAdvocateFirm}
                            onChange={(e) => setNewAdvocateFirm(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Q13. When did you instruct them?</label>
                          <input
                            type="date"
                            className="form-input"
                            max={new Date().toISOString().slice(0, 10)}
                            value={newAdvocateInstructedDate}
                            onChange={(e) => setNewAdvocateInstructedDate(e.target.value)}
                            {...pickerDateProps(() => setNewAdvocateInstructedDate(''))}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Q12(c)(i). Postal Address</label>
                          <input
                            type="text"
                            className="form-input"
                            value={newAdvocatePostalAddress}
                            onChange={(e) => setNewAdvocatePostalAddress(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Postcode</label>
                          <input
                            type="text"
                            className="form-input"
                            value={newAdvocatePostcode}
                            onChange={(e) => setNewAdvocatePostcode(e.target.value)}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Q12(c)(ii). Building</label>
                          <input
                            type="text"
                            className="form-input"
                            value={newAdvocateBuilding}
                            onChange={(e) => setNewAdvocateBuilding(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Street</label>
                          <input
                            type="text"
                            className="form-input"
                            value={newAdvocateStreet}
                            onChange={(e) => setNewAdvocateStreet(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Town</label>
                          <input
                            type="text"
                            className="form-input"
                            value={newAdvocateTown}
                            onChange={(e) => setNewAdvocateTown(e.target.value)}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Q12(c)(iii). Office Phone</label>
                          <input
                            type="tel"
                            className="form-input"
                            value={newAdvocateOfficePhone}
                            onChange={(e) => setNewAdvocateOfficePhone(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Mobile Phone</label>
                          <input
                            type="tel"
                            className="form-input"
                            value={newAdvocateMobilePhone}
                            onChange={(e) => setNewAdvocateMobilePhone(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Q12(c)(iv). Email Address</label>
                          <input
                            type="email"
                            className="form-input"
                            value={newAdvocateEmail}
                            onChange={(e) => setNewAdvocateEmail(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="form-label">
                          Q14. Can we contact your new advocate(s) to discuss your complaint?
                        </label>
                        <select
                          className="form-select"
                          value={canContactNewAdvocate}
                          onChange={(e) => setCanContactNewAdvocate(e.target.value as 'Yes' | 'No')}
                        >
                          <option value="Yes">Yes</option>
                          <option value="No">No</option>
                        </select>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ================================================================= */}
              {/* STEP 4: WORK INVOLVED & FURTHER INFO (SECTIONS 3 & 4: Q15–Q21)    */}
              {/* ================================================================= */}
              {currentStep === 4 && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-matter-type">{t('Nature of Legal Matter *', 'Aina ya Kazi ya Kisheria *')}</label>
                      <select
                        id="field-matter-type"
                        className="form-select"
                        value={legalMatterType}
                        onChange={(e) => {
                          setLegalMatterType(e.target.value as LegalMatterType);
                          clearFieldError('field-matter-other');
                        }}
                      >
                        {LEGAL_MATTER_TYPES.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-claimed-amount">{t('Claimed / Disputed Amount (KES)', 'Kiasi Kinachodaiwa (KES)')}</label>
                      <input
                        id="field-claimed-amount"
                        type="number"
                        className="form-input"
                        placeholder="0"
                        value={claimedAmountKes}
                        onChange={(e) => setClaimedAmountKes(e.target.value)}
                        min={0}
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-conduct-date">{t('Approximate Date Conduct Occurred', 'Tarehe Tukio Lilipotokea')}</label>
                      <input
                        id="field-conduct-date"
                        type="date"
                        className="form-input"
                        max={new Date().toISOString().slice(0, 10)}
                        value={conductOccurrenceDate}
                        onChange={(e) => setConductOccurrenceDate(e.target.value)}
                        {...pickerDateProps(() => setConductOccurrenceDate(''))}
                      />
                    </div>
                  </div>

                  {legalMatterType === 'Other' && (
                    <div>
                      <label className="form-label" htmlFor="field-matter-other">
                        {t('Please Specify the Nature of the Legal Matter *', 'Tafadhali Taja Aina ya Kazi ya Kisheria *')}
                      </label>
                      <input
                        id="field-matter-other"
                        type="text"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-matter-other'])}
                        placeholder={t('e.g. Intellectual Property, Immigration, Tax Appeal', 'mf. Uhamiaji, Rufaa ya Kodi')}
                        value={legalMatterOtherText}
                        onChange={(e) => {
                          setLegalMatterOtherText(e.target.value);
                          clearFieldError('field-matter-other');
                        }}
                      />
                      {renderFieldError('field-matter-other')}
                    </div>
                  )}

                  {/* Q15(a) & Q15(b) */}
                  <div>
                    <label className="form-label" htmlFor="field-work-instructed">
                      {t(
                        'Q15(a). Briefly state what kind of legal work you instructed your advocate(s) to do *',
                        'S15(a). Eleza kwa kifupi ni aina gani ya kazi ya kisheria uliyompa wakili wako kuifanya *'
                      )}
                    </label>
                    <textarea
                      id="field-work-instructed"
                      className="form-textarea"
                      rows={3}
                      required
                      aria-invalid={Boolean(fieldErrors['field-work-instructed'])}
                      value={workInstructedDescription}
                      onChange={(e) => {
                        setWorkInstructedDescription(e.target.value);
                        clearFieldError('field-work-instructed');
                      }}
                    />
                    {renderFieldError('field-work-instructed')}
                  </div>

                  <div>
                    <label className="form-label" htmlFor="field-work-status">
                      {t('Q15(b). What is the status of the legal work done so far? *', 'S15(b). Ni nini hali ya kazi hadi sasa? *')}
                    </label>
                    <textarea
                      id="field-work-status"
                      className="form-textarea"
                      rows={3}
                      required
                      aria-invalid={Boolean(fieldErrors['field-work-status'])}
                      value={workStatusSoFar}
                      onChange={(e) => {
                        setWorkStatusSoFar(e.target.value);
                        clearFieldError('field-work-status');
                      }}
                    />
                    {renderFieldError('field-work-status')}
                  </div>

                  {/* Q15(c): Court Suit Particulars */}
                  <div>
                    <label className="form-label" htmlFor="field-suit-filed">
                      {t('Q15(c). Has a court suit been filed in relation to this work?', 'S15(c). Je, kesi imepelekwa mahakamani kuhusiana na kazi hii?')}
                    </label>
                    <select
                      id="field-suit-filed"
                      className="form-select"
                      value={suitFiled}
                      onChange={(e) => setSuitFiled(e.target.value as 'Yes' | 'No')}
                    >
                      <option value="No">{t('No', 'La')}</option>
                      <option value="Yes">{t('Yes', 'Ndiyo')}</option>
                    </select>
                  </div>

                  {suitFiled === 'Yes' && (
                    <div
                      style={{
                        padding: '14px',
                        borderRadius: '8px',
                        background: 'var(--subtle-surface)',
                        border: '1px solid var(--subtle-border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px'
                      }}
                    >
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Suit Number</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. ELC No. 123 of 2025"
                            value={suitNumber}
                            onChange={(e) => setSuitNumber(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Court</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. Milimani High Court, Nairobi"
                            value={suitCourt}
                            onChange={(e) => setSuitCourt(e.target.value)}
                          />
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Parties Involved</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="Plaintiff(s) vs. Defendant(s)"
                            value={suitParties}
                            onChange={(e) => setSuitParties(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Stage Reached</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. Mention, Hearing, Judgment delivered"
                            value={suitStage}
                            onChange={(e) => setSuitStage(e.target.value)}
                          />
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '12px', alignItems: 'end' }}>
                        <div>
                          <label className="form-label">Copies of Relevant Court Documents</label>
                          <select
                            className="form-select"
                            value={courtDocsEnclosed}
                            onChange={(e) => setCourtDocsEnclosed(e.target.value as 'Enclosed' | 'Not Enclosed')}
                          >
                            <option value="Enclosed">Enclosed</option>
                            <option value="Not Enclosed">Not Enclosed</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          className="acc-back-btn"
                          disabled={uploadingCategory === 'Demand Letter / Court Order'}
                          onClick={() => triggerInlineUpload('Demand Letter / Court Order')}
                          style={{ height: '41px' }}
                        >
                          <i className="fa-solid fa-paperclip" style={{ marginRight: '6px' }}></i>
                          {uploadingCategory === 'Demand Letter / Court Order' ? (
                            <>Uploading{renderAnimatedEllipses()}</>
                          ) : (
                            <>Attach Court Docs ({countAttachments('Demand Letter / Court Order')})</>
                          )}
                        </button>
                      </div>
                      {renderInlineUploads('Demand Letter / Court Order')}
                    </div>
                  )}

                  {/* Section 4 Toggles */}
                  <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={involvesDeceasedEstate}
                        onChange={(e) => setInvolvesDeceasedEstate(e.target.checked)}
                        style={{ accentColor: '#94510d' }}
                      />
                      <span>{t('Matter involves a deceased person’s estate / succession (Q16–Q20)', 'Kesi inahusu mirathi / mali ya marehemu (S16–S20)')}</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={involvesRoadAccident}
                        onChange={(e) => setInvolvesRoadAccident(e.target.checked)}
                        style={{ accentColor: '#94510d' }}
                      />
                      <span>{t('Matter relates to a road accident / insurance claim (Q21)', 'Kesi inahusu ajali ya barabarani / fidia ya bima (S21)')}</span>
                    </label>
                  </div>

                  {/* Section 4A: Probate / Deceased Estate (Q16–Q20) */}
                  {involvesDeceasedEstate && (
                    <div
                      style={{
                        padding: '14px',
                        borderRadius: '8px',
                        background: 'var(--subtle-surface)',
                        border: '1px solid var(--acc-accent-border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px'
                      }}
                    >
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--acc-brand-heading)' }}>
                        Section Four — Deceased Estate / Succession Particulars (Q16–Q20)
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 200px', gap: '12px' }}>
                        <div>
                          <label className="form-label">Q16. Name of the Deceased</label>
                          <input
                            type="text"
                            className="form-input"
                            value={deceasedName}
                            onChange={(e) => setDeceasedName(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Q17. Date of Death</label>
                          <input
                            type="date"
                            className="form-input"
                            max={new Date().toISOString().slice(0, 10)}
                            value={dateOfDeath}
                            onChange={(e) => setDateOfDeath(e.target.value)}
                            {...pickerDateProps(() => setDateOfDeath(''))}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="form-label">
                          Q18. Name(s) and address(es) of those dealing with the deceased’s affairs (executor / administrators)
                        </label>
                        <textarea
                          className="form-textarea"
                          rows={2}
                          value={estateAdministratorsDetails}
                          onChange={(e) => setEstateAdministratorsDetails(e.target.value)}
                        />
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Q19. Are you a beneficiary of the estate?</label>
                          <select
                            className="form-select"
                            value={isEstateBeneficiary}
                            onChange={(e) => setIsEstateBeneficiary(e.target.value as 'Yes' | 'No')}
                          >
                            <option value="No">No</option>
                            <option value="Yes">Yes</option>
                          </select>
                        </div>
                        <div>
                          <label className="form-label">Q20. Names and addresses of other beneficiaries</label>
                          <textarea
                            className="form-textarea"
                            rows={2}
                            value={otherBeneficiariesDetails}
                            onChange={(e) => setOtherBeneficiariesDetails(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Section 4B: Road Accident / Insurance (Q21a–g) */}
                  {involvesRoadAccident && (
                    <div
                      style={{
                        padding: '14px',
                        borderRadius: '8px',
                        background: 'var(--subtle-surface)',
                        border: '1px solid var(--acc-accent-border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--acc-brand-heading)' }}>
                          Section Four — Road Accident / Insurance Particulars (Q21 — Attach Police Abstract)
                        </div>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <select
                            className="form-select"
                            style={{ width: 'auto', padding: '6px 10px', fontSize: '0.78rem' }}
                            value={policeAbstractEnclosed}
                            onChange={(e) => setPoliceAbstractEnclosed(e.target.value as 'Enclosed' | 'Not Enclosed')}
                          >
                            <option value="Not Enclosed">Police Abstract: Not Enclosed</option>
                            <option value="Enclosed">Police Abstract: Enclosed</option>
                          </select>
                          <button
                            type="button"
                            className="acc-back-btn"
                            disabled={uploadingCategory === 'Police Abstract'}
                            onClick={() => triggerInlineUpload('Police Abstract')}
                            style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                          >
                            <i className="fa-solid fa-paperclip" style={{ marginRight: '5px' }}></i>
                            {uploadingCategory === 'Police Abstract' ? (
                              <>Uploading{renderAnimatedEllipses()}</>
                            ) : (
                              <>Attach Abstract ({countAttachments('Police Abstract')})</>
                            )}
                          </button>
                        </div>
                      </div>
                      {renderInlineUploads('Police Abstract')}

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Q21(a). Name(s) and address(es) of person(s) injured or killed</label>
                          <textarea
                            className="form-textarea"
                            rows={2}
                            value={injuredOrKilledDetails}
                            onChange={(e) => setInjuredOrKilledDetails(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Q21(b). Names and address(es) of insured / defendant, if any</label>
                          <textarea
                            className="form-textarea"
                            rows={2}
                            value={insuredDefendantDetails}
                            onChange={(e) => setInsuredDefendantDetails(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="form-label">Q21(c). Name and address(es) of insurer(s)</label>
                        <input
                          type="text"
                          className="form-input"
                          value={insurerDetails}
                          onChange={(e) => setInsurerDetails(e.target.value)}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Q21(d). Insurance Policy Number</label>
                          <input
                            type="text"
                            className="form-input"
                            value={insurancePolicyNumber}
                            onChange={(e) => setInsurancePolicyNumber(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Q21(e). Insurance Claim Number</label>
                          <input
                            type="text"
                            className="form-input"
                            value={insuranceClaimNumber}
                            onChange={(e) => setInsuranceClaimNumber(e.target.value)}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          <label className="form-label">Q21(f). Amount of Compensation Awarded / Settlement (KES)</label>
                          <input
                            type="number"
                            min={0}
                            className="form-input"
                            value={compensationAwardedKes}
                            onChange={(e) => setCompensationAwardedKes(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Q21(g). Amount Paid to You or Beneficiary (KES)</label>
                          <input
                            type="number"
                            min={0}
                            className="form-input"
                            value={amountPaidToComplainantKes}
                            onChange={(e) => setAmountPaidToComplainantKes(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ================================================================= */}
              {/* STEP 5: COMPLAINT & REMEDY (SECTIONS FIVE & SIX: Q22–Q23)         */}
              {/* ================================================================= */}
              {currentStep === 5 && (
                <>
                  <div>
                    <label className="form-label" htmlFor="field-dissatisfaction">
                      {t(
                        'Q22. What are you dissatisfied with and why, and/or what do you think the advocate did wrong or failed to do? *',
                        'S22. Eleza kwa ufupi nini huridhiki nacho na kwa nini, na kwa nini unafikiri wakili alifanya makosa au nini alishindwa kufanya *'
                      )}
                    </label>
                    <textarea
                      id="field-dissatisfaction"
                      className="form-textarea"
                      rows={5}
                      required
                      aria-invalid={Boolean(fieldErrors['field-dissatisfaction'])}
                      placeholder={t(
                        'Provide a clear, chronological account of what happened...',
                        'Toa maelezo ya wazi kwa mpangilio wa matukio yaliyotokea...'
                      )}
                      value={dissatisfactionDetails}
                      onChange={(e) => {
                        setDissatisfactionDetails(e.target.value);
                        clearFieldError('field-dissatisfaction');
                      }}
                    />
                    {renderFieldError('field-dissatisfaction')}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-misconduct-type">{t('Misconduct Type *', 'Aina ya Utovu wa Maadili *')}</label>
                      <select
                        id="field-misconduct-type"
                        className="form-select"
                        value={category}
                        onChange={(e) => {
                          setCategory(e.target.value as MisconductCategory);
                          clearFieldError('field-misconduct-other');
                        }}
                      >
                        {MISCONDUCT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-complaint-title">{t('Short Subject / Reference Title (Optional)', 'Kichwa Kifupi cha Malalamiko (Si lazima)')}</label>
                      <input
                        id="field-complaint-title"
                        type="text"
                        className="form-input"
                        placeholder={t('Optional short heading for your complaint', 'Kichwa kifupi cha malalamiko yako')}
                        value={complaintTitle}
                        onChange={(e) => setComplaintTitle(e.target.value)}
                      />
                    </div>
                  </div>

                  {category === 'Other' && (
                    <div>
                      <label className="form-label" htmlFor="field-misconduct-other">
                        {t('Please Specify Other Misconduct Type *', 'Tafadhali Taja Aina Nyingine ya Utovu wa Maadili *')}
                      </label>
                      <input
                        id="field-misconduct-other"
                        type="text"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-misconduct-other'])}
                        placeholder={t('e.g. Forgery of signature, breach of confidentiality, misrepresentation', 'mf. Kughushi sahihi, kuvunja usiri')}
                        value={misconductOtherText}
                        onChange={(e) => {
                          setMisconductOtherText(e.target.value);
                          clearFieldError('field-misconduct-other');
                        }}
                      />
                      {renderFieldError('field-misconduct-other')}
                    </div>
                  )}

                  <div id="remedies-group" tabIndex={-1}>
                    <label className="form-label">
                      {t(
                        'Q23. Please say what you would like done to put things right *',
                        'S23. Tafadhali sema nini ungependa kufanyika ili kurekebisha au kuweka mambo sawa *'
                      )}
                    </label>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '8px' }}>
                      {t(
                        'Note: ACC facilitates In-House Dispute Resolution (IHDR)/ADR and prosecutes misconduct before the Advocates Disciplinary Tribunal, but cannot issue court compensation orders.',
                        'Kumbuka: Tume huendesha usuluhishi (IHADR/ADR) na mashtaka mbele ya Mahakama ya Nidhamu ya Mawakili, lakini haiwezi kutoa amri za mahakama za fidia.'
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
                      {REMEDY_OPTIONS.map((rem) => {
                        const checked = remediesSought.includes(rem);
                        const swRemMap: Record<string, string> = {
                          'Have my documents/file returned to me': 'Nyaraka/faili yangu irudishwe kwangu',
                          'Improve my communication with the advocate': 'Kuboresha mawasiliano yangu na wakili',
                          'Improve the service provided with the advocate': 'Kuboresha huduma inayotolewa na wakili',
                          'Receive an apology': 'Kupokea radhi (msamaha)',
                          'Resolve my dispute about fees': 'Kutatua mgogoro wangu kuhusu ada',
                          'Resolve my dispute with the advocate': 'Kutatua mgogoro wangu na wakili',
                          Other: 'Nyingine'
                        };
                        return (
                          <label
                            key={rem}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              padding: '8px 10px',
                              borderRadius: '6px',
                              background: checked ? 'var(--acc-accent-soft)' : 'var(--subtle-surface)',
                              border: checked ? '1px solid #94510d' : '1px solid var(--subtle-border)',
                              cursor: 'pointer',
                              fontSize: '0.82rem'
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRemedy(rem)}
                              style={{ accentColor: '#94510d' }}
                            />
                            <span>{t(rem, swRemMap[rem] || rem)}</span>
                          </label>
                        );
                      })}
                    </div>
                    {renderFieldError('remedies-group')}
                  </div>

                  {remediesSought.includes('Have my documents/file returned to me') && (
                    <div>
                      <label className="form-label" htmlFor="field-docs-returned">
                        {t('If so, please specify the documents you want returned *', 'Kama ndiyo, tafadhali taja nyaraka unazotaka zirudishwe *')}
                      </label>
                      <textarea
                        id="field-docs-returned"
                        className="form-textarea"
                        rows={2}
                        required
                        aria-invalid={Boolean(fieldErrors['field-docs-returned'])}
                        placeholder={t('List the specific title deeds, agreements, certificates, or files...', 'Orodhesha hati za ardhi, mikataba, vyeti, au faili husika...')}
                        value={documentsToBeReturned}
                        onChange={(e) => {
                          setDocumentsToBeReturned(e.target.value);
                          clearFieldError('field-docs-returned');
                        }}
                      />
                      {renderFieldError('field-docs-returned')}
                    </div>
                  )}

                  {remediesSought.includes('Other') && (
                    <div>
                      <label className="form-label" htmlFor="field-other-remedy">
                        {t('Please Specify Other Remedy *', 'Tafadhali Taja Suluhu Nyingine *')}
                      </label>
                      <input
                        id="field-other-remedy"
                        type="text"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-other-remedy'])}
                        placeholder={t('Describe any other remedy or outcome you would like...', 'Eleza suluhu nyingine unayotaka...')}
                        value={otherRemedySpecification}
                        onChange={(e) => {
                          setOtherRemedySpecification(e.target.value);
                          clearFieldError('field-other-remedy');
                          clearFieldError('remedies-group');
                        }}
                      />
                      {renderFieldError('field-other-remedy')}
                    </div>
                  )}
                </>
              )}

              {/* ================================================================= */}
              {/* STEP 6: DOCUMENTS, DATA PROTECTION, DECLARATION & E-SIGNATURE     */}
              {/* ================================================================= */}
              {currentStep === 6 && (
                <>
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: '8px',
                      background: 'var(--subtle-surface)',
                      border: '1px solid var(--acc-accent-border)',
                      fontSize: '0.8rem',
                      lineHeight: 1.5
                    }}
                  >
                    <strong>{t('NOTE (Copies Only & Document Retention):', 'KUMBUKA (Tuma Nakala Tu):')}</strong>{' '}
                    {t(
                      'Please attach copies of all relevant documents to support your complaint and a list of these documents. Send copies only. All documents received, whether originals or copies, become the property of the Commission and are subject to future destruction.',
                      'Tafadhali ambatanisha nakala za nyaraka zote muhimu za kuunga mkono malalamiko yako. Unapotoa hati kwa Tume, tuma nakala tu. Hati zote zinazopokelewa zitabakia kuwa mali ya Tume.'
                    )}
                  </div>

                  {/* Media Type Selector: Document / Image / Video Clip */}
                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '10px',
                      background: 'var(--subtle-surface)',
                      border: '1px solid var(--subtle-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px'
                    }}
                  >
                    <div>
                      <label className="form-label" style={{ marginBottom: '8px', display: 'block' }}>
                        {t('1. Choose What You Want to Upload', '1. Chagua Aina ya Faili Unayotaka Kupakia')}
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
                        {UPLOAD_MEDIA_OPTIONS.map((opt) => {
                          const isSelected = uploadMediaKind === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setUploadMediaKind(opt.id);
                                setActiveFileAccept(opt.accept);
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '10px',
                                padding: '10px 12px',
                                borderRadius: '8px',
                                textAlign: 'left',
                                cursor: 'pointer',
                                background: isSelected ? 'var(--acc-accent-soft)' : 'var(--bg-surface-lowest)',
                                border: isSelected ? '1.5px solid #94510d' : '1px solid var(--subtle-border)',
                                color: 'var(--text-main)'
                              }}
                            >
                              <div
                                style={{
                                  width: '34px',
                                  height: '34px',
                                  borderRadius: '8px',
                                  background: isSelected ? '#94510d' : 'var(--subtle-surface)',
                                  color: isSelected ? '#ffffff' : 'var(--acc-accent)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '0.95rem',
                                  flexShrink: 0
                                }}
                              >
                                <i className={`fa-solid ${opt.icon}`}></i>
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 700, fontSize: '0.82rem', color: isSelected ? 'var(--acc-brand-heading)' : 'var(--text-main)' }}>
                                  {opt.label}
                                </div>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                  {opt.sublabel}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '12px', alignItems: 'end' }}>
                      <div>
                        <label className="form-label" htmlFor="field-doc-category">
                          {t('2. Exhibit Category (Multiple Files Allowed)', '2. Aina ya Hati / Ushahidi (Unaweza Kupakia Faili Nyingi)')}
                        </label>
                        <select
                          id="field-doc-category"
                          className="form-select"
                          value={selectedDocCategory}
                          onChange={(e) => {
                            setSelectedDocCategory(e.target.value as DocumentExhibitCategory);
                            clearFieldError('field-doc-category-other');
                          }}
                        >
                          {DOC_CATEGORIES.map((dc) => (
                            <option key={dc} value={dc}>
                              {dc}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <button
                          type="button"
                          className="action-btn-primary"
                          disabled={uploadingCategory !== null || evidenceList.length >= MAX_ATTACHMENT_COUNT}
                          onClick={() => {
                            if (selectedDocCategory === 'Other' && !docCategoryOtherText.trim()) {
                              setFieldErrors((prev) => ({
                                ...prev,
                                'field-doc-category-other': 'Please specify the exhibit category before selecting files.'
                              }));
                              document.getElementById('field-doc-category-other')?.focus();
                              return;
                            }
                            const selectedOpt =
                              UPLOAD_MEDIA_OPTIONS.find((o) => o.id === uploadMediaKind) || UPLOAD_MEDIA_OPTIONS[0];
                            openFilePickerSync(selectedOpt.accept, null);
                          }}
                          style={{ height: '41px', padding: '0 16px' }}
                        >
                          <i
                            className={`fa-solid ${
                              uploadingCategory !== null
                                ? 'fa-cloud-arrow-up'
                                : (UPLOAD_MEDIA_OPTIONS.find((o) => o.id === uploadMediaKind) || UPLOAD_MEDIA_OPTIONS[0]).icon
                            }`}
                          ></i>
                          <span>
                            {uploadingCategory !== null ? (
                              <>
                                Uploading {uploadingCount} file{uploadingCount > 1 ? 's' : ''}
                                {renderAnimatedEllipses()}
                              </>
                            ) : (
                              (UPLOAD_MEDIA_OPTIONS.find((o) => o.id === uploadMediaKind) || UPLOAD_MEDIA_OPTIONS[0]).buttonLabel
                            )}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                      <span>
                        Allowed: <strong>PDF</strong> documents &amp; <strong>PNG</strong> images only • Max <strong>{MAX_ATTACHMENT_SIZE_MB} MB</strong> per file • Max <strong>{MAX_TOTAL_ATTACHMENTS_MB} MB</strong> total
                      </span>
                      <span style={{ fontWeight: 700, color: evidenceList.length >= MAX_ATTACHMENT_COUNT ? 'var(--acc-red-text)' : 'var(--acc-accent)' }}>
                        {evidenceList.length} / {MAX_ATTACHMENT_COUNT} attachments
                      </span>
                    </div>

                    {uploadError && (
                      <div
                        role="alert"
                        style={{
                          padding: '9px 12px',
                          borderRadius: '8px',
                          background: 'var(--acc-red-soft)',
                          border: '1px solid var(--acc-red-border)',
                          color: 'var(--acc-red-text)',
                          fontSize: '0.78rem',
                          fontWeight: 600
                        }}
                      >
                        <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '6px' }}></i>
                        {uploadError}
                      </div>
                    )}

                    {selectedDocCategory === 'Other' && (
                      <div>
                        <label className="form-label" htmlFor="field-doc-category-other">
                          Specify Other Exhibit Category *
                        </label>
                        <input
                          id="field-doc-category-other"
                          type="text"
                          className="form-input"
                          aria-invalid={Boolean(fieldErrors['field-doc-category-other'])}
                          placeholder="e.g. Title Deed Copy, Sale Agreement, Grant of Probate, Medical Report"
                          value={docCategoryOtherText}
                          onChange={(e) => {
                            setDocCategoryOtherText(e.target.value);
                            clearFieldError('field-doc-category-other');
                          }}
                        />
                        {renderFieldError('field-doc-category-other')}
                      </div>
                    )}

                    {uploadingCategory !== null && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '10px 14px',
                          borderRadius: '8px',
                          background: 'var(--acc-accent-soft)',
                          border: '1px solid var(--acc-accent-border)',
                          color: 'var(--acc-accent)',
                          fontSize: '0.82rem',
                          fontWeight: 700
                        }}
                      >
                        <i className="fa-solid fa-cloud-arrow-up"></i>
                        <span>
                          Uploading {uploadingCount} file{uploadingCount > 1 ? 's' : ''} ({uploadingCategory})
                          {renderAnimatedEllipses()}
                        </span>
                      </div>
                    )}
                  </div>

                  {evidenceList.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {evidenceList.map((ev) => (
                        <div
                          key={ev.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '12px',
                            padding: '10px 12px',
                            borderRadius: '10px',
                            background: 'var(--subtle-surface)',
                            border: '1px solid var(--subtle-border)',
                            fontSize: '0.82rem',
                            flexWrap: 'wrap'
                          }}
                        >
                          <div
                            style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: '1 1 220px', cursor: 'pointer' }}
                            onClick={() => setPreviewEvidence(ev)}
                            title="Click to preview attached copy"
                          >
                            {ev.type === 'image' && ev.url && ev.url !== '#' ? (
                              <img
                                src={ev.url}
                                alt={ev.name}
                                style={{
                                  width: '48px',
                                  height: '48px',
                                  borderRadius: '8px',
                                  objectFit: 'cover',
                                  border: '1px solid var(--acc-accent-border)',
                                  flexShrink: 0
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: '48px',
                                  height: '48px',
                                  borderRadius: '8px',
                                  background: 'var(--acc-accent-soft)',
                                  border: '1px solid var(--acc-accent-border)',
                                  color: 'var(--acc-accent)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '1.15rem',
                                  flexShrink: 0
                                }}
                              >
                                <i className={`fa-solid ${ev.type === 'video' ? 'fa-film' : 'fa-file-pdf'}`}></i>
                              </div>
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 700, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {ev.name}
                              </div>
                              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                {ev.documentCategory} • {formatFileSize(ev.sizeBytes)}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <button
                              type="button"
                              onClick={() => setPreviewEvidence(ev)}
                              style={{
                                background: 'var(--acc-accent-soft)',
                                border: '1px solid var(--acc-accent-border)',
                                color: 'var(--acc-accent)',
                                borderRadius: '8px',
                                padding: '6px 12px',
                                fontSize: '0.76rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px'
                              }}
                            >
                              <i className="fa-solid fa-eye"></i>
                              <span>Preview</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDialog({
                                  title: 'Remove Attached Copy?',
                                  message: `Are you sure you want to remove "${ev.name}" from your complaint exhibits?`,
                                  confirmLabel: 'Remove File',
                                  variant: 'danger',
                                  onConfirm: () => {
                                    setEvidenceList((prev) => prev.filter((x) => x.id !== ev.id));
                                    if (previewEvidence?.id === ev.id) setPreviewEvidence(null);
                                  }
                                })
                              }
                              style={{
                                background: 'transparent',
                              border: 'none',
                              color: 'var(--acc-red-text)',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: '0.76rem',
                              padding: '6px 8px'
                            }}
                          >
                            Remove
                          </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Closing NOTE: List of Attached Documents */}
                  <div>
                    <label className="form-label" htmlFor="field-attached-list">
                      {t('List of Attached Supporting Documents (Per ACC Help Form Closing Note)', 'Orodha ya Nyaraka Zilizowekwa (Hati za Ushahidi)')}
                    </label>
                    <textarea
                      id="field-attached-list"
                      className="form-textarea"
                      rows={3}
                      placeholder={t(
                        'Auto-populated when you attach files above; you may also list any additional documents...',
                        'Hujazwa kiotomatiki unapopakia faili hapo juu; unaweza pia kuorodhesha nyaraka nyingine...'
                      )}
                      value={attachedDocumentsList}
                      onChange={(e) => setAttachedDocumentsList(e.target.value)}
                    />
                  </div>

                  {/* Kenya Data Protection Act 2019 Notice & Consent */}
                  <div>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                        padding: '12px 14px',
                        borderRadius: '6px',
                        background: 'var(--subtle-surface)',
                        border: fieldErrors['field-dp-consent']
                          ? '1px solid var(--acc-red-border)'
                          : '1px solid var(--subtle-border)',
                        cursor: 'pointer',
                        fontSize: '0.82rem',
                        lineHeight: 1.5
                      }}
                    >
                      <input
                        id="field-dp-consent"
                        type="checkbox"
                        checked={dataProtectionConsent}
                        onChange={(e) => {
                          setDataProtectionConsent(e.target.checked);
                          clearFieldError('field-dp-consent');
                        }}
                        style={{ width: '16px', height: '16px', accentColor: '#94510d', marginTop: '3px', flexShrink: 0 }}
                      />
                      <span>
                        <strong>
                          {tr(
                            user.notification_settings.language,
                            'Data Protection Notice (Kenya Data Protection Act, 2019, s.30):',
                            'Ilani ya Ulinzi wa Data (Sheria ya Ulinzi wa Data ya Kenya, 2019, Kifungu 30):'
                          )}
                        </strong>{' '}
                        {tr(
                          user.notification_settings.language,
                          'I acknowledge that the Advocates Complaints Commission (Data Controller) collects and processes my personal data and any third-party particulars solely for investigating and resolving this complaint under the Advocates Act (Cap 16), and I consent to this processing. *',
                          'Ninakubali kwamba Tume ya Kupokea Malalamiko dhidi ya Mawakili inakusanya na kuchakata data yangu binafsi kwa madhumuni ya kuchunguza na kutatua malalamiko haya chini ya Sheria ya Mawakili (Sura 16), nami natoa ridhaa yangu. *'
                        )}
                      </span>
                    </label>
                    {renderFieldError('field-dp-consent')}
                  </div>

                  {/* Statutory Declaration */}
                  <div>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                        padding: '12px 14px',
                        borderRadius: '6px',
                        background: 'var(--subtle-surface)',
                        border: fieldErrors['field-declaration']
                          ? '1px solid var(--acc-red-border)'
                          : '1px solid var(--subtle-border)',
                        cursor: 'pointer',
                        fontSize: '0.84rem',
                        lineHeight: 1.5
                      }}
                    >
                      <input
                        id="field-declaration"
                        type="checkbox"
                        checked={swornDeclaration}
                        onChange={(e) => {
                          setSwornDeclaration(e.target.checked);
                          clearFieldError('field-declaration');
                        }}
                        style={{ width: '16px', height: '16px', accentColor: '#94510d', marginTop: '3px', flexShrink: 0 }}
                      />
                      <span>
                        <strong>{tr(user.notification_settings.language, 'DECLARATION:', 'TAMKO:')}</strong>{' '}
                        {tr(
                          user.notification_settings.language,
                          'I declare that the information I have provided above is true and accurate to the best of my knowledge. I understand that all information that I submit can be disclosed to the advocate. *',
                          'Ninathibitisha kwamba maelezo yaliyotolewa hapo juu ni sahihi na kweli na kwamba naelewa kuwa naweza kupatikana na hatia ikipatikana kuwa habari hizo siyo za kweli, na maelezo haya yanaweza kufichuliwa kwa wakili husika. *'
                        )}
                      </span>
                    </label>
                    {renderFieldError('field-declaration')}
                  </div>

                  {/* Interactive Drawn or Uploaded Electronic Signature Pad */}
                  <div id="field-signature-pad" tabIndex={-1}>
                    <label className="form-label">
                      {tr(
                        user.notification_settings.language,
                        'Electronic Signature (Draw or Upload Signed Image / File) *',
                        'Sahihi ya Kielektroniki (Chora au Pakia Picha/Faili yenye Sahihi) *'
                      )}
                    </label>
                    <SignaturePad
                      value={signatureDataUrl}
                      hasError={Boolean(fieldErrors['field-signature-pad'])}
                      onChange={(dataUrl) => {
                        setSignatureDataUrl(dataUrl);
                        clearFieldError('field-signature-pad');
                      }}
                    />
                    {renderFieldError('field-signature-pad')}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 180px', gap: '14px' }}>
                    <div>
                      <label className="form-label" htmlFor="field-signature-name">
                        {tr(user.notification_settings.language, 'Signed (Full Name) *', 'Jina Kamili la Mwenye Sahihi *')}
                      </label>
                      <input
                        id="field-signature-name"
                        type="text"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-signature-name'])}
                        value={signatureName}
                        onChange={(e) => {
                          setSignatureName(e.target.value);
                          clearFieldError('field-signature-name');
                        }}
                      />
                      {renderFieldError('field-signature-name')}
                    </div>
                    <div>
                      <label className="form-label" htmlFor="field-signature-date">
                        {tr(user.notification_settings.language, 'Date *', 'Tarehe *')}
                      </label>
                      <input
                        id="field-signature-date"
                        type="date"
                        className="form-input"
                        required
                        aria-invalid={Boolean(fieldErrors['field-signature-date'])}
                        value={signatureDate}
                        onChange={(e) => {
                          setSignatureDate(e.target.value);
                          clearFieldError('field-signature-date');
                        }}
                        {...pickerDateProps(() => setSignatureDate(''))}
                      />
                      {renderFieldError('field-signature-date')}
                    </div>
                  </div>
                </>
              )}

              {/* Bottom Action Bar */}
              <div className="acc-split-actions">
                <div>
                  {currentStep > 1 && (
                    <button type="button" className="acc-back-btn" onClick={handleBack}>
                      {tr(user.notification_settings.language, 'Back', 'Nyuma')}
                    </button>
                  )}
                </div>

                <div>
                  {currentStep < FORM_STEPS.length ? (
                    <button type="button" className="acc-next-btn" onClick={handleNext}>
                      {tr(user.notification_settings.language, 'Next', 'Endelea')}
                    </button>
                  ) : (
                    <button type="submit" className="acc-next-btn" disabled={isSubmitting}>
                      {isSubmitting
                        ? tr(user.notification_settings.language, 'Submitting Complaint...', 'Inawasilisha Malalamiko...')
                        : tr(user.notification_settings.language, 'Submit Signed Complaint', 'Wasilisha Malalamiko')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Evidence Preview Modal */}
      {previewEvidence && (
        <div className="modal-overlay" onClick={() => setPreviewEvidence(null)}>
          <div
            className="glass-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '820px',
              maxHeight: '90vh',
              background: 'var(--bg-surface-lowest)',
              border: '1px solid var(--acc-accent-border)',
              borderRadius: '16px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid var(--subtle-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px'
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 800,
                    fontSize: '0.94rem',
                    color: 'var(--acc-brand-heading)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {previewEvidence.name}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  {previewEvidence.documentCategory} • {formatFileSize(previewEvidence.sizeBytes)}
                </div>
              </div>
              <button
                type="button"
                className="action-btn-secondary"
                onClick={() => setPreviewEvidence(null)}
                style={{ width: '34px', height: '34px', padding: 0, justifyContent: 'center' }}
                aria-label="Close preview"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div
              style={{
                flex: 1,
                minHeight: '320px',
                padding: '16px',
                overflow: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--subtle-surface)'
              }}
            >
              {previewEvidence.type === 'image' && previewEvidence.url ? (
                <img
                  src={previewEvidence.url}
                  alt={previewEvidence.name}
                  style={{ maxWidth: '100%', maxHeight: '72vh', borderRadius: '10px', objectFit: 'contain' }}
                />
              ) : previewEvidence.type === 'video' && previewEvidence.url ? (
                <video
                  src={previewEvidence.url}
                  controls
                  style={{ maxWidth: '100%', maxHeight: '72vh', borderRadius: '10px' }}
                />
              ) : previewEvidence.url && previewEvidence.url !== '#' ? (
                <iframe
                  src={previewEvidence.url}
                  title={previewEvidence.name}
                  style={{ width: '100%', height: '70vh', border: 'none', borderRadius: '10px', background: '#ffffff' }}
                />
              ) : (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                  Preview unavailable for this file.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
};

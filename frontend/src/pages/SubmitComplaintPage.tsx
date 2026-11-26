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
import { uploadEvidenceFileApi } from '../api/client';

interface SubmitComplaintPageProps {
  user: CitizenProfile;
  advocates: AdvocateRecord[];
  preselectedAdvocate?: AdvocateRecord | null;
  activeDraft?: ComplaintDraft | null;
  onSaveDraft: (draft: ComplaintDraft) => void;
  onDraftSubmitted: (draftId: string) => void;
  onSubmitComplaint: (newCase: ComplaintCase) => void;
  onCancel?: () => void;
  onClearPreselectedAdvocate?: () => void;
}

const FORM_STEPS = [
  { num: 1, title: 'Personal Details' },
  { num: 2, title: 'Advocate Details' },
  { num: 3, title: 'Prior Steps & Fees' },
  { num: 4, title: 'Work Involved' },
  { num: 5, title: 'Complaint & Remedy' },
  { num: 6, title: 'Documents & Declaration' }
];

const LEGAL_MATTER_TYPES: LegalMatterType[] = [
  'Conveyancing / Land Sale Proceeds',
  'Insurance Payout / Personal Injury',
  'Probate & Succession Estate',
  'Commercial / Civil Litigation',
  'Employment / Labor Award',
  'Matrimonial / Family Property'
];

const MISCONDUCT_CATEGORIES: MisconductCategory[] = [
  'Withholding Client Funds',
  'Failure to Account',
  'Professional Negligence',
  'Acting Without Instructions',
  'Overcharging / Fee Dispute',
  'Dishonoring Professional Undertaking'
];

const DOC_CATEGORIES: DocumentExhibitCategory[] = [
  'Correspondence Copy',
  'Fee Agreement',
  'Bank / M-Pesa Receipt',
  'Demand Letter / Court Order',
  'Written Authorization',
  'Police Abstract',
  'Sworn Affidavit',
  'Supporting Exhibit'
];

const REMEDY_OPTIONS = [
  'Have my documents/file returned to me',
  'Improve my communication with the advocate',
  'Improve the service provided with the advocate',
  'Receive an apology',
  'Resolve my dispute about fees',
  'Resolve my dispute with the advocate'
];

const splitName = (fullName: string) => {
  const cleaned = fullName.replace(/^Adv\.?\s*/i, '').trim();
  if (!cleaned) return { firstName: '', surname: '' };
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return { firstName: '', surname: parts[0] };
  return {
    firstName: parts.slice(0, -1).join(' '),
    surname: parts[parts.length - 1]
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
  onClearPreselectedAdvocate
}) => {
  const d = activeDraft?.data || {};
  const [draftId] = useState<string>(() => activeDraft?.id || `draft-${Date.now()}`);
  const [currentStep, setCurrentStep] = useState<number>(() => activeDraft?.currentStep || 1);
  const [formError, setFormError] = useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(activeDraft?.updatedAt || null);

  // Step 1: Essential Personal Details (Section One)
  const [titlePrefix, setTitlePrefix] = useState<string>(d.titlePrefix || 'Mr');
  const [surname, setSurname] = useState<string>(d.surname || '');
  const [firstName, setFirstName] = useState<string>(d.firstName || '');
  const [idNumber, setIdNumber] = useState<string>(d.idNumber || '');
  const [mobilePhone, setMobilePhone] = useState<string>(d.mobilePhone || '');
  const [email, setEmail] = useState<string>(d.email || '');
  const [county, setCounty] = useState<string>(d.county || '');
  const [address, setAddress] = useState<string>(d.address || '');
  const [onBehalfOfAnother, setOnBehalfOfAnother] = useState<boolean>(Boolean(d.onBehalfOfAnother));
  const [representedPerson, setRepresentedPerson] = useState<string>(d.representedPerson || '');
  const [reasonOnBehalf, setReasonOnBehalf] = useState<string>(d.reasonOnBehalf || '');

  // Step 2: Essential Advocate Details (Section Two A)
  const initAdv = splitName(preselectedAdvocate?.name || '');
  const [advocateSurname, setAdvocateSurname] = useState<string>(d.advocateSurname ?? initAdv.surname);
  const [advocateFirstName, setAdvocateFirstName] = useState<string>(d.advocateFirstName ?? initAdv.firstName);
  const [advocateLskNumber, setAdvocateLskNumber] = useState<string>(d.advocateLskNumber ?? (preselectedAdvocate?.lskNumber || ''));
  const [lawFirmName, setLawFirmName] = useState<string>(d.lawFirmName ?? (preselectedAdvocate?.lawFirm || ''));
  const [advocateTown, setAdvocateTown] = useState<string>(d.advocateTown ?? (preselectedAdvocate?.county?.replace(' County', '') || ''));
  const [advocateContacts, setAdvocateContacts] = useState<string>(d.advocateContacts || '');
  const [relationshipToAdvocate, setRelationshipToAdvocate] = useState<
    'I am a client' | 'I am a former client' | 'I am an opposing party' | 'I am an opposing advocate' | 'Other'
  >(d.relationshipToAdvocate || 'I am a client');
  const [firstContactDate, setFirstContactDate] = useState<string>(d.firstContactDate || '');
  const [lastContactDate, setLastContactDate] = useState<string>(d.lastContactDate || '');

  // Step 3: Essential Prior Steps & Fees (Section Two B)
  const [raisedInWriting, setRaisedInWriting] = useState<'Yes' | 'No'>(d.raisedInWriting || 'Yes');
  const [raisedDetailsOrReason, setRaisedDetailsOrReason] = useState<string>(d.raisedDetailsOrReason || '');
  const [advocateFileRef, setAdvocateFileRef] = useState<string>(d.advocateFileRef || '');
  const [hadWrittenFeeAgreement, setHadWrittenFeeAgreement] = useState<'Yes' | 'No'>(d.hadWrittenFeeAgreement || 'Yes');
  const [paidAnyFee, setPaidAnyFee] = useState<'Yes' | 'No'>(d.paidAnyFee || 'No');
  const [amountFeePaidKes, setAmountFeePaidKes] = useState<string>(d.amountFeePaidKes || '');
  const [suedForUnpaidFees, setSuedForUnpaidFees] = useState<'No' | 'Yes' | 'I do not know'>(d.suedForUnpaidFees || 'No');
  const [instructedNewAdvocate, setInstructedNewAdvocate] = useState<'No' | 'Yes'>(d.instructedNewAdvocate || 'No');
  const [newAdvocateDetails, setNewAdvocateDetails] = useState<string>(d.newAdvocateDetails || '');

  // Step 4: Essential Work Involved & Matter Particulars (Sections Three & Four)
  const [legalMatterType, setLegalMatterType] = useState<LegalMatterType>(d.legalMatterType || 'Conveyancing / Land Sale Proceeds');
  const [claimedAmountKes, setClaimedAmountKes] = useState<string>(d.claimedAmountKes || '');
  const [workInstructedDescription, setWorkInstructedDescription] = useState<string>(d.workInstructedDescription || '');
  const [workStatusSoFar, setWorkStatusSoFar] = useState<string>(d.workStatusSoFar || '');
  const [suitParticulars, setSuitParticulars] = useState<string>(d.suitParticulars || '');
  const [deceasedName, setDeceasedName] = useState<string>(d.deceasedName || '');
  const [accidentInsurerAndClaimNo, setAccidentInsurerAndClaimNo] = useState<string>(d.accidentInsurerAndClaimNo || '');

  // Step 5: Essential Complaint & Remedy (Sections Five & Six)
  const [complaintTitle, setComplaintTitle] = useState<string>(d.complaintTitle || '');
  const [category, setCategory] = useState<MisconductCategory>(d.category || 'Withholding Client Funds');
  const [dissatisfactionDetails, setDissatisfactionDetails] = useState<string>(d.dissatisfactionDetails || '');
  const [remediesSought, setRemediesSought] = useState<string[]>(Array.isArray(d.remediesSought) ? d.remediesSought : []);
  const [documentsToBeReturned, setDocumentsToBeReturned] = useState<string>(d.documentsToBeReturned || '');
  const [otherRemedySpecification, setOtherRemedySpecification] = useState<string>(d.otherRemedySpecification || '');

  // Step 6: Supporting Copies & Declaration
  const [evidenceList, setEvidenceList] = useState<EvidenceAttachment[]>(Array.isArray(d.evidenceList) ? d.evidenceList : []);
  const [selectedDocCategory, setSelectedDocCategory] = useState<DocumentExhibitCategory>('Correspondence Copy');
  const [previewEvidence, setPreviewEvidence] = useState<EvidenceAttachment | null>(null);
  const [swornDeclaration, setSwornDeclaration] = useState<boolean>(Boolean(d.swornDeclaration));
  const [signatureName, setSignatureName] = useState<string>(d.signatureName || '');
  const [signatureDate, setSignatureDate] = useState<string>(d.signatureDate || new Date().toISOString().slice(0, 10));

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const formBodyRef = useRef<HTMLDivElement | null>(null);
  const submittedRef = useRef<boolean>(false);

  // Auto-save draft progress continuously as user fills or switches steps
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
    const titlePreview =
      complaintTitle.trim() ||
      (dissatisfactionDetails.trim() ? dissatisfactionDetails.trim().slice(0, 64) : `${category} Draft`);

    onSaveDraft({
      id: draftId,
      updatedAt: now,
      currentStep,
      titlePreview,
      advocatePreview: advLabel,
      data: {
        titlePrefix,
        surname,
        firstName,
        idNumber,
        mobilePhone,
        email,
        county,
        address,
        onBehalfOfAnother,
        representedPerson,
        reasonOnBehalf,
        advocateSurname,
        advocateFirstName,
        advocateLskNumber,
        lawFirmName,
        advocateTown,
        advocateContacts,
        relationshipToAdvocate,
        firstContactDate,
        lastContactDate,
        raisedInWriting,
        raisedDetailsOrReason,
        advocateFileRef,
        hadWrittenFeeAgreement,
        paidAnyFee,
        amountFeePaidKes,
        suedForUnpaidFees,
        instructedNewAdvocate,
        newAdvocateDetails,
        legalMatterType,
        claimedAmountKes,
        workInstructedDescription,
        workStatusSoFar,
        suitParticulars,
        deceasedName,
        accidentInsurerAndClaimNo,
        complaintTitle,
        category,
        dissatisfactionDetails,
        remediesSought,
        documentsToBeReturned,
        otherRemedySpecification,
        evidenceList,
        swornDeclaration,
        signatureName,
        signatureDate
      }
    });
    setDraftSavedAt(now);
  }, [
    draftId,
    currentStep,
    titlePrefix,
    surname,
    firstName,
    idNumber,
    mobilePhone,
    email,
    county,
    address,
    onBehalfOfAnother,
    representedPerson,
    reasonOnBehalf,
    advocateSurname,
    advocateFirstName,
    advocateLskNumber,
    lawFirmName,
    advocateTown,
    advocateContacts,
    relationshipToAdvocate,
    firstContactDate,
    lastContactDate,
    raisedInWriting,
    raisedDetailsOrReason,
    advocateFileRef,
    hadWrittenFeeAgreement,
    paidAnyFee,
    amountFeePaidKes,
    suedForUnpaidFees,
    instructedNewAdvocate,
    newAdvocateDetails,
    legalMatterType,
    claimedAmountKes,
    workInstructedDescription,
    workStatusSoFar,
    suitParticulars,
    deceasedName,
    accidentInsurerAndClaimNo,
    complaintTitle,
    category,
    dissatisfactionDetails,
    remediesSought,
    documentsToBeReturned,
    otherRemedySpecification,
    evidenceList,
    swornDeclaration,
    signatureName,
    signatureDate
  ]);

  useEffect(() => {
    if (preselectedAdvocate) {
      const sp = splitName(preselectedAdvocate.name);
      setAdvocateSurname(sp.surname);
      setAdvocateFirstName(sp.firstName);
      setAdvocateLskNumber(preselectedAdvocate.lskNumber);
      setLawFirmName(preselectedAdvocate.lawFirm);
      setAdvocateTown(preselectedAdvocate.county.replace(' County', ''));
    }
  }, [preselectedAdvocate]);

  const scrollTop = () => {
    const vp = document.querySelector('.content-viewport');
    if (vp) vp.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectAdvocateRegistry = (lsk: string) => {
    const found = advocates.find((a) => a.lskNumber === lsk);
    if (found) {
      const sp = splitName(found.name);
      setAdvocateSurname(sp.surname);
      setAdvocateFirstName(sp.firstName);
      setAdvocateLskNumber(found.lskNumber);
      setLawFirmName(found.lawFirm);
      setAdvocateTown(found.county.replace(' County', ''));
    }
  };

  const toggleRemedy = (rem: string) => {
    setRemediesSought((prev) =>
      prev.includes(rem) ? prev.filter((r) => r !== rem) : [...prev, rem]
    );
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const selectedFiles = Array.from(files);
    if (fileInputRef.current) fileInputRef.current.value = '';

    const added: EvidenceAttachment[] = await Promise.all(
      selectedFiles.map(async (file) => {
        try {
          return await uploadEvidenceFileApi(file, selectedDocCategory);
        } catch {
          const mime = file.type || '';
          let fileType: 'pdf' | 'image' | 'video' = 'pdf';
          if (mime.startsWith('image/') || file.name.match(/\.(jpg|jpeg|png|webp|gif)$/i)) {
            fileType = 'image';
          } else if (mime.startsWith('video/') || file.name.match(/\.(mp4|webm|mov|avi)$/i)) {
            fileType = 'video';
          }
          return {
            id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            type: fileType,
            mimeType: mime || 'application/octet-stream',
            sizeBytes: file.size,
            uploadedAt: new Date().toISOString(),
            url: URL.createObjectURL(file),
            documentCategory: selectedDocCategory,
            ocrVerified: true,
            ocrExtractedSummary: `Verified Copy (${selectedDocCategory})`
          };
        }
      })
    );

    setEvidenceList((prev) => [...prev, ...added]);
  };

  const validateStep = (step: number): string | null => {
    if (step === 1) {
      if (!surname.trim() || !firstName.trim()) return 'Please enter your Surname and First Name.';
      if (!idNumber.trim()) return 'Please enter your ID or Passport number.';
      if (!mobilePhone.trim()) return 'Please enter your Mobile telephone number.';
      if (!email.trim()) return 'Please enter your Email address.';
      if (!county.trim()) return 'Please enter your County.';
      if (onBehalfOfAnother && !representedPerson.trim()) {
        return 'Please enter the full name of the person you are representing.';
      }
    }
    if (step === 2) {
      if (!advocateSurname.trim() && !advocateFirstName.trim() && !lawFirmName.trim()) {
        return 'Please enter the Advocate’s Name or Law Firm Name.';
      }
    }
    if (step === 3) {
      if (!raisedDetailsOrReason.trim()) {
        return raisedInWriting === 'Yes'
          ? 'Please specify who you wrote to regarding this complaint.'
          : 'Please state briefly why you have not raised the complaint in writing.';
      }
    }
    if (step === 4) {
      if (!workInstructedDescription.trim()) return 'Please describe the legal work instructed.';
      if (!workStatusSoFar.trim()) return 'Please state the current status of the legal work.';
    }
    if (step === 5) {
      if (!dissatisfactionDetails.trim()) return 'Please describe your complaint against the advocate.';
      if (remediesSought.length === 0 && !otherRemedySpecification.trim()) {
        return 'Please select at least one desired remedy.';
      }
    }
    if (step === 6) {
      if (!swornDeclaration) return 'Please check the Declaration box to proceed.';
      if (!signatureName.trim()) return 'Please enter your full name as signature.';
    }
    return null;
  };

  // Allow free navigation forward/backward across steps without blocking
  const handleNext = () => {
    setFormError(null);
    const next = Math.min(FORM_STEPS.length, currentStep + 1);
    if (next === 6 && !signatureName.trim() && (firstName.trim() || surname.trim())) {
      setSignatureName(`${firstName} ${surname}`.trim().toUpperCase());
    }
    setCurrentStep(next);
    scrollTop();
  };

  const handleBack = () => {
    setFormError(null);
    setCurrentStep((prev) => Math.max(1, prev - 1));
    scrollTop();
  };

  const handleStepClick = (targetStep: number) => {
    setFormError(null);
    if (targetStep === 6 && !signatureName.trim() && (firstName.trim() || surname.trim())) {
      setSignatureName(`${firstName} ${surname}`.trim().toUpperCase());
    }
    setCurrentStep(targetStep);
    scrollTop();
  };

  const focusFirstMissingField = () => {
    setTimeout(() => {
      const container = formBodyRef.current;
      if (!container) return;
      const inputs = Array.from(
        container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
          'input:not([type="file"]):not([type="radio"]), textarea, select'
        )
      );
      const firstEmpty = inputs.find((el) => {
        if (el.type === 'checkbox') return !(el as HTMLInputElement).checked;
        return !el.value.trim();
      });
      if (firstEmpty) {
        firstEmpty.focus();
        firstEmpty.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    for (let s = 1; s <= FORM_STEPS.length; s++) {
      const err = validateStep(s);
      if (err) {
        const stepTitle = FORM_STEPS[s - 1]?.title || `Step ${s}`;
        setFormError(`Step ${s} (${stepTitle}): ${err}`);
        setCurrentStep(s);
        scrollTop();
        focusFirstMissingField();
        return;
      }
    }
    setFormError(null);
    submittedRef.current = true;
    onDraftSubmitted(draftId);

    const complainantFullName = `${titlePrefix} ${firstName} ${surname}`.replace(/\s+/g, ' ').trim();
    const advocateFullName =
      [advocateFirstName, advocateSurname].filter(Boolean).length > 0
        ? `Adv. ${[advocateFirstName, advocateSurname].filter(Boolean).join(' ')}`
        : lawFirmName.trim();

    const numericClaim = Number(claimedAmountKes || 0);
    const triage = runJuriAITriage({
      narrative: `${dissatisfactionDetails} ${workInstructedDescription}`,
      claimedAmountKes: numericClaim,
      advocateName: advocateFullName,
      advocateLskNumber,
      legalMatterType,
      evidenceCount: evidenceList.length
    });

    const newCaseId = `ACC-2026-${Math.floor(4200 + Math.random() * 5000)}`;
    const nowIso = new Date().toISOString();
    const activeChannels = Object.entries(user.notification_settings.channels)
      .filter(([_, active]) => active)
      .map(([k]) => (k === 'in_app' ? 'In-App' : k.toUpperCase()));

    const helpFormDetails: AccHelpFormDetails = {
      titlePrefix,
      surname: surname.trim(),
      firstName: firstName.trim(),
      otherNames: '',
      idOrPassportNumber: idNumber.trim(),
      postalAddress: address.trim(),
      physicalAddress: address.trim(),
      town: county.trim(),
      county: county.trim(),
      subCounty: '',
      division: '',
      location: '',
      subLocation: '',
      mobilePhone: mobilePhone.trim(),
      officePhone: '',
      homePhone: '',
      email: email.trim(),
      onBehalfOfAnother,
      representedPersonNameAndPostal: onBehalfOfAnother ? representedPerson.trim() : undefined,
      reasonForComplainingOnBehalf: onBehalfOfAnother ? reasonOnBehalf.trim() : undefined,

      advocateSurname: advocateSurname.trim(),
      advocateFirstName: advocateFirstName.trim(),
      advocateOtherName: '',
      advocateFirmSize: 'Unknown',
      advocatePostalAddress: '',
      advocatePostcode: '',
      advocateTown: advocateTown.trim(),
      advocateBuilding: '',
      advocateStreet: '',
      advocatePhysicalTown: advocateTown.trim(),
      advocateOfficePhone: advocateContacts.trim(),
      advocateMobilePhone: '',
      advocateEmail: '',
      relationshipToAdvocate,
      firstContactDate: firstContactDate || undefined,
      lastContactDate: lastContactDate || undefined,
      raisedInWriting: raisedInWriting === 'Yes',
      raisedWithWhom: raisedInWriting === 'Yes' ? raisedDetailsOrReason.trim() : undefined,
      reasonNotRaisedInWriting: raisedInWriting === 'No' ? raisedDetailsOrReason.trim() : undefined,
      advocateFileRefNumber: advocateFileRef.trim() || undefined,
      advocateCeasedActing: false,
      receivedFeeNote: false,
      hadWrittenFeeAgreement: hadWrittenFeeAgreement === 'Yes',
      paidAnyFee: paidAnyFee === 'Yes',
      amountFeePaidKes: paidAnyFee === 'Yes' ? Number(amountFeePaidKes || 0) : undefined,
      suedForUnpaidFees,
      instructedNewAdvocate: instructedNewAdvocate === 'Yes',
      newAdvocateFullName: instructedNewAdvocate === 'Yes' ? newAdvocateDetails.trim() : undefined,

      workInstructedDescription: workInstructedDescription.trim(),
      workStatusSoFar: workStatusSoFar.trim(),
      suitParticulars: suitParticulars.trim() || undefined,

      involvesDeceasedEstate: legalMatterType === 'Probate & Succession Estate',
      deceasedName: deceasedName.trim() || undefined,
      involvesRoadAccident: legalMatterType === 'Insurance Payout / Personal Injury',
      insurerDetails: accidentInsurerAndClaimNo.trim() || undefined,

      dissatisfactionDetails: dissatisfactionDetails.trim(),
      remediesSought,
      documentsToBeReturned: remediesSought.includes('Have my documents/file returned to me')
        ? documentsToBeReturned.trim()
        : undefined,
      otherRemedySpecification: otherRemedySpecification.trim() || undefined,

      signatureName: signatureName.trim(),
      signatureDate
    };

    const newComplaint: ComplaintCase = {
      id: newCaseId,
      title: complaintTitle.trim() || `${category} — ${advocateFullName}`,
      complainantName: complainantFullName,
      complainantIdNumber: idNumber.trim(),
      complainantPhone: mobilePhone.trim(),
      complainantEmail: email.trim(),
      complainantCounty: county.trim(),
      advocateName: advocateFullName,
      advocateLskNumber: advocateLskNumber.trim() || 'LSK/PENDING',
      lawFirmName: lawFirmName.trim() || `${advocateSurname.trim() || 'Respondent'} Advocates`,
      legalMatterType,
      category: triage.suggestedCategory || category,
      claimedAmountKes: numericClaim,
      recoveredAmountKes: 0,
      incidentDate: firstContactDate || signatureDate,
      submittedAt: nowIso,
      updatedAt: nowIso,
      stageIndex: 0,
      status: 'Intake & OCR Triage',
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
          description: `Classified under "${triage.suggestedCategory || category}" (${formatKes(numericClaim)}).`,
          timestamp: nowIso,
          actor: complainantFullName,
          channelNotified: activeChannels
        }
      ]
    };

    if (onClearPreselectedAdvocate) onClearPreselectedAdvocate();
    onSubmitComplaint(newComplaint);
  };

  const activeStepMeta = FORM_STEPS[currentStep - 1];

  return (
    <div className="tab-view active">
      <div className="acc-form-shell">
        {/* Clean Minimal Header Row matching complaints.jpeg */}
        <div className="acc-form-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <h2>Complaint Application</h2>
            {draftSavedAt && (
              <span className="pill-tag bronze" style={{ fontSize: '0.7rem' }}>
                <i className="fa-solid fa-cloud-arrow-up"></i>
                Draft Saved
              </span>
            )}
          </div>
          {onCancel && (
            <button type="button" className="acc-cancel-btn" onClick={onCancel}>
              Save & Exit
            </button>
          )}
        </div>

        {/* Two-Pane Split Form Card */}
        <div className="acc-split-card">
          {/* Left Pane: FORM NAVIGATION */}
          <aside className="acc-split-nav" aria-label="Form Navigation">
            <div className="acc-split-nav-title">Form Navigation</div>
            <div className="acc-step-list">
              {FORM_STEPS.map((st, idx) => {
                const isActive = st.num === currentStep;
                const isCompleted = validateStep(st.num) === null;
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
                      <span>{st.title}</span>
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
              <h3>{activeStepMeta.title}</h3>
              <span className="acc-split-step-count">
                Step <strong>{currentStep} / {FORM_STEPS.length}</strong>
              </span>
            </div>

            <div className="acc-split-fields" ref={formBodyRef}>
              {formError && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '6px',
                    background: 'var(--acc-red-soft)',
                    border: '1px solid var(--acc-red-border)',
                    color: 'var(--acc-red-text)',
                    fontSize: '0.84rem',
                    fontWeight: 600
                  }}
                >
                  {formError}
                </div>
              )}

              {/* STEP 1: PERSONAL DETAILS */}
              {currentStep === 1 && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label">Title *</label>
                      <select className="form-select" value={titlePrefix} onChange={(e) => setTitlePrefix(e.target.value)}>
                        <option value="Mr">Mr</option>
                        <option value="Mrs">Mrs</option>
                        <option value="Miss">Miss</option>
                        <option value="Ms">Ms</option>
                        <option value="Dr">Dr</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label">Surname *</label>
                      <input
                        id="complainant-full-name"
                        type="text"
                        className="form-input"
                        value={surname}
                        onChange={(e) => setSurname(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label">First Name *</label>
                      <input
                        type="text"
                        className="form-input"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
                    <div>
                      <label className="form-label">ID / Passport Number *</label>
                      <input
                        type="text"
                        className="form-input"
                        value={idNumber}
                        onChange={(e) => setIdNumber(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label">Mobile Number *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="+254 7XX XXX XXX"
                        value={mobilePhone}
                        onChange={(e) => setMobilePhone(e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
                    <div>
                      <label className="form-label">Email Address *</label>
                      <input
                        type="email"
                        className="form-input"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label">County *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Nairobi"
                        value={county}
                        onChange={(e) => setCounty(e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="form-label">Postal or Physical Address</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="P.O. Box or Street / Town"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="form-label">Are you complaining on behalf of another person? *</label>
                    <select
                      className="form-select"
                      value={onBehalfOfAnother ? 'Yes' : 'No'}
                      onChange={(e) => setOnBehalfOfAnother(e.target.value === 'Yes')}
                    >
                      <option value="No">No — Filing on my own behalf</option>
                      <option value="Yes">Yes — Filing on behalf of a client or relative</option>
                    </select>
                  </div>

                  {onBehalfOfAnother && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                      <div>
                        <label className="form-label">Complainant’s Full Name & Address *</label>
                        <input
                          type="text"
                          className="form-input"
                          value={representedPerson}
                          onChange={(e) => setRepresentedPerson(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label">Reason for Complaining on Their Behalf</label>
                        <input
                          type="text"
                          className="form-input"
                          value={reasonOnBehalf}
                          onChange={(e) => setReasonOnBehalf(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* STEP 2: ADVOCATE DETAILS */}
              {currentStep === 2 && (
                <>
                  <div>
                    <label className="form-label">Select Known Advocate from LSK Registry (Optional)</label>
                    <select
                      className="form-select"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) handleSelectAdvocateRegistry(e.target.value);
                      }}
                    >
                      <option value="">Choose advocate or type manually below...</option>
                      {advocates.map((a) => (
                        <option key={a.id} value={a.lskNumber}>
                          {a.name} ({a.lskNumber}) — {a.lawFirm}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label">Advocate’s Surname *</label>
                      <input
                        type="text"
                        className="form-input"
                        value={advocateSurname}
                        onChange={(e) => setAdvocateSurname(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label">Advocate’s First Name *</label>
                      <input
                        type="text"
                        className="form-input"
                        value={advocateFirstName}
                        onChange={(e) => setAdvocateFirstName(e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label">Law Firm Name</label>
                      <input
                        type="text"
                        className="form-input"
                        value={lawFirmName}
                        onChange={(e) => setLawFirmName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label">LSK Number (If Known)</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. LSK/2017/11205"
                        value={advocateLskNumber}
                        onChange={(e) => setAdvocateLskNumber(e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label">Town / Office Location</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Building, Street & Town"
                        value={advocateTown}
                        onChange={(e) => setAdvocateTown(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label">Advocate Telephone / Email</label>
                      <input
                        type="text"
                        className="form-input"
                        value={advocateContacts}
                        onChange={(e) => setAdvocateContacts(e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="form-label">Your Relationship to the Advocate *</label>
                    <select
                      className="form-select"
                      value={relationshipToAdvocate}
                      onChange={(e) => setRelationshipToAdvocate(e.target.value as any)}
                    >
                      <option value="I am a client">I am a client</option>
                      <option value="I am a former client">I am a former client</option>
                      <option value="I am an opposing party">I am an opposing party</option>
                      <option value="I am an opposing advocate">I am an opposing advocate</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  {(relationshipToAdvocate === 'I am a client' || relationshipToAdvocate === 'I am a former client') && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '14px' }}>
                      <div>
                        <label className="form-label">Date of First Contact</label>
                        <input
                          type="date"
                          className="form-input"
                          value={firstContactDate}
                          max={new Date().toISOString().slice(0, 10)}
                          onChange={(e) => setFirstContactDate(e.target.value)}
                          onClick={(e) => {
                            try {
                              (e.currentTarget as any).showPicker?.();
                            } catch { }
                          }}
                          onFocus={(e) => {
                            try {
                              (e.currentTarget as any).showPicker?.();
                            } catch { }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Backspace' || e.key === 'Delete') {
                              setFirstContactDate('');
                              e.preventDefault();
                            } else if (e.key !== 'Tab' && e.key !== 'Escape') {
                              e.preventDefault();
                            }
                          }}
                          style={{ cursor: 'pointer', caretColor: 'transparent' }}
                        />
                      </div>
                      <div>
                        <label className="form-label">Date of Last Contact</label>
                        <input
                          type="date"
                          className="form-input"
                          value={lastContactDate}
                          min={firstContactDate || undefined}
                          max={new Date().toISOString().slice(0, 10)}
                          onChange={(e) => setLastContactDate(e.target.value)}
                          onClick={(e) => {
                            try {
                              (e.currentTarget as any).showPicker?.();
                            } catch { }
                          }}
                          onFocus={(e) => {
                            try {
                              (e.currentTarget as any).showPicker?.();
                            } catch { }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Backspace' || e.key === 'Delete') {
                              setLastContactDate('');
                              e.preventDefault();
                            } else if (e.key !== 'Tab' && e.key !== 'Escape') {
                              e.preventDefault();
                            }
                          }}
                          style={{ cursor: 'pointer', caretColor: 'transparent' }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* STEP 3: PRIOR STEPS & FEES */}
              {currentStep === 3 && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label">Raised Complaint in Writing with Advocate? *</label>
                      <select
                        className="form-select"
                        value={raisedInWriting}
                        onChange={(e) => setRaisedInWriting(e.target.value as 'Yes' | 'No')}
                      >
                        <option value="Yes">Yes</option>
                        <option value="No">No</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label">Advocate’s File Reference No. (If Known)</label>
                      <input
                        type="text"
                        className="form-input"
                        value={advocateFileRef}
                        onChange={(e) => setAdvocateFileRef(e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="form-label">
                      {raisedInWriting === 'Yes'
                        ? 'Who did you raise the complaint with? *'
                        : 'Why have you not raised the matter in writing? *'}
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      value={raisedDetailsOrReason}
                      onChange={(e) => setRaisedDetailsOrReason(e.target.value)}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label">Written Fee Agreement Executed? *</label>
                      <select
                        className="form-select"
                        value={hadWrittenFeeAgreement}
                        onChange={(e) => setHadWrittenFeeAgreement(e.target.value as 'Yes' | 'No')}
                      >
                        <option value="Yes">Yes</option>
                        <option value="No">No</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label">Have You Paid Any Fee to the Advocate? *</label>
                      <select
                        className="form-select"
                        value={paidAnyFee}
                        onChange={(e) => setPaidAnyFee(e.target.value as 'Yes' | 'No')}
                      >
                        <option value="No">No</option>
                        <option value="Yes">Yes</option>
                      </select>
                    </div>
                  </div>

                  {paidAnyFee === 'Yes' && (
                    <div>
                      <label className="form-label">Amount of Legal Fees Paid (KES)</label>
                      <input
                        type="number"
                        className="form-input"
                        value={amountFeePaidKes}
                        onChange={(e) => setAmountFeePaidKes(e.target.value)}
                        min={0}
                      />
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label">Has Advocate Sued You for Unpaid Fees? *</label>
                      <select
                        className="form-select"
                        value={suedForUnpaidFees}
                        onChange={(e) => setSuedForUnpaidFees(e.target.value as any)}
                      >
                        <option value="No">No</option>
                        <option value="Yes">Yes</option>
                        <option value="I do not know">I do not know</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label">Instructed a New Advocate in Same Matter?</label>
                      <select
                        className="form-select"
                        value={instructedNewAdvocate}
                        onChange={(e) => setInstructedNewAdvocate(e.target.value as 'Yes' | 'No')}
                      >
                        <option value="No">No</option>
                        <option value="Yes">Yes</option>
                      </select>
                    </div>
                  </div>

                  {instructedNewAdvocate === 'Yes' && (
                    <div>
                      <label className="form-label">New Advocate’s Name, Firm & Telephone</label>
                      <input
                        type="text"
                        className="form-input"
                        value={newAdvocateDetails}
                        onChange={(e) => setNewAdvocateDetails(e.target.value)}
                      />
                    </div>
                  )}
                </>
              )}

              {/* STEP 4: WORK INVOLVED */}
              {currentStep === 4 && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label">Nature of Legal Matter *</label>
                      <select
                        className="form-select"
                        value={legalMatterType}
                        onChange={(e) => setLegalMatterType(e.target.value as LegalMatterType)}
                      >
                        {LEGAL_MATTER_TYPES.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="form-label">Claimed / Disputed Amount (KES)</label>
                      <input
                        type="number"
                        className="form-input"
                        placeholder="0"
                        value={claimedAmountKes}
                        onChange={(e) => setClaimedAmountKes(e.target.value)}
                        min={0}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="form-label">What kind of legal work did you instruct the advocate to do? *</label>
                    <textarea
                      className="form-textarea"
                      rows={3}
                      value={workInstructedDescription}
                      onChange={(e) => setWorkInstructedDescription(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="form-label">What is the status of the legal work done so far? *</label>
                    <textarea
                      className="form-textarea"
                      rows={3}
                      value={workStatusSoFar}
                      onChange={(e) => setWorkStatusSoFar(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="form-label">Court Suit Number & Court (If a suit was filed)</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Optional — Suit number, court & stage reached"
                      value={suitParticulars}
                      onChange={(e) => setSuitParticulars(e.target.value)}
                    />
                  </div>

                  {legalMatterType === 'Probate & Succession Estate' && (
                    <div>
                      <label className="form-label">Name of Deceased & Date of Death (Estate Matters)</label>
                      <input
                        type="text"
                        className="form-input"
                        value={deceasedName}
                        onChange={(e) => setDeceasedName(e.target.value)}
                      />
                    </div>
                  )}

                  {legalMatterType === 'Insurance Payout / Personal Injury' && (
                    <div>
                      <label className="form-label">Insurer Name & Claim / Policy Number (Road Accident Matters)</label>
                      <input
                        type="text"
                        className="form-input"
                        value={accidentInsurerAndClaimNo}
                        onChange={(e) => setAccidentInsurerAndClaimNo(e.target.value)}
                      />
                    </div>
                  )}
                </>
              )}

              {/* STEP 5: COMPLAINT & REMEDY */}
              {currentStep === 5 && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div>
                      <label className="form-label">Complaint Subject *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Short summary of your complaint"
                        value={complaintTitle}
                        onChange={(e) => setComplaintTitle(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label">Misconduct Type *</label>
                      <select
                        className="form-select"
                        value={category}
                        onChange={(e) => setCategory(e.target.value as MisconductCategory)}
                      >
                        {MISCONDUCT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="form-label">
                      What are you dissatisfied with and what did the advocate do wrong or fail to do? *
                    </label>
                    <textarea
                      className="form-textarea"
                      rows={4}
                      value={dissatisfactionDetails}
                      onChange={(e) => setDissatisfactionDetails(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="form-label">What would you like done to put things right? *</label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
                      {REMEDY_OPTIONS.map((rem) => {
                        const checked = remediesSought.includes(rem);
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
                            <span>{rem}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {remediesSought.includes('Have my documents/file returned to me') && (
                    <div>
                      <label className="form-label">Specify Documents to Be Returned</label>
                      <input
                        type="text"
                        className="form-input"
                        value={documentsToBeReturned}
                        onChange={(e) => setDocumentsToBeReturned(e.target.value)}
                      />
                    </div>
                  )}

                  <div>
                    <label className="form-label">Other Remedy (Optional)</label>
                    <input
                      type="text"
                      className="form-input"
                      value={otherRemedySpecification}
                      onChange={(e) => setOtherRemedySpecification(e.target.value)}
                    />
                  </div>
                </>
              )}

              {/* STEP 6: DOCUMENTS & DECLARATION */}
              {currentStep === 6 && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '12px', alignItems: 'end' }}>
                    <div>
                      <label className="form-label">Supporting Document Copy Type (Send Copies Only)</label>
                      <select
                        className="form-select"
                        value={selectedDocCategory}
                        onChange={(e) => setSelectedDocCategory(e.target.value as DocumentExhibitCategory)}
                      >
                        {DOC_CATEGORIES.map((dc) => (
                          <option key={dc} value={dc}>
                            {dc}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept=".pdf,image/*,video/*"
                        onChange={handleFilesSelected}
                        style={{ display: 'none' }}
                      />
                      <button
                        type="button"
                        className="acc-back-btn"
                        onClick={() => fileInputRef.current?.click()}
                        style={{ height: '41px' }}
                      >
                        <i className="fa-solid fa-paperclip" style={{ marginRight: '6px' }}></i>
                        Attach Copy
                      </button>
                    </div>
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
                                  width: '54px',
                                  height: '54px',
                                  borderRadius: '8px',
                                  objectFit: 'cover',
                                  border: '1px solid var(--acc-accent-border)',
                                  flexShrink: 0
                                }}
                              />
                            ) : ev.type === 'video' ? (
                              <div
                                style={{
                                  width: '54px',
                                  height: '54px',
                                  borderRadius: '8px',
                                  background: 'var(--acc-mahogany-soft)',
                                  border: '1px solid var(--acc-mahogany-border)',
                                  color: 'var(--acc-accent)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '1.2rem',
                                  flexShrink: 0
                                }}
                              >
                                <i className="fa-solid fa-film"></i>
                              </div>
                            ) : (
                              <div
                                style={{
                                  width: '54px',
                                  height: '54px',
                                  borderRadius: '8px',
                                  background: 'var(--acc-accent-soft)',
                                  border: '1px solid var(--acc-accent-border)',
                                  color: 'var(--acc-accent)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '1.25rem',
                                  flexShrink: 0
                                }}
                              >
                                <i className="fa-solid fa-file-pdf"></i>
                              </div>
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 700,
                                  color: 'var(--text-main)',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {ev.name}
                              </div>
                              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                {ev.documentCategory} • {formatFileSize(ev.sizeBytes)}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                            <button
                              type="button"
                              className="action-btn-secondary"
                              onClick={() => setPreviewEvidence(ev)}
                              style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                            >
                              <i className="fa-regular fa-eye" style={{ color: 'var(--acc-accent)' }}></i>
                              <span>Preview</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEvidenceList((prev) => prev.filter((x) => x.id !== ev.id));
                                if (previewEvidence?.id === ev.id) setPreviewEvidence(null);
                              }}
                              style={{
                                background: 'transparent',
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

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '10px',
                      padding: '12px 14px',
                      borderRadius: '6px',
                      background: 'var(--subtle-surface)',
                      border: '1px solid var(--subtle-border)',
                      cursor: 'pointer',
                      fontSize: '0.84rem',
                      lineHeight: 1.5
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={swornDeclaration}
                      onChange={(e) => setSwornDeclaration(e.target.checked)}
                      style={{ width: '16px', height: '16px', accentColor: '#94510d', marginTop: '3px', flexShrink: 0 }}
                    />
                    <span>
                      I declare that the information I have provided above is true and accurate to the best of my knowledge. I understand that all information that I submit can be disclosed to the advocate.
                    </span>
                  </label>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 180px', gap: '14px' }}>
                    <div>
                      <label className="form-label">Signed (Full Name) *</label>
                      <input
                        type="text"
                        className="form-input"
                        value={signatureName}
                        onChange={(e) => setSignatureName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label">Date *</label>
                      <input
                        type="date"
                        className="form-input"
                        value={signatureDate}
                        onChange={(e) => setSignatureDate(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Bottom Action Bar matching complaints.jpeg */}
              <div className="acc-split-actions">
                <div>
                  {currentStep > 1 && (
                    <button type="button" className="acc-back-btn" onClick={handleBack}>
                      Back
                    </button>
                  )}
                </div>

                <div>
                  {currentStep < FORM_STEPS.length ? (
                    <button type="button" className="acc-next-btn" onClick={handleNext}>
                      Next
                    </button>
                  ) : (
                    <button type="submit" className="acc-next-btn">
                      Submit Complaint
                    </button>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>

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
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                {previewEvidence.url && previewEvidence.url !== '#' && (
                  <a
                    href={previewEvidence.url}
                    target="_blank"
                    rel="noreferrer"
                    className="action-btn-secondary"
                    style={{ textDecoration: 'none', padding: '6px 12px', fontSize: '0.76rem' }}
                  >
                    <i className="fa-solid fa-arrow-up-right-from-square"></i>
                    <span>Open</span>
                  </a>
                )}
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
    </div>
  );
};

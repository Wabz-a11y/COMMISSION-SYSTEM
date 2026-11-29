import {
  AdvocateRecord,
  CitizenProfile,
  ComplaintCase,
  DeliveryChannelSettings,
  DocumentExhibitCategory,
  EvidenceAttachment,
  SystemNotification,
  ToolExecutionRecord
} from '../types';

export const API_BASE_URL = (
  ((import.meta as any).env?.VITE_API_URL as string) || 'http://localhost:8000/api'
).replace(/\/+$/, '');

export const CITIZEN_TOKEN_STORAGE_KEY = 'acc_citizen_token_v1';
export const CITIZEN_USER_STORAGE_KEY = 'acc_citizen_user_v1';

export interface AuthCitizenUser {
  user_id: string;
  name: string;
  email: string;
  phone: string;
  national_id: string;
  county: string;
  role: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  createdAt?: string;
}

export function getStoredCitizenToken(): string | null {
  try {
    return localStorage.getItem(CITIZEN_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getStoredCitizenToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {})
  };
  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers
    });
  } catch {
    throw new Error('Unable to reach the ACC backend server. Please ensure the server is running.');
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const err: any = new Error(errBody.error || `API request failed (${res.status})`);
    err.status = res.status;
    err.data = errBody;
    throw err;
  }
  return res.json();
}

export interface CitizenRegisterResponse {
  requiresVerification: boolean;
  email: string;
  phone: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  message: string;
  devEmailToken?: string;
  devPhoneOtp?: string;
  token?: string;
  user?: AuthCitizenUser;
  profile?: CitizenProfile;
}

export async function citizenRegisterApi(payload: {
  fullName: string;
  email: string;
  phoneNumber: string;
  nationalId?: string;
  county?: string;
  password: string;
}): Promise<CitizenRegisterResponse> {
  return requestJson('/citizen/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export interface CitizenVerifyStepResponse {
  verified: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  email?: string;
  phone?: string;
  message?: string;
  token?: string;
  user?: AuthCitizenUser;
  profile?: CitizenProfile;
}

export async function citizenVerifyEmailLinkApi(
  email: string,
  token: string
): Promise<CitizenVerifyStepResponse> {
  return requestJson('/citizen/auth/verify-email-link', {
    method: 'POST',
    body: JSON.stringify({ email, token })
  });
}

export async function citizenVerifyOtpApi(payload: {
  email: string;
  phoneOtp: string;
}): Promise<CitizenVerifyStepResponse> {
  return requestJson('/citizen/auth/verify', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function citizenResendOtpApi(
  email: string,
  channel: 'both' | 'email' | 'phone' = 'both'
): Promise<{
  message: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  devEmailToken?: string;
  devPhoneOtp?: string;
}> {
  return requestJson('/citizen/auth/resend-otp', {
    method: 'POST',
    body: JSON.stringify({ email, channel })
  });
}

export async function citizenLoginApi(payload: {
  email: string;
  password: string;
}): Promise<{ token: string; user: AuthCitizenUser; profile: CitizenProfile }> {
  return requestJson('/citizen/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function citizenMeApi(
  token: string
): Promise<{ user: AuthCitizenUser; profile: CitizenProfile }> {
  return requestJson('/citizen/auth/me', {
    headers: { Authorization: `Bearer ${token}` }
  });
}

export async function citizenRequestPasswordResetApi(
  email: string
): Promise<{ message: string; devResetToken?: string }> {
  return requestJson('/citizen/auth/password-reset/request', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

export async function citizenConfirmPasswordResetApi(
  token: string,
  newPassword: string
): Promise<{ message: string }> {
  return requestJson('/citizen/auth/password-reset/confirm', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword })
  });
}

export async function fetchAllPortalData(): Promise<{
  complaints: ComplaintCase[];
  advocates: AdvocateRecord[];
  notifications: SystemNotification[];
  profile: CitizenProfile;
}> {
  const [compRes, advRes, notifRes, profRes] = await Promise.all([
    requestJson<{ complaints: ComplaintCase[] }>('/complaints'),
    requestJson<{ advocates: AdvocateRecord[] }>('/advocates'),
    requestJson<{ notifications: SystemNotification[] }>('/notifications'),
    requestJson<{ profile: CitizenProfile }>('/profile')
  ]);
  return {
    complaints: compRes.complaints,
    advocates: advRes.advocates,
    notifications: notifRes.notifications,
    profile: profRes.profile
  };
}

export async function createComplaintApi(
  payload: Partial<ComplaintCase>
): Promise<{ complaint: ComplaintCase; notification: SystemNotification }> {
  return requestJson('/complaints', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateComplaintApi(
  caseId: string,
  payload: Partial<ComplaintCase> & { notifyReason?: string; portal?: 'citizen' | 'commission' }
): Promise<{ complaint: ComplaintCase; notification: SystemNotification }> {
  return requestJson(`/complaints/${encodeURIComponent(caseId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function abandonComplaintApi(
  caseId: string,
  reason?: string
): Promise<{ complaint: ComplaintCase; notification: SystemNotification; channelsDispatched?: string[] }> {
  return requestJson(`/complaints/${encodeURIComponent(caseId)}/abandon`, {
    method: 'POST',
    body: JSON.stringify({ reason: reason || '' })
  });
}

export async function uploadEvidenceFileApi(
  file: File,
  documentCategory: DocumentExhibitCategory
): Promise<EvidenceAttachment> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('documentCategory', documentCategory);

  const res = await fetch(`${API_BASE_URL}/complaints/upload`, {
    method: 'POST',
    body: formData
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || 'Failed to upload evidence exhibit to backend');
  }
  const data = await res.json();
  return data.attachment as EvidenceAttachment;
}

export async function extractSignatureApi(
  file: File
): Promise<{ signatureDataUrl: string; sourceFileName: string; method: string }> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_BASE_URL}/complaints/extract-signature`, {
    method: 'POST',
    body: formData
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || 'Could not extract signature from file');
  }
  return res.json();
}

export async function refreshComplaintBriefApi(
  caseId: string
): Promise<{ complaint: ComplaintCase }> {
  return requestJson(`/complaints/${encodeURIComponent(caseId)}/refresh-brief`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export async function updateCitizenProfileApi(profile: CitizenProfile): Promise<CitizenProfile> {
  const data = await requestJson<{ profile: CitizenProfile }>('/profile', {
    method: 'PUT',
    body: JSON.stringify(profile)
  });
  return data.profile;
}

export async function toggleNotificationReadApi(id: string, read?: boolean): Promise<SystemNotification> {
  const data = await requestJson<{ notification: SystemNotification }>(
    `/notifications/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(read !== undefined ? { read } : {})
    }
  );
  return data.notification;
}

export async function deleteNotificationApi(id: string): Promise<void> {
  await requestJson(`/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function markAllNotificationsReadApi(): Promise<void> {
  await requestJson('/notifications/mark-all-read', { method: 'POST' });
}

export async function clearAllNotificationsApi(): Promise<void> {
  await requestJson('/notifications/clear', { method: 'DELETE' });
}

export async function dispatchTestNotificationApi(
  settings: DeliveryChannelSettings
): Promise<SystemNotification> {
  const data = await requestJson<{ notification: SystemNotification }>('/notifications/test', {
    method: 'POST',
    body: JSON.stringify({ settings })
  });
  return data.notification;
}

export async function askJuriAgentApi(
  query: string,
  portal: 'citizen' | 'commission' = 'citizen',
  history?: { sender: 'user' | 'ai'; text: string }[],
  language?: DeliveryChannelSettings['language']
): Promise<{
  answer: string;
  toolsUsed: ToolExecutionRecord[];
  suggestions: string[];
}> {
  return requestJson('/agent/chat', {
    method: 'POST',
    body: JSON.stringify({ query, portal, history: history || [], language })
  });
}

export interface LskCertificateYear {
  year: string;
  status: 'Active' | 'Inactive';
  practiceRefNo: string;
  cpdPoints: number;
  placeOfWork?: string;
}

export interface LskLiveAdvocate {
  id: string;
  name: string;
  otherName?: string;
  p105Number: string;
  lskNumber: string;
  practiceNumber: string;
  lawFirm: string;
  town: string;
  physicalAddress: string;
  building?: string;
  street?: string;
  postalAddress: string;
  postalCode?: string;
  practicingYear: number | string;
  practicingStatus: string;
  specialDesignation?: string;
  thumb?: string;
  specialties: string[];
  certificateHistory: LskCertificateYear[];
  accActiveComplaints: number;
  accResolvedComplaints: number;
  repeatOffenderFlag: boolean;
}

export interface LskLiveSearchResponse {
  source: string;
  query: string;
  page: number;
  total: number;
  lastPage: number;
  advocates: LskLiveAdvocate[];
  message?: string;
  error?: string;
}

export async function searchLskAdvocatesApi(
  query: string,
  page = 1
): Promise<LskLiveSearchResponse> {
  const params = new URLSearchParams({
    q: query.trim(),
    page: String(page)
  });
  return requestJson<LskLiveSearchResponse>(`/advocates/lsk-search?${params.toString()}`);
}

export interface LskVerificationMeta {
  verified: boolean;
  source?: string;
  matchedName?: string;
  p105Number?: string;
  practiceNumber?: string;
  lskNumber?: string;
  lawFirm?: string;
  town?: string;
  practicingStatus?: string;
  practicingYear?: string;
  specialties?: string[];
  checkedAt?: string;
}

export interface CertificateRequestRecord {
  id: string;
  verificationCode: string;
  advocateName: string;
  lskNumber: string;
  lawFirm?: string;
  email?: string;
  phone?: string;
  purpose: string;
  status: 'Pending' | 'Approved' | 'Declined';
  autoScreeningEligible: boolean;
  autoScreeningNote: string;
  activeComplaintsCount: number;
  activeCaseIds?: string[];
  lskVerification?: LskVerificationMeta;
  requestedAt: string;
  issuedAt?: string | null;
  reviewedBy?: string | null;
  reviewNote?: string;
}

export async function checkDuplicateComplaintApi(payload: {
  complainantIdNumber: string;
  advocateLskNumber?: string;
  advocateName?: string;
}): Promise<{
  isDuplicate: boolean;
  duplicateWarning: { possibleDuplicateOf: string; reason: string } | null;
  lskVerification?: LskVerificationMeta;
}> {
  return requestJson('/complaints/check-duplicate', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function requestCertificateApi(payload: {
  advocateName: string;
  lskNumber: string;
  lawFirm?: string;
  email?: string;
  phone?: string;
  purpose?: string;
}): Promise<{
  certificate: CertificateRequestRecord;
  channelsDispatched?: string[];
  lskVerification?: LskVerificationMeta;
}> {
  return requestJson('/certificates', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function verifyCertificateApi(code: string): Promise<{
  valid: boolean;
  status?: string;
  message: string;
  certificate?: Partial<CertificateRequestRecord>;
}> {
  return requestJson(`/certificates/verify/${encodeURIComponent(code.trim())}`);
}

export async function fetchJuriVoiceSessionApi(): Promise<{
  configured: boolean;
  signedUrl: string | null;
  agentId: string | null;
  error?: string;
}> {
  return requestJson('/agent/voice-session');
}

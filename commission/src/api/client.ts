import {
  AdvocateRecord,
  ComplaintCase,
  DocumentExhibitCategory,
  EvidenceAttachment,
  ToolExecutionRecord
} from '../types';

export const API_BASE_URL = (
  ((import.meta as any).env?.VITE_API_URL as string) || 'http://localhost:8000/api'
).replace(/\/+$/, '');

export type CommissionPermission =
  | 'overview'
  | 'cases'
  | 'adr'
  | 'advocates'
  | 'audit'
  | 'juri_counsel'
  | 'team';

export interface CommissionStaff {
  id: string;
  email: string;
  name: string;
  phone?: string;
  role: string;
  department: string;
  access_level?: 'readonly' | 'standard' | 'manager' | 'full';
  is_main_admin?: boolean;
  permissions?: CommissionPermission[];
  status?: 'active' | 'suspended';
  createdAt?: string;
  assignedBy?: string;
}

export interface CommissionRole {
  id: string;
  name: string;
  description: string;
  access_level: 'readonly' | 'standard' | 'manager' | 'full';
  permissions: CommissionPermission[];
  is_system?: boolean;
  createdBy?: string;
  createdAt?: string;
}

export function staffHasPermission(staff: CommissionStaff | null, perm: CommissionPermission): boolean {
  if (!staff) return false;
  if (staff.is_main_admin || staff.access_level === 'full') return true;
  return Array.isArray(staff.permissions) && staff.permissions.includes(perm);
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  portal: 'citizen' | 'commission';
  action: string;
  caseId?: string;
  summary: string;
}

export interface CommissionAnalytics {
  kpis: {
    totalCases: number;
    activeCases: number;
    resolvedCases: number;
    criticalCases: number;
    adrEligibleCases: number;
    ihadrScheduled?: number;
    ihadrSettled?: number;
    tribunalFiled?: number;
    totalClaimedKes: number;
    totalRecoveredKes: number;
    repeatOffendersCount: number;
  };
  stageDistribution: {
    stageIndex: number;
    label: string;
    shortLabel: string;
    count: number;
  }[];
  ageingBuckets?: { bucket: string; count: number }[];
  counselWorkload?: { counsel: string; active: number; resolved: number; total: number }[];
  byCounty?: { county: string; count: number }[];
  byMisconductCategory?: { category: string; count: number }[];
  goodStandingStats?: { totalRequests: number; approved: number; declined: number; pending: number };
  auditLogs: AuditLogEntry[];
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
  lskVerification?: {
    verified: boolean;
    matchedName?: string;
    p105Number?: string;
    practiceNumber?: string;
    lawFirm?: string;
    town?: string;
    practicingStatus?: string;
    practicingYear?: string;
  };
  requestedAt: string;
  issuedAt?: string | null;
  reviewedBy?: string | null;
  reviewNote?: string;
}

async function requestJson<T>(path: string, token?: string | null, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {})
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers
    });
  } catch {
    throw new Error('Unable to reach the ACC backend API. Please ensure the Django server is running.');
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Commission API error (${res.status})`);
  }
  return res.json();
}

export async function commissionLoginApi(
  email: string,
  password: string
): Promise<{ token: string; staff: CommissionStaff }> {
  return requestJson('/commission/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
}

export async function fetchCommissionRolesApi(
  token: string
): Promise<{ roles: CommissionRole[]; allPermissions: CommissionPermission[] }> {
  return requestJson('/commission/roles', token);
}

export async function createCommissionRoleApi(
  token: string,
  payload: {
    name: string;
    description: string;
    access_level: 'readonly' | 'standard' | 'manager' | 'full';
    permissions: CommissionPermission[];
  }
): Promise<CommissionRole> {
  const data = await requestJson<{ role: CommissionRole }>('/commission/roles', token, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  return data.role;
}

export async function deleteCommissionRoleApi(token: string, roleId: string): Promise<void> {
  await requestJson(`/commission/roles/${encodeURIComponent(roleId)}`, token, { method: 'DELETE' });
}

export async function fetchCommissionStaffApi(token: string): Promise<CommissionStaff[]> {
  const data = await requestJson<{ staff: CommissionStaff[] }>('/commission/staff', token);
  return data.staff || [];
}

export async function assignCommissionStaffApi(
  token: string,
  payload: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    role: string;
    department: string;
    access_level: 'readonly' | 'standard' | 'manager' | 'full';
    permissions: CommissionPermission[];
  }
): Promise<CommissionStaff> {
  const data = await requestJson<{ staff: CommissionStaff }>('/commission/staff', token, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  return data.staff;
}

export async function updateCommissionStaffApi(
  token: string,
  staffId: string,
  payload: Partial<{
    name: string;
    phone: string;
    department: string;
    role: string;
    access_level: 'readonly' | 'standard' | 'manager' | 'full';
    permissions: CommissionPermission[];
    status: 'active' | 'suspended';
    new_password: string;
  }>
): Promise<CommissionStaff> {
  const data = await requestJson<{ staff: CommissionStaff }>(
    `/commission/staff/${encodeURIComponent(staffId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }
  );
  return data.staff;
}

export async function deleteCommissionStaffApi(token: string, staffId: string): Promise<void> {
  await requestJson(`/commission/staff/${encodeURIComponent(staffId)}`, token, { method: 'DELETE' });
}

export async function commissionMeApi(token: string): Promise<CommissionStaff> {
  const data = await requestJson<{ staff: CommissionStaff }>('/commission/auth/me', token);
  return data.staff;
}

export interface StaffNotification {
  id: string;
  recipientId: string;
  title: string;
  message: string;
  time: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  caseId?: string;
}

export async function fetchCommissionNotificationsApi(token: string): Promise<StaffNotification[]> {
  const data = await requestJson<{ notifications: StaffNotification[] }>('/commission/notifications', token);
  return data.notifications || [];
}

export async function markCommissionNotificationReadApi(
  token: string,
  notifId: string,
  read = true
): Promise<StaffNotification> {
  const data = await requestJson<{ notification: StaffNotification }>(
    `/commission/notifications/${encodeURIComponent(notifId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ read })
    }
  );
  return data.notification;
}

export async function markAllCommissionNotificationsReadApi(token: string): Promise<void> {
  await requestJson('/commission/notifications/mark-all-read', token, { method: 'POST' });
}

export async function deleteCommissionNotificationApi(token: string, notifId: string): Promise<void> {
  await requestJson(`/commission/notifications/${encodeURIComponent(notifId)}`, token, {
    method: 'DELETE'
  });
}

export async function clearCommissionNotificationsApi(token: string): Promise<void> {
  await requestJson('/commission/notifications/clear', token, { method: 'DELETE' });
}

export async function fetchCommissionBundle(token: string): Promise<{
  complaints: ComplaintCase[];
  advocates: AdvocateRecord[];
  analytics: CommissionAnalytics;
  notifications: StaffNotification[];
}> {
  const [compRes, advRes, analytics, notifRes] = await Promise.all([
    requestJson<{ complaints: ComplaintCase[] }>('/complaints', token),
    requestJson<{ advocates: AdvocateRecord[] }>('/advocates', token),
    requestJson<CommissionAnalytics>('/commission/analytics', token),
    requestJson<{ notifications: StaffNotification[] }>('/commission/notifications', token).catch(() => ({
      notifications: []
    }))
  ]);
  return {
    complaints: compRes.complaints,
    advocates: advRes.advocates,
    analytics,
    notifications: notifRes.notifications || []
  };
}

export async function commissionUpdateCaseApi(
  token: string,
  caseId: string,
  payload: Partial<ComplaintCase> & {
    timelineTitle?: string;
    timelineNote?: string;
    notifyReason?: string;
    actor?: string;
  }
): Promise<{ complaint: ComplaintCase }> {
  return requestJson(`/complaints/${encodeURIComponent(caseId)}`, token, {
    method: 'PATCH',
    body: JSON.stringify({
      ...payload,
      portal: 'commission'
    })
  });
}

export async function commissionDispatchNoticeApi(
  token: string,
  caseId: string,
  payload: {
    noticeType: string;
    subject: string;
    body: string;
    smsText?: string;
    sendEmail: boolean;
    sendSms: boolean;
    advocateEmail?: string;
    advocatePhone?: string;
    ccComplainant?: boolean;
    complainantEmail?: string;
    complainantPhone?: string;
  }
): Promise<{
  complaint: ComplaintCase;
  deliveryReport: Record<string, any>;
  channelsDispatched: string[];
  summary: string;
}> {
  return requestJson(`/complaints/${encodeURIComponent(caseId)}/dispatch-notice`, token, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function commissionRefreshBriefApi(
  token: string,
  caseId: string
): Promise<{ complaint: ComplaintCase }> {
  return requestJson(`/complaints/${encodeURIComponent(caseId)}/refresh-brief`, token, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export async function commissionRegisterIntakeApi(
  token: string,
  payload: Partial<ComplaintCase>
): Promise<{ complaint: ComplaintCase }> {
  return requestJson('/complaints', token, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function commissionFetchCertificatesApi(
  token: string
): Promise<CertificateRequestRecord[]> {
  const data = await requestJson<{ certificates: CertificateRequestRecord[] }>('/certificates', token);
  return data.certificates || [];
}

export async function commissionUpdateCertificateApi(
  token: string,
  certId: string,
  payload: { status: 'Pending' | 'Approved' | 'Declined'; reviewedBy?: string; reviewNote?: string }
): Promise<{ certificate: CertificateRequestRecord; channelsDispatched?: string[] }> {
  const data = await requestJson<{ certificate: CertificateRequestRecord; channelsDispatched?: string[] }>(
    `/certificates/${encodeURIComponent(certId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }
  );
  return {
    certificate: data.certificate,
    channelsDispatched: data.channelsDispatched || ['In-App']
  };
}

export async function commissionUploadExhibitApi(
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
  if (!res.ok) throw new Error('Failed to upload official document');
  const data = await res.json();
  return data.attachment as EvidenceAttachment;
}

export async function commissionCreateAdvocateApi(
  token: string,
  payload: Partial<AdvocateRecord> & { actor?: string }
): Promise<AdvocateRecord> {
  const data = await requestJson<{ advocate: AdvocateRecord }>('/advocates', token, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  return data.advocate;
}

export async function commissionUpdateAdvocateApi(
  token: string,
  advId: string,
  payload: Partial<AdvocateRecord>
): Promise<AdvocateRecord> {
  const data = await requestJson<{ advocate: AdvocateRecord }>(
    `/advocates/${encodeURIComponent(advId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }
  );
  return data.advocate;
}

export interface LskLiveAdvocate {
  id: string;
  name: string;
  p105Number: string;
  lskNumber: string;
  practiceNumber: string;
  lawFirm: string;
  town: string;
  physicalAddress: string;
  postalAddress: string;
  practicingYear: number | string;
  practicingStatus: string;
  specialties: string[];
  accActiveComplaints: number;
  accResolvedComplaints: number;
  repeatOffenderFlag: boolean;
}

export async function searchLskAdvocatesApi(
  query: string,
  page = 1
): Promise<{
  source: string;
  query: string;
  page: number;
  total: number;
  lastPage: number;
  advocates: LskLiveAdvocate[];
}> {
  const params = new URLSearchParams({ q: query.trim(), page: String(page) });
  return requestJson(`/advocates/lsk-search?${params.toString()}`);
}

export async function askJuriCommissionApi(
  query: string,
  history?: { sender: 'user' | 'ai'; text: string }[]
): Promise<{
  agent?: string;
  answer: string;
  toolsUsed: ToolExecutionRecord[];
  suggestions: string[];
}> {
  return requestJson('/agent/chat', null, {
    method: 'POST',
    body: JSON.stringify({ query, portal: 'commission', agent: 'juri_counsel', history: history || [] })
  });
}

export async function fetchJuriVoiceSessionApi(): Promise<{
  configured: boolean;
  signedUrl: string | null;
  agentId: string | null;
}> {
  return requestJson('/agent/voice-session');
}

export const formatKes = (amount: number): string =>
  `KES ${Number(amount || 0).toLocaleString('en-KE')}`;

export const formatDateTime = (isoString: string): string => {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleString('en-KE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return isoString;
  }
};

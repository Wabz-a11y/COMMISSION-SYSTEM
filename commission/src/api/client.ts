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

export interface CommissionStaff {
  id: string;
  email: string;
  name: string;
  role: string;
  department: string;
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
  auditLogs: AuditLogEntry[];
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

export async function commissionRegisterApi(payload: {
  name: string;
  email: string;
  role: string;
  department: string;
  password: string;
}): Promise<{ token: string; staff: CommissionStaff }> {
  return requestJson('/commission/auth/register', null, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function commissionMeApi(token: string): Promise<CommissionStaff> {
  const data = await requestJson<{ staff: CommissionStaff }>('/commission/auth/me', token);
  return data.staff;
}

export async function fetchCommissionBundle(token: string): Promise<{
  complaints: ComplaintCase[];
  advocates: AdvocateRecord[];
  analytics: CommissionAnalytics;
}> {
  const [compRes, advRes, analytics] = await Promise.all([
    requestJson<{ complaints: ComplaintCase[] }>('/complaints', token),
    requestJson<{ advocates: AdvocateRecord[] }>('/advocates', token),
    requestJson<CommissionAnalytics>('/commission/analytics', token)
  ]);
  return {
    complaints: compRes.complaints,
    advocates: advRes.advocates,
    analytics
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

export async function askJuriCommissionApi(
  query: string,
  history?: { sender: 'user' | 'ai'; text: string }[]
): Promise<{
  answer: string;
  toolsUsed: ToolExecutionRecord[];
  suggestions: string[];
}> {
  return requestJson('/agent/chat', null, {
    method: 'POST',
    body: JSON.stringify({ query, portal: 'commission', history: history || [] })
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

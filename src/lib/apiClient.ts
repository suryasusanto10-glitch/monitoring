import type {
  AuditLog,
  ChangeSource,
  ContractChangeHistory,
  ContractEditablePayload,
  ContractOperational,
  ContractPrivatePii,
  KpiRecord,
  ParsedWorkbookBundle,
  QualityIssue,
  SheetMetadata,
  SheetSummaryRow,
  UserProfile,
  UserRole,
  UserStatus,
  VisitOperational,
  VisitPrivateLocation,
  WorkbookImport,
} from '../types/collection';

// Token is held strictly in memory (never in localStorage/sessionStorage).
let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  data?: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    throw new ApiError('Koneksi ke server terputus. Periksa jaringan internet Anda.', 0);
  }

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = {};
    }
  }

  if (!res.ok) {
    throw new ApiError(
      String(json.error || `Permintaan gagal (status ${res.status}).`),
      res.status,
      json
    );
  }
  return json as T;
}

export interface AuthResponse {
  token: string;
  expiresAt: string;
  user: UserProfile;
}

export function apiAuthStatus() {
  return request<{ needsSetup: boolean }>('/api/auth/status');
}

export function apiSetupAdmin(username: string, displayName: string, password: string) {
  return request<AuthResponse>('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ username, displayName, password }),
  });
}

export function apiLogin(username: string, password: string) {
  return request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function apiMe() {
  return request<{ user: UserProfile; revision: number }>('/api/auth/me');
}

export function apiLogout() {
  return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export function apiGetRevision() {
  return request<{ revision: number; latestImportId: string }>('/api/dataset/revision');
}

export function apiGetImports() {
  return request<{ imports: WorkbookImport[]; revision: number }>('/api/imports');
}

export function apiCommitImport(bundle: ParsedWorkbookBundle) {
  return request<{ importId: string; revision: number }>('/api/imports/commit', {
    method: 'POST',
    body: JSON.stringify({ bundle }),
  });
}

export interface DatasetResponse {
  importMeta: WorkbookImport;
  revision: number;
  sheets: SheetMetadata[];
  summaryRows: SheetSummaryRow[];
  contracts: ContractOperational[];
  contractsPii: Record<string, ContractPrivatePii>;
  previousContracts: ContractOperational[];
  visits: VisitOperational[];
  visitsPii: Record<string, VisitPrivateLocation>;
  kpiRecords: KpiRecord[];
  qualityIssues: QualityIssue[];
}

export function apiGetDataset(importId: string) {
  return request<DatasetResponse>(`/api/imports/${encodeURIComponent(importId)}/dataset`);
}

export function apiDeleteImport(importId: string) {
  return request<{ ok: boolean; revision: number }>(`/api/imports/${encodeURIComponent(importId)}`, {
    method: 'DELETE',
  });
}

export function apiMarkContractOpened(importId: string, contractNo: string) {
  return request<{ ok: boolean; lastOpenedAt: string }>(
    `/api/imports/${encodeURIComponent(importId)}/contracts/${encodeURIComponent(contractNo)}/open`,
    { method: 'POST' }
  );
}

export interface UpdateContractResponse {
  kind: 'updated' | 'noop';
  changedCount?: number;
  contract: ContractOperational;
  pii: ContractPrivatePii | null;
  revision: number;
}

export function apiUpdateContract(params: {
  importId: string;
  contractNo: string;
  expectedVersion: number;
  updates: ContractEditablePayload;
  changeNote?: string;
  source?: ChangeSource;
  forceOverwrite?: boolean;
}) {
  return request<UpdateContractResponse>(
    `/api/imports/${encodeURIComponent(params.importId)}/contracts/${encodeURIComponent(params.contractNo)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        expectedVersion: params.expectedVersion,
        updates: params.updates,
        changeNote: params.changeNote || '',
        source: params.source || 'web_update',
        forceOverwrite: Boolean(params.forceOverwrite),
      }),
    }
  );
}

export function apiGetHistory(importId: string, params?: { contractNo?: string; q?: string; limit?: number }) {
  const qs = new URLSearchParams();
  if (params?.contractNo) qs.set('contractNo', params.contractNo);
  if (params?.q) qs.set('q', params.q);
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return request<{ history: ContractChangeHistory[] }>(
    `/api/imports/${encodeURIComponent(importId)}/history${suffix}`
  );
}

export function apiRevertHistory(historyId: number) {
  return request<{ kind: 'reverted'; contract: ContractOperational; revision: number }>(
    `/api/history/${historyId}/revert`,
    { method: 'POST' }
  );
}

export function apiGetUsers() {
  return request<{ users: UserProfile[] }>('/api/users');
}

export function apiCreateUser(payload: {
  username: string;
  displayName: string;
  password: string;
  role: UserRole;
  collectorName?: string;
}) {
  return request<{ user: UserProfile }>('/api/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function apiUpdateUser(
  uid: string,
  payload: { role?: UserRole; status?: UserStatus; collectorName?: string; newPassword?: string }
) {
  return request<{ user: UserProfile }>(`/api/users/${encodeURIComponent(uid)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function apiGetAuditLogs() {
  return request<{ logs: AuditLog[] }>('/api/audit-logs');
}

export function apiWriteAuditLog(payload: {
  action: string;
  resourceType?: string;
  resourceId?: string;
  summary: string;
}) {
  return request<{ ok: boolean }>('/api/audit-logs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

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
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers, credentials: 'same-origin' });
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
    const fallbackMsg =
      res.status === 413
        ? 'Ukuran data melebihi batas pengiriman server (status 413). Silakan coba muat ulang halaman lalu unggah kembali.'
        : `Permintaan gagal (status ${res.status}).`;
    throw new ApiError(String(json.error || fallbackMsg), res.status, json);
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

export type ImportChunkKind =
  | 'summaryRows'
  | 'contracts'
  | 'previousContracts'
  | 'visits'
  | 'kpiRecords'
  | 'qualityIssues';

export type DatasetPartKind = 'meta' | ImportChunkKind;

const utf8Encoder = new TextEncoder();

export function measureUtf8Bytes(text: string): number {
  return utf8Encoder.encode(text).byteLength;
}

export function buildJsonChunks<T, P = unknown>(
  items: T[],
  options: {
    maxBytes?: number;
    maxItems?: number;
    getPiiEntry?: (item: T) => { key: string; value: P } | null;
  } = {}
): Array<{ items: T[]; piiMap?: Record<string, P> }> {
  const maxBytes = options.maxBytes ?? 1_000_000;
  const maxItems = options.maxItems ?? 800;
  const chunks: Array<{ items: T[]; piiMap?: Record<string, P> }> = [];
  if (!items.length) return chunks;

  let currentItems: T[] = [];
  let currentPii: Record<string, P> | undefined = options.getPiiEntry ? {} : undefined;
  let currentBytes = 64; // wrapper JSON overhead

  for (const item of items) {
    let itemBytes = measureUtf8Bytes(JSON.stringify(item)) + 2;
    const piiEntry = options.getPiiEntry ? options.getPiiEntry(item) : null;
    if (piiEntry) {
      itemBytes += measureUtf8Bytes(JSON.stringify(piiEntry.key)) + measureUtf8Bytes(JSON.stringify(piiEntry.value)) + 4;
    }

    if (
      currentItems.length > 0 &&
      (currentItems.length >= maxItems || currentBytes + itemBytes > maxBytes)
    ) {
      chunks.push(currentPii ? { items: currentItems, piiMap: currentPii } : { items: currentItems });
      currentItems = [];
      currentPii = options.getPiiEntry ? {} : undefined;
      currentBytes = 64;
    }

    currentItems.push(item);
    if (piiEntry && currentPii) {
      currentPii[piiEntry.key] = piiEntry.value;
    }
    currentBytes += itemBytes;
  }

  if (currentItems.length > 0) {
    chunks.push(currentPii ? { items: currentItems, piiMap: currentPii } : { items: currentItems });
  }
  return chunks;
}

export function apiStartImport(payload: {
  periodLabel: string;
  fileName: string;
  fileSizeBytes: number;
  fileHash: string;
  referenceDate: string;
  sheets: SheetMetadata[];
}) {
  return request<{ importId: string }>('/api/imports/start', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function apiUploadImportChunk(
  importId: string,
  payload: {
    kind: ImportChunkKind;
    items: unknown[];
    piiMap?: Record<string, unknown>;
  }
) {
  return request<{ ok: boolean; inserted: number }>(
    `/api/imports/${encodeURIComponent(importId)}/chunk`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function apiFinalizeImport(importId: string) {
  return request<{
    importId: string;
    revision: number;
    counts: {
      sheets: number;
      contracts: number;
      previousContracts: number;
      visits: number;
      qualityIssues: number;
    };
  }>(`/api/imports/${encodeURIComponent(importId)}/finalize`, {
    method: 'POST',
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

export interface DatasetMetaPartResponse {
  importMeta: WorkbookImport;
  revision: number;
  sheets: SheetMetadata[];
  counts: Record<ImportChunkKind, number>;
}

export interface DatasetListPartResponse<T = unknown, P = unknown> {
  items: T[];
  pii?: Record<string, P>;
  nextOffset: number | null;
  total: number;
}

export function apiGetDataset(importId: string) {
  return request<DatasetResponse>(`/api/imports/${encodeURIComponent(importId)}/dataset`);
}

export function apiGetDatasetMetaPart(importId: string) {
  return request<DatasetMetaPartResponse>(
    `/api/imports/${encodeURIComponent(importId)}/dataset/part?kind=meta`
  );
}

export function apiGetDatasetListPart<T = unknown, P = unknown>(
  importId: string,
  kind: ImportChunkKind,
  offset: number,
  limit = 400
) {
  return request<DatasetListPartResponse<T, P>>(
    `/api/imports/${encodeURIComponent(importId)}/dataset/part?kind=${encodeURIComponent(kind)}&offset=${offset}&limit=${limit}`
  );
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

export type UserRole = 'admin' | 'kacab' | 'kanit' | 'kolektor' | 'viewer';
export type UserStatus = 'active' | 'inactive' | 'pending';

export interface UserProfile {
  uid: string;
  username?: string;
  email?: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  collectorName?: string;
  branch?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SheetCategory =
  | 'master'
  | 'history'
  | 'bucket'
  | 'monitoring'
  | 'assignment'
  | 'prediction'
  | 'visit'
  | 'kpi'
  | 'branch_ops'
  | 'other';

export interface ExpectedSheetDef {
  index: number;
  name: string;
  category: SheetCategory;
  categoryLabel: string;
  purpose: string;
}

export type QualityIssueType =
  | 'formula_error'
  | 'external_ref'
  | 'duplicate_contract'
  | 'empty_key'
  | 'unmatched_contract'
  | 'value_mismatch'
  | 'hidden_structure';

export type QualitySeverity = 'high' | 'medium' | 'low';

export interface SheetMetadata {
  sheetId: string;
  importId: string;
  sheetName: string;
  category: SheetCategory;
  rowCount: number;
  colCount: number;
  headers: string[];
  errorCount: number;
  emptyCellCount: number;
  hiddenRowCount: number;
  hiddenColCount: number;
  externalRefCount: number;
  parseStatus: 'success' | 'warning' | 'missing' | 'failed';
}

export interface SheetSummaryRow {
  rowId: string;
  importId: string;
  sheetName: string;
  rowIndex: number;
  values: string[];
  formulas: string[];
  hasError: boolean;
}

export interface QualityIssue {
  issueId: string;
  importId: string;
  sheetName: string;
  cellRef?: string;
  issueType: QualityIssueType;
  severity: QualitySeverity;
  rawValue?: string;
  description: string;
}

export interface ContractOperational {
  contractKey: string;
  importId: string;
  contractNo: string;
  customerInitials?: string;
  periodLabel?: string;
  product?: string;
  bucketAwal?: string;
  bucketAktual?: string;
  bucketPrediksi?: string;
  bucketClosing?: string;
  osPokok?: number;
  osPokokAwal?: number;
  angsTertunggak?: number;
  amountPaid?: number;
  overdueDays?: number;
  odPrediksi?: number;
  angsuranKe?: number;
  tenor?: number;
  dueDate?: string;
  paidDate?: string;
  paidType?: string;
  aro?: string;
  arh?: string;
  fac1?: string;
  fac2?: string;
  faCor?: string;
  sc?: string;
  collector?: string;
  classification?: string;
  delqCode?: string;
  statusKontrak?: string;
  statusPembayaran?: string;
  customerCategory?: string;
  kecamatan?: string;
  kelurahan?: string;
  // Section D: Update Operasional
  handlingStatus?: string;
  operationalUpdateDate?: string;
  officerNote?: string;
  visitResult?: string;
  followUpAction?: string;
  extraNote?: string;
  // Tracking & optimistic concurrency
  version?: number;
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: string;
  lastOpenedAt?: string;
  sourceSheet: string;
  hasDuplicate?: boolean;
  isPaidOff?: boolean;
}

export interface ContractPrivatePii {
  contractKey: string;
  importId: string;
  customerName?: string;
  billingAddress?: string;
  phone?: string;
  lkpComments?: string;
  employmentInfo?: string;
  residenceStatus?: string;
}

export interface VisitOperational {
  visitId: string;
  importId: string;
  contractNo?: string;
  visitDate?: string;
  collector?: string;
  kecamatan?: string;
  lokasiKunjungan?: string;
  bertemuDengan?: string;
  statusKonsumen?: string;
  statusAlamat?: string;
  buktiPembayaran?: string;
  infoPekerjaan?: string;
  kasusUtama?: string;
  layakWo?: string;
  prediksiPenyelesaian?: string;
  sourceRow: number;
}

export interface VisitPrivateLocation {
  visitId: string;
  importId: string;
  customerName?: string;
  alamatKunjungan?: string;
  namaYangDitemui?: string;
  keteranganKunjungan?: string;
  infoLingkungan?: string;
  infoUnit?: string;
  detailKasus?: string;
  penanganan?: string;
  latitude?: number;
  longitude?: number;
}

export interface KpiRecord {
  kpiId: string;
  importId: string;
  sourceSheet: string;
  sourceCell?: string;
  roleCategory: string;
  metricName: string;
  actualValue?: string;
  targetValue?: string;
  achievementPct?: number;
  weightPct?: number;
  weightedScore?: number;
  incentiveNote?: string;
  formulaRaw?: string;
  hasFormulaError: boolean;
  errorMessage?: string;
}

export interface WorkbookImport {
  importId: string;
  periodLabel: string;
  fileName: string;
  fileSizeBytes: number;
  fileHash?: string;
  sheetCount: number;
  totalContracts: number;
  totalVisits: number;
  totalQualityIssues: number;
  status: 'processing' | 'completed' | 'completed_with_warnings' | 'failed';
  importedBy: string;
  importedByName?: string;
  importedAt?: unknown;
  referenceDate?: string;
}

export type AuditAction =
  | 'IMPORT_EXCEL'
  | 'VIEW_PII'
  | 'EXPORT_DATA'
  | 'UPDATE_ROLE'
  | 'LOGIN'
  | 'DELETE_IMPORT'
  | 'VIEW_CONTRACT_DETAIL';

export interface AuditLog {
  logId?: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: AuditAction;
  resourceType?: string;
  resourceId?: string;
  summary: string;
  timestamp?: unknown;
}

export interface GlobalFilters {
  periodId: string;
  date: string;
  collector: string;
  fac1: string;
  fac2: string;
  faCor: string;
  sc: string;
  product: string;
  bucket: string;
  contractStatus: string;
  paymentStatus: string;
}

export interface ParsedWorkbookBundle {
  fileName: string;
  fileSizeBytes: number;
  fileHash: string;
  periodLabel: string;
  referenceDate: string;
  sheetNames: string[];
  sheets: SheetMetadata[];
  missingExpectedSheets: string[];
  summaryRows: SheetSummaryRow[];
  contracts: ContractOperational[];
  contractsPii: Record<string, ContractPrivatePii>;
  previousContracts: ContractOperational[];
  visits: VisitOperational[];
  visitsPii: Record<string, VisitPrivateLocation>;
  kpiRecords: KpiRecord[];
  qualityIssues: QualityIssue[];
  stats: {
    totalRowsAcrossSheets: number;
    formulaErrorCount: number;
    externalRefCount: number;
    duplicateContractCount: number;
    unmatchedContractCount: number;
    emptyKeyCount: number;
    hiddenStructureCount: number;
  };
}

export type ChangeSource = 'web_update' | 'offline_sync' | 'rollback' | 'initial_import';

export interface ContractChangeHistory {
  id: number;
  importId: string;
  contractNo: string;
  changedByUid: string;
  changedByName: string;
  changedByRole: UserRole;
  fieldName: string;
  fieldLabel: string;
  beforeValue: string | null;
  afterValue: string | null;
  changeSource: ChangeSource;
  changeNote?: string | null;
  revertedFromId?: number | null;
  createdAt: string;
}

export interface ContractEditablePayload {
  // Group A: Identitas (CONTRACT NO is immutable)
  customerName?: string;
  customerCategory?: string;
  product?: string;
  billingAddress?: string;
  phone?: string;
  // Group B: Keuangan
  osPokok?: number | null;
  amountPaid?: number | null;
  angsTertunggak?: number | null;
  angsuranKe?: number | null;
  tenor?: number | null;
  overdueDays?: number | null;
  paidDate?: string;
  paidType?: string;
  // Group C: Penagihan
  aro?: string;
  arh?: string;
  fac1?: string;
  fac2?: string;
  bucketAwal?: string;
  bucketAktual?: string;
  bucketPrediksi?: string;
  odPrediksi?: number | null;
  classification?: string;
  delqCode?: string;
  lkpComments?: string;
  // Group D: Update Operasional
  handlingStatus?: string;
  operationalUpdateDate?: string;
  officerNote?: string;
  visitResult?: string;
  followUpAction?: string;
  extraNote?: string;
}

export interface OfflineDraft {
  draftId: string;
  importId: string;
  contractNo: string;
  customerLabel: string;
  baseVersion: number;
  updates: ContractEditablePayload;
  changeNote: string;
  createdAt: string;
  status: 'pending' | 'syncing' | 'conflict' | 'error';
  errorMessage?: string;
  serverSnapshot?: {
    version: number;
    updatedByName?: string;
    updatedAt?: string;
    values: Record<string, string | number | null | undefined>;
  };
}

export type NavSectionId =
  | 'update_abrn'
  | 'history'
  | 'dashboard'
  | 'portfolio'
  | 'buckets'
  | 'daily'
  | 'collectors'
  | 'kpi'
  | 'prediction'
  | 'visits'
  | 'delinquency'
  | 'import'
  | 'quality'
  | 'admin';

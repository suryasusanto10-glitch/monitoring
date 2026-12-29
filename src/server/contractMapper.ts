import type {
  ContractChangeHistory,
  ContractOperational,
  ContractPrivatePii,
  VisitOperational,
  VisitPrivateLocation,
  WorkbookImport,
} from '../types/collection.ts';
import { maskCustomerName } from '../lib/format.ts';

export const FIELD_TO_COLUMN: Record<string, string> = {
  customerName: 'customer_name',
  customerCategory: 'customer_category',
  product: 'product',
  billingAddress: 'billing_address',
  phone: 'phone',
  osPokok: 'os_pokok',
  amountPaid: 'amount_paid',
  angsTertunggak: 'angs_tertunggak',
  angsuranKe: 'angsuran_ke',
  tenor: 'tenor',
  overdueDays: 'overdue_days',
  paidDate: 'paid_date',
  paidType: 'paid_type',
  aro: 'aro',
  arh: 'arh',
  fac1: 'fac1',
  fac2: 'fac2',
  bucketAwal: 'bucket_awal',
  bucketAktual: 'bucket_aktual',
  bucketPrediksi: 'bucket_prediksi',
  odPrediksi: 'od_prediksi',
  classification: 'classification',
  delqCode: 'delq_code',
  lkpComments: 'lkp_comments',
  handlingStatus: 'handling_status',
  operationalUpdateDate: 'operational_update_date',
  officerNote: 'officer_note',
  visitResult: 'visit_result',
  followUpAction: 'follow_up_action',
  extraNote: 'extra_note',
};

function strOrUndef(v: unknown): string | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  return String(v);
}

function numOrUndef(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function rowToContractOperational(row: Record<string, unknown>): ContractOperational {
  const fullName = strOrUndef(row.customer_name);
  const initials = strOrUndef(row.customer_initials) || (fullName ? maskCustomerName(fullName) : undefined);
  return {
    contractKey: String(row.contract_key),
    importId: String(row.import_id),
    contractNo: String(row.contract_no),
    customerInitials: initials,
    periodLabel: strOrUndef(row.period_label),
    product: strOrUndef(row.product),
    bucketAwal: strOrUndef(row.bucket_awal),
    bucketAktual: strOrUndef(row.bucket_aktual),
    bucketPrediksi: strOrUndef(row.bucket_prediksi),
    bucketClosing: strOrUndef(row.bucket_closing),
    osPokok: numOrUndef(row.os_pokok),
    osPokokAwal: numOrUndef(row.os_pokok_awal),
    angsTertunggak: numOrUndef(row.angs_tertunggak),
    amountPaid: numOrUndef(row.amount_paid),
    overdueDays: numOrUndef(row.overdue_days),
    odPrediksi: numOrUndef(row.od_prediksi),
    angsuranKe: numOrUndef(row.angsuran_ke),
    tenor: numOrUndef(row.tenor),
    dueDate: strOrUndef(row.due_date),
    paidDate: strOrUndef(row.paid_date),
    paidType: strOrUndef(row.paid_type),
    aro: strOrUndef(row.aro),
    arh: strOrUndef(row.arh),
    fac1: strOrUndef(row.fac1),
    fac2: strOrUndef(row.fac2),
    faCor: strOrUndef(row.fa_cor),
    sc: strOrUndef(row.sc),
    collector: strOrUndef(row.collector),
    classification: strOrUndef(row.classification),
    delqCode: strOrUndef(row.delq_code),
    statusKontrak: strOrUndef(row.status_kontrak),
    statusPembayaran: strOrUndef(row.status_pembayaran),
    customerCategory: strOrUndef(row.customer_category),
    kecamatan: strOrUndef(row.kecamatan),
    kelurahan: strOrUndef(row.kelurahan),
    handlingStatus: strOrUndef(row.handling_status),
    operationalUpdateDate: strOrUndef(row.operational_update_date),
    officerNote: strOrUndef(row.officer_note),
    visitResult: strOrUndef(row.visit_result),
    followUpAction: strOrUndef(row.follow_up_action),
    extraNote: strOrUndef(row.extra_note),
    version: Number(row.version) || 1,
    updatedByUid: strOrUndef(row.updated_by_uid),
    updatedByName: strOrUndef(row.updated_by_name),
    updatedAt: strOrUndef(row.updated_at),
    lastOpenedAt: strOrUndef(row.last_opened_at),
    sourceSheet: String(row.source_sheet || 'ABR N'),
    hasDuplicate: Boolean(row.has_duplicate),
    isPaidOff: Boolean(row.is_paid_off),
  };
}

export function rowToContractPii(row: Record<string, unknown>): ContractPrivatePii {
  return {
    contractKey: String(row.contract_key),
    importId: String(row.import_id),
    customerName: strOrUndef(row.customer_name),
    billingAddress: strOrUndef(row.billing_address),
    phone: strOrUndef(row.phone),
    lkpComments: strOrUndef(row.lkp_comments),
    employmentInfo: strOrUndef(row.employment_info),
    residenceStatus: strOrUndef(row.residence_status),
  };
}

export function rowToEditableFlatObject(
  row: Record<string, unknown>,
  allowPii: boolean
): Record<string, string | number | null | undefined> {
  const base: Record<string, string | number | null | undefined> = {
    customerCategory: strOrUndef(row.customer_category) ?? '',
    product: strOrUndef(row.product) ?? '',
    osPokok: numOrUndef(row.os_pokok) ?? null,
    amountPaid: numOrUndef(row.amount_paid) ?? null,
    angsTertunggak: numOrUndef(row.angs_tertunggak) ?? null,
    angsuranKe: numOrUndef(row.angsuran_ke) ?? null,
    tenor: numOrUndef(row.tenor) ?? null,
    overdueDays: numOrUndef(row.overdue_days) ?? null,
    paidDate: strOrUndef(row.paid_date) ?? '',
    paidType: strOrUndef(row.paid_type) ?? '',
    aro: strOrUndef(row.aro) ?? '',
    arh: strOrUndef(row.arh) ?? '',
    fac1: strOrUndef(row.fac1) ?? '',
    fac2: strOrUndef(row.fac2) ?? '',
    bucketAwal: strOrUndef(row.bucket_awal) ?? '',
    bucketAktual: strOrUndef(row.bucket_aktual) ?? '',
    bucketPrediksi: strOrUndef(row.bucket_prediksi) ?? '',
    odPrediksi: numOrUndef(row.od_prediksi) ?? null,
    classification: strOrUndef(row.classification) ?? '',
    delqCode: strOrUndef(row.delq_code) ?? '',
    handlingStatus: strOrUndef(row.handling_status) ?? '',
    operationalUpdateDate: strOrUndef(row.operational_update_date) ?? '',
    officerNote: strOrUndef(row.officer_note) ?? '',
    visitResult: strOrUndef(row.visit_result) ?? '',
    followUpAction: strOrUndef(row.follow_up_action) ?? '',
    extraNote: strOrUndef(row.extra_note) ?? '',
  };
  if (allowPii) {
    base.customerName = strOrUndef(row.customer_name) ?? '';
    base.billingAddress = strOrUndef(row.billing_address) ?? '';
    base.phone = strOrUndef(row.phone) ?? '';
    base.lkpComments = strOrUndef(row.lkp_comments) ?? '';
  }
  return base;
}

export function rowToImport(row: Record<string, unknown>): WorkbookImport {
  return {
    importId: String(row.import_id),
    periodLabel: String(row.period_label),
    fileName: String(row.file_name),
    fileSizeBytes: Number(row.file_size_bytes) || 0,
    fileHash: strOrUndef(row.file_hash),
    sheetCount: Number(row.sheet_count) || 0,
    totalContracts: Number(row.total_contracts) || 0,
    totalVisits: Number(row.total_visits) || 0,
    totalQualityIssues: Number(row.total_quality_issues) || 0,
    status: String(row.status) as WorkbookImport['status'],
    importedBy: String(row.imported_by),
    importedByName: strOrUndef(row.imported_by_name),
    importedAt: strOrUndef(row.imported_at),
    referenceDate: strOrUndef(row.reference_date),
  };
}

export function rowToVisit(row: Record<string, unknown>): VisitOperational {
  return {
    visitId: String(row.visit_id),
    importId: String(row.import_id),
    contractNo: strOrUndef(row.contract_no),
    visitDate: strOrUndef(row.visit_date),
    collector: strOrUndef(row.collector),
    kecamatan: strOrUndef(row.kecamatan),
    lokasiKunjungan: strOrUndef(row.lokasi_kunjungan),
    bertemuDengan: strOrUndef(row.bertemu_dengan),
    statusKonsumen: strOrUndef(row.status_konsumen),
    statusAlamat: strOrUndef(row.status_alamat),
    buktiPembayaran: strOrUndef(row.bukti_pembayaran),
    infoPekerjaan: strOrUndef(row.info_pekerjaan),
    kasusUtama: strOrUndef(row.kasus_utama),
    layakWo: strOrUndef(row.layak_wo),
    prediksiPenyelesaian: strOrUndef(row.prediksi_penyelesaian),
    sourceRow: Number(row.source_row) || 0,
  };
}

export function parseVisitPii(row: Record<string, unknown>): VisitPrivateLocation | null {
  if (!row.pii_json) return null;
  try {
    return JSON.parse(String(row.pii_json)) as VisitPrivateLocation;
  } catch {
    return null;
  }
}

export function rowToHistory(row: Record<string, unknown>): ContractChangeHistory {
  return {
    id: Number(row.id),
    importId: String(row.import_id),
    contractNo: String(row.contract_no),
    changedByUid: String(row.changed_by_uid),
    changedByName: String(row.changed_by_name),
    changedByRole: String(row.changed_by_role) as ContractChangeHistory['changedByRole'],
    fieldName: String(row.field_name),
    fieldLabel: String(row.field_label),
    beforeValue: row.before_value === null || row.before_value === undefined ? null : String(row.before_value),
    afterValue: row.after_value === null || row.after_value === undefined ? null : String(row.after_value),
    changeSource: String(row.change_source) as ContractChangeHistory['changeSource'],
    changeNote: row.change_note === null || row.change_note === undefined ? null : String(row.change_note),
    revertedFromId: row.reverted_from_id === null || row.reverted_from_id === undefined ? null : Number(row.reverted_from_id),
    createdAt: String(row.created_at),
  };
}

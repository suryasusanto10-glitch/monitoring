import type { ContractEditablePayload } from '../types/collection.ts';

export const ALLOWED_EDIT_FIELDS = [
  'customerName',
  'customerCategory',
  'product',
  'billingAddress',
  'phone',
  'osPokok',
  'amountPaid',
  'angsTertunggak',
  'angsuranKe',
  'tenor',
  'overdueDays',
  'paidDate',
  'paidType',
  'aro',
  'arh',
  'fac1',
  'fac2',
  'bucketAwal',
  'bucketAktual',
  'bucketPrediksi',
  'odPrediksi',
  'classification',
  'delqCode',
  'lkpComments',
  'handlingStatus',
  'operationalUpdateDate',
  'officerNote',
  'visitResult',
  'followUpAction',
  'extraNote',
] as const;

export type EditableFieldKey = (typeof ALLOWED_EDIT_FIELDS)[number];

export const NUMERIC_FIELDS = new Set<string>([
  'osPokok',
  'amountPaid',
  'angsTertunggak',
  'angsuranKe',
  'tenor',
  'overdueDays',
  'odPrediksi',
]);

export const PII_EDIT_FIELDS = new Set<string>([
  'customerName',
  'billingAddress',
  'phone',
  'lkpComments',
]);

export const FIELD_MAX_LENGTH: Record<string, number> = {
  customerName: 200,
  customerCategory: 80,
  product: 100,
  billingAddress: 500,
  phone: 80,
  paidDate: 20,
  paidType: 80,
  aro: 120,
  arh: 120,
  fac1: 120,
  fac2: 120,
  bucketAwal: 40,
  bucketAktual: 40,
  bucketPrediksi: 40,
  classification: 100,
  delqCode: 60,
  lkpComments: 1000,
  handlingStatus: 80,
  operationalUpdateDate: 20,
  officerNote: 1000,
  visitResult: 120,
  followUpAction: 500,
  extraNote: 1000,
};

export interface ValidationResult {
  valid: boolean;
  sanitized: Partial<Record<EditableFieldKey, string | number | null>>;
  errors: Record<string, string>;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function validateContractUpdates(
  raw: Record<string, unknown>,
  allowPii: boolean
): ValidationResult {
  const sanitized: Partial<Record<EditableFieldKey, string | number | null>> = {};
  const errors: Record<string, string> = {};

  if ('contractNo' in raw || 'contractKey' in raw) {
    errors.contractNo = 'CONTRACT NO tidak boleh diubah karena menjadi identitas utama kontrak.';
  }

  for (const field of ALLOWED_EDIT_FIELDS) {
    if (!(field in raw)) continue;
    if (!allowPii && PII_EDIT_FIELDS.has(field)) {
      continue;
    }

    const val = raw[field];
    if (val === undefined) continue;

    if (NUMERIC_FIELDS.has(field)) {
      if (val === null || val === '') {
        sanitized[field] = null;
        continue;
      }
      const num = typeof val === 'number' ? val : Number(String(val).replace(/[^0-9.-]/g, ''));
      if (!Number.isFinite(num)) {
        errors[field] = `Nilai ${field} harus berupa angka yang valid.`;
        continue;
      }
      if (num < 0) {
        errors[field] = `Nilai ${field} tidak boleh negatif.`;
        continue;
      }
      if ((field === 'angsuranKe' || field === 'tenor' || field === 'overdueDays' || field === 'odPrediksi') && num > 10000) {
        errors[field] = `Nilai ${field} melebihi batas wajar.`;
        continue;
      }
      if ((field === 'osPokok' || field === 'amountPaid' || field === 'angsTertunggak') && num > 1e14) {
        errors[field] = `Nilai nominal ${field} melebihi batas wajar.`;
        continue;
      }
      sanitized[field] = field === 'angsuranKe' || field === 'tenor' || field === 'overdueDays' || field === 'odPrediksi'
        ? Math.round(num)
        : Math.round(num * 100) / 100;
      continue;
    }

    if (val === null) {
      sanitized[field] = '';
      continue;
    }
    const str = String(val).trim();
    const maxLen = FIELD_MAX_LENGTH[field] || 300;
    if (str.length > maxLen) {
      errors[field] = `Panjang teks ${field} maksimal ${maxLen} karakter.`;
      continue;
    }
    if ((field === 'paidDate' || field === 'operationalUpdateDate') && str !== '' && !DATE_PATTERN.test(str)) {
      errors[field] = `Format tanggal harus YYYY-MM-DD.`;
      continue;
    }
    sanitized[field] = str;
  }

  return {
    valid: Object.keys(errors).length === 0,
    sanitized,
    errors,
  };
}

export interface FieldDiff {
  fieldName: EditableFieldKey;
  beforeValue: string | null;
  afterValue: string | null;
}

export function normalizeComparable(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  return s === '' ? null : s;
}

export function computeFieldDiffs(
  current: Record<string, unknown>,
  updates: Partial<Record<EditableFieldKey, string | number | null>>
): FieldDiff[] {
  const diffs: FieldDiff[] = [];
  for (const key of ALLOWED_EDIT_FIELDS) {
    if (!(key in updates)) continue;
    const beforeVal = normalizeComparable(current[key]);
    const afterVal = normalizeComparable(updates[key]);
    if (beforeVal !== afterVal) {
      diffs.push({
        fieldName: key,
        beforeValue: beforeVal,
        afterValue: afterVal,
      });
    }
  }
  return diffs;
}

export function pickEditableFields(source: Record<string, unknown>): ContractEditablePayload {
  const out: ContractEditablePayload = {};
  for (const key of ALLOWED_EDIT_FIELDS) {
    if (key in source && source[key] !== undefined) {
      (out as Record<string, unknown>)[key] = source[key];
    }
  }
  return out;
}

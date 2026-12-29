import * as XLSX from 'xlsx';
import {
  EXPECTED_WORKBOOK_SHEETS,
  SUMMARY_SHEETS,
} from './constants';
import { maskCustomerName, sanitizeDocId } from './format';
import type {
  ContractOperational,
  ContractPrivatePii,
  KpiRecord,
  ParsedWorkbookBundle,
  QualityIssue,
  SheetCategory,
  SheetMetadata,
  SheetSummaryRow,
  VisitOperational,
  VisitPrivateLocation,
} from '../types/collection';

const FORMULA_ERROR_REGEX = /^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|GETTING_DATA|SPILL!|CALC!)/i;
const EXTERNAL_REF_REGEX = /\[[^\]]+\.(xlsx?|xlsm|xlsb)\]|[a-zA-Z]:\\/i;

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function cleanString(value: unknown, maxLen = 400): string | undefined {
  if (value === undefined || value === null) return undefined;
  const s = String(value).replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  return s.slice(0, maxLen);
}

function parseOptionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  const s = String(value).trim();
  if (!s || FORMULA_ERROR_REGEX.test(s) || s === '-' || s === '—') return undefined;
  // Support Indonesian (1.250.000,50) and standard (1,250,000.50) numeric formats
  const stripped = s.replace(/Rp\.?/gi, '').replace(/\s+/g, '');
  let normalized = stripped;
  const hasComma = stripped.includes(',');
  const hasDot = stripped.includes('.');
  if (hasComma && hasDot) {
    if (stripped.lastIndexOf(',') > stripped.lastIndexOf('.')) {
      normalized = stripped.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = stripped.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    const parts = stripped.split(',');
    normalized = parts.length === 2 && parts[1].length <= 2 ? stripped.replace(',', '.') : stripped.replace(/,/g, '');
  } else if (hasDot && !hasComma) {
    const parts = stripped.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && /^\d+$/.test(parts[0]))) {
      normalized = stripped.replace(/\./g, '');
    }
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : undefined;
}

function parseOptionalDate(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'number' && value > 25000 && value < 80000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${m}-${d}`;
    }
  }
  const s = cleanString(value, 40);
  if (!s || FORMULA_ERROR_REGEX.test(s)) return undefined;
  return s;
}

function getSheetCategory(sheetName: string): SheetCategory {
  const exact = EXPECTED_WORKBOOK_SHEETS.find(
    (s) => s.name.toUpperCase() === sheetName.trim().toUpperCase()
  );
  return exact ? exact.category : 'other';
}

function inferPeriodLabel(fileName: string): string {
  const months = [
    'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
    'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER',
    'JANUARY', 'FEBRUARY', 'MARCH', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'OCTOBER', 'DECEMBER',
  ];
  const upper = fileName.toUpperCase();
  const monthMatch = months.find((m) => upper.includes(m));
  const yearMatch = upper.match(/20\d{2}/);
  if (monthMatch && yearMatch) {
    const prettyMonth = monthMatch.charAt(0) + monthMatch.slice(1).toLowerCase();
    return `${prettyMonth} ${yearMatch[0]}`;
  }
  return cleanString(fileName.replace(/\.xlsx?$/i, ''), 60) || 'Periode Baru';
}

function findHeaderRowIndex(rows: unknown[][], keywords: string[]): number {
  const scanLimit = Math.min(rows.length, 25);
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < scanLimit; i++) {
    const row = rows[i] || [];
    const normalized = row.map(normalizeHeader);
    let score = 0;
    for (const kw of keywords) {
      if (normalized.some((cell) => cell.includes(kw))) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestScore > 0 ? bestIdx : 0;
}

function buildColumnFinder(headers: string[]) {
  const normalized = headers.map(normalizeHeader);
  return (...aliases: string[]): number => {
    for (const alias of aliases) {
      const target = normalizeHeader(alias);
      const exactIdx = normalized.findIndex((h) => h === target);
      if (exactIdx !== -1) return exactIdx;
    }
    for (const alias of aliases) {
      const target = normalizeHeader(alias);
      const partialIdx = normalized.findIndex((h) => h.includes(target));
      if (partialIdx !== -1) return partialIdx;
    }
    return -1;
  };
}

function normalizeBucketLabel(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const u = raw.toUpperCase().replace(/\s+/g, ' ').trim();
  if (u.includes('12PD') || u.includes('12 PD')) return 'C0 12PD';
  if (u === 'C0' || u.startsWith('C0 ')) return 'C0';
  if (u === 'C1' || u.includes('BUCKET 1') || u === '1') return 'C1';
  if (u === 'C2' || u.includes('BUCKET 2') || u === '2') return 'C2';
  if (u === 'C3' || u.includes('BUCKET 3') || u === '3') return 'C3';
  if (u.includes('90') || u.includes('WO') || u.includes('NPL')) return '90UP';
  return raw.slice(0, 40);
}

function makeSimpleHash(bytes: Uint8Array): string {
  let h1 = 0xdeadbeef ^ bytes.length;
  let h2 = 0x41c6ce57 ^ bytes.length;
  const step = Math.max(1, Math.floor(bytes.length / 4096));
  for (let i = 0; i < bytes.length; i += step) {
    const ch = bytes[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export function extractContractsFromSheet(
  ws: XLSX.WorkSheet,
  sheetName: string,
  importId: string,
  periodLabel: string,
  issues: QualityIssue[],
  existingKeyCounts: Map<string, number>,
  isPreviousPeriod = false
): {
  contracts: ContractOperational[];
  piiMap: Record<string, ContractPrivatePii>;
  emptyKeyCount: number;
  duplicateCount: number;
} {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: true });
  if (rows.length < 2) {
    return { contracts: [], piiMap: {}, emptyKeyCount: 0, duplicateCount: 0 };
  }

  const headerIdx = findHeaderRowIndex(rows, [
    'CONTRACT NO',
    'NO KONTRAK',
    'NAMA KONSUMEN',
    'CUSTOMER',
    'OS POKOK',
    'AMOUNT PAID',
    'KOLEKTOR',
    'BUCKET',
  ]);

  const rawHeaders = (rows[headerIdx] || []).map((h, i) => cleanString(h, 80) || `COL_${i + 1}`);
  const findCol = buildColumnFinder(rawHeaders);

  const idxContract = findCol('CONTRACT NO', 'CONTRACT_NO', 'CONTRACTNO', 'NO KONTRAK', 'NOMOR KONTRAK', 'NO. KONTRAK');
  if (idxContract === -1) {
    return { contracts: [], piiMap: {}, emptyKeyCount: 0, duplicateCount: 0 };
  }

  const idxName = findCol('NAMA KONSUMEN', 'CUSTOMER NAME', 'NAMA', 'DEBITUR', 'CUST NAME');
  const idxProduct = findCol('PRODUK', 'PRODUCT', 'JENIS PRODUK', 'OBJ GROUP');
  const idxBucketAwal = findCol('BUCKET AWAL', 'BKT AWAL', 'INITIAL BUCKET', 'BUCKET N-1');
  const idxBucketAktual = findCol('BUCKET AKTUAL', 'BUCKET', 'BKT AKTUAL', 'CURRENT BUCKET', 'BKT');
  const idxBucketPrediksi = findCol('BUCKET PREDIKSI', 'BKT PREDIKSI', 'PREDIKSI BUCKET');
  const idxBucketClosing = findCol('BUCKET CLOSING', 'CLOSING BUCKET');
  const idxOsPokok = findCol('OS POKOK', 'OSPOKOK', 'OUTSTANDING POKOK', 'OSP', 'OS AKTUAL');
  const idxOsPokokAwal = findCol('OS POKOK AWAL', 'OSP AWAL', 'OS AWAL');
  const idxAngsTertunggak = findCol('ANGS. TERTUNGGAK', 'ANGS TERTUNGGAK', 'ANGSURAN TERTUNGGAK', 'TUNGGAKAN', 'OVERDUE AMT');
  const idxAmountPaid = findCol('AMOUNT PAID', 'AMT PAID', 'PEMBAYARAN', 'TOTAL PAID', 'BAYAR');
  const idxOverdue = findCol('OVERDUE', 'OVD', 'O/D', 'DPD', 'HARI TUNGGAKAN', 'UMUR OVERDUE');
  const idxOdPrediksi = findCol('OD PREDIKSI', 'OVD PREDIKSI', 'PREDIKSI OD', 'O/D PREDIKSI');
  const idxAngsKe = findCol('ANGSURAN KE', 'ANGS KE', 'INST NO', 'INSTALLMENT');
  const idxTenor = findCol('TENOR', 'TOP', 'JANGKA WAKTU');
  const idxDueDate = findCol('JATUH TEMPO', 'DUE DATE', 'TGL JATUH TEMPO');
  const idxPaidDate = findCol('TANGGAL PEMBAYARAN', 'PAID DATE', 'TGL BAYAR', 'PAYMENT DATE');
  const idxPaidType = findCol('PAID TYPE', 'TIPE BAYAR', 'JENIS PEMBAYARAN');
  const idxAro = findCol('ARO', 'NAMA ARO');
  const idxArh = findCol('ARH', 'NAMA ARH');
  const idxFac1 = findCol('FAC 1', 'FAC1');
  const idxFac2 = findCol('FAC 2', 'FAC2');
  const idxFaCor = findCol('FA COR', 'FACOR', 'FA_COR');
  const idxSc = findCol('SC', 'SUPERVISOR');
  const idxCollector = findCol('KOLEKTOR', 'COLLECTOR', 'NAMA KOLEKTOR', 'PETUGAS', 'COLL NAME', 'ARO');
  const idxClass = findCol('CLASSIFICATION', 'KLASIFIKASI');
  const idxDelq = findCol('DELQ CODE', 'DELQ', 'DELINQUENCY CODE');
  const idxStatusKontrak = findCol('STATUS KONTRAK', 'CONTRACT STATUS', 'STATUS');
  const idxStatusBayar = findCol('STATUS PEMBAYARAN', 'PAYMENT STATUS');
  const idxCustCat = findCol('CUSTOMER CATEGORY', 'CUST CAT', 'KATEGORI KONSUMEN');
  const idxKec = findCol('KECAMATAN', 'DISTRICT');
  const idxKel = findCol('KELURAHAN', 'DESA', 'SUBDISTRICT');
  const idxAddress = findCol('ALAMAT PENAGIHAN', 'ALAMAT', 'ADDRESS', 'BILLING ADDRESS');
  const idxPhone = findCol('NO TELP', 'NOMOR TELEPON', 'TELEPON', 'PHONE', 'HP', 'MOBILE');
  const idxLkp = findCol('LKP COMMENTS', 'LKP', 'COMMENTS', 'KETERANGAN');
  const idxJob = findCol('PEKERJAAN', 'STATUS PEKERJAAN', 'OCCUPATION', 'EMPLOYMENT');
  const idxRes = findCol('STATUS TEMPAT TINGGAL', 'RESIDENCE', 'KEPEMILIKAN RUMAH');

  const contracts: ContractOperational[] = [];
  const piiMap: Record<string, ContractPrivatePii> = {};
  let emptyKeyCount = 0;
  let duplicateCount = 0;

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const hasAnyValue = row.some((c) => cleanString(c) !== undefined);
    if (!hasAnyValue) continue;

    const rawContractNo = cleanString(row[idxContract], 80);
    if (!rawContractNo || FORMULA_ERROR_REGEX.test(rawContractNo)) {
      emptyKeyCount += 1;
      if (issues.length < 250) {
        issues.push({
          issueId: sanitizeDocId(`${sheetName}_empty_r${r + 1}`),
          importId,
          sheetName,
          cellRef: `${XLSX.utils.encode_col(idxContract)}${r + 1}`,
          issueType: 'empty_key',
          severity: 'medium',
          rawValue: rawContractNo,
          description: `Baris ${r + 1} pada sheet ${sheetName} tidak memiliki CONTRACT NO yang valid.`,
        });
      }
      continue;
    }

    const contractNo = rawContractNo.toUpperCase();
    const seen = existingKeyCounts.get(contractNo) || 0;
    existingKeyCounts.set(contractNo, seen + 1);
    const hasDuplicate = seen > 0;

    if (hasDuplicate) {
      duplicateCount += 1;
      if (issues.length < 250) {
        issues.push({
          issueId: sanitizeDocId(`${sheetName}_dup_${contractNo}_${r + 1}`),
          importId,
          sheetName,
          cellRef: `${XLSX.utils.encode_col(idxContract)}${r + 1}`,
          issueType: 'duplicate_contract',
          severity: 'high',
          rawValue: contractNo,
          description: `Duplikasi CONTRACT NO ${contractNo} terdeteksi pada sheet ${sheetName} baris ${r + 1}. Baris tidak dijumlahkan ganda.`,
        });
      }
      if (!isPreviousPeriod) {
        continue;
      }
    }

    const contractKey = sanitizeDocId(isPreviousPeriod ? `prev_${contractNo}_${r}` : `c_${contractNo}`);
    const fullName = idxName !== -1 ? cleanString(row[idxName], 200) : undefined;
    const statusKontrak = idxStatusKontrak !== -1 ? cleanString(row[idxStatusKontrak], 80) : undefined;
    const statusPembayaran = idxStatusBayar !== -1 ? cleanString(row[idxStatusBayar], 80) : undefined;
    const amountPaid = idxAmountPaid !== -1 ? parseOptionalNumber(row[idxAmountPaid]) : undefined;
    const osPokok = idxOsPokok !== -1 ? parseOptionalNumber(row[idxOsPokok]) : undefined;
    const isPaidOff = Boolean(
      (statusKontrak && /lunas|selesai|closed|paid\s*off|finish/i.test(statusKontrak)) ||
      (statusPembayaran && /lunas|full|paid\s*off|selesai/i.test(statusPembayaran))
    );

    const record: ContractOperational = {
      contractKey,
      importId,
      contractNo,
      sourceSheet: sheetName,
      periodLabel,
      hasDuplicate,
      isPaidOff,
    };

    if (fullName) record.customerInitials = maskCustomerName(fullName);
    const product = idxProduct !== -1 ? cleanString(row[idxProduct], 100) : undefined;
    if (product) record.product = product;
    const bucketAwal = idxBucketAwal !== -1 ? normalizeBucketLabel(cleanString(row[idxBucketAwal], 40)) : undefined;
    if (bucketAwal) record.bucketAwal = bucketAwal;
    const bucketAktual = idxBucketAktual !== -1 ? normalizeBucketLabel(cleanString(row[idxBucketAktual], 40)) : undefined;
    if (bucketAktual) record.bucketAktual = bucketAktual;
    const bucketPrediksi = idxBucketPrediksi !== -1 ? normalizeBucketLabel(cleanString(row[idxBucketPrediksi], 40)) : undefined;
    if (bucketPrediksi) record.bucketPrediksi = bucketPrediksi;
    const bucketClosing = idxBucketClosing !== -1 ? normalizeBucketLabel(cleanString(row[idxBucketClosing], 40)) : undefined;
    if (bucketClosing) record.bucketClosing = bucketClosing;

    if (osPokok !== undefined) record.osPokok = osPokok;
    const osPokokAwal = idxOsPokokAwal !== -1 ? parseOptionalNumber(row[idxOsPokokAwal]) : undefined;
    if (osPokokAwal !== undefined) record.osPokokAwal = osPokokAwal;
    const angsTertunggak = idxAngsTertunggak !== -1 ? parseOptionalNumber(row[idxAngsTertunggak]) : undefined;
    if (angsTertunggak !== undefined) record.angsTertunggak = angsTertunggak;
    if (amountPaid !== undefined) record.amountPaid = amountPaid;
    const overdueDays = idxOverdue !== -1 ? parseOptionalNumber(row[idxOverdue]) : undefined;
    if (overdueDays !== undefined) record.overdueDays = overdueDays;
    const odPrediksi = idxOdPrediksi !== -1 ? parseOptionalNumber(row[idxOdPrediksi]) : undefined;
    if (odPrediksi !== undefined) record.odPrediksi = odPrediksi;
    const angsuranKe = idxAngsKe !== -1 ? parseOptionalNumber(row[idxAngsKe]) : undefined;
    if (angsuranKe !== undefined) record.angsuranKe = angsuranKe;
    const tenor = idxTenor !== -1 ? parseOptionalNumber(row[idxTenor]) : undefined;
    if (tenor !== undefined) record.tenor = tenor;

    const dueDate = idxDueDate !== -1 ? parseOptionalDate(row[idxDueDate]) : undefined;
    if (dueDate) record.dueDate = dueDate;
    const paidDate = idxPaidDate !== -1 ? parseOptionalDate(row[idxPaidDate]) : undefined;
    if (paidDate) record.paidDate = paidDate;
    const paidType = idxPaidType !== -1 ? cleanString(row[idxPaidType], 80) : undefined;
    if (paidType) record.paidType = paidType;
    const aro = idxAro !== -1 ? cleanString(row[idxAro], 120) : undefined;
    if (aro) record.aro = aro;
    const arh = idxArh !== -1 ? cleanString(row[idxArh], 120) : undefined;
    if (arh) record.arh = arh;
    const fac1 = idxFac1 !== -1 ? cleanString(row[idxFac1], 120) : undefined;
    if (fac1) record.fac1 = fac1;
    const fac2 = idxFac2 !== -1 ? cleanString(row[idxFac2], 120) : undefined;
    if (fac2) record.fac2 = fac2;
    const faCor = idxFaCor !== -1 ? cleanString(row[idxFaCor], 120) : undefined;
    if (faCor) record.faCor = faCor;
    const sc = idxSc !== -1 ? cleanString(row[idxSc], 120) : undefined;
    if (sc) record.sc = sc;
    const collector = idxCollector !== -1 ? cleanString(row[idxCollector], 120) : undefined;
    if (collector) record.collector = collector;
    const classification = idxClass !== -1 ? cleanString(row[idxClass], 100) : undefined;
    if (classification) record.classification = classification;
    const delqCode = idxDelq !== -1 ? cleanString(row[idxDelq], 60) : undefined;
    if (delqCode) record.delqCode = delqCode;
    if (statusKontrak) record.statusKontrak = statusKontrak;
    if (statusPembayaran) record.statusPembayaran = statusPembayaran;
    const customerCategory = idxCustCat !== -1 ? cleanString(row[idxCustCat], 80) : undefined;
    if (customerCategory) record.customerCategory = customerCategory;
    const kecamatan = idxKec !== -1 ? cleanString(row[idxKec], 100) : undefined;
    if (kecamatan) record.kecamatan = kecamatan;
    const kelurahan = idxKel !== -1 ? cleanString(row[idxKel], 100) : undefined;
    if (kelurahan) record.kelurahan = kelurahan;

    contracts.push(record);

    if (!isPreviousPeriod) {
      const pii: ContractPrivatePii = { contractKey, importId };
      if (fullName) pii.customerName = fullName;
      const addr = idxAddress !== -1 ? cleanString(row[idxAddress], 500) : undefined;
      if (addr) pii.billingAddress = addr;
      const phone = idxPhone !== -1 ? cleanString(row[idxPhone], 80) : undefined;
      if (phone) pii.phone = phone;
      const lkp = idxLkp !== -1 ? cleanString(row[idxLkp], 1000) : undefined;
      if (lkp) pii.lkpComments = lkp;
      const job = idxJob !== -1 ? cleanString(row[idxJob], 300) : undefined;
      if (job) pii.employmentInfo = job;
      const res = idxRes !== -1 ? cleanString(row[idxRes], 150) : undefined;
      if (res) pii.residenceStatus = res;
      piiMap[contractKey] = pii;
    }
  }

  return { contracts, piiMap, emptyKeyCount, duplicateCount };
}

function extractVisitsFromTarikanMas(
  ws: XLSX.WorkSheet,
  importId: string
): {
  visits: VisitOperational[];
  visitsPii: Record<string, VisitPrivateLocation>;
} {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: true });
  if (rows.length < 2) return { visits: [], visitsPii: {} };

  const headerIdx = findHeaderRowIndex(rows, [
    'CONTRACT',
    'TANGGAL',
    'KOLEKTOR',
    'LOKASI',
    'LATITUDE',
    'LONGITUDE',
    'STATUS KONSUMEN',
    'KASUS',
  ]);
  const rawHeaders = (rows[headerIdx] || []).map((h, i) => cleanString(h, 80) || `COL_${i + 1}`);
  const findCol = buildColumnFinder(rawHeaders);

  const idxDate = findCol('TANGGAL PENANGANAN', 'TANGGAL KUNJUNGAN', 'TANGGAL', 'VISIT DATE');
  const idxCollector = findCol('NAMA KOLEKTOR', 'KOLEKTOR', 'COLLECTOR', 'PETUGAS');
  const idxCustomer = findCol('NAMA KONSUMEN', 'CUSTOMER NAME', 'KONSUMEN');
  const idxContract = findCol('CONTRACT NO', 'NO KONTRAK', 'CONTRACT');
  const idxLokasi = findCol('LOKASI KUNJUNGAN', 'LOKASI');
  const idxAlamat = findCol('ALAMAT KUNJUNGAN', 'ALAMAT', 'ADDRESS');
  const idxKec = findCol('KECAMATAN', 'DISTRICT');
  const idxBertemu = findCol('BERTEMU DENGAN', 'BERTEMU');
  const idxNamaDitemui = findCol('NAMA YANG DITEMUI', 'DITEMUI');
  const idxStatusKons = findCol('STATUS KONSUMEN');
  const idxStatusAlamat = findCol('STATUS ALAMAT');
  const idxBukti = findCol('BUKTI PEMBAYARAN', 'BUKTI');
  const idxKet = findCol('KETERANGAN KUNJUNGAN', 'KETERANGAN');
  const idxJob = findCol('INFORMASI PEKERJAAN', 'PEKERJAAN');
  const idxLingk = findCol('INFORMASI LINGKUNGAN', 'LINGKUNGAN');
  const idxUnit = findCol('INFORMASI UNIT', 'UNIT');
  const idxKasus = findCol('KASUS UTAMA', 'KASUS');
  const idxWo = findCol('LAYAK WO', 'WO');
  const idxDetailKasus = findCol('DETAIL KASUS');
  const idxPenanganan = findCol('PENANGANAN YANG TELAH DILAKUKAN', 'PENANGANAN');
  const idxPrediksi = findCol('PREDIKSI PENYELESAIAN', 'PREDIKSI');
  const idxLat = findCol('LATITUDE', 'LAT');
  const idxLng = findCol('LONGITUDE', 'LONG', 'LNG', 'LON');

  const visits: VisitOperational[] = [];
  const visitsPii: Record<string, VisitPrivateLocation> = {};

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const hasAnyValue = row.some((c) => cleanString(c) !== undefined);
    if (!hasAnyValue) continue;

    const visitId = sanitizeDocId(`v_${r + 1}_${cleanString(row[idxContract], 24) || 'row'}`);
    const visit: VisitOperational = {
      visitId,
      importId,
      sourceRow: r + 1,
    };

    const contractNo = idxContract !== -1 ? cleanString(row[idxContract], 80)?.toUpperCase() : undefined;
    if (contractNo) visit.contractNo = contractNo;
    const visitDate = idxDate !== -1 ? parseOptionalDate(row[idxDate]) : undefined;
    if (visitDate) visit.visitDate = visitDate;
    const collector = idxCollector !== -1 ? cleanString(row[idxCollector], 120) : undefined;
    if (collector) visit.collector = collector;
    const kecamatan = idxKec !== -1 ? cleanString(row[idxKec], 100) : undefined;
    if (kecamatan) visit.kecamatan = kecamatan;
    const lokasiKunjungan = idxLokasi !== -1 ? cleanString(row[idxLokasi], 160) : undefined;
    if (lokasiKunjungan) visit.lokasiKunjungan = lokasiKunjungan;
    const bertemuDengan = idxBertemu !== -1 ? cleanString(row[idxBertemu], 100) : undefined;
    if (bertemuDengan) visit.bertemuDengan = bertemuDengan;
    const statusKonsumen = idxStatusKons !== -1 ? cleanString(row[idxStatusKons], 100) : undefined;
    if (statusKonsumen) visit.statusKonsumen = statusKonsumen;
    const statusAlamat = idxStatusAlamat !== -1 ? cleanString(row[idxStatusAlamat], 100) : undefined;
    if (statusAlamat) visit.statusAlamat = statusAlamat;
    const buktiPembayaran = idxBukti !== -1 ? cleanString(row[idxBukti], 160) : undefined;
    if (buktiPembayaran) visit.buktiPembayaran = buktiPembayaran;
    const infoPekerjaan = idxJob !== -1 ? cleanString(row[idxJob], 240) : undefined;
    if (infoPekerjaan) visit.infoPekerjaan = infoPekerjaan;
    const kasusUtama = idxKasus !== -1 ? cleanString(row[idxKasus], 200) : undefined;
    if (kasusUtama) visit.kasusUtama = kasusUtama;
    const layakWo = idxWo !== -1 ? cleanString(row[idxWo], 60) : undefined;
    if (layakWo) visit.layakWo = layakWo;
    const prediksiPenyelesaian = idxPrediksi !== -1 ? cleanString(row[idxPrediksi], 160) : undefined;
    if (prediksiPenyelesaian) visit.prediksiPenyelesaian = prediksiPenyelesaian;

    visits.push(visit);

    const pii: VisitPrivateLocation = { visitId, importId };
    const customerName = idxCustomer !== -1 ? cleanString(row[idxCustomer], 200) : undefined;
    if (customerName) pii.customerName = customerName;
    const alamatKunjungan = idxAlamat !== -1 ? cleanString(row[idxAlamat], 500) : undefined;
    if (alamatKunjungan) pii.alamatKunjungan = alamatKunjungan;
    const namaYangDitemui = idxNamaDitemui !== -1 ? cleanString(row[idxNamaDitemui], 160) : undefined;
    if (namaYangDitemui) pii.namaYangDitemui = namaYangDitemui;
    const keteranganKunjungan = idxKet !== -1 ? cleanString(row[idxKet], 1000) : undefined;
    if (keteranganKunjungan) pii.keteranganKunjungan = keteranganKunjungan;
    const infoLingkungan = idxLingk !== -1 ? cleanString(row[idxLingk], 500) : undefined;
    if (infoLingkungan) pii.infoLingkungan = infoLingkungan;
    const infoUnit = idxUnit !== -1 ? cleanString(row[idxUnit], 400) : undefined;
    if (infoUnit) pii.infoUnit = infoUnit;
    const detailKasus = idxDetailKasus !== -1 ? cleanString(row[idxDetailKasus], 1000) : undefined;
    if (detailKasus) pii.detailKasus = detailKasus;
    const penanganan = idxPenanganan !== -1 ? cleanString(row[idxPenanganan], 1000) : undefined;
    if (penanganan) pii.penanganan = penanganan;

    const lat = idxLat !== -1 ? parseOptionalNumber(row[idxLat]) : undefined;
    const lng = idxLng !== -1 ? parseOptionalNumber(row[idxLng]) : undefined;
    if (lat !== undefined && lat >= -90 && lat <= 90) pii.latitude = lat;
    if (lng !== undefined && lng >= -180 && lng <= 180) pii.longitude = lng;

    visitsPii[visitId] = pii;
  }

  return { visits, visitsPii };
}

function inferKpiRoleCategory(sheetName: string): string {
  const u = sheetName.toUpperCase();
  if (u.includes('ARO')) return 'Staf Penagihan II';
  if (u.includes('ARH')) return 'Kepala Unit Penagihan Cabang';
  return 'Kepala Cabang Penagihan';
}

function extractKpiRecordsFromSheet(
  ws: XLSX.WorkSheet,
  sheetName: string,
  importId: string
): KpiRecord[] {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: true });
  if (rows.length < 2) return [];

  const headerIdx = findHeaderRowIndex(rows, [
    'KPI',
    'INDIKATOR',
    'KOMPONEN',
    'TARGET',
    'AKTUAL',
    'ACTUAL',
    'ACH',
    'BOBOT',
    'WEIGHT',
    'SKOR',
    'INSENTIF',
  ]);
  const rawHeaders = (rows[headerIdx] || []).map((h, i) => cleanString(h, 80) || `COL_${i + 1}`);
  const findCol = buildColumnFinder(rawHeaders);

  const idxMetric = findCol('KPI', 'INDIKATOR', 'KOMPONEN', 'URAIAN', 'PARAMETER', 'METRIK', 'KETERANGAN');
  const idxActual = findCol('AKTUAL', 'ACTUAL', 'REALISASI');
  const idxTarget = findCol('TARGET', 'BUDGET', 'RENCANA');
  const idxAch = findCol('ACHIEVEMENT', 'ACH', 'PENCAPAIAN', '% ACH');
  const idxWeight = findCol('BOBOT', 'WEIGHT');
  const idxWeighted = findCol('ACH X BOBOT', 'SKOR', 'SCORE', 'NILAI', 'TOTAL', 'WEIGHTED');
  const idxInsentif = findCol('INSENTIF', 'INCENTIVE', 'KONVERSI');
  const roleCategory = inferKpiRoleCategory(sheetName);

  const records: KpiRecord[] = [];
  for (let r = headerIdx + 1; r < Math.min(rows.length, headerIdx + 150); r++) {
    const row = rows[r] || [];
    const metricName = idxMetric !== -1
      ? cleanString(row[idxMetric], 200)
      : cleanString(row.find((c) => typeof c === 'string' && c.trim().length > 2), 200);
    if (!metricName) continue;

    const achCellRef = idxAch !== -1 ? XLSX.utils.encode_cell({ r, c: idxAch }) : undefined;
    const scoreCellRef = idxWeighted !== -1 ? XLSX.utils.encode_cell({ r, c: idxWeighted }) : undefined;
    const achCell = achCellRef ? ws[achCellRef] : undefined;
    const scoreCell = scoreCellRef ? ws[scoreCellRef] : undefined;
    const actualVal = idxActual !== -1 ? cleanString(row[idxActual], 100) : undefined;
    const targetVal = idxTarget !== -1 ? cleanString(row[idxTarget], 100) : undefined;

    const rawAchStr = idxAch !== -1 ? String(row[idxAch] ?? '') : '';
    const rawScoreStr = idxWeighted !== -1 ? String(row[idxWeighted] ?? '') : '';
    const hasFormulaError = Boolean(
      (achCell && achCell.t === 'e') ||
      (scoreCell && scoreCell.t === 'e') ||
      FORMULA_ERROR_REGEX.test(rawAchStr.trim()) ||
      FORMULA_ERROR_REGEX.test(rawScoreStr.trim())
    );
    const formulaRaw = cleanString(scoreCell?.f || achCell?.f, 500);
    const hasExternalRef = Boolean(formulaRaw && EXTERNAL_REF_REGEX.test(formulaRaw));

    const rec: KpiRecord = {
      kpiId: sanitizeDocId(`kpi_${sheetName}_${r + 1}`),
      importId,
      sourceSheet: sheetName,
      sourceCell: scoreCellRef || achCellRef || `A${r + 1}`,
      roleCategory,
      metricName,
      hasFormulaError: hasFormulaError || hasExternalRef,
    };

    if (actualVal) rec.actualValue = actualVal;
    if (targetVal) rec.targetValue = targetVal;
    const achNum = idxAch !== -1 ? parseOptionalNumber(row[idxAch]) : undefined;
    if (achNum !== undefined && !hasFormulaError) rec.achievementPct = achNum <= 3 && achNum > 0 && String(achCell?.z || '').includes('%') ? achNum * 100 : achNum;
    const wNum = idxWeight !== -1 ? parseOptionalNumber(row[idxWeight]) : undefined;
    if (wNum !== undefined) rec.weightPct = wNum <= 1 && wNum > 0 && String(ws[XLSX.utils.encode_cell({ r, c: idxWeight })]?.z || '').includes('%') ? wNum * 100 : wNum;
    const sNum = idxWeighted !== -1 ? parseOptionalNumber(row[idxWeighted]) : undefined;
    if (sNum !== undefined && !hasFormulaError) rec.weightedScore = sNum;
    const ins = idxInsentif !== -1 ? cleanString(row[idxInsentif], 200) : undefined;
    if (ins) rec.incentiveNote = ins;
    if (formulaRaw) rec.formulaRaw = formulaRaw;
    if (hasFormulaError) {
      rec.errorMessage = `Formula error pada Excel (${rawScoreStr || rawAchStr || 'tidak dapat diverifikasi'}). Nilai tidak dikarang.`;
    } else if (hasExternalRef) {
      rec.errorMessage = 'Formula mengacu ke workbook eksternal yang tidak tersedia.';
    }

    records.push(rec);
  }
  return records;
}

export function parseWorkbookArrayBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  fileSizeBytes: number,
  importId: string,
  overridePeriodLabel?: string
): ParsedWorkbookBundle {
  const bytes = new Uint8Array(buffer);
  const fileHash = makeSimpleHash(bytes);
  const wb = XLSX.read(buffer, {
    type: 'array',
    cellFormula: true,
    cellDates: true,
    cellNF: true,
    cellText: false,
  });

  const periodLabel = cleanString(overridePeriodLabel, 80) || inferPeriodLabel(fileName);
  const issues: QualityIssue[] = [];
  const sheets: SheetMetadata[] = [];
  const summaryRows: SheetSummaryRow[] = [];

  let totalRowsAcrossSheets = 0;
  let formulaErrorCount = 0;
  let externalRefCount = 0;
  let hiddenStructureCount = 0;
  let emptyKeyCount = 0;
  let duplicateContractCount = 0;

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const ref = ws['!ref'];
    const range = ref ? XLSX.utils.decode_range(ref) : { s: { r: 0, c: 0 }, e: { r: -1, c: -1 } };
    const rowCount = range.e.r >= range.s.r ? range.e.r - range.s.r + 1 : 0;
    const colCount = range.e.c >= range.s.c ? range.e.c - range.s.c + 1 : 0;
    totalRowsAcrossSheets += rowCount;

    const hiddenRowCount = (ws['!rows'] || []).filter((r) => Boolean(r && r.hidden)).length;
    const hiddenColCount = (ws['!cols'] || []).filter((c) => Boolean(c && c.hidden)).length;
    if (hiddenRowCount > 0 || hiddenColCount > 0) {
      hiddenStructureCount += hiddenRowCount + hiddenColCount;
      if (issues.length < 250) {
        issues.push({
          issueId: sanitizeDocId(`hid_${sheetName}`),
          importId,
          sheetName,
          issueType: 'hidden_structure',
          severity: 'low',
          description: `Sheet ${sheetName} memiliki ${hiddenRowCount} baris tersembunyi dan ${hiddenColCount} kolom tersembunyi.`,
        });
      }
    }

    let sheetErrCount = 0;
    let sheetExtCount = 0;
    for (const addr of Object.keys(ws)) {
      if (addr.startsWith('!')) continue;
      const cell = ws[addr] as XLSX.CellObject;
      if (!cell) continue;
      const isErr = cell.t === 'e' || (typeof cell.v === 'string' && FORMULA_ERROR_REGEX.test(cell.v.trim()));
      if (isErr) {
        sheetErrCount += 1;
        formulaErrorCount += 1;
        if (issues.length < 250) {
          issues.push({
            issueId: sanitizeDocId(`err_${sheetName}_${addr}`),
            importId,
            sheetName,
            cellRef: addr,
            issueType: 'formula_error',
            severity: 'high',
            rawValue: cleanString(cell.w || cell.v, 100) || 'ERROR',
            description: `Formula error (${cleanString(cell.w || cell.v, 40) || 'Error'}) pada sel ${sheetName}!${addr}. Nilai asli dipertahankan tanpa substitusi otomatis.`,
          });
        }
      }
      if (cell.f && EXTERNAL_REF_REGEX.test(cell.f)) {
        sheetExtCount += 1;
        externalRefCount += 1;
        if (issues.length < 250) {
          issues.push({
            issueId: sanitizeDocId(`ext_${sheetName}_${addr}`),
            importId,
            sheetName,
            cellRef: addr,
            issueType: 'external_ref',
            severity: 'medium',
            rawValue: cleanString(cell.f, 200),
            description: `Referensi workbook eksternal ditemukan pada ${sheetName}!${addr}.`,
          });
        }
      }
    }

    const previewRows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: true });
    const headerRow = (previewRows[0] || []).slice(0, 120).map((c, i) => cleanString(c, 60) || `Kolom ${i + 1}`);
    let emptyCellCount = 0;
    const scanRows = Math.min(previewRows.length, 200);
    for (let r = 1; r < scanRows; r++) {
      const row = previewRows[r] || [];
      for (let c = 0; c < Math.min(row.length, 40); c++) {
        if (row[c] === '' || row[c] === null || row[c] === undefined) emptyCellCount += 1;
      }
    }

    sheets.push({
      sheetId: sanitizeDocId(`sh_${sheetName}`),
      importId,
      sheetName,
      category: getSheetCategory(sheetName),
      rowCount,
      colCount,
      headers: headerRow,
      errorCount: sheetErrCount,
      emptyCellCount,
      hiddenRowCount,
      hiddenColCount,
      externalRefCount: sheetExtCount,
      parseStatus: sheetErrCount > 0 || sheetExtCount > 0 ? 'warning' : 'success',
    });

    if (SUMMARY_SHEETS.has(sheetName) || SUMMARY_SHEETS.has(sheetName.trim())) {
      const maxSummaryRows = Math.min(previewRows.length, 80);
      for (let r = 0; r < maxSummaryRows; r++) {
        const row = previewRows[r] || [];
        const hasContent = row.some((c) => cleanString(c) !== undefined);
        if (!hasContent) continue;
        const vals = row.slice(0, 30).map((c) => cleanString(c, 120) || '');
        const frms: string[] = [];
        let rowHasErr = false;
        for (let c = 0; c < Math.min(row.length, 30); c++) {
          const addr = XLSX.utils.encode_cell({ r, c });
          const cell = ws[addr] as XLSX.CellObject | undefined;
          frms.push(cell?.f ? cleanString(cell.f, 120) || '' : '');
          if (cell?.t === 'e' || FORMULA_ERROR_REGEX.test(vals[c])) {
            rowHasErr = true;
          }
        }
        summaryRows.push({
          rowId: sanitizeDocId(`sr_${sheetName}_${r + 1}`),
          importId,
          sheetName,
          rowIndex: r + 1,
          values: vals,
          formulas: frms,
          hasError: rowHasErr,
        });
      }
    }
  }

  const lowerExisting = new Set(wb.SheetNames.map((s) => s.trim().toUpperCase()));
  const missingExpectedSheets = EXPECTED_WORKBOOK_SHEETS.filter(
    (s) => !lowerExisting.has(s.name.toUpperCase())
  ).map((s) => s.name);

  // Extract master contracts preferring ABR N > ALL > ABR CBG > ABR KP > Listing > DATA
  const contractSheetPriority = ['ABR N', 'ALL', 'ABR CBG', 'ABR KP', 'Listing', 'DATA', 'C0 12PD', 'C0', 'C1', 'C2', 'C3', '90UP'];
  const keyCounts = new Map<string, number>();
  let contracts: ContractOperational[] = [];
  let contractsPii: Record<string, ContractPrivatePii> = {};
  let primarySourceSheet: string | null = null;

  for (const targetName of contractSheetPriority) {
    const matched = wb.SheetNames.find((s) => s.trim().toUpperCase() === targetName.toUpperCase());
    if (!matched) continue;
    const result = extractContractsFromSheet(
      wb.Sheets[matched],
      matched,
      importId,
      periodLabel,
      issues,
      keyCounts,
      false
    );
    if (result.contracts.length > 0 && !primarySourceSheet) {
      primarySourceSheet = matched;
      contracts = result.contracts;
      contractsPii = result.piiMap;
      emptyKeyCount += result.emptyKeyCount;
      duplicateContractCount += result.duplicateCount;
      break;
    }
  }

  // Extract previous period contracts from ABR N-1 strictly for bucket transition comparison
  let previousContracts: ContractOperational[] = [];
  const prevSheet = wb.SheetNames.find((s) => s.trim().toUpperCase() === 'ABR N-1');
  if (prevSheet) {
    const prevKeyCounts = new Map<string, number>();
    const prevRes = extractContractsFromSheet(
      wb.Sheets[prevSheet],
      prevSheet,
      importId,
      'Periode Sebelumnya (ABR N-1)',
      issues,
      prevKeyCounts,
      true
    );
    previousContracts = prevRes.contracts;
  }

  // Extract TARIKAN MAS visits
  let visits: VisitOperational[] = [];
  let visitsPii: Record<string, VisitPrivateLocation> = {};
  const tarikanSheet = wb.SheetNames.find((s) => s.trim().toUpperCase().includes('TARIKAN'));
  if (tarikanSheet) {
    const vRes = extractVisitsFromTarikanMas(wb.Sheets[tarikanSheet], importId);
    visits = vRes.visits;
    visitsPii = vRes.visitsPii;
  }

  // Check unmatched CONTRACT NO between TARIKAN MAS and master contracts
  const masterSet = new Set(contracts.map((c) => c.contractNo));
  let unmatchedContractCount = 0;
  for (const v of visits) {
    if (v.contractNo && masterSet.size > 0 && !masterSet.has(v.contractNo)) {
      unmatchedContractCount += 1;
      if (issues.length < 250) {
        issues.push({
          issueId: sanitizeDocId(`unm_${v.visitId}`),
          importId,
          sheetName: tarikanSheet || 'TARIKAN MAS',
          issueType: 'unmatched_contract',
          severity: 'medium',
          rawValue: v.contractNo,
          description: `CONTRACT NO ${v.contractNo} pada kunjungan baris ${v.sourceRow} tidak ditemukan pada sheet master (${primarySourceSheet || '—'}).`,
        });
      }
    }
  }

  // Extract KPI sheets
  const kpiRecords: KpiRecord[] = [];
  for (const name of wb.SheetNames) {
    const upper = name.trim().toUpperCase();
    if (upper === 'KPI ARO' || upper === 'KPI ARH' || upper === 'KPI') {
      kpiRecords.push(...extractKpiRecordsFromSheet(wb.Sheets[name], name, importId));
    }
  }

  return {
    fileName,
    fileSizeBytes,
    fileHash,
    periodLabel,
    referenceDate: new Date().toISOString().slice(0, 10),
    sheetNames: wb.SheetNames,
    sheets,
    missingExpectedSheets,
    summaryRows,
    contracts,
    contractsPii,
    previousContracts,
    visits,
    visitsPii,
    kpiRecords,
    qualityIssues: issues,
    stats: {
      totalRowsAcrossSheets,
      formulaErrorCount,
      externalRefCount,
      duplicateContractCount,
      unmatchedContractCount,
      emptyKeyCount,
      hiddenStructureCount,
    },
  };
}

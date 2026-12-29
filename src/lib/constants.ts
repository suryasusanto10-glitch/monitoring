import type { ExpectedSheetDef, NavSectionId, SheetCategory, UserRole } from '../types/collection';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'suryasusanto10@gmail.com';
export const DEFAULT_BRANCH = 'Gresik';
export const APP_TIMEZONE = 'Asia/Jakarta';

export const EXPECTED_WORKBOOK_SHEETS: ExpectedSheetDef[] = [
  { index: 1, name: 'DATA', category: 'master', categoryLabel: 'Master Data', purpose: 'Sumber utama transaksi dan data mentah kontrak.' },
  { index: 2, name: 'Pivot', category: 'branch_ops', categoryLabel: 'Analisis Operasional', purpose: 'Ringkasan pivot performa dan distribusi portofolio.' },
  { index: 3, name: 'MONITORING', category: 'monitoring', categoryLabel: 'Monitoring Flow', purpose: 'Rekapitulasi monitoring harian cabang Gresik.' },
  { index: 4, name: 'KPI ARO', category: 'kpi', categoryLabel: 'KPI & Insentif', purpose: 'Penilaian KPI Staf Penagihan II (ARO).' },
  { index: 5, name: 'KPI ARH', category: 'kpi', categoryLabel: 'KPI & Insentif', purpose: 'Penilaian KPI Kepala Unit Penagihan Cabang (ARH).' },
  { index: 6, name: 'COUNT', category: 'branch_ops', categoryLabel: 'Analisis Operasional', purpose: 'Rekap jumlah kontrak dan metrik hitung.' },
  { index: 7, name: 'Listing', category: 'master', categoryLabel: 'Master Data', purpose: 'Daftar rincian kontrak dan konsumen.' },
  { index: 8, name: 'C0 12PD', category: 'bucket', categoryLabel: 'Bucket & Delinquency', purpose: 'Segmen bucket C0 12PD.' },
  { index: 9, name: 'C0', category: 'bucket', categoryLabel: 'Bucket & Delinquency', purpose: 'Segmen bucket C0.' },
  { index: 10, name: 'C1', category: 'bucket', categoryLabel: 'Bucket & Delinquency', purpose: 'Segmen bucket C1.' },
  { index: 11, name: 'C2', category: 'bucket', categoryLabel: 'Bucket & Delinquency', purpose: 'Segmen bucket C2.' },
  { index: 12, name: 'C3', category: 'bucket', categoryLabel: 'Bucket & Delinquency', purpose: 'Segmen bucket C3.' },
  { index: 13, name: '90UP', category: 'bucket', categoryLabel: 'Bucket & Delinquency', purpose: 'Segmen bucket 90UP (overdue >= 90 hari).' },
  { index: 14, name: 'ALL', category: 'master', categoryLabel: 'Master Data', purpose: 'Gabungan seluruh segmen kontrak aktif.' },
  { index: 15, name: 'PREDIKSI', category: 'prediction', categoryLabel: 'Prediksi Closing', purpose: 'Perhitungan proyeksi closing akhir bulan.' },
  { index: 16, name: 'MONTR', category: 'monitoring', categoryLabel: 'Monitoring Flow', purpose: 'Ringkasan monitoring flow dan progres pembayaran.' },
  { index: 17, name: 'Bucket', category: 'bucket', categoryLabel: 'Bucket & Delinquency', purpose: 'Matriks posisi bucket dan perpindahan.' },
  { index: 18, name: 'ABR N', category: 'history', categoryLabel: 'Portofolio Berjalan', purpose: 'Data portofolio ABR periode berjalan (N).' },
  { index: 19, name: 'ABR N-1', category: 'history', categoryLabel: 'Portofolio Sebelumnya', purpose: 'Data portofolio ABR periode sebelumnya (N-1).' },
  { index: 20, name: 'MAP N', category: 'assignment', categoryLabel: 'Penugasan Kolektor', purpose: 'Pemetaan penugasan wilayah dan kolektor.' },
  { index: 21, name: 'DelQ', category: 'bucket', categoryLabel: 'Bucket & Delinquency', purpose: 'Analisis delinquency dan kode DELQ.' },
  { index: 22, name: 'Day', category: 'monitoring', categoryLabel: 'Monitoring Flow', purpose: 'Pergerakan harian dan sisa hari menuju closing.' },
  { index: 23, name: 'ABR KP', category: 'master', categoryLabel: 'Master Data', purpose: 'Data portofolio kantor pusat (KP).' },
  { index: 24, name: 'ABR CBG', category: 'master', categoryLabel: 'Master Data', purpose: 'Data portofolio cabang (CBG).' },
  { index: 25, name: 'KPI', category: 'kpi', categoryLabel: 'KPI & Insentif', purpose: 'Rekap KPI Kepala Cabang Penagihan & insentif.' },
  { index: 26, name: 'TARIKAN MAS', category: 'visit', categoryLabel: 'Kunjungan Lapangan', purpose: 'Histori kunjungan lapangan, hasil, dan koordinat GPS.' },
];

export const BUCKET_ORDER = ['C0 12PD', 'C0', 'C1', 'C2', 'C3', '90UP'] as const;

export const BUCKET_COLORS: Record<string, string> = {
  'C0 12PD': '#0D9488',
  C0: '#0284C7',
  C1: '#2563EB',
  C2: '#D97706',
  C3: '#EA580C',
  '90UP': '#B91C1C',
  LAINNYA: '#64748B',
};

export const SUMMARY_SHEETS = new Set([
  'MONITORING',
  'MONTR',
  'PREDIKSI',
  'Bucket',
  'Day',
  'DelQ',
  'COUNT',
  'Pivot',
  'MAP N',
]);

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrator Sistem',
  kacab: 'Kepala Cabang Penagihan',
  kanit: 'Kepala Unit Penagihan',
  kolektor: 'Staf Penagihan / Kolektor',
  viewer: 'Peninjau Terbatas',
};

export const CATEGORY_LABELS: Record<SheetCategory, string> = {
  master: 'Master Data',
  history: 'Riwayat Portofolio',
  bucket: 'Bucket & Delinquency',
  monitoring: 'Monitoring Flow',
  assignment: 'Penugasan Kolektor',
  prediction: 'Prediksi Closing',
  visit: 'Kunjungan Lapangan',
  kpi: 'KPI & Insentif',
  branch_ops: 'Operasional Cabang',
  other: 'Lainnya',
};

export const NAV_ITEMS: Array<{ id: NavSectionId; label: string; group: string }> = [
  { id: 'update_abrn', label: 'UPDATE ABR N', group: 'Kerja Harian' },
  { id: 'history', label: 'Riwayat Perubahan', group: 'Kerja Harian' },
  { id: 'dashboard', label: 'Dashboard Utama', group: 'Ringkasan' },
  { id: 'portfolio', label: 'Portofolio Konsumen', group: 'Operasional' },
  { id: 'buckets', label: 'Monitoring Bucket', group: 'Operasional' },
  { id: 'daily', label: 'Monitoring Harian', group: 'Operasional' },
  { id: 'collectors', label: 'Monitoring Kolektor', group: 'Operasional' },
  { id: 'kpi', label: 'KPI & Insentif', group: 'Evaluasi' },
  { id: 'prediction', label: 'Prediksi Closing', group: 'Evaluasi' },
  { id: 'visits', label: 'Kunjungan & Peta', group: 'Lapangan' },
  { id: 'delinquency', label: 'Analisis Delinquency', group: 'Lapangan' },
  { id: 'import', label: 'Data & Import Awal', group: 'Administrasi' },
  { id: 'quality', label: 'Data Quality', group: 'Administrasi' },
  { id: 'admin', label: 'Hak Akses & Audit Log', group: 'Administrasi' },
];

export const HANDLING_STATUS_OPTIONS = [
  'Belum Dihubungi',
  'Sudah Dihubungi',
  'Janji Bayar (PTP)',
  'Kunjungan Ulang',
  'Menunggu Konfirmasi Pembayaran',
  'Sudah Bayar / Selesai',
  'Eskalasi Kepala Unit',
  'Perlu Tindak Lanjut',
] as const;

export const VISIT_RESULT_OPTIONS = [
  'Bertemu Konsumen',
  'Bertemu Keluarga',
  'Rumah Kosong',
  'Pindah Alamat',
  'Unit Tidak Ditemukan',
  'Bayar di Tempat',
  'Janji Bayar',
  'Dihubungi via Telepon/WA',
] as const;

export const FIELD_LABELS: Record<string, string> = {
  customerName: 'NAMA CUSTOMER',
  customerCategory: 'CUSTOMER CATEGORY',
  product: 'PRODUCT',
  billingAddress: 'ALAMAT',
  phone: 'NOMOR TELEPON',
  osPokok: 'OS POKOK',
  amountPaid: 'AMOUNT PAID',
  angsTertunggak: 'ANGS. TERTUNGGAK',
  angsuranKe: 'ANGSURAN KE',
  tenor: 'TENOR',
  overdueDays: 'O/D',
  paidDate: 'PAID DATE',
  paidType: 'PAID TYPE',
  aro: 'ARO',
  arh: 'ARH',
  fac1: 'FAC1',
  fac2: 'FAC2',
  bucketAwal: 'BUCKET AWAL',
  bucketAktual: 'BUCKET ACTUAL',
  bucketPrediksi: 'BUCKET PREDIKSI',
  odPrediksi: 'OD PREDIKSI',
  classification: 'CLASSIFICATION',
  delqCode: 'DELQ CODE',
  lkpComments: 'LKP COMMENTS',
  handlingStatus: 'Status Penanganan',
  operationalUpdateDate: 'Tanggal Update',
  officerNote: 'Keterangan Petugas',
  visitResult: 'Hasil Kunjungan',
  followUpAction: 'Tindak Lanjut',
  extraNote: 'Catatan Tambahan',
};

export function canAccessPii(role: UserRole | undefined): boolean {
  return role === 'admin' || role === 'kacab' || role === 'kanit';
}

export function canEditOperational(role: UserRole | undefined): boolean {
  return role === 'admin' || role === 'kacab' || role === 'kanit' || role === 'kolektor';
}

export function canRevertHistory(role: UserRole | undefined): boolean {
  return role === 'admin' || role === 'kacab' || role === 'kanit';
}

export function canImportData(role: UserRole | undefined): boolean {
  return role === 'admin' || role === 'kacab';
}

export function canExportData(role: UserRole | undefined): boolean {
  return role === 'admin' || role === 'kacab' || role === 'kanit';
}

export function canViewAuditLogs(role: UserRole | undefined): boolean {
  return role === 'admin' || role === 'kacab' || role === 'kanit';
}

export function canManageRoles(role: UserRole | undefined): boolean {
  return role === 'admin';
}

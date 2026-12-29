import * as XLSX from 'xlsx';
import type { ContractOperational, ContractPrivatePii } from '../types/collection';

function buildExportRows(
  contracts: ContractOperational[],
  includePii: boolean,
  piiMap: Record<string, ContractPrivatePii>
) {
  return contracts.map((c) => {
    const pii = includePii ? piiMap[c.contractKey] : undefined;
    return {
      'CONTRACT NO': c.contractNo,
      'NAMA KONSUMEN': includePii ? (pii?.customerName || c.customerInitials || '') : (c.customerInitials || ''),
      'PRODUK': c.product || '',
      'BUCKET AWAL': c.bucketAwal || '',
      'BUCKET AKTUAL': c.bucketAktual || '',
      'BUCKET PREDIKSI': c.bucketPrediksi || '',
      'OS POKOK': c.osPokok ?? '',
      'ANGS. TERTUNGGAK': c.angsTertunggak ?? '',
      'AMOUNT PAID': c.amountPaid ?? '',
      'OVERDUE (HARI)': c.overdueDays ?? '',
      'ANGSURAN KE': c.angsuranKe ?? '',
      'TENOR': c.tenor ?? '',
      'JATUH TEMPO': c.dueDate || '',
      'TANGGAL BAYAR': c.paidDate || '',
      'PAID TYPE': c.paidType || '',
      'KOLEKTOR': c.collector || '',
      'FAC 1': c.fac1 || '',
      'FAC 2': c.fac2 || '',
      'FA COR': c.faCor || '',
      'SC': c.sc || '',
      'CLASSIFICATION': c.classification || '',
      'DELQ CODE': c.delqCode || '',
      'STATUS KONTRAK': c.statusKontrak || '',
      'STATUS PEMBAYARAN': c.statusPembayaran || '',
      'CUSTOMER CATEGORY': c.customerCategory || '',
      'KECAMATAN': c.kecamatan || '',
      'KELURAHAN': c.kelurahan || '',
      ...(includePii
        ? {
            'ALAMAT PENAGIHAN': pii?.billingAddress || '',
            'NO TELEPON': pii?.phone || '',
            'LKP COMMENTS': pii?.lkpComments || '',
          }
        : {}),
      'SUMBER SHEET': c.sourceSheet,
    };
  });
}

export function exportContractsToXlsx(
  contracts: ContractOperational[],
  fileName: string,
  includePii: boolean,
  piiMap: Record<string, ContractPrivatePii>
): void {
  const rows = buildExportRows(contracts, includePii, piiMap);
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Portofolio');
  XLSX.writeFile(wb, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export function exportContractsToCsv(
  contracts: ContractOperational[],
  fileName: string,
  includePii: boolean,
  piiMap: Record<string, ContractPrivatePii>
): void {
  const rows = buildExportRows(contracts, includePii, piiMap);
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

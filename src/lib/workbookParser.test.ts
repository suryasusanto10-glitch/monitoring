import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { EXPECTED_WORKBOOK_SHEETS } from './constants';
import { parseWorkbookArrayBuffer } from './workbookParser';

function buildRealistic26SheetWorkbookBuffer(): ArrayBuffer {
  const wb = XLSX.utils.book_new();

  for (const def of EXPECTED_WORKBOOK_SHEETS) {
    if (def.name === 'ABR N') {
      const ws = XLSX.utils.aoa_to_sheet([
        ['CONTRACT NO', 'NAMA KONSUMEN', 'PRODUK', 'BUCKET AWAL', 'BUCKET AKTUAL', 'OS POKOK', 'ANGS. TERTUNGGAK', 'AMOUNT PAID', 'OVERDUE', 'KOLEKTOR', 'STATUS KONTRAK', 'ALAMAT PENAGIHAN', 'NO TELP', 'KECAMATAN'],
        ['GRK-001', 'Budi Santoso', 'Motor Baru', 'C1', 'C0', 12000000, 1500000, 1500000, 12, 'Andi Wijaya', 'Aktif', 'Jl. Veteran No. 12 Gresik', '081234567890', 'Kebomas'],
        ['GRK-002', 'Siti Aminah', 'Multiguna', 'C1', 'C2', 25000000, 3200000, 0, 45, 'Rini Kartika', 'Aktif', 'Jl. Kartini No. 5 Gresik', '081987654321', 'Gresik'],
        ['GRK-002', 'Siti Aminah Duplikat', 'Multiguna', 'C1', 'C2', 25000000, 3200000, 0, 45, 'Rini Kartika', 'Aktif', 'Jl. Kartini No. 5 Gresik', '081987654321', 'Gresik'],
        ['', 'Tanpa Kontrak', 'Motor Baru', 'C0', 'C0', 5000000, 500000, 0, 5, 'Andi Wijaya', 'Aktif', 'Alamat Kosong', '', 'Manyar'],
        ['GRK-003', 'Budi Santoso', 'Mobil Bekas', 'C2', 'C2', 80000000, '', 80000000, 0, 'Andi Wijaya', 'Lunas', 'Jl. Panglima Sudirman No. 8', '08111222333', 'Manyar'],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, def.name);
    } else if (def.name === 'ABR N-1') {
      const ws = XLSX.utils.aoa_to_sheet([
        ['CONTRACT NO', 'NAMA KONSUMEN', 'BUCKET AKTUAL', 'OS POKOK'],
        ['GRK-001', 'Budi Santoso', 'C1', 13500000],
        ['GRK-002', 'Siti Aminah', 'C1', 25000000],
        ['GRK-003', 'Budi Santoso', 'C2', 80000000],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, def.name);
    } else if (def.name === 'TARIKAN MAS') {
      const ws = XLSX.utils.aoa_to_sheet([
        ['TANGGAL PENANGANAN', 'NAMA KOLEKTOR', 'NAMA KONSUMEN', 'CONTRACT NO', 'LOKASI KUNJUNGAN', 'ALAMAT KUNJUNGAN', 'KECAMATAN', 'BERTEMU DENGAN', 'STATUS KONSUMEN', 'STATUS ALAMAT', 'KASUS UTAMA', 'LATITUDE', 'LONGITUDE'],
        ['2026-12-10', 'Andi Wijaya', 'Budi Santoso', 'GRK-001', 'Rumah', 'Jl. Veteran No. 12 Gresik', 'Kebomas', 'Konsumen', 'Kooperatif', 'Sesuai', 'Janji Bayar', -7.1568, 112.6555],
        ['2026-12-11', 'Rini Kartika', 'Tanpa Master', 'GRK-999', 'Kantor', 'Jl. Raya Manyar No. 9', 'Manyar', 'Tidak Bertemu', 'Tidak Ditemui', 'Alamat Kosong', 'Gagal Tagih', -7.1201, 112.6152],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, def.name);
    } else if (def.name === 'KPI ARO') {
      const ws = XLSX.utils.aoa_to_sheet([
        ['INDIKATOR', 'AKTUAL', 'TARGET', 'ACHIEVEMENT', 'BOBOT', 'SKOR'],
        ['Flow C0 to C1', 0.85, 0.9, 94.4, 30, 28.32],
        ['Recovery 90UP', '#DIV/0!', 0.25, '#DIV/0!', 20, '#REF!'],
      ]);
      ws['F3'] = { t: 'e', v: 0x17, w: '#REF!' };
      ws['B3'] = { t: 'e', v: 0x07, w: '#DIV/0!' };
      ws['D3'] = { t: 'e', v: 0x07, w: '#DIV/0!' };
      ws['F2'] = { t: 'n', v: 28.32, f: '=[EXT_FILE.xlsx]Sheet1!A1*30' };
      XLSX.utils.book_append_sheet(wb, ws, def.name);
    } else {
      const ws = XLSX.utils.aoa_to_sheet([
        ['KETERANGAN', 'NILAI'],
        [`Data ${def.name}`, 100],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, def.name);
    }
  }

  const arr = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return arr;
}

test('parseWorkbookArrayBuffer reads all 26 expected sheets and prevents double counting', () => {
  const buf = buildRealistic26SheetWorkbookBuffer();
  const parsed = parseWorkbookArrayBuffer(buf, 'MONITORING GRESIK DESEMBER 2026.xlsx', buf.byteLength, 'imp_test_1');

  assert.equal(parsed.sheetNames.length, 26);
  assert.equal(parsed.missingExpectedSheets.length, 0);
  assert.equal(parsed.periodLabel, 'Desember 2026');

  // 5 data rows in ABR N: 1 duplicate GRK-002 skipped, 1 empty CONTRACT NO skipped => 3 unique contracts
  assert.equal(parsed.contracts.length, 3);
  assert.equal(parsed.stats.duplicateContractCount, 1);
  assert.equal(parsed.stats.emptyKeyCount, 1);

  // Two different contracts share consumer name "Budi Santoso" — must NOT merge!
  const budiContracts = parsed.contracts.filter((c) => c.contractNo === 'GRK-001' || c.contractNo === 'GRK-003');
  assert.equal(budiContracts.length, 2);

  // Empty ANGS. TERTUNGGAK must remain undefined, NOT silently coerced to 0
  const grk003 = parsed.contracts.find((c) => c.contractNo === 'GRK-003');
  assert.ok(grk003);
  assert.equal(grk003.angsTertunggak, undefined);
  assert.equal(grk003.isPaidOff, true);

  // PII must be isolated in contractsPii and masked in customerInitials
  assert.equal(parsed.contractsPii['c_GRK-001']?.phone, '081234567890');
  assert.ok(!parsed.contracts.find((c) => c.contractNo === 'GRK-001')?.customerInitials?.includes('Santoso'));

  // TARIKAN MAS visits + unmatched CONTRACT NO GRK-999 detected
  assert.equal(parsed.visits.length, 2);
  assert.equal(parsed.stats.unmatchedContractCount, 1);
  assert.equal(parsed.visitsPii[parsed.visits[0].visitId]?.latitude, -7.1568);

  // Formula error & external reference detection in KPI ARO
  assert.ok(parsed.stats.formulaErrorCount >= 1);
  assert.equal(parsed.stats.externalRefCount, 1);
  const brokenKpi = parsed.kpiRecords.find((k) => k.metricName === 'Recovery 90UP');
  assert.ok(brokenKpi);
  assert.equal(brokenKpi.hasFormulaError, true);
  assert.equal(brokenKpi.weightedScore, undefined);
});

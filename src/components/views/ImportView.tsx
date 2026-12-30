import { useState, type ChangeEvent } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CATEGORY_LABELS, EXPECTED_WORKBOOK_SHEETS, canImportData } from '../../lib/constants';
import { formatDateTimeJakarta, formatNumber } from '../../lib/format';
import { parseWorkbookArrayBuffer } from '../../lib/workbookParser';
import type { ParsedWorkbookBundle } from '../../types/collection';

export function ImportView() {
  const {
    profile,
    imports,
    activeImportId,
    selectImport,
    commitParsedWorkbook,
    deleteImport,
    setActiveSection,
  } = useApp();

  const [periodOverride, setPeriodOverride] = useState('');
  const [preview, setPreview] = useState<ParsedWorkbookBundle | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const allowed = canImportData(profile?.role);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setPreview(null);
    setParsing(true);
    try {
      const buffer = await file.arrayBuffer();
      const tempImportId = `preview_${Date.now()}`;
      const bundle = parseWorkbookArrayBuffer(
        buffer,
        file.name,
        file.size,
        tempImportId,
        periodOverride.trim() || undefined
      );
      setPreview(bundle);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file Excel.');
    } finally {
      setParsing(false);
      e.target.value = '';
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const finalBundle: ParsedWorkbookBundle = {
        ...preview,
        periodLabel: periodOverride.trim() || preview.periodLabel,
      };
      await commitParsedWorkbook(finalBundle, null, setProgressMsg);
      setSuccessMsg(
        `Berhasil mengimpor "${finalBundle.fileName}" (${finalBundle.sheets.length} sheet, ${finalBundle.contracts.length} kontrak master ABR N, ${finalBundle.previousContracts.length} pembanding ABR N-1) ke database pusat.`
      );
      setPreview(null);
      setProgressMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan hasil impor ke server.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-1">
          Impor Data Awal Workbook Excel (.xlsx)
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed mb-5">
          Gunakan file <strong>MONITORING GRESIK DESEMBER 2026.xlsx</strong> untuk memasukkan data awal 26 worksheet ke database pusat server. Setelah impor selesai, <strong>ABR N</strong> menjadi master operasional yang diedit langsung melalui HP dari menu <strong>UPDATE ABR N</strong>, dan <strong>ABR N-1</strong> disimpan sebagai pembanding periode sebelumnya—tanpa perlu unggah ulang Excel setiap hari.
        </p>

        {!allowed ? (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Hanya Administrator Sistem atau Kepala Cabang yang dapat melakukan impor data awal ke database pusat.
          </div>
        ) : (
          <div className="grid md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-4">
              <label htmlFor="period-label" className="block text-xs font-medium text-slate-700 mb-1.5">
                Label Periode (Opsional)
              </label>
              <input
                id="period-label"
                type="text"
                value={periodOverride}
                onChange={(e) => setPeriodOverride(e.target.value)}
                placeholder="Contoh: Desember 2026"
                className="w-full min-h-[46px] px-3.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>

            <div className="md:col-span-8">
              <label
                htmlFor="xlsx-upload"
                className="flex items-center justify-center gap-2 min-h-[46px] px-4 text-sm font-medium text-white bg-[#0B1B32] rounded-xl hover:bg-[#132A4A] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                {parsing ? 'Membaca seluruh worksheet...' : 'Pilih File XLSX untuk Preview'}
              </label>
              <input
                id="xlsx-upload"
                type="file"
                accept=".xlsx,.xls,.xlsm"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
                disabled={parsing || saving}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{successMsg}</span>
            </span>
            <button
              type="button"
              onClick={() => setActiveSection('update_abrn')}
              className="min-h-[38px] px-3.5 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 whitespace-nowrap shrink-0"
            >
              Buka UPDATE ABR N
            </button>
          </div>
        )}
      </div>

      {preview && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-teal-700 font-medium mb-0.5">Preview Sebelum Simpan ke Server</p>
              <h3 className="text-base font-semibold text-slate-900 break-words">
                {preview.fileName} · {preview.periodLabel}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 font-mono break-all">
                Hash arsip: {preview.fileHash} · {(preview.fileSizeBytes / 1024).toFixed(1)} KB
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setPreview(null)}
                disabled={saving}
                className="min-h-[42px] px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-xl hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleCommit()}
                disabled={saving}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-xl hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
              >
                {saving ? (progressMsg || 'Menyimpan...') : 'Simpan ke Database Pusat'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 p-5 bg-slate-50 border-b border-slate-200 text-xs">
            <div><p className="text-slate-500">Worksheet</p><p className="text-lg font-bold font-mono">{preview.sheets.length}</p></div>
            <div><p className="text-slate-500">Master ABR N</p><p className="text-lg font-bold font-mono">{formatNumber(preview.contracts.length)}</p></div>
            <div><p className="text-slate-500">Pembanding N-1</p><p className="text-lg font-bold font-mono">{formatNumber(preview.previousContracts.length)}</p></div>
            <div><p className="text-slate-500">Kunjungan</p><p className="text-lg font-bold font-mono">{formatNumber(preview.visits.length)}</p></div>
            <div><p className="text-slate-500">Formula Error</p><p className="text-lg font-bold font-mono text-red-700">{formatNumber(preview.stats.formulaErrorCount)}</p></div>
            <div><p className="text-slate-500">Duplikat</p><p className="text-lg font-bold font-mono text-amber-700">{formatNumber(preview.stats.duplicateContractCount)}</p></div>
          </div>

          {preview.missingExpectedSheets.length > 0 && (
            <div className="mx-5 mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>{preview.missingExpectedSheets.length} worksheet standar tidak ditemukan:</strong>{' '}
                {preview.missingExpectedSheets.join(', ')}
              </div>
            </div>
          )}

          <div className="overflow-x-auto p-5">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Nama Sheet</th>
                  <th className="py-2.5 px-3 font-semibold">Kategori</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Baris</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Kolom</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Error</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Ext Ref</th>
                  <th className="py-2.5 px-3 font-semibold">Contoh Header</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.sheets.map((s) => (
                  <tr key={s.sheetId}>
                    <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">{s.sheetName}</td>
                    <td className="py-2 px-3 text-slate-600 whitespace-nowrap">{CATEGORY_LABELS[s.category]}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(s.rowCount)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(s.colCount)}</td>
                    <td className={`py-2 px-3 text-right font-mono tabular-nums ${s.errorCount > 0 ? 'text-red-700 font-semibold' : 'text-slate-500'}`}>
                      {s.errorCount}
                    </td>
                    <td className={`py-2 px-3 text-right font-mono tabular-nums ${s.externalRefCount > 0 ? 'text-amber-700 font-semibold' : 'text-slate-500'}`}>
                      {s.externalRefCount}
                    </td>
                    <td className="py-2 px-3 text-slate-500 max-w-xs truncate font-mono">
                      {s.headers.slice(0, 6).join(', ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Riwayat Impor Awal pada Server Pusat</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Periode</th>
                <th className="py-2.5 px-4 font-semibold">Nama File</th>
                <th className="py-2.5 px-4 font-semibold text-right">Sheet</th>
                <th className="py-2.5 px-4 font-semibold text-right">Kontrak</th>
                <th className="py-2.5 px-4 font-semibold text-right">Kunjungan</th>
                <th className="py-2.5 px-4 font-semibold text-right">Isu DQ</th>
                <th className="py-2.5 px-4 font-semibold">Diimpor</th>
                <th className="py-2.5 px-4 font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {imports.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Belum ada data periode yang diimpor ke database pusat.
                  </td>
                </tr>
              ) : (
                imports.map((imp) => (
                  <tr key={imp.importId} className={imp.importId === activeImportId ? 'bg-teal-50/40' : ''}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">{imp.periodLabel}</td>
                    <td className="py-2.5 px-4 text-slate-600 font-mono truncate max-w-[200px]">{imp.fileName}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{imp.sheetCount}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(imp.totalContracts)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(imp.totalVisits)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">{formatNumber(imp.totalQualityIssues)}</td>
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{formatDateTimeJakarta(imp.importedAt)}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void selectImport(imp.importId)}
                        className="text-teal-700 hover:underline font-medium"
                      >
                        {imp.importId === activeImportId ? 'Aktif' : 'Muat'}
                      </button>
                      {allowed && (
                        <button
                          type="button"
                          aria-label={`Hapus arsip ${imp.periodLabel}`}
                          onClick={() => void deleteImport(imp.importId)}
                          className="text-red-600 hover:text-red-800 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-[#0B1B32]" />
          <h2 className="text-sm font-semibold text-slate-900">Arsitektur 26 Worksheet Standar</h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 p-4 text-xs">
          {EXPECTED_WORKBOOK_SHEETS.map((s) => (
            <div key={s.name} className="py-1.5 border-b border-slate-100 flex items-baseline justify-between gap-2">
              <span className="font-medium text-slate-900">{s.index}. {s.name}</span>
              <span className="text-slate-500 truncate">{s.categoryLabel}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

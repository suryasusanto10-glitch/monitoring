import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatNumber } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';

const ISSUE_LABELS: Record<string, string> = {
  formula_error: 'Formula Error',
  external_ref: 'Referensi Eksternal',
  duplicate_contract: 'Duplikasi CONTRACT NO',
  empty_key: 'Kunci Kontrak Kosong',
  unmatched_contract: 'CONTRACT NO Tidak Cocok',
  value_mismatch: 'Perbedaan Nilai',
  hidden_structure: 'Baris/Kolom Tersembunyi',
};

export function DataQualityView() {
  const { qualityIssues, sheets } = useApp();
  const [typeFilter, setTypeFilter] = useState('');
  const [sevFilter, setSevFilter] = useState('');

  const filtered = useMemo(
    () =>
      qualityIssues.filter((q) => {
        if (typeFilter && q.issueType !== typeFilter) return false;
        if (sevFilter && q.severity !== sevFilter) return false;
        return true;
      }),
    [qualityIssues, typeFilter, sevFilter]
  );

  const highCount = qualityIssues.filter((q) => q.severity === 'high').length;
  const medCount = qualityIssues.filter((q) => q.severity === 'medium').length;
  const lowCount = qualityIssues.filter((q) => q.severity === 'low').length;

  if (sheets.length === 0 && qualityIssues.length === 0) {
    return <EmptyWorkbookState />;
  }

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Total Temuan Kualitas</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">{formatNumber(qualityIssues.length)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Prioritas Tinggi (Formula/Duplikat)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-700">{formatNumber(highCount)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Prioritas Menengah (Link/Unmatched)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700">{formatNumber(medCount)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Struktur Tersembunyi</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-700">{formatNumber(lowCount)}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 text-xs text-slate-600 leading-relaxed">
        Prinsip integritas data: nilai sumber tidak diubah otomatis, sel kosong tidak dianggap nol tanpa dasar, formula rusak ditandai tanpa substitusi angka buatan, dan baris duplikat tidak dijumlahkan ganda.
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Daftar Temuan Data Quality ({filtered.length})</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Filter jenis temuan" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="">Semua Jenis</option>
              {Object.entries(ISSUE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select aria-label="Filter tingkat keparahan" value={sevFilter} onChange={(e) => setSevFilter(e.target.value)} className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="">Semua Keparahan</option>
              <option value="high">Tinggi</option>
              <option value="medium">Menengah</option>
              <option value="low">Rendah</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Sheet</th>
                <th className="py-2.5 px-4 font-semibold">Sel</th>
                <th className="py-2.5 px-4 font-semibold">Jenis</th>
                <th className="py-2.5 px-4 font-semibold">Keparahan</th>
                <th className="py-2.5 px-4 font-semibold">Nilai Asli</th>
                <th className="py-2.5 px-4 font-semibold">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Tidak ditemukan masalah kualitas data pada filter ini.
                  </td>
                </tr>
              ) : (
                filtered.map((q) => (
                  <tr key={q.issueId}>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">{q.sheetName}</td>
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap">{q.cellRef || '—'}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">{ISSUE_LABELS[q.issueType] || q.issueType}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap font-medium">
                      {q.severity === 'high' && <span className="text-red-700">Tinggi</span>}
                      {q.severity === 'medium' && <span className="text-amber-700">Menengah</span>}
                      {q.severity === 'low' && <span className="text-slate-600">Rendah</span>}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 max-w-[160px] truncate">{q.rawValue || '—'}</td>
                    <td className="py-2.5 px-4 text-slate-600">{q.description}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

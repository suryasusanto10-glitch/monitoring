import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatNumber, formatPercent } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';

const ROLE_TABS = [
  'Staf Penagihan II',
  'Kepala Unit Penagihan Cabang',
  'Kepala Cabang Penagihan',
] as const;

export function KpiView() {
  const { kpiRecords, sheets } = useApp();
  const [selectedRole, setSelectedRole] = useState<(typeof ROLE_TABS)[number]>('Staf Penagihan II');

  const filtered = useMemo(
    () => kpiRecords.filter((k) => k.roleCategory === selectedRole),
    [kpiRecords, selectedRole]
  );

  const totalWeight = filtered.reduce((acc, r) => acc + (r.weightPct ?? 0), 0);
  const totalScore = filtered.reduce((acc, r) => acc + (r.hasFormulaError ? 0 : (r.weightedScore ?? 0)), 0);
  const errorCount = filtered.filter((r) => r.hasFormulaError).length;

  if (sheets.length === 0 && kpiRecords.length === 0) {
    return <EmptyWorkbookState />;
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {ROLE_TABS.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => setSelectedRole(role)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                selectedRole === role ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {role}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          Sumber: KPI ARO · KPI ARH · KPI (Formula asli workbook)
        </p>
      </div>

      {errorCount > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <p className="leading-relaxed">
            Ditemukan <strong>{errorCount}</strong> komponen KPI dengan formula rusak atau referensi workbook eksternal pada kategori <strong>{selectedRole}</strong>. Nilai tersebut ditandai dan tidak diganti dengan angka rekaan.
          </p>
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Total Bobot Terbaca</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">{formatPercent(totalWeight, 1)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Total Skor KPI (Valid)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-teal-700">{formatNumber(totalScore)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Peringatan Formula</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-700">{formatNumber(errorCount)}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Rincian Komponen KPI — {selectedRole}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Indikator / Komponen</th>
                <th className="py-3 px-4 font-semibold text-right">Aktual</th>
                <th className="py-3 px-4 font-semibold text-right">Target</th>
                <th className="py-3 px-4 font-semibold text-right">Achievement</th>
                <th className="py-3 px-4 font-semibold text-right">Bobot</th>
                <th className="py-3 px-4 font-semibold text-right">Ach × Bobot</th>
                <th className="py-3 px-4 font-semibold">Insentif</th>
                <th className="py-3 px-4 font-semibold">Sumber / Formula</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Tidak ada baris KPI yang terdeteksi untuk jabatan {selectedRole} pada workbook ini.
                  </td>
                </tr>
              ) : (
                filtered.map((k) => (
                  <tr key={k.kpiId} className={k.hasFormulaError ? 'bg-red-50/50' : ''}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{k.metricName}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{k.actualValue || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{k.targetValue || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {k.hasFormulaError ? 'Error' : formatPercent(k.achievementPct)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatPercent(k.weightPct)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                      {k.hasFormulaError ? (
                        <span className="text-red-700">Tidak Terverifikasi</span>
                      ) : (
                        formatNumber(k.weightedScore)
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{k.incentiveNote || '—'}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 max-w-[240px] truncate" title={k.errorMessage || k.formulaRaw}>
                      {k.sourceSheet}!{k.sourceCell || '—'}
                      {k.errorMessage ? ` · ${k.errorMessage}` : k.formulaRaw ? ` · ${k.formulaRaw}` : ''}
                    </td>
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

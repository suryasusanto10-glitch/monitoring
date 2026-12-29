import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { buildClosingScenarios, computeDashboardMetrics } from '../../lib/analytics';
import { formatIDR, formatIDRCompact, formatPercent } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';

export function PredictionView() {
  const { contracts, previousContracts, summaryRows } = useApp();
  const metrics = useMemo(() => computeDashboardMetrics(contracts), [contracts]);
  const prevMetrics = useMemo(() => computeDashboardMetrics(previousContracts), [previousContracts]);

  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const [daysElapsed, setDaysElapsed] = useState(Math.max(1, Math.min(now.getDate(), daysInMonth)));
  const daysRemaining = Math.max(0, daysInMonth - daysElapsed);

  const scenarios = useMemo(
    () =>
      buildClosingScenarios(
        metrics.totalOsPokok,
        metrics.totalAmountPaid,
        metrics.totalAngsTertunggak,
        daysElapsed,
        daysRemaining
      ),
    [metrics, daysElapsed, daysRemaining]
  );

  const prediksiSheetRows = useMemo(
    () => summaryRows.filter((r) => r.sheetName.trim().toUpperCase() === 'PREDIKSI'),
    [summaryRows]
  );

  if (contracts.length === 0 && summaryRows.length === 0) {
    return <EmptyWorkbookState />;
  }

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 leading-relaxed">
        <strong>Catatan Transparansi:</strong> Skenario Optimistis, Moderat, dan Pesimistis di bawah adalah <strong>hasil pemodelan simulasi</strong> berbasis run-rate aktual (bukan angka historis resmi Excel). Data asli dari sheet <span className="font-mono">PREDIKSI</span> ditampilkan terpisah di bagian bawah.
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">OS POKOK Awal</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            {metrics.hasOsAwalData ? formatIDRCompact(metrics.totalOsPokokAwal) : '—'}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {metrics.hasOsAwalData ? 'Dari kolom OS POKOK AWAL' : 'Tidak tersedia di sumber'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">OS POKOK Saat Ini</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#0B1B32]">{formatIDRCompact(metrics.totalOsPokok)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Flow Rate / Stay Rate</p>
          <p className="text-xl font-bold font-mono tabular-nums text-amber-700">{formatPercent(metrics.flowRatePct)}</p>
          <p className="text-[11px] text-slate-400 mt-1">Stay: {formatPercent(Math.max(0, 100 - metrics.flowRatePct))}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Hari Berjalan (Simulasi)</p>
          <div className="flex items-center gap-3 mt-1">
            <input
              type="range"
              min={1}
              max={daysInMonth}
              value={daysElapsed}
              onChange={(e) => setDaysElapsed(Number(e.target.value))}
              aria-label="Hari berjalan untuk simulasi prediksi"
              className="flex-1 accent-teal-700"
            />
            <span className="font-mono font-bold text-sm tabular-nums">{daysElapsed}/{daysInMonth}</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Sisa: {daysRemaining} hari</p>
        </div>
      </div>

      {/* Scenario Cards */}
      <div className="grid lg:grid-cols-3 gap-4">
        {scenarios.map((s) => (
          <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-[11px] font-medium text-teal-700 mb-1">Simulasi Pemodelan</p>
            <h2 className="text-sm font-semibold text-slate-900 mb-4">{s.label}</h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500">Proyeksi Koleksi</dt>
                <dd className="font-mono tabular-nums font-semibold text-emerald-700">{formatIDR(s.projectedCollection)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Proyeksi OS Closing</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900">{formatIDR(s.projectedClosingOs)}</dd>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-100">
                <dt className="text-slate-500">Selisih vs Target</dt>
                <dd className={`font-mono tabular-nums font-semibold ${s.varianceVsTarget >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {formatIDR(s.varianceVsTarget)}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-4">Perbandingan Skenario Closing (Simulasi)</h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={scenarios.map((s) => ({
                name: s.label,
                koleksi: Math.round(s.projectedCollection),
                osClosing: Math.round(s.projectedClosingOs),
              }))}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={(v) => formatIDRCompact(Number(v)).replace('Rp ', '')} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(val) => formatIDR(Number(val))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="koleksi" name="Proyeksi Pembayaran" fill="#0D9488" radius={[4, 4, 0, 0]} />
              <Bar dataKey="osClosing" name="Proyeksi OS Closing" fill="#0B1B32" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {previousContracts.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-2">Perbandingan Periode Sebelumnya (ABR N-1)</h2>
          <p className="text-xs text-slate-600 font-mono tabular-nums">
            OS Periode Sebelumnya: {formatIDR(prevMetrics.totalOsPokok)} · OS Periode Berjalan: {formatIDR(metrics.totalOsPokok)}
          </p>
        </div>
      )}

      {/* Raw PREDIKSI Sheet */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Data Asli Sheet PREDIKSI Workbook</h2>
        </div>
        <div className="overflow-x-auto max-h-80">
          {prediksiSheetRows.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              Sheet PREDIKSI tidak memiliki baris ringkasan tersimpan.
            </p>
          ) : (
            <table className="w-full text-xs text-left">
              <tbody className="divide-y divide-slate-100">
                {prediksiSheetRows.slice(0, 40).map((row) => (
                  <tr key={row.rowId} className={row.hasError ? 'bg-red-50/50' : ''}>
                    <td className="py-2 px-3 font-mono text-slate-400 border-r border-slate-100">{row.rowIndex}</td>
                    {row.values.slice(0, 10).map((val, idx) => (
                      <td key={idx} className="py-2 px-3 font-mono text-slate-800 whitespace-nowrap">{val || '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

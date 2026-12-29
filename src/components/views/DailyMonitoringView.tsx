import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { computeCollectorRanking, computeDashboardMetrics } from '../../lib/analytics';
import { formatIDR, formatIDRCompact, formatNumber, formatPercent } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';

export function DailyMonitoringView() {
  const { contracts, summaryRows, activeImport } = useApp();
  const [activeSheetTab, setActiveSheetTab] = useState<'MONITORING' | 'MONTR' | 'Bucket' | 'Day'>('MONITORING');

  const metrics = useMemo(() => computeDashboardMetrics(contracts), [contracts]);
  const collectors = useMemo(() => computeCollectorRanking(contracts), [contracts]);

  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dayOfMonth = Math.max(1, now.getDate());
  const daysRemaining = Math.max(0, daysInMonth - dayOfMonth);

  const dailySeries = useMemo(() => {
    const map = new Map<string, { date: string; realization: number; count: number }>();
    for (const c of contracts) {
      if (!c.paidDate || !c.amountPaid) continue;
      const entry = map.get(c.paidDate) || { date: c.paidDate, realization: 0, count: 0 };
      entry.realization += c.amountPaid;
      entry.count += 1;
      map.set(c.paidDate, entry);
    }
    const targetDaily = metrics.totalAngsTertunggak > 0 ? metrics.totalAngsTertunggak / daysInMonth : 0;
    let cumReal = 0;
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => {
        cumReal += d.realization;
        return {
          ...d,
          targetDaily: Math.round(targetDaily),
          cumulative: Math.round(cumReal),
        };
      });
  }, [contracts, metrics.totalAngsTertunggak, daysInMonth]);

  const hCurrent = dailySeries.length > 0 ? dailySeries[dailySeries.length - 1] : null;
  const hPrev = dailySeries.length > 1 ? dailySeries[dailySeries.length - 2] : null;
  const dailyTarget = metrics.totalAngsTertunggak > 0 ? metrics.totalAngsTertunggak / daysInMonth : 0;
  const shortfall = Math.max(0, metrics.totalAngsTertunggak - metrics.totalAmountPaid);

  const sheetTableRows = useMemo(
    () => summaryRows.filter((r) => r.sheetName.trim().toUpperCase() === activeSheetTab.toUpperCase()),
    [summaryRows, activeSheetTab]
  );

  if (contracts.length === 0 && summaryRows.length === 0) {
    return <EmptyWorkbookState />;
  }

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Realisasi Kumulatif</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700">{formatIDRCompact(metrics.totalAmountPaid)}</p>
          <p className="text-[11px] text-slate-400 mt-1">Target rata-rata harian: {formatIDRCompact(dailyTarget)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Kekurangan Target (Rundown)</p>
          <p className="text-xl font-bold font-mono tabular-nums text-red-700">{formatIDRCompact(shortfall)}</p>
          <p className="text-[11px] text-slate-400 mt-1">
            Achievement: {metrics.branchAchievementPct !== null ? formatPercent(metrics.branchAchievementPct) : '—'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Perbandingan H-1 vs H</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            {hCurrent ? formatIDRCompact(hCurrent.realization) : '—'}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            H-1: {hPrev ? formatIDRCompact(hPrev.realization) : 'Tidak tersedia'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Sisa Hari Menuju Closing</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#0B1B32]">{daysRemaining} hari</p>
          <p className="text-[11px] text-slate-400 mt-1">Periode: {activeImport?.periodLabel || '—'}</p>
        </div>
      </div>

      {/* Daily Trend */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-1">Tren Realisasi vs Target Harian</h2>
        <p className="text-xs text-slate-500 mb-4">Sumber: tanggal pembayaran kontrak aktif &amp; kalkulasi rundown</p>
        {dailySeries.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Tidak ditemukan transaksi tanggal pembayaran pada data kontrak yang diimpor.
          </div>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={dailySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => formatIDRCompact(Number(v)).replace('Rp ', '')} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatIDR(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="realization" name="Realisasi Harian" fill="#0D9488" radius={[4, 4, 0, 0]} />
                <Line type="monotone" dataKey="targetDaily" name="Target Harian" stroke="#B45309" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="cumulative" name="Kumulatif" stroke="#0B1B32" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Original Workbook Summary Sheets Viewer */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Data Asli Sheet Monitoring Workbook</h2>
            <p className="text-xs text-slate-500">Menampilkan baris asli dari MONITORING, MONTR, Bucket, dan Day</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['MONITORING', 'MONTR', 'Bucket', 'Day'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveSheetTab(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeSheetTab === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto max-h-96">
          {sheetTableRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Tidak ada baris tersimpan untuk sheet {activeSheetTab}.
            </div>
          ) : (
            <table className="w-full text-xs text-left">
              <tbody className="divide-y divide-slate-100">
                {sheetTableRows.slice(0, 50).map((row) => (
                  <tr key={row.rowId} className={row.hasError ? 'bg-red-50/60' : ''}>
                    <td className="py-2 px-3 font-mono text-slate-400 border-r border-slate-100 whitespace-nowrap">
                      {row.rowIndex}
                    </td>
                    {row.values.slice(0, 12).map((val, idx) => (
                      <td key={idx} className="py-2 px-3 text-slate-800 whitespace-nowrap max-w-[200px] truncate font-mono">
                        {val || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Collector Daily Summary */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Ringkasan Performa Kolektor</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Kolektor</th>
                <th className="py-2.5 px-4 font-semibold text-right">Kontrak</th>
                <th className="py-2.5 px-4 font-semibold text-right">OS POKOK</th>
                <th className="py-2.5 px-4 font-semibold text-right">Realisasi</th>
                <th className="py-2.5 px-4 font-semibold text-right">Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {collectors.slice(0, 15).map((col) => (
                <tr key={col.collector}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{col.collector}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(col.totalContracts)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatIDR(col.osPokok)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">{formatIDR(col.amountPaid)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatPercent(col.collectionRatePct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

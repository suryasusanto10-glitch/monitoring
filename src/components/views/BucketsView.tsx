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
import { computeBucketSummary, computeBucketTransitions } from '../../lib/analytics';
import { formatIDR, formatIDRCompact, formatNumber, formatPercent } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';

export function BucketsView() {
  const { contracts, previousContracts, openBucketDrilldown, setSelectedContractNo } = useApp();
  const [movementFilter, setMovementFilter] = useState<'all' | 'improved' | 'stay' | 'worsened' | 'paid_off'>('all');

  const bucketRows = useMemo(() => computeBucketSummary(contracts), [contracts]);
  const transitions = useMemo(
    () => computeBucketTransitions(contracts, previousContracts),
    [contracts, previousContracts]
  );

  const movementCounts = useMemo(() => {
    const counts = { improved: 0, stay: 0, worsened: 0, paid_off: 0, new_entry: 0 };
    for (const t of transitions) {
      counts[t.movement] += 1;
    }
    return counts;
  }, [transitions]);

  const filteredTransitions = useMemo(() => {
    const list = movementFilter === 'all' ? transitions : transitions.filter((t) => t.movement === movementFilter);
    return list.slice(0, 60);
  }, [transitions, movementFilter]);

  if (contracts.length === 0) {
    return <EmptyWorkbookState />;
  }

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Perbaikan Bucket</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700">{formatNumber(movementCounts.improved)}</p>
          <p className="text-[11px] text-slate-400 mt-1">Pindah ke bucket lebih baik</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Tetap di Bucket (Stay)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">{formatNumber(movementCounts.stay)}</p>
          <p className="text-[11px] text-slate-400 mt-1">Tidak berubah dari awal bulan</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Perburukan Bucket (Flow)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-700">{formatNumber(movementCounts.worsened)}</p>
          <p className="text-[11px] text-slate-400 mt-1">Pindah ke bucket lebih tinggi</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Pelunasan / Selesai</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-teal-700">{formatNumber(movementCounts.paid_off)}</p>
          <p className="text-[11px] text-slate-400 mt-1">Teridentifikasi dari status sumber</p>
        </div>
      </div>

      {/* Monitoring Bucket Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Matriks Monitoring Bucket</h2>
            <p className="text-xs text-slate-500">
              C0 12PD · C0 · C1 · C2 · C3 · 90UP · Klik baris bucket untuk melihat daftar kontrak
            </p>
          </div>
          <span className="text-xs text-slate-500">
            Pembanding N-1: {previousContracts.length > 0 ? `${formatNumber(previousContracts.length)} kontrak` : 'Menggunakan kolom Bucket Awal'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Bucket</th>
                <th className="py-3 px-4 font-semibold text-right">Jml Kontrak</th>
                <th className="py-3 px-4 font-semibold text-right">OS POKOK</th>
                <th className="py-3 px-4 font-semibold text-right">Pembayaran</th>
                <th className="py-3 px-4 font-semibold text-right">Perbaikan</th>
                <th className="py-3 px-4 font-semibold text-right">Stay</th>
                <th className="py-3 px-4 font-semibold text-right">Memburuk</th>
                <th className="py-3 px-4 font-semibold text-right">Potensi Flow</th>
                <th className="py-3 px-4 font-semibold text-right">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bucketRows.map((r) => (
                <tr
                  key={r.bucket}
                  onClick={() => openBucketDrilldown(r.bucket)}
                  className="hover:bg-teal-50/40 cursor-pointer"
                >
                  <td className="py-3 px-4 font-semibold text-[#0B1B32]">{r.bucket}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatNumber(r.count)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatIDR(r.osPokok)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">{formatIDR(r.amountPaid)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">{formatNumber(r.flowCount)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">{formatNumber(r.stayCount)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">{formatNumber(r.worsenedCount)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">{formatNumber(r.potentialFlowCount)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatPercent(r.progressPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Visualisasi Perpindahan */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-4">Visualisasi OS POKOK &amp; Pembayaran per Bucket</h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bucketRows}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="bucket" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(v) => formatIDRCompact(Number(v)).replace('Rp ', '')} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(val) => formatIDR(Number(val))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="osPokok" name="OS POKOK" fill="#0B1B32" radius={[4, 4, 0, 0]} />
              <Bar dataKey="angsTertunggak" name="ANGS. TERTUNGGAK" fill="#B45309" radius={[4, 4, 0, 0]} />
              <Bar dataKey="amountPaid" name="Pembayaran" fill="#0D9488" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Perpindahan Kontrak Detail */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Perpindahan Kontrak Antar-Bucket (CONTRACT NO)
          </h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {([
              ['all', 'Semua'],
              ['improved', 'Perbaikan'],
              ['stay', 'Stay'],
              ['worsened', 'Perburukan'],
              ['paid_off', 'Lunas'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMovementFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  movementFilter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">CONTRACT NO</th>
                <th className="py-2.5 px-4 font-semibold">Bucket Awal / N-1</th>
                <th className="py-2.5 px-4 font-semibold">Bucket Aktual</th>
                <th className="py-2.5 px-4 font-semibold">Status Perpindahan</th>
                <th className="py-2.5 px-4 font-semibold">Kolektor</th>
                <th className="py-2.5 px-4 font-semibold text-right">OS POKOK</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransitions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Tidak ada data perpindahan bucket yang didukung data periode ini.
                  </td>
                </tr>
              ) : (
                filteredTransitions.map((t) => (
                  <tr
                    key={`${t.contractNo}_${t.prevBucket}_${t.currBucket}`}
                    onClick={() => setSelectedContractNo(t.contractNo)}
                    className="hover:bg-teal-50/40 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono font-medium text-[#0B1B32]">{t.contractNo}</td>
                    <td className="py-2.5 px-4">{t.prevBucket}</td>
                    <td className="py-2.5 px-4 font-medium">{t.currBucket}</td>
                    <td className="py-2.5 px-4">
                      {t.movement === 'improved' && <span className="text-emerald-700 font-medium">Perbaikan</span>}
                      {t.movement === 'stay' && <span className="text-slate-600">Stay</span>}
                      {t.movement === 'worsened' && <span className="text-red-700 font-medium">Perburukan</span>}
                      {t.movement === 'paid_off' && <span className="text-teal-700 font-medium">Lunas / Selesai</span>}
                      {t.movement === 'new_entry' && <span className="text-slate-500">Tidak ada pembanding N-1</span>}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{t.collector}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatIDR(t.osPokok)}</td>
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

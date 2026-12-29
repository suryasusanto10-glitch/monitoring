import { useMemo } from 'react';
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
import { computeCollectorRanking } from '../../lib/analytics';
import { formatIDR, formatIDRCompact, formatNumber, formatPercent } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';

export function CollectorsView() {
  const { contracts, setFilter, setActiveSection } = useApp();
  const ranking = useMemo(() => computeCollectorRanking(contracts), [contracts]);

  if (contracts.length === 0) {
    return <EmptyWorkbookState />;
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-1">
          Transparansi Ranking Kolektor
        </h2>
        <p className="text-xs text-slate-500 mb-4 leading-relaxed">
          Peringkat diurutkan secara transparan berdasarkan total <span className="font-mono">AMOUNT PAID</span> tertinggi (pemecah seri: persentase penyelesaian kontrak lunas). Tidak ada bobot asumsi tersembunyi.
        </p>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={ranking.slice(0, 12)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="collector" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={(v) => formatIDRCompact(Number(v)).replace('Rp ', '')} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(val) => formatIDR(Number(val))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="osPokok" name="OS POKOK" fill="#0B1B32" radius={[4, 4, 0, 0]} />
              <Bar dataKey="amountPaid" name="AMOUNT PAID" fill="#0D9488" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Tabel Performa Individu Kolektor ({ranking.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">#</th>
                <th className="py-3 px-4 font-semibold">Nama Kolektor</th>
                <th className="py-3 px-4 font-semibold text-right">Kontrak</th>
                <th className="py-3 px-4 font-semibold text-right">Overdue</th>
                <th className="py-3 px-4 font-semibold text-right">Total OS POKOK</th>
                <th className="py-3 px-4 font-semibold text-right">Pembayaran</th>
                <th className="py-3 px-4 font-semibold text-right">Selesai</th>
                <th className="py-3 px-4 font-semibold text-right">Progress</th>
                <th className="py-3 px-4 font-semibold text-right">Perbaikan</th>
                <th className="py-3 px-4 font-semibold text-right">Potensi Flow</th>
                <th className="py-3 px-4 font-semibold text-right">Collection Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ranking.map((r) => (
                <tr
                  key={r.collector}
                  onClick={() => {
                    if (r.collector !== 'Belum Ditugaskan') {
                      setFilter('collector', r.collector);
                      setActiveSection('portfolio');
                    }
                  }}
                  className="hover:bg-teal-50/40 cursor-pointer"
                >
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-500">{r.rank}</td>
                  <td className="py-2.5 px-4 font-semibold text-[#0B1B32] whitespace-nowrap">{r.collector}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(r.totalContracts)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700">{formatNumber(r.overdueContracts)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatIDR(r.osPokok)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">{formatIDR(r.amountPaid)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(r.paidOffContracts)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatPercent(r.completionPct)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">{formatNumber(r.flowCount)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">{formatNumber(r.potentialFlowCount)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">{formatPercent(r.collectionRatePct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

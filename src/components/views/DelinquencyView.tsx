import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatIDR, formatNumber } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';

export function DelinquencyView() {
  const { contracts, setSelectedContractNo } = useApp();
  const [delqFilter, setDelqFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [minOverdue, setMinOverdue] = useState(0);

  const uniq = (vals: Array<string | undefined>) =>
    Array.from(new Set(vals.filter((v): v is string => Boolean(v)))).sort();

  const agingBands = useMemo(() => {
    const bands = [
      { label: '0 Hari (Lancar)', min: 0, max: 0, count: 0, osPokok: 0 },
      { label: '1–30 Hari', min: 1, max: 30, count: 0, osPokok: 0 },
      { label: '31–60 Hari', min: 31, max: 60, count: 0, osPokok: 0 },
      { label: '61–90 Hari', min: 61, max: 90, count: 0, osPokok: 0 },
      { label: '> 90 Hari (90UP)', min: 91, max: 999999, count: 0, osPokok: 0 },
    ];
    for (const c of contracts) {
      const d = c.overdueDays ?? 0;
      const band = bands.find((b) => d >= b.min && d <= b.max);
      if (band) {
        band.count += 1;
        band.osPokok += c.osPokok ?? 0;
      }
    }
    return bands;
  }, [contracts]);

  const priorityList = useMemo(() => {
    return contracts
      .filter((c) => {
        if (delqFilter && c.delqCode !== delqFilter) return false;
        if (classFilter && c.classification !== classFilter) return false;
        if ((c.overdueDays ?? 0) < minOverdue) return false;
        return true;
      })
      .sort((a, b) => (b.overdueDays ?? 0) - (a.overdueDays ?? 0) || (b.osPokok ?? 0) - (a.osPokok ?? 0))
      .slice(0, 100);
  }, [contracts, delqFilter, classFilter, minOverdue]);

  if (contracts.length === 0) {
    return <EmptyWorkbookState />;
  }

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 leading-relaxed">
        Analisis ini menyajikan informasi pendukung berdasarkan umur overdue, DELQ CODE, Classification, dan OS POKOK. Sistem tidak mengambil keputusan otomatis terhadap konsumen.
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {agingBands.map((b) => (
          <div key={b.label} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500 mb-1">{b.label}</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900">{formatNumber(b.count)}</p>
            <p className="text-[11px] font-mono text-slate-500 mt-1">{formatIDR(b.osPokok)}</p>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Daftar Prioritas Monitoring Delinquency</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Filter DELQ Code" value={delqFilter} onChange={(e) => setDelqFilter(e.target.value)} className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="">Semua DELQ Code</option>
              {uniq(contracts.map((c) => c.delqCode)).map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
            <select aria-label="Filter Classification" value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="">Semua Classification</option>
              {uniq(contracts.map((c) => c.classification)).map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
            <select aria-label="Minimum umur overdue" value={minOverdue} onChange={(e) => setMinOverdue(Number(e.target.value))} className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white">
              <option value={0}>Semua Overdue</option>
              <option value={30}>&ge; 30 Hari</option>
              <option value={60}>&ge; 60 Hari</option>
              <option value={90}>&ge; 90 Hari</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">CONTRACT NO</th>
                <th className="py-2.5 px-4 font-semibold">Bucket</th>
                <th className="py-2.5 px-4 font-semibold text-right">Overdue</th>
                <th className="py-2.5 px-4 font-semibold">DELQ CODE</th>
                <th className="py-2.5 px-4 font-semibold">Classification</th>
                <th className="py-2.5 px-4 font-semibold text-right">OS POKOK</th>
                <th className="py-2.5 px-4 font-semibold text-right">Tunggakan</th>
                <th className="py-2.5 px-4 font-semibold">Kolektor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {priorityList.map((c) => (
                <tr key={c.contractKey} onClick={() => setSelectedContractNo(c.contractNo)} className="hover:bg-teal-50/40 cursor-pointer">
                  <td className="py-2.5 px-4 font-mono font-medium text-[#0B1B32]">{c.contractNo}</td>
                  <td className="py-2.5 px-4">{c.bucketAktual || c.bucketAwal || '—'}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700 font-semibold">{formatNumber(c.overdueDays)} hr</td>
                  <td className="py-2.5 px-4 font-mono">{c.delqCode || '—'}</td>
                  <td className="py-2.5 px-4">{c.classification || '—'}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatIDR(c.osPokok)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatIDR(c.angsTertunggak)}</td>
                  <td className="py-2.5 px-4">{c.collector || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

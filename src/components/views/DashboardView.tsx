import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import {
  buildClosingScenarios,
  computeBucketSummary,
  computeCollectorRanking,
  computeDashboardMetrics,
} from '../../lib/analytics';
import { BUCKET_COLORS } from '../../lib/constants';
import { formatIDR, formatIDRCompact, formatNumber, formatPercent } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';
import { GlobalFilterBar } from '../GlobalFilterBar';

export function DashboardView() {
  const {
    contracts,
    filteredContracts,
    activeImport,
    openBucketDrilldown,
    setActiveSection,
  } = useApp();

  const metrics = useMemo(() => computeDashboardMetrics(filteredContracts), [filteredContracts]);
  const buckets = useMemo(() => computeBucketSummary(filteredContracts), [filteredContracts]);
  const collectors = useMemo(
    () => computeCollectorRanking(filteredContracts).slice(0, 8),
    [filteredContracts]
  );

  const dailyPayments = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const c of filteredContracts) {
      if (!c.paidDate || !c.amountPaid) continue;
      byDate.set(c.paidDate, (byDate.get(c.paidDate) || 0) + c.amountPaid);
    }
    let cumulative = 0;
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, amount]) => {
        cumulative += amount;
        return { date, amount, cumulative };
      });
  }, [filteredContracts]);

  const initialVsActual = useMemo(() => {
    return buckets
      .filter((b) => b.count > 0)
      .map((b) => ({
        bucket: b.bucket,
        osAwal: filteredContracts
          .filter((c) => (c.bucketAwal || c.bucketAktual || 'LAINNYA') === b.bucket)
          .reduce((acc, c) => acc + (c.osPokokAwal ?? c.osPokok ?? 0), 0),
        osAktual: b.osPokok,
      }));
  }, [buckets, filteredContracts]);

  const closingProjectionChart = useMemo(() => {
    const now = new Date();
    const daysElapsed = Math.max(1, now.getDate());
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysRemaining = Math.max(0, daysInMonth - daysElapsed);
    const scenarios = buildClosingScenarios(
      metrics.totalOsPokok,
      metrics.totalAmountPaid,
      metrics.totalAngsTertunggak,
      daysElapsed,
      daysRemaining
    );
    return scenarios.map((s) => ({
      name: s.id === 'optimistic' ? 'Optimistis' : s.id === 'moderate' ? 'Moderat' : 'Pesimistis',
      koleksi: Math.round(s.projectedCollection),
      osClosing: Math.round(s.projectedClosingOs),
    }));
  }, [metrics]);

  if (contracts.length === 0) {
    return <EmptyWorkbookState />;
  }

  const periodLabel = activeImport?.periodLabel || 'Periode Aktif';
  const primarySheet = contracts[0]?.sourceSheet || 'ABR N';

  const kpiCards = [
    { label: 'Total Kontrak', value: formatNumber(metrics.totalContracts), note: `Sumber: ${primarySheet} · ${periodLabel}` },
    { label: 'Total OS POKOK', value: formatIDRCompact(metrics.totalOsPokok), detail: formatIDR(metrics.totalOsPokok), note: `Sumber: ${primarySheet}` },
    { label: 'Total AMOUNT PAID', value: formatIDRCompact(metrics.totalAmountPaid), detail: formatIDR(metrics.totalAmountPaid), note: `Sumber: ${primarySheet}` },
    { label: 'Total ANGS. TERTUNGGAK', value: formatIDRCompact(metrics.totalAngsTertunggak), detail: formatIDR(metrics.totalAngsTertunggak), note: `Sumber: ${primarySheet}` },
    { label: 'Kontrak Overdue', value: formatNumber(metrics.overdueContracts), note: 'DPD > 0 atau ada tunggakan' },
    { label: 'Kontrak Membayar', value: formatNumber(metrics.paidContracts), note: 'AMOUNT PAID > 0' },
    { label: 'Kontrak Selesai / Lunas', value: formatNumber(metrics.paidOffContracts), note: 'Berdasarkan status kontrak' },
    { label: 'Persentase Penyelesaian', value: formatPercent(metrics.completionPct), note: 'Selesai / Total kontrak' },
    { label: 'Progress FLOW (Memburuk)', value: formatPercent(metrics.flowRatePct), note: 'Perbandingan bucket awal vs aktual' },
    { label: 'Prediksi Closing (OS)', value: formatIDRCompact(metrics.closingProjectionOs), detail: formatIDR(metrics.closingProjectionOs), note: 'Estimasi pemodelan' },
    {
      label: 'Pencapaian Target Cabang',
      value: metrics.branchAchievementPct !== null ? formatPercent(metrics.branchAchievementPct) : '—',
      note: 'AMOUNT PAID / ANGS. TERTUNGGAK',
    },
    { label: 'Total Segmen Bucket Aktif', value: formatNumber(buckets.filter((b) => b.count > 0).length), note: 'Klik grafik untuk drill-down' },
  ];

  return (
    <div>
      <GlobalFilterBar />

      {/* KPI Grid */}
      <section aria-label="Ringkasan KPI utama" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {kpiCards.map((card) => (
          <div key={card.label} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500 mb-1.5">{card.label}</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 truncate" title={card.detail || card.value}>
              {card.value}
            </p>
            <p className="text-[11px] text-slate-400 mt-2 truncate">{card.note}</p>
          </div>
        ))}
      </section>

      {/* Row 1: Bucket Composition & OS POKOK per Bucket */}
      <div className="grid lg:grid-cols-12 gap-6 mb-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Komposisi Bucket (Kontrak)</h2>
              <p className="text-xs text-slate-500">Klik segmen untuk membuka daftar kontrak</p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={buckets.filter((b) => b.count > 0)}
                  dataKey="count"
                  nameKey="bucket"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={90}
                  paddingAngle={2}
                  onClick={(_data, index) => {
                    const activeBuckets = buckets.filter((b) => b.count > 0);
                    const picked = activeBuckets[index];
                    if (picked?.bucket) openBucketDrilldown(picked.bucket);
                  }}
                >
                  {buckets.filter((b) => b.count > 0).map((b) => (
                    <Cell
                      key={b.bucket}
                      fill={BUCKET_COLORS[b.bucket] || '#64748B'}
                      className="cursor-pointer"
                    />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => `${formatNumber(Number(val))} kontrak`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">OS POKOK &amp; Pembayaran per Bucket</h2>
              <p className="text-xs text-slate-500">Sumber: {primarySheet} · {periodLabel}</p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={buckets.filter((b) => b.count > 0)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => formatIDRCompact(Number(v)).replace('Rp ', '')} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatIDR(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="osPokok" name="OS POKOK" fill="#0B1B32" radius={[4, 4, 0, 0]} />
                <Bar dataKey="amountPaid" name="AMOUNT PAID" fill="#0D9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: Daily Trend & Collector Ranking */}
      <div className="grid lg:grid-cols-12 gap-6 mb-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Perkembangan Penagihan Harian</h2>
              <p className="text-xs text-slate-500">Agregasi berdasarkan tanggal pembayaran aktual</p>
            </div>
          </div>
          {dailyPayments.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              Belum ada kolom tanggal pembayaran yang terisi pada periode ini.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={dailyPayments}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(v) => formatIDRCompact(Number(v)).replace('Rp ', '')} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => formatIDR(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="amount" name="Pembayaran Harian" fill="#0D9488" radius={[4, 4, 0, 0]} />
                  <Line type="monotone" dataKey="cumulative" name="Kumulatif" stroke="#0B1B32" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Top Pencapaian Kolektor</h2>
              <p className="text-xs text-slate-500">Berdasarkan total AMOUNT PAID</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('collectors')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              Lihat Semua
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={collectors} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => formatIDRCompact(Number(v)).replace('Rp ', '')} tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="collector" width={100} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatIDR(Number(val))} />
                <Bar dataKey="amountPaid" name="AMOUNT PAID" fill="#0D9488" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 3: Initial vs Actual & Closing Prediction */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-1">
            Perbandingan Awal Bulan vs Kondisi Aktual
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            {metrics.hasOsAwalData
              ? 'Menggunakan kolom OS POKOK AWAL dari workbook sumber.'
              : 'Kolom OS POKOK AWAL tidak tersedia di sumber; menampilkan OS aktual per posisi bucket awal vs aktual.'}
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={initialVsActual}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => formatIDRCompact(Number(v)).replace('Rp ', '')} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatIDR(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="osAwal" name="Awal Bulan" fill="#64748B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="osAktual" name="Aktual" fill="#0B1B32" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-1">
            Simulasi Prediksi Closing
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Hasil pemodelan run-rate, bukan angka historis Excel.
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={closingProjectionChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => formatIDRCompact(Number(v)).replace('Rp ', '')} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatIDR(Number(val))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="koleksi" name="Proyeksi Pembayaran" fill="#15803D" radius={[4, 4, 0, 0]} />
                <Bar dataKey="osClosing" name="Proyeksi OS Closing" fill="#B45309" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

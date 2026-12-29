import { useMemo, useState } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canAccessPii, canExportData } from '../../lib/constants';
import { exportContractsToCsv, exportContractsToXlsx } from '../../lib/exporter';
import { apiWriteAuditLog } from '../../lib/apiClient';
import { formatIDR, formatNumber } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';
import { GlobalFilterBar } from '../GlobalFilterBar';

const PAGE_SIZE = 25;

export function PortfolioView() {
  const {
    contracts,
    filteredContracts,
    contractsPiiCache,
    setSelectedContractNo,
    profile,
    filterOptions,
  } = useApp();

  const [searchTerm, setSearchTerm] = useState('');
  const [custCategory, setCustCategory] = useState('');
  const [kecamatan, setKecamatan] = useState('');
  const [kelurahan, setKelurahan] = useState('');
  const [sortBy, setSortBy] = useState<'osPokok' | 'overdueDays' | 'amountPaid'>('osPokok');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);

  const piiAllowed = canAccessPii(profile?.role);
  const exportAllowed = canExportData(profile?.role);

  const rows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = filteredContracts.filter((c) => {
      if (custCategory && c.customerCategory !== custCategory) return false;
      if (kecamatan && c.kecamatan !== kecamatan) return false;
      if (kelurahan && c.kelurahan !== kelurahan) return false;
      if (!q) return true;
      const piiName = piiAllowed ? (contractsPiiCache[c.contractKey]?.customerName || '') : '';
      return (
        c.contractNo.toLowerCase().includes(q) ||
        (c.customerInitials || '').toLowerCase().includes(q) ||
        piiName.toLowerCase().includes(q) ||
        (c.collector || '').toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      const av = a[sortBy] ?? -1;
      const bv = b[sortBy] ?? -1;
      return sortDir === 'desc' ? bv - av : av - bv;
    });
    return list;
  }, [filteredContracts, searchTerm, custCategory, kecamatan, kelurahan, sortBy, sortDir, piiAllowed, contractsPiiCache]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleSort = (col: 'osPokok' | 'overdueDays' | 'amountPaid') => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const handleExport = (type: 'xlsx' | 'csv') => {
    if (!exportAllowed || !profile) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (type === 'xlsx') {
      exportContractsToXlsx(rows, `portofolio_gresik_${stamp}.xlsx`, piiAllowed, contractsPiiCache);
    } else {
      exportContractsToCsv(rows, `portofolio_gresik_${stamp}.csv`, piiAllowed, contractsPiiCache);
    }
    apiWriteAuditLog({
      action: 'EXPORT_DATA',
      resourceType: 'portfolio',
      summary: `Mengekspor ${rows.length} kontrak ke format ${type.toUpperCase()} (PII: ${piiAllowed ? 'termasuk' : 'disembunyikan'}).`,
    }).catch(() => undefined);
  };

  if (contracts.length === 0) {
    return <EmptyWorkbookState />;
  }

  return (
    <div>
      <GlobalFilterBar />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <label htmlFor="portfolio-search" className="sr-only">Cari CONTRACT NO atau nama konsumen</label>
              <input
                id="portfolio-search"
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari CONTRACT NO / nama..."
                className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>

            <select
              aria-label="Filter customer category"
              value={custCategory}
              onChange={(e) => { setCustCategory(e.target.value); setPage(1); }}
              className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Semua Kategori</option>
              {filterOptions.customerCategories.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>

            <select
              aria-label="Filter kecamatan"
              value={kecamatan}
              onChange={(e) => { setKecamatan(e.target.value); setPage(1); }}
              className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Semua Kecamatan</option>
              {filterOptions.kecamatanList.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>

            <select
              aria-label="Filter kelurahan"
              value={kelurahan}
              onChange={(e) => { setKelurahan(e.target.value); setPage(1); }}
              className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Semua Kelurahan</option>
              {filterOptions.kelurahanList.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>

          {exportAllowed && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleExport('xlsx')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export XLSX
              </button>
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Menampilkan <strong className="font-mono tabular-nums">{pageRows.length}</strong> dari <strong className="font-mono tabular-nums">{formatNumber(rows.length)}</strong> kontrak · Kunci relasi: CONTRACT NO
          </span>
          {!piiAllowed && (
            <span className="text-amber-700">Nama konsumen disamarkan sesuai izin peran</span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">CONTRACT NO</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Konsumen</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Produk</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Bucket</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Kolektor</th>
                <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('osPokok')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    OS POKOK
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('amountPaid')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    AMOUNT PAID
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('overdueDays')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Overdue
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Tidak ada kontrak yang cocok dengan pencarian atau filter.
                  </td>
                </tr>
              ) : (
                pageRows.map((c) => {
                  const displayName = piiAllowed
                    ? (contractsPiiCache[c.contractKey]?.customerName || c.customerInitials || '—')
                    : (c.customerInitials || '—');
                  return (
                    <tr
                      key={c.contractKey}
                      onClick={() => setSelectedContractNo(c.contractNo)}
                      className="hover:bg-teal-50/40 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono font-medium text-[#0B1B32] whitespace-nowrap">
                        {c.contractNo}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 max-w-[180px] truncate">{displayName}</td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{c.product || '—'}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                        {c.bucketAktual || c.bucketAwal || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{c.collector || '—'}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatIDR(c.osPokok)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                        {formatIDR(c.amountPaid)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {c.overdueDays !== undefined ? `${formatNumber(c.overdueDays)} hr` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                        {c.statusKontrak || '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Halaman <strong className="font-mono">{safePage}</strong> dari <strong className="font-mono">{totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50"
            >
              Berikutnya
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

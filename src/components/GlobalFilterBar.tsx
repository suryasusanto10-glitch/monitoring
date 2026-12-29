import { RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function GlobalFilterBar() {
  const {
    imports,
    activeImportId,
    selectImport,
    filters,
    setFilter,
    resetFilters,
    filterOptions,
  } = useApp();

  const hasActiveFilter = Boolean(
    filters.date ||
    filters.collector ||
    filters.fac1 ||
    filters.fac2 ||
    filters.faCor ||
    filters.sc ||
    filters.product ||
    filters.bucket ||
    filters.contractStatus ||
    filters.paymentStatus
  );

  const selectCls =
    'w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600';

  return (
    <section
      aria-label="Filter global dashboard"
      className="bg-white border border-slate-200 rounded-xl p-4 mb-6"
    >
      <div className="flex items-center justify-between gap-4 mb-3">
        <h2 className="text-xs font-semibold text-slate-700 tracking-wide">
          Filter Global Portofolio
        </h2>
        {hasActiveFilter && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Filter
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div>
          <label htmlFor="gf-period" className="sr-only">Periode</label>
          <select
            id="gf-period"
            value={activeImportId}
            onChange={(e) => void selectImport(e.target.value)}
            className={selectCls}
          >
            {imports.length === 0 && <option value="">Semua Periode</option>}
            {imports.map((imp) => (
              <option key={imp.importId} value={imp.importId}>
                {imp.periodLabel}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gf-date" className="sr-only">Tanggal</label>
          <select
            id="gf-date"
            value={filters.date}
            onChange={(e) => setFilter('date', e.target.value)}
            className={selectCls}
          >
            <option value="">Semua Tanggal</option>
            {filterOptions.dates.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gf-collector" className="sr-only">Nama Kolektor</label>
          <select
            id="gf-collector"
            value={filters.collector}
            onChange={(e) => setFilter('collector', e.target.value)}
            className={selectCls}
          >
            <option value="">Semua Kolektor</option>
            {filterOptions.collectors.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gf-fac1" className="sr-only">FAC 1</label>
          <select
            id="gf-fac1"
            value={filters.fac1}
            onChange={(e) => setFilter('fac1', e.target.value)}
            className={selectCls}
          >
            <option value="">Semua FAC 1</option>
            {filterOptions.fac1List.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gf-fac2" className="sr-only">FAC 2</label>
          <select
            id="gf-fac2"
            value={filters.fac2}
            onChange={(e) => setFilter('fac2', e.target.value)}
            className={selectCls}
          >
            <option value="">Semua FAC 2</option>
            {filterOptions.fac2List.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gf-facor" className="sr-only">FA COR</label>
          <select
            id="gf-facor"
            value={filters.faCor}
            onChange={(e) => setFilter('faCor', e.target.value)}
            className={selectCls}
          >
            <option value="">Semua FA COR</option>
            {filterOptions.faCorList.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gf-sc" className="sr-only">SC</label>
          <select
            id="gf-sc"
            value={filters.sc}
            onChange={(e) => setFilter('sc', e.target.value)}
            className={selectCls}
          >
            <option value="">Semua SC</option>
            {filterOptions.scList.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gf-product" className="sr-only">Produk</label>
          <select
            id="gf-product"
            value={filters.product}
            onChange={(e) => setFilter('product', e.target.value)}
            className={selectCls}
          >
            <option value="">Semua Produk</option>
            {filterOptions.products.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gf-bucket" className="sr-only">Bucket</label>
          <select
            id="gf-bucket"
            value={filters.bucket}
            onChange={(e) => setFilter('bucket', e.target.value)}
            className={selectCls}
          >
            <option value="">Semua Bucket</option>
            {filterOptions.buckets.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gf-cstatus" className="sr-only">Status Kontrak</label>
          <select
            id="gf-cstatus"
            value={filters.contractStatus}
            onChange={(e) => setFilter('contractStatus', e.target.value)}
            className={selectCls}
          >
            <option value="">Semua Status Kontrak</option>
            {filterOptions.contractStatuses.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gf-pstatus" className="sr-only">Status Pembayaran</label>
          <select
            id="gf-pstatus"
            value={filters.paymentStatus}
            onChange={(e) => setFilter('paymentStatus', e.target.value)}
            className={selectCls}
          >
            <option value="">Semua Status Bayar</option>
            {filterOptions.paymentStatuses.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>
      </div>
    </section>
  );
}

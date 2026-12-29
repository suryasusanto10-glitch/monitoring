import { useEffect, useState } from 'react';
import { History, RotateCcw, Search, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiGetHistory, apiRevertHistory } from '../../lib/apiClient';
import { ROLE_LABELS, canRevertHistory } from '../../lib/constants';
import { formatDateTimeJakarta } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';
import type { ContractChangeHistory } from '../../types/collection';

const SOURCE_LABELS: Record<string, string> = {
  web_update: 'Edit HP / Web',
  offline_sync: 'Sinkron Draft Offline',
  rollback: 'Pengembalian Nilai',
  initial_import: 'Impor Awal',
};

export function ChangeHistoryView() {
  const {
    profile,
    activeImportId,
    contracts,
    dataRevision,
    refreshImports,
    openContractForEdit,
  } = useApp();

  const [history, setHistory] = useState<ContractChangeHistory[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<number | null>(null);
  const [confirmItem, setConfirmItem] = useState<ContractChangeHistory | null>(null);

  const allowRevert = canRevertHistory(profile?.role);

  const loadHistory = async (q = '') => {
    if (!activeImportId) {
      setHistory([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiGetHistory(activeImportId, { q: q.trim(), limit: 150 });
      setHistory(res.history);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat riwayat perubahan ABR N.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadHistory(search);
    }, 200);
    return () => window.clearTimeout(t);
  }, [activeImportId, search, dataRevision]);

  const handleConfirmRevert = async () => {
    if (!confirmItem) return;
    setRevertingId(confirmItem.id);
    setNotice(null);
    setError(null);
    try {
      await apiRevertHistory(confirmItem.id);
      setNotice(`Nilai kolom ${confirmItem.fieldLabel} pada ${confirmItem.contractNo} berhasil dikembalikan dan dicatat sebagai riwayat baru.`);
      setConfirmItem(null);
      await refreshImports(true);
      await loadHistory(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengembalikan nilai.');
    } finally {
      setRevertingId(null);
    }
  };

  if (contracts.length === 0) {
    return <EmptyWorkbookState />;
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">RIWAYAT PERUBAHAN ABR N</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Seluruh perubahan disimpan permanen dan tidak pernah dihapus saat data diperbarui atau dikembalikan.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">{history.length} entri</span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari CONTRACT NO, nama petugas, kolom, atau catatan..."
            className="w-full min-h-[46px] pl-10 pr-10 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
          />
          {search && (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading && history.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500">Memuat riwayat perubahan...</div>
      ) : history.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <History className="w-6 h-6 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-800">Belum ada perubahan data ABR N</p>
          <p className="text-xs text-slate-500">
            Setiap kali staf mengedit kontrak melalui menu UPDATE ABR N dan menekan SIMPAN, jejak perubahannya muncul di sini.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {history.map((item) => (
            <article
              key={item.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <button
                      type="button"
                      onClick={() => openContractForEdit(item.contractNo)}
                      className="font-mono font-bold text-sm text-[#0B1B32] hover:text-teal-700 hover:underline"
                    >
                      {item.contractNo}
                    </button>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs font-semibold text-slate-800">{item.fieldLabel}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatDateTimeJakarta(item.createdAt)} · {item.changedByName} ({ROLE_LABELS[item.changedByRole]}) ·{' '}
                    {SOURCE_LABELS[item.changeSource] || item.changeSource}
                  </p>
                </div>

                {allowRevert && (
                  <button
                    type="button"
                    disabled={revertingId === item.id || item.beforeValue === '[Dibatasi]'}
                    onClick={() => setConfirmItem(item)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-teal-500 disabled:opacity-50 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Kembalikan
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-50 rounded-xl p-3">
                <div>
                  <p className="text-[11px] text-slate-500 mb-0.5">Nilai Sebelum</p>
                  <p className="font-mono text-slate-700 break-words">
                    {item.beforeValue === null || item.beforeValue === '' ? '— (kosong)' : item.beforeValue}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 mb-0.5">Nilai Sesudah</p>
                  <p className="font-mono font-semibold text-teal-800 break-words">
                    {item.afterValue === null || item.afterValue === '' ? '— (kosong)' : item.afterValue}
                  </p>
                </div>
              </div>

              {item.changeNote && (
                <p className="text-xs text-slate-600">
                  <span className="font-medium text-slate-700">Catatan:</span> {item.changeNote}
                </p>
              )}
            </article>
          ))}
        </div>
      )}

      {confirmItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Kembalikan Nilai Sebelumnya?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Kolom <strong>{confirmItem.fieldLabel}</strong> pada kontrak{' '}
              <span className="font-mono font-semibold">{confirmItem.contractNo}</span> akan dikembalikan ke:{' '}
              <span className="font-mono font-semibold text-slate-900">
                {confirmItem.beforeValue === null || confirmItem.beforeValue === '' ? '(kosong)' : confirmItem.beforeValue}
              </span>
              . Histori lama tetap tersimpan utuh.
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmItem(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={revertingId !== null}
                onClick={() => void handleConfirmRevert()}
                className="min-h-[44px] rounded-xl bg-[#0B1B32] text-white text-sm font-medium hover:bg-[#132A4A] disabled:opacity-60"
              >
                {revertingId !== null ? 'Memproses...' : 'Ya, Kembalikan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

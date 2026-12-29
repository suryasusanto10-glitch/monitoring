import { useState } from 'react';
import { AlertTriangle, CloudOff, RefreshCw, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FIELD_LABELS } from '../lib/constants';
import { formatDateTimeJakarta } from '../lib/format';
import type { OfflineDraft } from '../types/collection';

export function SyncStatusBar() {
  const {
    isOnline,
    offlineDrafts,
    isSyncingDrafts,
    syncOfflineDrafts,
    resolveConflictUseServer,
    resolveConflictOverwrite,
    discardOfflineDraft,
  } = useApp();

  const [selectedConflict, setSelectedConflict] = useState<OfflineDraft | null>(null);

  const conflictDrafts = offlineDrafts.filter((d) => d.status === 'conflict');
  const pendingCount = offlineDrafts.length;

  if (isOnline && pendingCount === 0) return null;

  return (
    <>
      <div className="mb-4 rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 bg-white border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          {!isOnline ? (
            <CloudOff className="w-4 h-4 text-amber-600 shrink-0" />
          ) : conflictDrafts.length > 0 ? (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          ) : (
            <RefreshCw className={`w-4 h-4 text-teal-600 shrink-0 ${isSyncingDrafts ? 'animate-spin' : ''}`} />
          )}
          <div className="min-w-0">
            {!isOnline ? (
              <p className="font-medium text-slate-900">
                Mode Offline — Perubahan disimpan sebagai draft lokal sementara.
              </p>
            ) : conflictDrafts.length > 0 ? (
              <p className="font-medium text-red-700">
                {conflictDrafts.length} draft mengalami konflik versi dengan data server terbaru.
              </p>
            ) : (
              <p className="font-medium text-slate-900">
                {isSyncingDrafts
                  ? 'Menyinkronkan draft lokal ke database pusat...'
                  : `${pendingCount} draft lokal menunggu sinkronisasi ke server.`}
              </p>
            )}
            {!isOnline && pendingCount > 0 && (
              <p className="text-slate-500 mt-0.5">{pendingCount} draft tersimpan dan akan disinkronkan saat koneksi kembali.</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {conflictDrafts.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedConflict(conflictDrafts[0])}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-red-600 text-white font-medium hover:bg-red-700 whitespace-nowrap"
            >
              Selesaikan Konflik
            </button>
          )}
          {isOnline && pendingCount > conflictDrafts.length && (
            <button
              type="button"
              disabled={isSyncingDrafts}
              onClick={() => void syncOfflineDrafts()}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0B1B32] text-white font-medium hover:bg-[#132A4A] disabled:opacity-50 whitespace-nowrap"
            >
              Sinkronkan Sekarang
            </button>
          )}
        </div>
      </div>

      {selectedConflict && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Konflik Perubahan Kontrak
                </h3>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {selectedConflict.contractNo} · {selectedConflict.customerLabel}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog konflik"
                onClick={() => setSelectedConflict(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 leading-relaxed">
              Kontrak ini telah diubah di server oleh{' '}
              <strong>{selectedConflict.serverSnapshot?.updatedByName || 'pengguna lain'}</strong> pada{' '}
              {formatDateTimeJakarta(selectedConflict.serverSnapshot?.updatedAt)} (versi server v
              {selectedConflict.serverSnapshot?.version ?? '?'}, draft Anda berbasis v
              {selectedConflict.baseVersion}).
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Kolom</th>
                    <th className="py-2 px-3 font-semibold">Nilai Server</th>
                    <th className="py-2 px-3 font-semibold">Draft Anda</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(selectedConflict.updates).map(([k, v]) => {
                    const serverVal = selectedConflict.serverSnapshot?.values?.[k];
                    const changed = String(serverVal ?? '') !== String(v ?? '');
                    if (!changed) return null;
                    return (
                      <tr key={k}>
                        <td className="py-2 px-3 font-medium text-slate-800">{FIELD_LABELS[k] || k}</td>
                        <td className="py-2 px-3 text-slate-600 font-mono tabular-nums break-words">
                          {serverVal === null || serverVal === undefined || serverVal === '' ? '—' : String(serverVal)}
                        </td>
                        <td className="py-2 px-3 text-teal-800 font-medium font-mono tabular-nums break-words">
                          {v === null || v === undefined || v === '' ? '—' : String(v)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={async () => {
                  await resolveConflictUseServer(selectedConflict.draftId);
                  setSelectedConflict(null);
                }}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50"
              >
                Gunakan Data Server
              </button>
              <button
                type="button"
                onClick={async () => {
                  await resolveConflictOverwrite(selectedConflict);
                  setSelectedConflict(null);
                }}
                className="min-h-[44px] rounded-xl bg-[#0B1B32] text-white text-sm font-medium hover:bg-[#132A4A]"
              >
                Timpa dengan Draft Saya
              </button>
            </div>

            <button
              type="button"
              onClick={async () => {
                await discardOfflineDraft(selectedConflict.draftId);
                setSelectedConflict(null);
              }}
              className="w-full py-2 text-xs text-slate-500 hover:text-red-600"
            >
              Buang draft lokal ini
            </button>
          </div>
        </div>
      )}
    </>
  );
}

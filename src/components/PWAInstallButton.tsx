import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ variant = 'header' }: { variant?: 'header' | 'sidebar' | 'hero' }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const baseClass =
    variant === 'sidebar'
      ? 'w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-teal-200 bg-teal-600/20 border border-teal-500/30 rounded-lg hover:bg-teal-600/30 transition-colors whitespace-nowrap'
      : variant === 'hero'
        ? 'min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-teal-200 bg-teal-600/20 border border-teal-500/30 rounded-lg hover:bg-teal-600/30 transition-colors whitespace-nowrap shrink-0'
        : 'min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0';

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={baseClass}>
        <Download className="w-3.5 h-3.5" />
        Instal Aplikasi
      </button>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setShowGuide(true)} className={baseClass}>
        <Smartphone className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Pasang di HP</span>
        <span className="sm:hidden">Instal</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-slate-900 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-3">
              <h3 className="text-base font-semibold">Pasang ke Layar Utama HP</h3>
              <button
                type="button"
                aria-label="Tutup panduan"
                onClick={() => setShowGuide(false)}
                className="p-1.5 -m-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {isIOS ? (
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Ketuk tombol <strong>Bagikan (Share)</strong> di Safari.</li>
                <li>Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong>.</li>
                <li>Ketuk <strong>Tambah</strong> untuk membuka seperti aplikasi.</li>
              </ol>
            ) : (
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Buka menu <strong>⋮ (titik tiga)</strong> di Chrome Android.</li>
                <li>Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.</li>
                <li>Konfirmasi agar ikon <strong>GresikColl</strong> muncul di HP Anda.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#0B1B32] text-white text-sm font-medium hover:bg-[#132A4A]"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}

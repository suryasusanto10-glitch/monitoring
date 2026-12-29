import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Eye, EyeOff, Lock, ShieldCheck, Smartphone } from 'lucide-react';
import { apiAuthStatus, apiLogin, apiSetupAdmin, ApiError } from '../lib/apiClient';
import { PWAInstallButton } from './PWAInstallButton';
import { ViewModeToggle } from './ViewModeToggle';
import { useApp } from '../context/AppContext';
import type { UserProfile } from '../types/collection';

export function LoginScreen({
  onAuthenticated,
}: {
  onAuthenticated: (token: string, user: UserProfile) => Promise<void>;
}) {
  const { viewMode } = useApp();
  const isDesktop = viewMode === 'desktop';
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiAuthStatus()
      .then((res) => {
        if (active) setNeedsSetup(res.needsSetup);
      })
      .catch(() => {
        if (active) setNeedsSetup(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = needsSetup
        ? await apiSetupAdmin(email.trim(), displayName.trim(), password)
        : await apiLogin(email.trim(), password);
      await onAuthenticated(res.token, res.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Gagal terhubung ke server.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={
        isDesktop
          ? 'min-h-screen bg-[#0B1B32] overflow-x-auto'
          : 'min-h-screen bg-slate-200/70 flex justify-center'
      }
    >
      <div
        className={
          isDesktop
            ? 'min-h-screen min-w-[1080px] grid grid-cols-12'
            : 'w-full max-w-[460px] min-h-screen bg-[#0B1B32] flex flex-col shadow-sm'
        }
      >
      {/* Login / Setup Card comes FIRST in HP mode so it sits above the fold */}
      <div
        className={
          isDesktop
            ? 'order-2 col-span-5 bg-white flex items-center justify-center p-10 min-h-screen'
            : 'order-1 bg-white flex items-center justify-center p-6 min-h-[70vh]'
        }
      >
        <div className="w-full max-w-sm">
          <div className={isDesktop ? 'hidden' : 'flex items-center justify-between gap-2 mb-6'}>
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#0B1B32] text-teal-300 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <span className="font-semibold text-sm text-slate-900 truncate">Gresik Collection</span>
            </div>
            <ViewModeToggle />
          </div>

          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {needsSetup === null
              ? 'Menghubungkan ke server...'
              : needsSetup
                ? 'Buat Akun Administrator Pertama'
                : 'Masuk ke Sistem Pusat'}
          </h2>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            {needsSetup
              ? 'Langkah satu kali untuk mengamankan database pusat cabang Gresik. Setelah dibuat, staf lain ditambahkan oleh Administrator.'
              : 'Gunakan email dan kata sandi staf cabang Gresik untuk memperbarui data ABR N langsung dari HP atau komputer.'}
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
              {error}
            </div>
          )}

          {needsSetup !== null && (
            <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
              {needsSetup && (
                <div>
                  <label htmlFor="setup-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nama Lengkap
                  </label>
                  <input
                    id="setup-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Contoh: Surya Susanto"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
                  />
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email Staf
                </label>
                <input
                  id="login-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@cabang-gresik.id"
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Kata Sandi
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    autoComplete={needsSetup ? 'new-password' : 'current-password'}
                    required
                    minLength={needsSetup ? 6 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={needsSetup ? 'Minimal 6 karakter' : 'Masukkan kata sandi'}
                    className="w-full min-h-[48px] pl-3.5 pr-12 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
                  />
                  <button
                    type="button"
                    aria-label={showPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-0 inset-y-0 w-12 flex items-center justify-center text-slate-400 hover:text-slate-700"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[50px] rounded-xl bg-[#0B1B32] text-white text-sm font-semibold hover:bg-[#132A4A] disabled:opacity-60 transition-colors"
              >
                {submitting
                  ? 'Memproses...'
                  : needsSetup
                    ? 'Aktifkan Admin & Masuk'
                    : 'Masuk'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-slate-200 flex items-center gap-2 text-xs text-slate-500">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Akses dibatasi untuk staf internal Cabang Gresik dengan pencatatan riwayat perubahan.</span>
          </div>
        </div>
      </div>

      {/* Brand Hero Panel */}
      <div
        className={
          isDesktop
            ? 'order-1 col-span-7 text-white p-10 xl:p-14 flex flex-col justify-between min-w-0'
            : 'order-2 text-white p-6 flex flex-col justify-between'
        }
      >
        <div className={isDesktop ? 'flex items-center justify-between gap-4 min-w-0' : 'hidden'}>
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/40 flex items-center justify-center text-teal-300 shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold tracking-tight truncate">GRESIK COLLECTION INTELLIGENCE</p>
              <p className="text-xs text-slate-400 truncate">Sistem Operasional Penagihan Langsung</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <ViewModeToggle variant="dark" />
            <PWAInstallButton variant="hero" />
          </div>
        </div>

        <div className={isDesktop ? 'my-0 max-w-xl' : 'my-6'}>
          <h1 className={isDesktop ? 'text-4xl font-bold tracking-tight leading-tight' : 'text-2xl font-bold tracking-tight leading-tight'}>
            Update data ABR N langsung dari HP atau komputer tanpa unggah ulang Excel harian.
          </h1>
          <p className={isDesktop ? 'mt-4 text-base text-slate-300 leading-relaxed' : 'mt-3 text-sm text-slate-300 leading-relaxed'}>
            Excel hanya digunakan sekali untuk impor data awal 26 worksheet. Seluruh staf penagihan, Kepala Unit, dan Kepala Cabang bekerja langsung pada satu database pusat yang sama.
          </p>

          <div className={isDesktop ? 'mt-8 grid grid-cols-2 gap-4 text-xs text-slate-200' : 'mt-6 grid grid-cols-1 gap-3 text-xs text-slate-200'}>
            <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
              <Smartphone className="w-4 h-4 text-teal-300" />
              <p className="font-semibold text-white">Mode HP &amp; Laptop</p>
              <p className="text-slate-400 leading-relaxed">
                Bisa berganti tampilan kapan saja antara Mode HP yang ringkas untuk Android Chrome dan Mode Laptop dengan tabel luas.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
              <ShieldCheck className="w-4 h-4 text-teal-300" />
              <p className="font-semibold text-white">Histori &amp; Rollback Lengkap</p>
              <p className="text-slate-400 leading-relaxed">
                Setiap perubahan nilai tercatat per kolom beserta pengguna dan waktunya, dengan kemampuan pengembalian nilai untuk pejabat berwenang.
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          Zona waktu operasional: Asia/Jakarta (WIB) · Cabang Gresik
        </p>
      </div>
      </div>
    </div>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Eye, EyeOff, Lock } from 'lucide-react';
import { apiAuthStatus, apiLogin, apiSetupAdmin, ApiError } from '../lib/apiClient';
import { ViewModeToggle } from './ViewModeToggle';
import { useApp } from '../context/AppContext';
import heroArchitecture from '../assets/images/gresik_hq_architecture_1798618203921.jpg';
import type { UserProfile } from '../types/collection';

export function LoginScreen({
  onAuthenticated,
  notice,
}: {
  onAuthenticated: (token: string, user: UserProfile) => Promise<void>;
  notice?: string | null;
}) {
  const { viewMode } = useApp();
  const isDesktop = viewMode === 'desktop';
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroLoaded, setHeroLoaded] = useState(true);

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
        ? await apiSetupAdmin(username.trim(), displayName.trim(), password)
        : await apiLogin(username.trim(), password);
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
          ? 'min-h-screen bg-[#071222] overflow-x-auto'
          : 'min-h-screen bg-slate-200/70 flex justify-center'
      }
    >
      <div
        className={
          isDesktop
            ? 'min-h-screen min-w-[1080px] grid grid-cols-12 items-stretch'
            : 'w-full max-w-[460px] min-h-screen bg-[#071222] flex flex-col shadow-sm'
        }
      >
        {/* Login Form Panel — sits FIRST in HP mode above the fold */}
        <div
          className={
            isDesktop
              ? 'order-2 col-span-5 bg-white flex flex-col justify-between p-12 xl:p-16 min-h-screen'
              : 'order-1 bg-white flex flex-col justify-center p-6 sm:p-8'
          }
        >
          {/* Compact header in HP mode */}
          <div className={isDesktop ? 'hidden' : 'flex items-center justify-between gap-2 mb-8'}>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#0B1B32] text-teal-300 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <span className="font-semibold text-sm text-slate-900 truncate tracking-tight">
                Gresik Collection
              </span>
            </div>
            <ViewModeToggle />
          </div>

          <div className={isDesktop ? 'flex justify-end' : 'hidden'}>
            <ViewModeToggle />
          </div>

          <div className={isDesktop ? 'w-full max-w-[360px] mx-auto my-auto py-8' : 'w-full'}>
            <p className="text-xs font-medium text-teal-700 tracking-wide mb-2">
              Portal Operasional
            </p>
            <h2 className="text-2xl xl:text-[28px] font-semibold text-slate-900 tracking-tight leading-snug">
              {needsSetup === null
                ? 'Menghubungkan ke Sistem'
                : needsSetup
                  ? 'Aktivasi Akun Administrator'
                  : 'Masuk ke Akun Pegawai'}
            </h2>
            <p className="text-sm text-slate-500 mt-2 leading-relaxed">
              {needsSetup
                ? 'Konfigurasi awal administrator untuk mengelola akses operasional Cabang Gresik.'
                : 'Silakan masukkan username dan kata sandi Anda untuk mengakses dasbor penagihan.'}
            </p>

            {(error || notice) && (
              <div className="mt-5 px-3.5 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                {error || notice}
              </div>
            )}

            {needsSetup !== null && (
              <form onSubmit={(e) => void handleSubmit(e)} className="mt-7 space-y-4">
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
                      placeholder="Nama sesuai data kepegawaian"
                      className="w-full min-h-[46px] px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition-colors"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="login-username" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Username
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoComplete="username"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: maftuhin"
                    className="w-full min-h-[46px] px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition-colors"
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
                      className="w-full min-h-[46px] pl-3.5 pr-12 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 transition-colors"
                    />
                    <button
                      type="button"
                      aria-label={showPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-0 inset-y-0 w-12 flex items-center justify-center text-slate-400 hover:text-slate-700 transition-colors"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] mt-2 rounded-lg bg-[#0B1B32] text-white text-sm font-medium hover:bg-[#132A4A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:opacity-60 transition-colors"
                >
                  {submitting
                    ? 'Memverifikasi...'
                    : needsSetup
                      ? 'Aktifkan & Masuk'
                      : 'Masuk'}
                </button>
              </form>
            )}

            <div className="mt-7 pt-5 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-500 leading-relaxed">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
              <span>Akses terbatas bagi pegawai terdaftar Cabang Gresik. Seluruh aktivitas tercatat untuk keperluan pengawasan internal.</span>
            </div>
          </div>

          <div className={isDesktop ? 'flex items-center justify-between text-xs text-slate-400' : 'hidden'}>
            <span>Cabang Gresik</span>
          </div>
        </div>

        {/* Executive Brand Showcase Panel */}
        <div
          className={
            isDesktop
              ? 'order-1 col-span-7 relative overflow-hidden text-white p-12 xl:p-16 flex flex-col justify-between min-w-0'
              : 'order-2 relative overflow-hidden text-white p-6 sm:p-8 flex flex-col justify-between'
          }
        >
          {/* Architectural Background Photograph with measured contrast scrim */}
          {heroLoaded && (
            <img
              src={heroArchitecture}
              alt="Arsitektur modern kantor cabang"
              referrerPolicy="no-referrer"
              onError={() => setHeroLoaded(false)}
              className="absolute inset-0 w-full h-full object-cover object-center scale-[1.01]"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#071222]/92 via-[#0B1B32]/84 to-[#071222]/96"
          />

          {/* Top Brand Wordmark */}
          <div className={isDesktop ? 'relative z-10 flex items-center gap-3 min-w-0' : 'hidden'}>
            <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center text-teal-300 shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight text-white truncate">
                Gresik Collection Intelligence
              </p>
              <p className="text-xs text-slate-300/80 truncate">
                Sistem Informasi Penagihan Cabang
              </p>
            </div>
          </div>

          {/* Primary Headline & Editorial Pillars */}
          <div className={isDesktop ? 'relative z-10 max-w-xl my-auto py-12' : 'relative z-10 py-6'}>
            <p className="text-xs font-medium text-teal-300 tracking-wide mb-3">
              Operasional &amp; Pengawasan Kredit
            </p>
            <h1
              className={
                isDesktop
                  ? 'text-4xl xl:text-[42px] font-semibold tracking-tight leading-[1.15] text-white [text-wrap:balance]'
                  : 'text-2xl font-semibold tracking-tight leading-snug text-white [text-wrap:balance]'
              }
            >
              Manajemen Penagihan Terpadu untuk Cabang Gresik.
            </h1>
            <p
              className={
                isDesktop
                  ? 'mt-5 text-[15px] text-slate-300 leading-relaxed max-w-lg'
                  : 'mt-3 text-sm text-slate-300 leading-relaxed'
              }
            >
              Platform operasional internal untuk pemantauan portofolio, pembaruan status akun, serta evaluasi kinerja penagihan secara terkoordinasi.
            </p>

            {/* Editorial Hairline Grid — no generic nested glass boxes */}
            <div
              className={
                isDesktop
                  ? 'mt-12 pt-8 border-t border-white/15 grid grid-cols-2 gap-8'
                  : 'mt-8 pt-6 border-t border-white/15 grid grid-cols-1 gap-5'
              }
            >
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-teal-300/90 tabular-nums">01.</p>
                <p className="text-sm font-semibold text-white">Pemantauan Portofolio</p>
                <p className="text-xs text-slate-300/85 leading-relaxed">
                  Ringkasan data kontrak, distribusi bucket, dan perkembangan penanganan lapangan dalam satu tampilan terstruktur.
                </p>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-teal-300/90 tabular-nums">02.</p>
                <p className="text-sm font-semibold text-white">Kendali Akses &amp; Audit</p>
                <p className="text-xs text-slate-300/85 leading-relaxed">
                  Setiap pembaruan data tercatat lengkap beserta identitas petugas dan waktu perubahan sesuai kewenangan masing-masing.
                </p>
              </div>
            </div>
          </div>

          {/* Quiet Footer */}
          <div className="relative z-10 flex items-center gap-2 text-xs text-slate-400">
            <span>© 2026 Cabang Gresik</span>
            <span aria-hidden="true">·</span>
            <span>WIB (Asia/Jakarta)</span>
          </div>
        </div>
      </div>
    </div>
  );
}

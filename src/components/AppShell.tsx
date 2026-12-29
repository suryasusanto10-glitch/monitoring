import { useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  ClipboardCheck,
  Database,
  FileWarning,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  PenSquare,
  Shield,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { NAV_ITEMS, ROLE_LABELS, canImportData } from '../lib/constants';
import { PWAInstallButton } from './PWAInstallButton';
import { SyncStatusBar } from './SyncStatusBar';
import { ViewModeToggle } from './ViewModeToggle';
import type { NavSectionId } from '../types/collection';

const NAV_ICONS: Record<NavSectionId, typeof LayoutDashboard> = {
  update_abrn: PenSquare,
  history: History,
  dashboard: LayoutDashboard,
  portfolio: Database,
  buckets: Layers,
  daily: Activity,
  collectors: Users,
  kpi: ClipboardCheck,
  prediction: TrendingUp,
  visits: MapPin,
  delinquency: BarChart3,
  import: Upload,
  quality: FileWarning,
  admin: Shield,
};

export function AppShell({ children }: { children: ReactNode }) {
  const {
    profile,
    activeSection,
    setActiveSection,
    activeImport,
    signOut,
    offlineDrafts,
    viewMode,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isDesktop = viewMode === 'desktop';
  const activeNav = NAV_ITEMS.find((n) => n.id === activeSection);
  const groups = Array.from(new Set(NAV_ITEMS.map((n) => n.group)));

  const handleSelectNav = (id: NavSectionId) => {
    setActiveSection(id);
    setMobileMenuOpen(false);
  };

  const renderNavList = (compact = false) => (
    <nav
      aria-label="Navigasi utama"
      className={`flex-1 overflow-y-auto px-3 sidebar-scroll ${compact ? 'py-3 space-y-3.5' : 'py-4 space-y-5'}`}
    >
      {groups.map((group) => (
        <div key={group}>
          <p className="px-3 mb-1 text-[11px] font-medium text-slate-400 tracking-wide">
            {group}
          </p>
          <div className="space-y-0.5">
            {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
              const Icon = NAV_ICONS[item.id];
              const isActive = item.id === activeSection;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`w-full flex items-center gap-3 px-3 rounded-lg text-sm transition-colors text-left whitespace-nowrap ${
                    compact ? 'min-h-[36px] py-1.5' : 'min-h-[40px] py-2'
                  } ${
                    isActive
                      ? 'bg-teal-600/20 text-teal-200 font-medium'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0 opacity-90" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  // --- MODE KOMPUTER / LAPTOP ---
  if (isDesktop) {
    return (
      <div className="h-screen w-full flex bg-[#F4F6F9] text-slate-900 overflow-hidden">
        <aside className="w-56 xl:w-64 shrink-0 h-full bg-[#0B1B32] text-white border-r border-slate-800 flex flex-col">
          <div className="h-16 px-4 xl:px-5 flex items-center gap-2.5 border-b border-white/10 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-teal-600/20 border border-teal-500/40 flex items-center justify-center text-teal-300 shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight truncate">
              Gresik Collection
            </span>
          </div>

          {renderNavList(true)}

          <div className="p-3.5 xl:p-4 border-t border-white/10 space-y-2.5 shrink-0">
            <PWAInstallButton variant="sidebar" />
            <div className="pt-0.5 min-w-0">
              <p className="text-xs font-medium text-white truncate">{profile?.displayName || '—'}</p>
              <p className="text-[11px] text-slate-400 truncate">
                {profile ? ROLE_LABELS[profile.role] : '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <header className="h-16 shrink-0 z-30 bg-white border-b border-slate-200 px-5 lg:px-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm min-w-0 flex-1">
              <span className="text-slate-500 whitespace-nowrap hidden sm:inline">Cabang Gresik</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {activeNav?.label || 'UPDATE ABR N'}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 lg:gap-3 shrink-0">
              <span className="text-xs text-slate-500 whitespace-nowrap hidden xl:inline">
                {activeImport ? `Periode: ${activeImport.periodLabel}` : 'Menunggu impor awal'}
              </span>
              <ViewModeToggle />
              <PWAInstallButton />
              {canImportData(profile?.role) && (
                <button
                  type="button"
                  onClick={() => setActiveSection('import')}
                  className="min-h-[38px] inline-flex items-center gap-2 px-3 lg:px-3.5 py-2 text-xs font-medium text-white bg-[#0B1B32] rounded-lg hover:bg-[#132A4A] transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Import Awal</span>
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 overflow-y-auto overflow-x-auto p-5 lg:p-8 min-w-0">
            <div className="max-w-[1600px] w-full mx-auto min-w-0">
              <SyncStatusBar />
              {children}
            </div>
          </main>
        </div>
      </div>
    );
  }

  // --- MODE HP (Mobile-First, centered phone canvas on wide screens) ---
  const bottomTabs: Array<{ id: NavSectionId | 'menu'; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'update_abrn', label: 'Update', icon: PenSquare },
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'history', label: 'Riwayat', icon: History },
    { id: 'portfolio', label: 'Portofolio', icon: Database },
    { id: 'menu', label: 'Menu', icon: Menu },
  ];

  return (
    <div className="min-h-screen bg-slate-200/70 sm:py-0 flex justify-center">
      <div className="w-full max-w-[460px] min-h-screen flex flex-col bg-[#F4F6F9] text-slate-900 relative shadow-sm border-x border-slate-200/80 overflow-x-hidden">
        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex justify-center">
            <div
              className="fixed inset-0 bg-slate-900/50"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="relative w-full max-w-[460px] flex pointer-events-none">
              <aside className="pointer-events-auto relative w-72 max-w-[85vw] bg-[#0B1B32] text-white flex flex-col z-10 h-full">
                <div className="h-14 px-4 flex items-center justify-between border-b border-white/10">
                  <div className="flex items-center gap-2.5">
                    <Building2 className="w-4 h-4 text-teal-300" />
                    <span className="text-sm font-semibold">Gresik Collection</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Tutup navigasi"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-2 text-slate-300 hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                {renderNavList()}
                <div className="p-4 border-t border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">Mode Tampilan</span>
                    <ViewModeToggle variant="dark" />
                  </div>
                  <PWAInstallButton variant="sidebar" />
                  <div>
                    <p className="text-xs font-medium text-white truncate">{profile?.displayName || '—'}</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {profile ? ROLE_LABELS[profile.role] : '—'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10"
                  >
                    <LogOut className="w-4 h-4" />
                    Keluar Akun
                  </button>
                </div>
              </aside>
            </div>
          </div>
        )}

        <header className="h-14 sticky top-0 z-30 bg-white border-b border-slate-200 px-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0B1B32] text-teal-300 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <h1 className="font-semibold text-sm text-slate-900 truncate">
              {activeNav?.label || 'UPDATE ABR N'}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <ViewModeToggle />
          </div>
        </header>

        <main className="flex-1 p-3.5 pb-24 w-full min-w-0">
          <SyncStatusBar />
          {children}
        </main>

        {/* Bottom Navigation Bar confined cleanly inside mobile canvas */}
        <nav
          aria-label="Navigasi cepat HP"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[460px] z-30 h-[68px] bg-white border-t border-x border-slate-200 grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]"
        >
          {bottomTabs.map((t) => {
            const Icon = t.icon;
            const isActive = t.id !== 'menu' && activeSection === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (t.id === 'menu') setMobileMenuOpen(true);
                  else handleSelectNav(t.id);
                }}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors relative ${
                  isActive ? 'text-teal-700' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{t.label}</span>
                {t.id === 'update_abrn' && offlineDrafts.length > 0 && (
                  <span className="absolute top-1.5 right-4 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {offlineDrafts.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

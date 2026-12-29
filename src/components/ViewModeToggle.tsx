import { Monitor, Smartphone } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function ViewModeToggle({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  const { viewMode, setViewMode } = useApp();

  const wrapClass =
    variant === 'dark'
      ? 'inline-flex items-center p-0.5 rounded-lg bg-white/10 border border-white/15 shrink-0'
      : 'inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 shrink-0';

  const activeClass =
    variant === 'dark'
      ? 'bg-teal-500 text-white shadow-xs'
      : 'bg-[#0B1B32] text-white shadow-xs';

  const idleClass =
    variant === 'dark'
      ? 'text-slate-300 hover:text-white'
      : 'text-slate-600 hover:text-slate-900';

  return (
    <div role="group" aria-label="Pilih mode tampilan" className={wrapClass}>
      <button
        type="button"
        aria-pressed={viewMode === 'mobile'}
        onClick={() => setViewMode('mobile')}
        title="Mode HP"
        className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
          viewMode === 'mobile' ? activeClass : idleClass
        }`}
      >
        <Smartphone className="w-3.5 h-3.5 shrink-0" />
        <span>HP</span>
      </button>
      <button
        type="button"
        aria-pressed={viewMode === 'desktop'}
        onClick={() => setViewMode('desktop')}
        title="Mode Komputer / Laptop"
        className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
          viewMode === 'desktop' ? activeClass : idleClass
        }`}
      >
        <Monitor className="w-3.5 h-3.5 shrink-0" />
        <span>Laptop</span>
      </button>
    </div>
  );
}

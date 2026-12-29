import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  Save,
  Search,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  BUCKET_ORDER,
  HANDLING_STATUS_OPTIONS,
  VISIT_RESULT_OPTIONS,
  canAccessPii,
  canEditOperational,
} from '../../lib/constants';
import { formatDateTimeJakarta, formatIDR, formatNumber } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';
import type { ContractEditablePayload, ContractOperational } from '../../types/collection';

type QuickTab = 'search' | 'recent_opened' | 'recent_updated' | 'follow_up';

interface FormState {
  customerName: string;
  customerCategory: string;
  product: string;
  billingAddress: string;
  phone: string;
  osPokok: string;
  amountPaid: string;
  angsTertunggak: string;
  angsuranKe: string;
  tenor: string;
  overdueDays: string;
  paidDate: string;
  paidType: string;
  aro: string;
  arh: string;
  fac1: string;
  fac2: string;
  bucketAwal: string;
  bucketAktual: string;
  bucketPrediksi: string;
  odPrediksi: string;
  classification: string;
  delqCode: string;
  lkpComments: string;
  handlingStatus: string;
  operationalUpdateDate: string;
  officerNote: string;
  visitResult: string;
  followUpAction: string;
  extraNote: string;
}

function toStr(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v);
}

function toOptNum(v: string): number | null {
  const cleaned = v.replace(/[^0-9.-]/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function buildInitialForm(
  c: ContractOperational,
  pii: { customerName?: string; billingAddress?: string; phone?: string; lkpComments?: string } | undefined
): FormState {
  const today = new Date().toISOString().slice(0, 10);
  return {
    customerName: pii?.customerName || '',
    customerCategory: c.customerCategory || '',
    product: c.product || '',
    billingAddress: pii?.billingAddress || '',
    phone: pii?.phone || '',
    osPokok: toStr(c.osPokok),
    amountPaid: toStr(c.amountPaid),
    angsTertunggak: toStr(c.angsTertunggak),
    angsuranKe: toStr(c.angsuranKe),
    tenor: toStr(c.tenor),
    overdueDays: toStr(c.overdueDays),
    paidDate: c.paidDate || '',
    paidType: c.paidType || '',
    aro: c.aro || '',
    arh: c.arh || '',
    fac1: c.fac1 || '',
    fac2: c.fac2 || '',
    bucketAwal: c.bucketAwal || '',
    bucketAktual: c.bucketAktual || '',
    bucketPrediksi: c.bucketPrediksi || '',
    odPrediksi: toStr(c.odPrediksi),
    classification: c.classification || '',
    delqCode: c.delqCode || '',
    lkpComments: pii?.lkpComments || '',
    handlingStatus: c.handlingStatus || 'Belum Dihubungi',
    operationalUpdateDate: c.operationalUpdateDate || today,
    officerNote: c.officerNote || '',
    visitResult: c.visitResult || '',
    followUpAction: c.followUpAction || '',
    extraNote: c.extraNote || '',
  };
}

export function UpdateAbrNView() {
  const {
    profile,
    contracts,
    contractsPiiCache,
    editingContractNo,
    setEditingContractNo,
    saveContractEdit,
    markContractOpened,
    recentOpenedNos,
    setActiveSection,
    offlineDrafts,
    viewMode,
  } = useApp();

  const isDesktop = viewMode === 'desktop';
  const [query, setQuery] = useState('');
  const [collectorFilter, setCollectorFilter] = useState('');
  const [bucketFilter, setBucketFilter] = useState('');
  const [tab, setTab] = useState<QuickTab>('search');

  const [form, setForm] = useState<FormState | null>(null);
  const [changeNote, setChangeNote] = useState('');
  const [openGroups, setOpenGroups] = useState({ A: false, B: true, C: true, D: true });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'offline' | 'error' | 'warning'; text: string } | null>(null);

  const allowPii = canAccessPii(profile?.role);
  const allowEdit = canEditOperational(profile?.role);

  const selectedContract = useMemo(
    () => (editingContractNo ? contracts.find((c) => c.contractNo === editingContractNo) || null : null),
    [contracts, editingContractNo]
  );

  useEffect(() => {
    if (!selectedContract) {
      setForm(null);
      return;
    }
    const pii = allowPii ? contractsPiiCache[selectedContract.contractKey] : undefined;
    setForm(buildInitialForm(selectedContract, pii));
    setChangeNote('');
  }, [selectedContract?.contractNo, selectedContract?.version, allowPii]);

  const collectors = useMemo(
    () => Array.from(new Set(contracts.map((c) => c.collector).filter(Boolean) as string[])).sort(),
    [contracts]
  );

  const draftSet = useMemo(() => new Set(offlineDrafts.map((d) => d.contractNo)), [offlineDrafts]);

  const filteredList = useMemo(() => {
    const q = query.trim().toUpperCase();
    let base = contracts;

    if (tab === 'recent_opened') {
      const orderMap = new Map(recentOpenedNos.map((no, idx) => [no, idx]));
      base = contracts
        .filter((c) => orderMap.has(c.contractNo))
        .sort((a, b) => (orderMap.get(a.contractNo) ?? 999) - (orderMap.get(b.contractNo) ?? 999));
    } else if (tab === 'recent_updated') {
      base = [...contracts]
        .filter((c) => Boolean(c.updatedAt))
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    } else if (tab === 'follow_up') {
      base = contracts.filter((c) => {
        const hs = (c.handlingStatus || '').toLowerCase();
        return (
          hs.includes('tindak lanjut') ||
          hs.includes('janji bayar') ||
          hs.includes('kunjungan ulang') ||
          hs.includes('eskalasi') ||
          Boolean(c.followUpAction?.trim()) ||
          (!c.isPaidOff && (c.overdueDays || 0) > 0 && hs === 'belum dihubungi')
        );
      });
    }

    return base
      .filter((c) => {
        if (collectorFilter && c.collector !== collectorFilter) return false;
        if (bucketFilter && (c.bucketAktual || '') !== bucketFilter) return false;
        if (!q) return true;
        const pii = allowPii ? contractsPiiCache[c.contractKey] : undefined;
        const haystack = [
          c.contractNo,
          pii?.customerName || '',
          c.customerInitials || '',
          c.aro || '',
          c.arh || '',
          c.fac1 || '',
          c.fac2 || '',
          c.collector || '',
        ]
          .join(' ')
          .toUpperCase();
        return haystack.includes(q);
      })
      .slice(0, 80);
  }, [contracts, contractsPiiCache, allowPii, tab, query, collectorFilter, bucketFilter, recentOpenedNos]);

  if (contracts.length === 0) {
    return <EmptyWorkbookState />;
  }

  const handleSelectContract = async (contractNo: string) => {
    setToast(null);
    setEditingContractNo(contractNo);
    await markContractOpened(contractNo);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedContract || !form || !allowEdit) return;

    setSaving(true);
    setToast(null);
    try {
      const updates: ContractEditablePayload = {
        customerCategory: form.customerCategory,
        product: form.product,
        osPokok: toOptNum(form.osPokok),
        amountPaid: toOptNum(form.amountPaid),
        angsTertunggak: toOptNum(form.angsTertunggak),
        angsuranKe: toOptNum(form.angsuranKe),
        tenor: toOptNum(form.tenor),
        overdueDays: toOptNum(form.overdueDays),
        paidDate: form.paidDate,
        paidType: form.paidType,
        aro: form.aro,
        arh: form.arh,
        fac1: form.fac1,
        fac2: form.fac2,
        bucketAwal: form.bucketAwal,
        bucketAktual: form.bucketAktual,
        bucketPrediksi: form.bucketPrediksi,
        odPrediksi: toOptNum(form.odPrediksi),
        classification: form.classification,
        delqCode: form.delqCode,
        handlingStatus: form.handlingStatus,
        operationalUpdateDate: form.operationalUpdateDate,
        officerNote: form.officerNote,
        visitResult: form.visitResult,
        followUpAction: form.followUpAction,
        extraNote: form.extraNote,
      };
      if (allowPii) {
        updates.customerName = form.customerName;
        updates.billingAddress = form.billingAddress;
        updates.phone = form.phone;
        updates.lkpComments = form.lkpComments;
      }

      const customerLabel = allowPii
        ? (form.customerName || selectedContract.customerInitials || selectedContract.contractNo)
        : (selectedContract.customerInitials || selectedContract.contractNo);

      const outcome = await saveContractEdit({
        contractNo: selectedContract.contractNo,
        baseVersion: selectedContract.version || 1,
        customerLabel,
        updates,
        changeNote: changeNote.trim(),
      });

      if (outcome.status === 'saved') {
        setToast({ kind: 'success', text: outcome.message });
        setChangeNote('');
      } else if (outcome.status === 'noop') {
        setToast({ kind: 'warning', text: outcome.message });
      } else if (outcome.status === 'queued_offline') {
        setToast({ kind: 'offline', text: outcome.message });
      } else if (outcome.status === 'conflict') {
        setToast({ kind: 'error', text: outcome.message });
      }
    } catch (err) {
      setToast({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pembaruan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleGroup = (g: 'A' | 'B' | 'C' | 'D') => {
    setOpenGroups((prev) => ({ ...prev, [g]: !prev[g] }));
  };

  const inputClass =
    'w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 disabled:bg-slate-100 disabled:text-slate-500';
  const labelClass = 'block text-xs font-medium text-slate-600 mb-1.5';

  // --- EDIT FORM VIEW (when a contract is selected) ---
  if (selectedContract && form) {
    const pii = allowPii ? contractsPiiCache[selectedContract.contractKey] : undefined;
    const customerDisplay = allowPii
      ? (pii?.customerName || selectedContract.customerInitials || '—')
      : (selectedContract.customerInitials || 'Disembunyikan');

    return (
      <div className={isDesktop ? 'pb-8 max-w-6xl mx-auto' : 'pb-28 max-w-3xl mx-auto'}>
        <div className="flex items-center justify-between gap-3 mb-4">
          <button
            type="button"
            onClick={() => {
              setEditingContractNo(null);
              setToast(null);
            }}
            className="min-h-[44px] inline-flex items-center gap-2 px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" />
            Daftar Kontrak
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('history')}
            className="min-h-[44px] inline-flex items-center gap-2 px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Clock className="w-4 h-4" />
            Riwayat
          </button>
        </div>

        {/* Contract Header Summary */}
        <div className="bg-[#0B1B32] text-white rounded-2xl p-5 mb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-teal-300 font-medium tracking-wide uppercase">
                MASTER ABR N · v{selectedContract.version || 1}
              </p>
              <h2 className="text-xl font-bold font-mono tracking-tight mt-0.5 truncate">
                {selectedContract.contractNo}
              </h2>
              <p className="text-sm text-slate-200 mt-0.5 truncate">{customerDisplay}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[11px] text-slate-400">Bucket Aktual</p>
              <p className="text-base font-bold text-white">{selectedContract.bucketAktual || '—'}</p>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <p className="text-slate-400">OS Pokok</p>
              <p className="font-mono tabular-nums font-semibold">{formatIDR(selectedContract.osPokok)}</p>
            </div>
            <div>
              <p className="text-slate-400">Amount Paid</p>
              <p className="font-mono tabular-nums font-semibold text-teal-300">{formatIDR(selectedContract.amountPaid)}</p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-slate-400">Terakhir Diperbarui</p>
              <p className="font-medium truncate">
                {selectedContract.updatedAt
                  ? `${formatDateTimeJakarta(selectedContract.updatedAt)} (${selectedContract.updatedByName || 'Staf'})`
                  : 'Data awal impor'}
              </p>
            </div>
          </div>
        </div>

        {!allowEdit && (
          <div className="mb-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <p>Peran <strong>Peninjau Terbatas</strong> hanya dapat melihat data. Hubungi Administrator untuk izin perubahan.</p>
          </div>
        )}

        {toast && (
          <div
            className={`mb-4 p-4 rounded-xl border text-sm flex items-start justify-between gap-3 ${
              toast.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : toast.kind === 'offline'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : toast.kind === 'warning'
                    ? 'bg-slate-50 border-slate-300 text-slate-800'
                    : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {toast.kind === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />}
              {toast.kind === 'offline' && <WifiOff className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />}
              <div>
                <p className="font-medium leading-snug">{toast.text}</p>
                {toast.kind === 'success' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingContractNo(null);
                      setToast(null);
                    }}
                    className="mt-2 text-xs font-semibold underline text-emerald-800"
                  >
                    Cari Kontrak Berikutnya
                  </button>
                )}
              </div>
            </div>
            <button type="button" onClick={() => setToast(null)} className="p-1 opacity-60 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className={isDesktop ? 'space-y-4' : 'space-y-3'}>
          <div className={isDesktop ? 'grid grid-cols-2 gap-4 items-start' : 'space-y-3'}>
          {/* GROUP A: IDENTITAS KONTRAK */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => !isDesktop && toggleGroup('A')}
              className={`w-full min-h-[50px] px-5 flex items-center justify-between text-left bg-slate-50/70 ${isDesktop ? 'cursor-default' : 'hover:bg-slate-50'}`}
            >
              <span className="text-sm font-semibold text-slate-900">A. Identitas Kontrak</span>
              {!isDesktop && (openGroups.A ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />)}
            </button>
            {(isDesktop || openGroups.A) && (
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>CONTRACT NO (Terkunci)</label>
                  <input type="text" value={selectedContract.contractNo} disabled className={`${inputClass} font-mono`} />
                </div>
                <div>
                  <label className={labelClass}>NAMA CUSTOMER</label>
                  <input
                    type="text"
                    disabled={!allowEdit || !allowPii}
                    value={allowPii ? form.customerName : (selectedContract.customerInitials || 'Dibatasi')}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>CUSTOMER CATEGORY</label>
                  <input
                    type="text"
                    disabled={!allowEdit}
                    value={form.customerCategory}
                    onChange={(e) => setForm({ ...form, customerCategory: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>PRODUCT</label>
                  <input
                    type="text"
                    disabled={!allowEdit}
                    value={form.product}
                    onChange={(e) => setForm({ ...form, product: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>ALAMAT</label>
                  <textarea
                    rows={2}
                    disabled={!allowEdit || !allowPii}
                    value={allowPii ? form.billingAddress : 'Dibatasi sesuai peran'}
                    onChange={(e) => setForm({ ...form, billingAddress: e.target.value })}
                    className="w-full p-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className={labelClass}>NOMOR TELEPON</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    disabled={!allowEdit || !allowPii}
                    value={allowPii ? form.phone : 'Dibatasi'}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
            )}
          </div>

          {/* GROUP B: INFORMASI KEUANGAN */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => !isDesktop && toggleGroup('B')}
              className={`w-full min-h-[52px] px-5 flex items-center justify-between text-left bg-slate-50/70 ${isDesktop ? 'cursor-default' : 'hover:bg-slate-50'}`}
            >
              <span className="text-sm font-semibold text-slate-900">B. Informasi Keuangan</span>
              {!isDesktop && (openGroups.B ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />)}
            </button>
            {(isDesktop || openGroups.B) && (
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>OS POKOK (Rp)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    disabled={!allowEdit}
                    value={form.osPokok}
                    onChange={(e) => setForm({ ...form, osPokok: e.target.value })}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>AMOUNT PAID (Rp)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    disabled={!allowEdit}
                    value={form.amountPaid}
                    onChange={(e) => setForm({ ...form, amountPaid: e.target.value })}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>ANGS. TERTUNGGAK (Rp)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    disabled={!allowEdit}
                    value={form.angsTertunggak}
                    onChange={(e) => setForm({ ...form, angsTertunggak: e.target.value })}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>ANGSURAN KE</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      disabled={!allowEdit}
                      value={form.angsuranKe}
                      onChange={(e) => setForm({ ...form, angsuranKe: e.target.value })}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>TENOR</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      disabled={!allowEdit}
                      value={form.tenor}
                      onChange={(e) => setForm({ ...form, tenor: e.target.value })}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>O/D (Hari Overdue)</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    disabled={!allowEdit}
                    value={form.overdueDays}
                    onChange={(e) => setForm({ ...form, overdueDays: e.target.value })}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>PAID DATE</label>
                  <input
                    type="date"
                    disabled={!allowEdit}
                    value={form.paidDate}
                    onChange={(e) => setForm({ ...form, paidDate: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>PAID TYPE</label>
                  <input
                    type="text"
                    disabled={!allowEdit}
                    value={form.paidType}
                    onChange={(e) => setForm({ ...form, paidType: e.target.value })}
                    placeholder="Contoh: Cash, Transfer, Titip Kolektor"
                    className={inputClass}
                  />
                </div>
              </div>
            )}
          </div>

          {/* GROUP C: INFORMASI PENAGIHAN */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => !isDesktop && toggleGroup('C')}
              className={`w-full min-h-[52px] px-5 flex items-center justify-between text-left bg-slate-50/70 ${isDesktop ? 'cursor-default' : 'hover:bg-slate-50'}`}
            >
              <span className="text-sm font-semibold text-slate-900">C. Informasi Penagihan</span>
              {!isDesktop && (openGroups.C ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />)}
            </button>
            {(isDesktop || openGroups.C) && (
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>ARO</label>
                  <input type="text" disabled={!allowEdit} value={form.aro} onChange={(e) => setForm({ ...form, aro: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>ARH</label>
                  <input type="text" disabled={!allowEdit} value={form.arh} onChange={(e) => setForm({ ...form, arh: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>FAC1</label>
                  <input type="text" disabled={!allowEdit} value={form.fac1} onChange={(e) => setForm({ ...form, fac1: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>FAC2</label>
                  <input type="text" disabled={!allowEdit} value={form.fac2} onChange={(e) => setForm({ ...form, fac2: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>BUCKET AWAL</label>
                  <select disabled={!allowEdit} value={form.bucketAwal} onChange={(e) => setForm({ ...form, bucketAwal: e.target.value })} className={inputClass}>
                    <option value="">— Pilih —</option>
                    {BUCKET_ORDER.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>BUCKET ACTUAL</label>
                  <select disabled={!allowEdit} value={form.bucketAktual} onChange={(e) => setForm({ ...form, bucketAktual: e.target.value })} className={inputClass}>
                    <option value="">— Pilih —</option>
                    {BUCKET_ORDER.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>BUCKET PREDIKSI</label>
                  <select disabled={!allowEdit} value={form.bucketPrediksi} onChange={(e) => setForm({ ...form, bucketPrediksi: e.target.value })} className={inputClass}>
                    <option value="">— Pilih —</option>
                    {BUCKET_ORDER.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>OD PREDIKSI</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    disabled={!allowEdit}
                    value={form.odPrediksi}
                    onChange={(e) => setForm({ ...form, odPrediksi: e.target.value })}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>CLASSIFICATION</label>
                  <input type="text" disabled={!allowEdit} value={form.classification} onChange={(e) => setForm({ ...form, classification: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>DELQ CODE</label>
                  <input type="text" disabled={!allowEdit} value={form.delqCode} onChange={(e) => setForm({ ...form, delqCode: e.target.value })} className={`${inputClass} font-mono`} />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>LKP COMMENTS</label>
                  <textarea
                    rows={2}
                    disabled={!allowEdit || !allowPii}
                    value={allowPii ? form.lkpComments : 'Dibatasi sesuai peran'}
                    onChange={(e) => setForm({ ...form, lkpComments: e.target.value })}
                    className="w-full p-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 disabled:bg-slate-100"
                  />
                </div>
              </div>
            )}
          </div>

          {/* GROUP D: UPDATE OPERASIONAL */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => !isDesktop && toggleGroup('D')}
              className={`w-full min-h-[52px] px-5 flex items-center justify-between text-left bg-teal-50/60 ${isDesktop ? 'cursor-default' : 'hover:bg-teal-50'}`}
            >
              <span className="text-sm font-semibold text-teal-950">D. Update Operasional Harian</span>
              {!isDesktop && (openGroups.D ? <ChevronUp className="w-4 h-4 text-teal-700" /> : <ChevronDown className="w-4 h-4 text-teal-700" />)}
            </button>
            {(isDesktop || openGroups.D) && (
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Status Penanganan</label>
                  <select
                    disabled={!allowEdit}
                    value={form.handlingStatus}
                    onChange={(e) => setForm({ ...form, handlingStatus: e.target.value })}
                    className={inputClass}
                  >
                    {HANDLING_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Tanggal Update</label>
                  <input
                    type="date"
                    disabled={!allowEdit}
                    value={form.operationalUpdateDate}
                    onChange={(e) => setForm({ ...form, operationalUpdateDate: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Hasil Kunjungan</label>
                  <select
                    disabled={!allowEdit}
                    value={form.visitResult}
                    onChange={(e) => setForm({ ...form, visitResult: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">— Belum ada hasil kunjungan —</option>
                    {VISIT_RESULT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Keterangan Petugas</label>
                  <textarea
                    rows={2}
                    disabled={!allowEdit}
                    value={form.officerNote}
                    onChange={(e) => setForm({ ...form, officerNote: e.target.value })}
                    placeholder="Ringkasan hasil penagihan atau konfirmasi konsumen..."
                    className="w-full p-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Tindak Lanjut</label>
                  <input
                    type="text"
                    disabled={!allowEdit}
                    value={form.followUpAction}
                    onChange={(e) => setForm({ ...form, followUpAction: e.target.value })}
                    placeholder="Contoh: Follow up WA tgl 30 Des / Jadwal kunjungan ulang"
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Catatan Tambahan</label>
                  <textarea
                    rows={2}
                    disabled={!allowEdit}
                    value={form.extraNote}
                    onChange={(e) => setForm({ ...form, extraNote: e.target.value })}
                    className="w-full p-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                  <label className={labelClass}>Keterangan Perubahan (untuk Histori Audit)</label>
                  <input
                    type="text"
                    disabled={!allowEdit}
                    value={changeNote}
                    onChange={(e) => setChangeNote(e.target.value)}
                    placeholder="Opsional: alasan perubahan nilai"
                    className={inputClass}
                  />
                </div>
              </div>
            )}
          </div>
          </div>

          {/* Sticky Thumb-Zone Save Bar in HP mode + Inline on Laptop mode */}
          {allowEdit && (
            <div
              className={
                isDesktop
                  ? 'pt-2 flex justify-end'
                  : 'fixed bottom-[68px] left-1/2 -translate-x-1/2 w-full max-w-[460px] z-20 p-3 bg-white/95 border-t border-x border-slate-200 backdrop-blur'
              }
            >
              <button
                type="submit"
                disabled={saving}
                className={`${
                  isDesktop ? 'min-h-[48px] px-8' : 'w-full min-h-[50px]'
                } rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors`}
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan ke Server...' : 'SIMPAN PERUBAHAN'}
              </button>
            </div>
          )}
        </form>
      </div>
    );
  }

  // --- FAST MOBILE SEARCH & QUEUE VIEW ---
  return (
    <div className={isDesktop ? 'space-y-4 pb-6' : 'space-y-4 pb-20'}>
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className={isDesktop ? 'flex items-center gap-3' : 'space-y-3'}>
        <div className={isDesktop ? 'relative flex-1' : 'relative'}>
          <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari CONTRACT NO, Nama, ARO, ARH, FAC1, FAC2, Kolektor..."
            className="w-full min-h-[48px] pl-11 pr-10 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
          />
          {query && (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className={isDesktop ? 'flex items-center gap-2.5 shrink-0' : 'grid grid-cols-2 gap-2.5'}>
          <select
            aria-label="Filter Kolektor"
            value={collectorFilter}
            onChange={(e) => setCollectorFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
          >
            <option value="">Semua Kolektor</option>
            {collectors.map((col) => (
              <option key={col} value={col}>{col}</option>
            ))}
          </select>

          <select
            aria-label="Filter Bucket"
            value={bucketFilter}
            onChange={(e) => setBucketFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
          >
            <option value="">Semua Bucket</option>
            {BUCKET_ORDER.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {(
            [
              { id: 'search', label: 'Semua' },
              { id: 'follow_up', label: 'Perlu Tindak Lanjut' },
              { id: 'recent_updated', label: 'Terbaru Diubah' },
              { id: 'recent_opened', label: 'Terakhir Dibuka' },
            ] as Array<{ id: QuickTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                tab === t.id
                  ? 'bg-[#0B1B32] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500 px-1">
        <span>Menampilkan {formatNumber(filteredList.length)} kontrak (dari {formatNumber(contracts.length)} master ABR N)</span>
        {offlineDrafts.length > 0 && (
          <span className="font-medium text-amber-700">{offlineDrafts.length} draft offline</span>
        )}
      </div>

      {filteredList.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <Sparkles className="w-6 h-6 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-800">Tidak ada kontrak yang cocok</p>
          <p className="text-xs text-slate-500">Coba ubah kata kunci pencarian atau pilih tab Semua.</p>
        </div>
      ) : isDesktop ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">CONTRACT NO</th>
                  <th className="py-3 px-4 font-semibold">Nama Customer</th>
                  <th className="py-3 px-4 font-semibold">Bucket</th>
                  <th className="py-3 px-4 font-semibold text-right">O/D</th>
                  <th className="py-3 px-4 font-semibold text-right">OS Pokok</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount Paid</th>
                  <th className="py-3 px-4 font-semibold">ARO / Kolektor</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredList.map((c) => {
                  const pii = allowPii ? contractsPiiCache[c.contractKey] : undefined;
                  const name = allowPii
                    ? (pii?.customerName || c.customerInitials || '—')
                    : (c.customerInitials || 'Disembunyikan');
                  const hasDraft = draftSet.has(c.contractNo);
                  return (
                    <tr key={c.contractNo} className="hover:bg-teal-50/40 transition-colors">
                      <td className="py-2.5 px-4 font-mono font-bold text-[#0B1B32] whitespace-nowrap">{c.contractNo}</td>
                      <td className="py-2.5 px-4 text-slate-800 font-medium max-w-[200px] truncate">{name}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">{c.bucketAktual || '—'}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">{formatNumber(c.overdueDays)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">{formatIDR(c.osPokok)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-teal-700 whitespace-nowrap">{formatIDR(c.amountPaid)}</td>
                      <td className="py-2.5 px-4 text-slate-600 max-w-[160px] truncate">{c.collector || c.aro || c.fac1 || '—'}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className={hasDraft ? 'font-semibold text-amber-700' : 'text-slate-600'}>
                          {hasDraft ? 'Draft Offline' : (c.handlingStatus || 'Belum Dihubungi')}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleSelectContract(c.contractNo)}
                          className="min-h-[34px] px-3 rounded-lg bg-[#0B1B32] text-white font-medium hover:bg-teal-700 transition-colors"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredList.map((c) => {
            const pii = allowPii ? contractsPiiCache[c.contractKey] : undefined;
            const name = allowPii
              ? (pii?.customerName || c.customerInitials || '—')
              : (c.customerInitials || 'Disembunyikan');
            const hasDraft = draftSet.has(c.contractNo);

            return (
              <button
                key={c.contractNo}
                type="button"
                onClick={() => void handleSelectContract(c.contractNo)}
                className="w-full text-left bg-white border border-slate-200 hover:border-teal-500 rounded-2xl p-4 transition-colors space-y-2.5 active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-sm text-[#0B1B32] truncate">{c.contractNo}</p>
                    <p className="text-sm font-medium text-slate-800 truncate">{name}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-slate-900">{c.bucketAktual || '—'}</p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">OD {formatNumber(c.overdueDays)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100">
                  <div>
                    <p className="text-slate-400">OS Pokok</p>
                    <p className="font-mono tabular-nums font-semibold text-slate-900">{formatIDR(c.osPokok)}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Amount Paid</p>
                    <p className="font-mono tabular-nums font-semibold text-teal-700">{formatIDR(c.amountPaid)}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                  <span className="truncate">
                    {c.collector || c.aro || c.fac1 || 'Belum ditugaskan'}
                  </span>
                  <span className={`font-medium shrink-0 ${hasDraft ? 'text-amber-700' : 'text-teal-700'}`}>
                    {hasDraft ? 'Draft Offline' : (c.handlingStatus || 'Ketuk untuk Edit')}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Lock, PenSquare, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiWriteAuditLog } from '../lib/apiClient';
import { canAccessPii, canEditOperational } from '../lib/constants';
import { formatDateID, formatIDR, formatNumber } from '../lib/format';
import type { ContractPrivatePii } from '../types/collection';

export function ContractDetailModal() {
  const {
    selectedContractNo,
    setSelectedContractNo,
    contracts,
    contractsPiiCache,
    visits,
    activeImportId,
    profile,
    openContractForEdit,
  } = useApp();

  const [pii, setPii] = useState<ContractPrivatePii | null>(null);
  const [loadingPii, setLoadingPii] = useState(false);

  const contract = contracts.find((c) => c.contractNo === selectedContractNo) || null;
  const piiAllowed = canAccessPii(profile?.role);
  const allowEdit = canEditOperational(profile?.role);
  const relatedVisits = visits.filter((v) => v.contractNo === selectedContractNo);

  useEffect(() => {
    if (!contract) {
      setPii(null);
      return;
    }
    if (!piiAllowed) {
      setPii(null);
      return;
    }

    if (profile) {
      apiWriteAuditLog({
        action: 'VIEW_CONTRACT_DETAIL',
        resourceType: 'contract',
        resourceId: contract.contractNo,
        summary: `Membuka detail kontrak ${contract.contractNo} beserta data pribadi konsumen.`,
      }).catch(() => undefined);
    }

    const cached = contractsPiiCache[contract.contractKey];
    setPii(cached || null);
    setLoadingPii(false);
  }, [contract?.contractNo, piiAllowed, contractsPiiCache, activeImportId, profile]);

  if (!contract) return null;

  const Field = ({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) => (
    <div className="py-2.5 border-b border-slate-100">
      <dt className="text-xs text-slate-500 mb-0.5">{label}</dt>
      <dd className={`text-sm font-medium text-slate-900 break-words ${mono ? 'font-mono tabular-nums' : ''}`}>
        {value || 'Tidak tersedia di sumber'}
      </dd>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-title"
    >
      <div className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-slate-200 flex flex-col">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3 z-10">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">
              Detail Kontrak · Sumber: {contract.sourceSheet}
            </p>
            <h2 id="detail-title" className="text-lg font-bold font-mono text-slate-900 truncate">
              {contract.contractNo}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {allowEdit && (
              <button
                type="button"
                onClick={() => openContractForEdit(contract.contractNo)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 whitespace-nowrap"
              >
                <PenSquare className="w-3.5 h-3.5" />
                Edit ABR N
              </button>
            )}
            <button
              type="button"
              aria-label="Tutup detail kontrak"
              onClick={() => setSelectedContractNo(null)}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-8 flex-1">
          {!piiAllowed && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
              <Lock className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Nama lengkap, alamat penagihan, nomor telepon, dan catatan LKP disembunyikan karena peran akun Anda tidak memiliki izin akses data pribadi (PII).
              </p>
            </div>
          )}

          <section>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">Identitas &amp; Penugasan</h3>
            <dl className="grid sm:grid-cols-2 gap-x-6">
              <Field
                label="Nama Konsumen"
                value={
                  piiAllowed
                    ? (loadingPii ? 'Memuat...' : (pii?.customerName || contract.customerInitials || '—'))
                    : (contract.customerInitials || 'Disembunyikan')
                }
              />
              <Field label="Nomor Kontrak" value={contract.contractNo} mono />
              <Field label="Produk" value={contract.product || '—'} />
              <Field label="Kategori Konsumen" value={contract.customerCategory || '—'} />
              <Field label="Nomor Telepon" value={piiAllowed ? (pii?.phone || '—') : 'Dibatasi'} mono />
              <Field label="Alamat Penagihan" value={piiAllowed ? (pii?.billingAddress || '—') : 'Dibatasi'} />
              <Field label="Nama Kolektor" value={contract.collector || '—'} />
              <Field label="FA COR" value={contract.faCor || '—'} />
              <Field label="FAC 1" value={contract.fac1 || '—'} />
              <Field label="FAC 2" value={contract.fac2 || '—'} />
              <Field label="SC" value={contract.sc || '—'} />
              <Field label="Kecamatan / Kelurahan" value={[contract.kecamatan, contract.kelurahan].filter(Boolean).join(' / ') || '—'} />
            </dl>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">Posisi Keuangan &amp; Bucket</h3>
            <dl className="grid sm:grid-cols-2 gap-x-6">
              <Field label="OS POKOK" value={formatIDR(contract.osPokok)} mono />
              <Field label="ANGS. TERTUNGGAK" value={formatIDR(contract.angsTertunggak)} mono />
              <Field label="AMOUNT PAID" value={formatIDR(contract.amountPaid)} mono />
              <Field label="Overdue (Hari)" value={formatNumber(contract.overdueDays)} mono />
              <Field
                label="Angsuran Ke / Tenor"
                value={`${formatNumber(contract.angsuranKe)} / ${formatNumber(contract.tenor)}`}
                mono
              />
              <Field label="Jatuh Tempo" value={formatDateID(contract.dueDate)} />
              <Field label="Tanggal Pembayaran" value={formatDateID(contract.paidDate)} />
              <Field label="Paid Type" value={contract.paidType || '—'} />
              <Field label="Bucket Awal" value={contract.bucketAwal || '—'} />
              <Field label="Bucket Aktual" value={contract.bucketAktual || '—'} />
              <Field label="Bucket Prediksi" value={contract.bucketPrediksi || '—'} />
              <Field label="Classification" value={contract.classification || '—'} />
              <Field label="DELQ CODE" value={contract.delqCode || '—'} mono />
              <Field label="Status Kontrak" value={contract.statusKontrak || '—'} />
              <Field label="Status Pembayaran" value={contract.statusPembayaran || '—'} />
              <Field label="LKP COMMENTS" value={piiAllowed ? (pii?.lkpComments || '—') : 'Dibatasi'} />
            </dl>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Histori Kunjungan Lapangan ({relatedVisits.length})
            </h3>
            {relatedVisits.length === 0 ? (
              <p className="text-xs text-slate-500">
                Tidak ditemukan catatan kunjungan untuk kontrak ini pada sheet TARIKAN MAS.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                {relatedVisits.map((v) => (
                  <div key={v.visitId} className="p-4 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2 text-slate-900 font-medium">
                      <span>{formatDateID(v.visitDate)} · {v.collector || '—'}</span>
                      <span className="text-slate-500">{v.statusKonsumen || '—'}</span>
                    </div>
                    <p className="text-slate-600">
                      Bertemu: {v.bertemuDengan || '—'} · Status Alamat: {v.statusAlamat || '—'} · Kasus: {v.kasusUtama || '—'}
                    </p>
                    <p className="text-slate-500">
                      Prediksi Penyelesaian: {v.prediksiPenyelesaian || '—'} · Layak WO: {v.layakWo || '—'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

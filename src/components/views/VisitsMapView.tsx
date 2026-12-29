import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { buildVisitSummary } from '../../lib/analytics';
import { canAccessPii } from '../../lib/constants';
import { formatDateID, formatNumber } from '../../lib/format';
import { EmptyWorkbookState } from '../EmptyWorkbookState';

export function VisitsMapView() {
  const { visits, visitsPiiCache, profile } = useApp();
  const [dateFilter, setDateFilter] = useState('');
  const [collectorFilter, setCollectorFilter] = useState('');
  const [kecamatanFilter, setKecamatanFilter] = useState('');
  const [statusKonsFilter, setStatusKonsFilter] = useState('');
  const [statusAlamatFilter, setStatusAlamatFilter] = useState('');
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const piiAllowed = canAccessPii(profile?.role);
  const mergedPii = visitsPiiCache;

  const uniq = (vals: Array<string | undefined>) =>
    Array.from(new Set(vals.filter((v): v is string => Boolean(v)))).sort();

  const filteredVisits = useMemo(
    () =>
      visits.filter((v) => {
        if (dateFilter && v.visitDate !== dateFilter) return false;
        if (collectorFilter && v.collector !== collectorFilter) return false;
        if (kecamatanFilter && v.kecamatan !== kecamatanFilter) return false;
        if (statusKonsFilter && v.statusKonsumen !== statusKonsFilter) return false;
        if (statusAlamatFilter && v.statusAlamat !== statusAlamatFilter) return false;
        return true;
      }),
    [visits, dateFilter, collectorFilter, kecamatanFilter, statusKonsFilter, statusAlamatFilter]
  );

  const summary = useMemo(() => buildVisitSummary(filteredVisits, mergedPii), [filteredVisits, mergedPii]);

  useEffect(() => {
    if (!piiAllowed || !mapContainerRef.current) return;
    if (!mapRef.current) {
      mapRef.current = L.map(mapContainerRef.current).setView([-7.1568, 112.6555], 11);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
      }).addTo(mapRef.current);
      markersLayerRef.current = L.layerGroup().addTo(mapRef.current);
    }

    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const bounds: Array<[number, number]> = [];
    for (const v of filteredVisits) {
      const p = mergedPii[v.visitId];
      if (!p || typeof p.latitude !== 'number' || typeof p.longitude !== 'number') continue;
      const coords: [number, number] = [p.latitude, p.longitude];
      bounds.push(coords);
      const marker = L.circleMarker(coords, {
        radius: 7,
        fillColor: '#0D9488',
        color: '#0B1B32',
        weight: 1.5,
        fillOpacity: 0.85,
      });
      marker.on('click', () => setSelectedVisitId(v.visitId));
      layer.addLayer(marker);
    }

    if (bounds.length > 0 && mapRef.current) {
      mapRef.current.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
    }

    return () => {
      // keep instance alive across filter changes; destroyed on unmount below
    };
  }, [piiAllowed, filteredVisits, mergedPii]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  const selectedVisit = filteredVisits.find((v) => v.visitId === selectedVisitId) || null;
  const selectedPii = selectedVisit ? mergedPii[selectedVisit.visitId] : undefined;

  if (visits.length === 0) {
    return (
      <EmptyWorkbookState
        title="Belum Ada Data Kunjungan (TARIKAN MAS)"
        description="Unggah workbook Excel yang memiliki worksheet TARIKAN MAS untuk menampilkan peta lokasi kunjungan, rekap bertemu konsumen, status alamat, dan kasus utama."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Total Kunjungan</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">{formatNumber(summary.totalVisits)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Berhasil Bertemu</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700">{formatNumber(summary.metCustomer)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Tidak Berhasil Bertemu</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-700">{formatNumber(summary.notMet)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Kolektor Aktif</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#0B1B32]">{formatNumber(summary.byCollector.length)}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <select aria-label="Filter tanggal kunjungan" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white">
          <option value="">Semua Tanggal</option>
          {uniq(visits.map((v) => v.visitDate)).map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        <select aria-label="Filter kolektor kunjungan" value={collectorFilter} onChange={(e) => setCollectorFilter(e.target.value)} className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white">
          <option value="">Semua Kolektor</option>
          {uniq(visits.map((v) => v.collector)).map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        <select aria-label="Filter kecamatan kunjungan" value={kecamatanFilter} onChange={(e) => setKecamatanFilter(e.target.value)} className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white">
          <option value="">Semua Kecamatan</option>
          {uniq(visits.map((v) => v.kecamatan)).map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        <select aria-label="Filter status konsumen" value={statusKonsFilter} onChange={(e) => setStatusKonsFilter(e.target.value)} className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white">
          <option value="">Semua Status Konsumen</option>
          {uniq(visits.map((v) => v.statusKonsumen)).map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        <select aria-label="Filter status alamat" value={statusAlamatFilter} onChange={(e) => setStatusAlamatFilter(e.target.value)} className="h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white">
          <option value="">Semua Status Alamat</option>
          {uniq(visits.map((v) => v.statusAlamat)).map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
      </div>

      {/* Interactive Map gated by PII role */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {!piiAllowed ? (
            <div className="h-80 flex flex-col items-center justify-center p-8 text-center">
              <Lock className="w-8 h-8 text-amber-600 mb-3" />
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Akses Peta &amp; Koordinat Dibatasi</h2>
              <p className="text-xs text-slate-500 max-w-md leading-relaxed">
                Sesuai kebijakan privasi konsumen, koordinat GPS dan alamat rumah hanya dapat ditampilkan untuk Kepala Cabang, Kepala Unit, dan Administrator Sistem.
              </p>
            </div>
          ) : (
            <div ref={mapContainerRef} className="h-96 w-full" data-testid="visits-map" />
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 overflow-y-auto max-h-96">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Ringkasan Kunjungan Terpilih</h2>
          {!selectedVisit ? (
            <p className="text-xs text-slate-500">Pilih titik pada peta atau klik baris tabel di bawah untuk melihat rincian kunjungan.</p>
          ) : (
            <dl className="space-y-2 text-xs">
              <div><dt className="text-slate-500">CONTRACT NO</dt><dd className="font-mono font-semibold">{selectedVisit.contractNo || '—'}</dd></div>
              <div><dt className="text-slate-500">Tanggal</dt><dd>{formatDateID(selectedVisit.visitDate)}</dd></div>
              <div><dt className="text-slate-500">Kolektor</dt><dd>{selectedVisit.collector || '—'}</dd></div>
              {piiAllowed && (
                <>
                  <div><dt className="text-slate-500">Nama Konsumen</dt><dd>{selectedPii?.customerName || '—'}</dd></div>
                  <div><dt className="text-slate-500">Alamat Kunjungan</dt><dd>{selectedPii?.alamatKunjungan || '—'}</dd></div>
                  <div><dt className="text-slate-500">Koordinat</dt><dd className="font-mono">{selectedPii?.latitude !== undefined ? `${selectedPii.latitude}, ${selectedPii.longitude}` : '—'}</dd></div>
                  <div><dt className="text-slate-500">Keterangan</dt><dd>{selectedPii?.keteranganKunjungan || '—'}</dd></div>
                  <div><dt className="text-slate-500">Detail Kasus &amp; Penanganan</dt><dd>{selectedPii?.detailKasus || '—'} · {selectedPii?.penanganan || '—'}</dd></div>
                </>
              )}
              <div><dt className="text-slate-500">Status Konsumen / Alamat</dt><dd>{selectedVisit.statusKonsumen || '—'} · {selectedVisit.statusAlamat || '—'}</dd></div>
              <div><dt className="text-slate-500">Kasus Utama / Layak WO</dt><dd>{selectedVisit.kasusUtama || '—'} · {selectedVisit.layakWo || '—'}</dd></div>
            </dl>
          )}
        </div>
      </div>

      {/* Visits Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Daftar Kunjungan TARIKAN MAS ({filteredVisits.length})</h2>
        </div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Tanggal</th>
                <th className="py-2.5 px-4 font-semibold">CONTRACT NO</th>
                <th className="py-2.5 px-4 font-semibold">Kolektor</th>
                <th className="py-2.5 px-4 font-semibold">Kecamatan</th>
                <th className="py-2.5 px-4 font-semibold">Bertemu</th>
                <th className="py-2.5 px-4 font-semibold">Status Alamat</th>
                <th className="py-2.5 px-4 font-semibold">Kasus Utama</th>
                <th className="py-2.5 px-4 font-semibold">Layak WO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVisits.slice(0, 100).map((v) => (
                <tr
                  key={v.visitId}
                  onClick={() => setSelectedVisitId(v.visitId)}
                  className={`cursor-pointer hover:bg-teal-50/40 ${selectedVisitId === v.visitId ? 'bg-teal-50' : ''}`}
                >
                  <td className="py-2.5 px-4 whitespace-nowrap">{formatDateID(v.visitDate)}</td>
                  <td className="py-2.5 px-4 font-mono whitespace-nowrap">{v.contractNo || '—'}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap">{v.collector || '—'}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap">{v.kecamatan || '—'}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap">{v.bertemuDengan || '—'}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap">{v.statusAlamat || '—'}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap">{v.kasusUtama || '—'}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap">{v.layakWo || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

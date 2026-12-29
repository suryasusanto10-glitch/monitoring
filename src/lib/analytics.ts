import { BUCKET_ORDER } from './constants';
import type {
  ContractOperational,
  GlobalFilters,
  VisitOperational,
  VisitPrivateLocation,
} from '../types/collection';

export interface DashboardMetrics {
  totalContracts: number;
  totalOsPokok: number;
  totalOsPokokAwal: number;
  totalAmountPaid: number;
  totalAngsTertunggak: number;
  overdueContracts: number;
  paidContracts: number;
  paidOffContracts: number;
  completionPct: number;
  flowRatePct: number;
  closingProjectionOs: number;
  branchAchievementPct: number | null;
  hasOsAwalData: boolean;
}

export interface BucketRowSummary {
  bucket: string;
  count: number;
  osPokok: number;
  amountPaid: number;
  angsTertunggak: number;
  paidCount: number;
  paidOffCount: number;
  flowCount: number;
  stayCount: number;
  worsenedCount: number;
  potentialFlowCount: number;
  progressPct: number;
}

export interface BucketTransitionRow {
  contractNo: string;
  prevBucket: string;
  currBucket: string;
  movement: 'improved' | 'stay' | 'worsened' | 'paid_off' | 'new_entry';
  osPokok: number;
  collector: string;
}

export interface CollectorPerformance {
  collector: string;
  totalContracts: number;
  osPokok: number;
  overdueContracts: number;
  amountPaid: number;
  paidOffContracts: number;
  completionPct: number;
  flowCount: number;
  potentialFlowCount: number;
  collectionRatePct: number;
  rank: number;
}

export function applyContractFilters(
  contracts: ContractOperational[],
  filters: GlobalFilters
): ContractOperational[] {
  return contracts.filter((c) => {
    if (filters.collector && c.collector !== filters.collector) return false;
    if (filters.fac1 && c.fac1 !== filters.fac1) return false;
    if (filters.fac2 && c.fac2 !== filters.fac2) return false;
    if (filters.faCor && c.faCor !== filters.faCor) return false;
    if (filters.sc && c.sc !== filters.sc) return false;
    if (filters.product && c.product !== filters.product) return false;
    if (filters.bucket && (c.bucketAktual || c.bucketAwal || 'LAINNYA') !== filters.bucket) return false;
    if (filters.contractStatus && c.statusKontrak !== filters.contractStatus) return false;
    if (filters.paymentStatus && c.statusPembayaran !== filters.paymentStatus) return false;
    if (filters.date && c.paidDate && !c.paidDate.startsWith(filters.date)) return false;
    return true;
  });
}

export function getFilterOptions(contracts: ContractOperational[]) {
  const uniq = (vals: Array<string | undefined>) =>
    Array.from(new Set(vals.filter((v): v is string => Boolean(v && v.trim())))).sort((a, b) =>
      a.localeCompare(b, 'id')
    );
  return {
    collectors: uniq(contracts.map((c) => c.collector)),
    fac1List: uniq(contracts.map((c) => c.fac1)),
    fac2List: uniq(contracts.map((c) => c.fac2)),
    faCorList: uniq(contracts.map((c) => c.faCor)),
    scList: uniq(contracts.map((c) => c.sc)),
    products: uniq(contracts.map((c) => c.product)),
    buckets: uniq(contracts.map((c) => c.bucketAktual || c.bucketAwal)),
    contractStatuses: uniq(contracts.map((c) => c.statusKontrak)),
    paymentStatuses: uniq(contracts.map((c) => c.statusPembayaran)),
    customerCategories: uniq(contracts.map((c) => c.customerCategory)),
    kecamatanList: uniq(contracts.map((c) => c.kecamatan)),
    kelurahanList: uniq(contracts.map((c) => c.kelurahan)),
    dates: uniq(contracts.map((c) => c.paidDate)),
  };
}

function getBucketSeverityIndex(bucket: string | undefined): number {
  if (!bucket) return -1;
  const idx = BUCKET_ORDER.indexOf(bucket as (typeof BUCKET_ORDER)[number]);
  return idx;
}

export function computeDashboardMetrics(contracts: ContractOperational[]): DashboardMetrics {
  const totalContracts = contracts.length;
  let totalOsPokok = 0;
  let totalOsPokokAwal = 0;
  let hasOsAwalData = false;
  let totalAmountPaid = 0;
  let totalAngsTertunggak = 0;
  let overdueContracts = 0;
  let paidContracts = 0;
  let paidOffContracts = 0;
  let flowCount = 0;

  for (const c of contracts) {
    if (typeof c.osPokok === 'number') totalOsPokok += c.osPokok;
    if (typeof c.osPokokAwal === 'number') {
      totalOsPokokAwal += c.osPokokAwal;
      hasOsAwalData = true;
    }
    if (typeof c.amountPaid === 'number') {
      totalAmountPaid += c.amountPaid;
      if (c.amountPaid > 0) paidContracts += 1;
    }
    if (typeof c.angsTertunggak === 'number') totalAngsTertunggak += c.angsTertunggak;
    if ((typeof c.overdueDays === 'number' && c.overdueDays > 0) || (typeof c.angsTertunggak === 'number' && c.angsTertunggak > 0)) {
      overdueContracts += 1;
    }
    if (c.isPaidOff) paidOffContracts += 1;

    const prevIdx = getBucketSeverityIndex(c.bucketAwal);
    const currIdx = getBucketSeverityIndex(c.bucketAktual);
    if (prevIdx >= 0 && currIdx > prevIdx) {
      flowCount += 1;
    }
  }

  const completionPct = totalContracts > 0 ? (paidOffContracts / totalContracts) * 100 : 0;
  const flowRatePct = totalContracts > 0 ? (flowCount / totalContracts) * 100 : 0;
  const closingProjectionOs = Math.max(0, totalOsPokok - totalAmountPaid * 0.25);
  const branchAchievementPct =
    totalAngsTertunggak > 0 ? Math.min(200, (totalAmountPaid / totalAngsTertunggak) * 100) : null;

  return {
    totalContracts,
    totalOsPokok,
    totalOsPokokAwal,
    totalAmountPaid,
    totalAngsTertunggak,
    overdueContracts,
    paidContracts,
    paidOffContracts,
    completionPct,
    flowRatePct,
    closingProjectionOs,
    branchAchievementPct,
    hasOsAwalData,
  };
}

export function computeBucketSummary(contracts: ContractOperational[]): BucketRowSummary[] {
  const map = new Map<string, BucketRowSummary>();
  for (const b of BUCKET_ORDER) {
    map.set(b, {
      bucket: b,
      count: 0,
      osPokok: 0,
      amountPaid: 0,
      angsTertunggak: 0,
      paidCount: 0,
      paidOffCount: 0,
      flowCount: 0,
      stayCount: 0,
      worsenedCount: 0,
      potentialFlowCount: 0,
      progressPct: 0,
    });
  }

  for (const c of contracts) {
    const label = c.bucketAktual || c.bucketAwal || 'LAINNYA';
    if (!map.has(label)) {
      map.set(label, {
        bucket: label,
        count: 0,
        osPokok: 0,
        amountPaid: 0,
        angsTertunggak: 0,
        paidCount: 0,
        paidOffCount: 0,
        flowCount: 0,
        stayCount: 0,
        worsenedCount: 0,
        potentialFlowCount: 0,
        progressPct: 0,
      });
    }
    const row = map.get(label)!;
    row.count += 1;
    row.osPokok += c.osPokok ?? 0;
    row.amountPaid += c.amountPaid ?? 0;
    row.angsTertunggak += c.angsTertunggak ?? 0;
    if ((c.amountPaid ?? 0) > 0) row.paidCount += 1;
    if (c.isPaidOff) row.paidOffCount += 1;
    else if ((c.amountPaid ?? 0) === 0) row.potentialFlowCount += 1;

    const prevIdx = getBucketSeverityIndex(c.bucketAwal);
    const currIdx = getBucketSeverityIndex(c.bucketAktual);
    if (prevIdx >= 0 && currIdx >= 0) {
      if (currIdx < prevIdx) row.flowCount += 1;
      else if (currIdx === prevIdx) row.stayCount += 1;
      else row.worsenedCount += 1;
    }
  }

  const ordered = Array.from(map.values()).map((r) => ({
    ...r,
    progressPct: r.count > 0 ? ((r.paidCount + r.paidOffCount) / r.count) * 100 : 0,
  }));

  return ordered.filter((r) => r.count > 0 || (BUCKET_ORDER as readonly string[]).includes(r.bucket));
}

export function computeBucketTransitions(
  currentContracts: ContractOperational[],
  previousContracts: ContractOperational[]
): BucketTransitionRow[] {
  const prevByNo = new Map<string, ContractOperational>();
  for (const p of previousContracts) {
    prevByNo.set(p.contractNo.toUpperCase(), p);
  }

  const transitions: BucketTransitionRow[] = [];
  for (const c of currentContracts) {
    const prev = prevByNo.get(c.contractNo.toUpperCase());
    const prevBucket = prev?.bucketAktual || c.bucketAwal;
    const currBucket = c.bucketAktual || c.bucketClosing;
    if (!prevBucket && !currBucket) continue;

    let movement: BucketTransitionRow['movement'] = 'stay';
    if (c.isPaidOff) {
      movement = 'paid_off';
    } else if (!prevBucket) {
      movement = 'new_entry';
    } else {
      const pIdx = getBucketSeverityIndex(prevBucket);
      const cIdx = getBucketSeverityIndex(currBucket);
      if (pIdx >= 0 && cIdx >= 0) {
        if (cIdx < pIdx) movement = 'improved';
        else if (cIdx > pIdx) movement = 'worsened';
        else movement = 'stay';
      }
    }

    transitions.push({
      contractNo: c.contractNo,
      prevBucket: prevBucket || '—',
      currBucket: currBucket || '—',
      movement,
      osPokok: c.osPokok ?? 0,
      collector: c.collector || '—',
    });
  }
  return transitions;
}

export function computeCollectorRanking(contracts: ContractOperational[]): CollectorPerformance[] {
  const map = new Map<string, Omit<CollectorPerformance, 'rank' | 'completionPct' | 'collectionRatePct'>>();

  for (const c of contracts) {
    const name = c.collector?.trim() || 'Belum Ditugaskan';
    if (!map.has(name)) {
      map.set(name, {
        collector: name,
        totalContracts: 0,
        osPokok: 0,
        overdueContracts: 0,
        amountPaid: 0,
        paidOffContracts: 0,
        flowCount: 0,
        potentialFlowCount: 0,
      });
    }
    const row = map.get(name)!;
    row.totalContracts += 1;
    row.osPokok += c.osPokok ?? 0;
    row.amountPaid += c.amountPaid ?? 0;
    if ((c.overdueDays ?? 0) > 0 || (c.angsTertunggak ?? 0) > 0) row.overdueContracts += 1;
    if (c.isPaidOff) row.paidOffContracts += 1;
    else if ((c.amountPaid ?? 0) === 0) row.potentialFlowCount += 1;

    const pIdx = getBucketSeverityIndex(c.bucketAwal);
    const cIdx = getBucketSeverityIndex(c.bucketAktual);
    if (pIdx >= 0 && cIdx >= 0 && cIdx < pIdx) row.flowCount += 1;
  }

  const list = Array.from(map.values()).map((r) => ({
    ...r,
    completionPct: r.totalContracts > 0 ? (r.paidOffContracts / r.totalContracts) * 100 : 0,
    collectionRatePct: r.osPokok > 0 ? (r.amountPaid / r.osPokok) * 100 : 0,
  }));

  list.sort((a, b) => b.amountPaid - a.amountPaid || b.completionPct - a.completionPct);

  return list.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

export function buildClosingScenarios(
  osPokokCurrent: number,
  amountPaidCurrent: number,
  targetClosing: number,
  daysElapsed: number,
  daysRemaining: number
) {
  const safeElapsed = Math.max(1, daysElapsed);
  const dailyRunRate = amountPaidCurrent / safeElapsed;

  const scenarios = [
    {
      id: 'optimistic',
      label: 'Optimistis (Simulasi +20%)',
      multiplier: 1.2,
      projectedCollection: amountPaidCurrent + dailyRunRate * daysRemaining * 1.2,
    },
    {
      id: 'moderate',
      label: 'Moderat (Run-Rate Aktual)',
      multiplier: 1.0,
      projectedCollection: amountPaidCurrent + dailyRunRate * daysRemaining,
    },
    {
      id: 'pessimistic',
      label: 'Pesimistis (Simulasi -20%)',
      multiplier: 0.8,
      projectedCollection: amountPaidCurrent + dailyRunRate * daysRemaining * 0.8,
    },
  ];

  return scenarios.map((s) => ({
    ...s,
    projectedClosingOs: Math.max(0, osPokokCurrent - (s.projectedCollection - amountPaidCurrent)),
    varianceVsTarget: targetClosing > 0 ? s.projectedCollection - targetClosing : 0,
    isModelingSimulation: true,
  }));
}

export function buildVisitSummary(
  visits: VisitOperational[],
  _visitsPii: Record<string, VisitPrivateLocation>
) {
  const byCollector = new Map<string, number>();
  const byDate = new Map<string, number>();
  const byAddressStatus = new Map<string, number>();
  const byMainCase = new Map<string, number>();
  let metCustomer = 0;
  let notMet = 0;

  for (const v of visits) {
    const col = v.collector || 'Tidak Diketahui';
    byCollector.set(col, (byCollector.get(col) || 0) + 1);
    const dt = v.visitDate || 'Tanpa Tanggal';
    byDate.set(dt, (byDate.get(dt) || 0) + 1);
    const addrSt = v.statusAlamat || 'Tidak Tercatat';
    byAddressStatus.set(addrSt, (byAddressStatus.get(addrSt) || 0) + 1);
    const cs = v.kasusUtama || 'Tidak Tercatat';
    byMainCase.set(cs, (byMainCase.get(cs) || 0) + 1);

    const metText = `${v.bertemuDengan || ''} ${v.statusKonsumen || ''}`.toLowerCase();
    if (/tidak|gagal|kosong|tutup|pindah|tdk/.test(metText)) {
      notMet += 1;
    } else if (v.bertemuDengan || v.statusKonsumen) {
      metCustomer += 1;
    }
  }

  const toList = (m: Map<string, number>) =>
    Array.from(m.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

  return {
    totalVisits: visits.length,
    metCustomer,
    notMet,
    byCollector: toList(byCollector),
    byDate: toList(byDate).sort((a, b) => a.name.localeCompare(b.name)),
    byAddressStatus: toList(byAddressStatus),
    byMainCase: toList(byMainCase),
  };
}

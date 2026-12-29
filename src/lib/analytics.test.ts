import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClosingScenarios,
  computeBucketSummary,
  computeBucketTransitions,
  computeCollectorRanking,
  computeDashboardMetrics,
} from './analytics';
import type { ContractOperational } from '../types/collection';

const sampleContracts: ContractOperational[] = [
  {
    contractKey: 'c_1',
    importId: 'imp1',
    contractNo: 'GRK-101',
    sourceSheet: 'ABR N',
    bucketAwal: 'C1',
    bucketAktual: 'C0',
    osPokok: 10000000,
    angsTertunggak: 1000000,
    amountPaid: 1000000,
    overdueDays: 10,
    collector: 'Andi',
    isPaidOff: false,
  },
  {
    contractKey: 'c_2',
    importId: 'imp1',
    contractNo: 'GRK-102',
    sourceSheet: 'ABR N',
    bucketAwal: 'C1',
    bucketAktual: 'C2',
    osPokok: 20000000,
    angsTertunggak: 2000000,
    amountPaid: 0,
    overdueDays: 45,
    collector: 'Rini',
    isPaidOff: false,
  },
  {
    contractKey: 'c_3',
    importId: 'imp1',
    contractNo: 'GRK-103',
    sourceSheet: 'ABR N',
    bucketAwal: 'C2',
    bucketAktual: 'C2',
    osPokok: 30000000,
    angsTertunggak: 0,
    amountPaid: 30000000,
    overdueDays: 0,
    collector: 'Andi',
    isPaidOff: true,
  },
];

const prevContracts: ContractOperational[] = [
  { contractKey: 'p_1', importId: 'imp1', contractNo: 'GRK-101', sourceSheet: 'ABR N-1', bucketAktual: 'C1' },
  { contractKey: 'p_2', importId: 'imp1', contractNo: 'GRK-102', sourceSheet: 'ABR N-1', bucketAktual: 'C1' },
];

test('computeDashboardMetrics aggregates totals accurately', () => {
  const m = computeDashboardMetrics(sampleContracts);
  assert.equal(m.totalContracts, 3);
  assert.equal(m.totalOsPokok, 60000000);
  assert.equal(m.totalAmountPaid, 31000000);
  assert.equal(m.totalAngsTertunggak, 3000000);
  assert.equal(m.overdueContracts, 2);
  assert.equal(m.paidOffContracts, 1);
  assert.ok(Math.abs(m.completionPct - 33.3333) < 0.01);
});

test('computeBucketTransitions tracks improved, worsened, and paid_off strictly by CONTRACT NO', () => {
  const transitions = computeBucketTransitions(sampleContracts, prevContracts);
  assert.equal(transitions.find((t) => t.contractNo === 'GRK-101')?.movement, 'improved');
  assert.equal(transitions.find((t) => t.contractNo === 'GRK-102')?.movement, 'worsened');
  assert.equal(transitions.find((t) => t.contractNo === 'GRK-103')?.movement, 'paid_off');
});

test('computeCollectorRanking ranks transparently by amountPaid', () => {
  const ranking = computeCollectorRanking(sampleContracts);
  assert.equal(ranking[0].collector, 'Andi');
  assert.equal(ranking[0].rank, 1);
  assert.equal(ranking[0].amountPaid, 31000000);
  assert.equal(ranking[1].collector, 'Rini');
  assert.equal(ranking[1].rank, 2);
});

test('computeBucketSummary and buildClosingScenarios produce consistent projections', () => {
  const buckets = computeBucketSummary(sampleContracts);
  const c2 = buckets.find((b) => b.bucket === 'C2');
  assert.ok(c2);
  assert.equal(c2.count, 2);

  const scenarios = buildClosingScenarios(60000000, 10000000, 25000000, 10, 20);
  assert.equal(scenarios.length, 3);
  assert.equal(scenarios[0].isModelingSimulation, true);
  assert.ok(scenarios[0].projectedCollection > scenarios[1].projectedCollection);
  assert.ok(scenarios[1].projectedCollection > scenarios[2].projectedCollection);
});

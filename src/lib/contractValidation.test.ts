import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFieldDiffs, validateContractUpdates } from './contractValidation.ts';

test('validateContractUpdates rejects CONTRACT NO mutation and negative financials', () => {
  const res = validateContractUpdates(
    {
      contractNo: 'NEW-123',
      osPokok: -500,
      amountPaid: 1500000,
      paidDate: '31-12-2026',
    },
    true
  );
  assert.equal(res.valid, false);
  assert.ok(res.errors.contractNo);
  assert.ok(res.errors.osPokok);
  assert.ok(res.errors.paidDate);
});

test('validateContractUpdates strips PII fields when allowPii is false', () => {
  const res = validateContractUpdates(
    {
      customerName: 'Nama Rahasia',
      phone: '08123456789',
      handlingStatus: 'Janji Bayar (PTP)',
      amountPaid: 250000,
    },
    false
  );
  assert.equal(res.valid, true);
  assert.equal('customerName' in res.sanitized, false);
  assert.equal('phone' in res.sanitized, false);
  assert.equal(res.sanitized.handlingStatus, 'Janji Bayar (PTP)');
  assert.equal(res.sanitized.amountPaid, 250000);
});

test('computeFieldDiffs returns only changed columns with before/after values', () => {
  const diffs = computeFieldDiffs(
    {
      amountPaid: 100000,
      bucketAktual: 'C1',
      handlingStatus: 'Belum Dihubungi',
    },
    {
      amountPaid: 250000,
      bucketAktual: 'C1',
      handlingStatus: 'Sudah Dihubungi',
    }
  );
  assert.equal(diffs.length, 2);
  assert.deepEqual(diffs[0], {
    fieldName: 'amountPaid',
    beforeValue: '100000',
    afterValue: '250000',
  });
  assert.deepEqual(diffs[1], {
    fieldName: 'handlingStatus',
    beforeValue: 'Belum Dihubungi',
    afterValue: 'Sudah Dihubungi',
  });
});

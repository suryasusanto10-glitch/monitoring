import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import {
  bumpDataRevision,
  dbAll,
  dbGet,
  dbRun,
  dbRunBatchInsert,
  ensureDbSchema,
  getDataRevision,
  getDbDriver,
  isEphemeralStorage,
  withTransaction,
  type SqlParam,
} from './db.ts';
import { seedInitialStaff } from './seedStaff.ts';
import {
  clearSessionCookie,
  createSession,
  hashPassword,
  requireAuth,
  requireRole,
  revokeSession,
  rowToUserProfile,
  setSessionCookie,
  verifyPassword,
  writeServerAuditLog,
  type AuthenticatedRequest,
} from './auth.ts';
import {
  FIELD_TO_COLUMN,
  parseVisitPii,
  rowToContractOperational,
  rowToContractPii,
  rowToEditableFlatObject,
  rowToHistory,
  rowToImport,
  rowToVisit,
} from './contractMapper.ts';
import {
  FIELD_LABELS,
  canAccessPii,
  canEditOperational,
  canImportData,
  canManageRoles,
  canRevertHistory,
  canViewAuditLogs,
} from '../lib/constants.ts';
import {
  NUMERIC_FIELDS,
  PII_EDIT_FIELDS,
  computeFieldDiffs,
  validateContractUpdates,
} from '../lib/contractValidation.ts';
import { maskCustomerName } from '../lib/format.ts';
import type {
  ChangeSource,
  ParsedWorkbookBundle,
  UserRole,
  UserStatus,
} from '../types/collection.ts';

const VALID_ROLES = new Set<UserRole>(['admin', 'kacab', 'kanit', 'kolektor', 'viewer']);
const VALID_STATUSES = new Set<UserStatus>(['active', 'inactive', 'pending']);
const USERNAME_PATTERN = /^[a-z0-9._-]{3,40}$/;
const MAX_CHUNK_ITEMS = 2500;
const MAX_PART_RESPONSE_BYTES = 1_400_000;
const VALID_CHUNK_KINDS = new Set([
  'summaryRows',
  'contracts',
  'previousContracts',
  'visits',
  'kpiRecords',
  'qualityIssues',
]);

let bootstrapPromise: Promise<void> | null = null;

function ensureBootstrapped(): Promise<void> {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    await ensureDbSchema();
    await seedInitialStaff();
  })().catch((err) => {
    bootstrapPromise = null;
    throw err;
  });
  return bootstrapPromise;
}

function dedupeByKey<T>(items: T[], getKey: (item: T) => string): T[] {
  const map = new Map<string, T>();
  for (const item of items) {
    map.set(getKey(item), item);
  }
  return Array.from(map.values());
}

const CONTRACT_COLUMNS = [
  'import_id', 'contract_no', 'contract_key', 'customer_initials', 'customer_name',
  'billing_address', 'phone', 'lkp_comments', 'employment_info', 'residence_status',
  'period_label', 'product', 'customer_category', 'bucket_awal', 'bucket_aktual',
  'bucket_prediksi', 'bucket_closing', 'os_pokok', 'os_pokok_awal', 'angs_tertunggak',
  'amount_paid', 'overdue_days', 'od_prediksi', 'angsuran_ke', 'tenor', 'due_date',
  'paid_date', 'paid_type', 'aro', 'arh', 'fac1', 'fac2', 'fa_cor', 'sc', 'collector',
  'classification', 'delq_code', 'status_kontrak', 'status_pembayaran',
  'kecamatan', 'kelurahan', 'handling_status', 'operational_update_date',
  'officer_note', 'visit_result', 'follow_up_action', 'extra_note',
  'source_sheet', 'has_duplicate', 'is_paid_off', 'version',
  'updated_by_uid', 'updated_by_name', 'updated_at',
];

const CONTRACT_PLACEHOLDER = `(${CONTRACT_COLUMNS.map(() => '?').join(', ')})`;
const CONTRACT_UPDATE_CLAUSE = `ON CONFLICT (import_id, contract_no) DO UPDATE SET ${CONTRACT_COLUMNS
  .filter((c) => c !== 'import_id' && c !== 'contract_no')
  .map((c) => `${c} = excluded.${c}`)
  .join(', ')}`;

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const standardJson = express.json({ limit: '2mb' });
  const importJson = express.json({ limit: '50mb' });

  // Ensure schema and staff accounts are ready before handling any /api request.
  app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      await ensureBootstrapped();
      next();
    } catch (err) {
      console.error('Database initialization error:', err);
      res.status(500).json({ error: 'Gagal menghubungkan ke database server.' });
    }
  });

  // Basic health probe
  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      res.json({
        ok: true,
        revision: await getDataRevision(),
        driver: getDbDriver(),
        persistent: !isEphemeralStorage(),
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Database tidak dapat diakses.' });
    }
  });

  // --- AUTH ROUTES ---
  app.get('/api/auth/status', standardJson, async (_req: Request, res: Response) => {
    try {
      const countRow = await dbGet<{ cnt: string | number }>(`SELECT COUNT(*) AS cnt FROM users`);
      const needsSetup = (Number(countRow?.cnt) || 0) === 0;
      res.json({ needsSetup });
    } catch {
      res.status(500).json({ error: 'Gagal memeriksa status akun.' });
    }
  });

  app.post('/api/auth/setup', standardJson, async (req: Request, res: Response) => {
    try {
      const { username, displayName, password } = (req.body || {}) as {
        username?: string;
        displayName?: string;
        password?: string;
      };
      const cleanUsername = String(username || '').trim().toLowerCase();
      const cleanName = String(displayName || '').trim();
      const cleanPass = String(password || '');

      if (!USERNAME_PATTERN.test(cleanUsername)) {
        res.status(400).json({ error: 'Username hanya boleh huruf kecil, angka, titik, garis bawah, atau strip (3-40 karakter).' });
        return;
      }
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
        return;
      }
      if (cleanPass.length < 6) {
        res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
        return;
      }

      const result = await withTransaction(async () => {
        const countRow = await dbGet<{ cnt: string | number }>(`SELECT COUNT(*) AS cnt FROM users`);
        if ((Number(countRow?.cnt) || 0) > 0) {
          return null;
        }
        const uid = `usr_${crypto.randomBytes(6).toString('hex')}`;
        const now = new Date().toISOString();
        const passwordHash = hashPassword(cleanPass);
        await dbRun(
          `INSERT INTO users (uid, email, username, display_name, password_hash, role, status, collector_name, branch, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'admin', 'active', ?, 'Gresik', ?, ?)`,
          [uid, `user:${cleanUsername}`, cleanUsername, cleanName, passwordHash, cleanName, now, now]
        );

        const session = await createSession(uid);
        await writeServerAuditLog({
          actorUid: uid,
          actorName: cleanName,
          actorRole: 'admin',
          action: 'LOGIN',
          resourceType: 'user',
          resourceId: uid,
          summary: 'Inisialisasi akun Administrator pertama cabang Gresik.',
        });
        const userRow = await dbGet<Record<string, unknown>>(`SELECT * FROM users WHERE uid = ?`, [uid]);
        return { token: session.token, expiresAt: session.expiresAt, user: rowToUserProfile(userRow!) };
      });

      if (!result) {
        res.status(409).json({ error: 'Akun staf sudah tersedia. Silakan masuk menggunakan username dan kata sandi Anda.' });
        return;
      }
      setSessionCookie(req, res, result.token);
      res.status(201).json(result);
    } catch {
      res.status(500).json({ error: 'Gagal menyiapkan akun Administrator.' });
    }
  });

  app.post('/api/auth/login', standardJson, async (req: Request, res: Response) => {
    try {
      const { username, password } = (req.body || {}) as { username?: string; password?: string };
      const cleanUsername = String(username || '').trim().toLowerCase();
      const cleanPass = String(password || '');

      if (!cleanUsername || !cleanPass) {
        res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
        return;
      }

      const row = cleanUsername.includes('@')
        ? await dbGet<Record<string, unknown>>(`SELECT * FROM users WHERE LOWER(email) = ?`, [cleanUsername])
        : await dbGet<Record<string, unknown>>(`SELECT * FROM users WHERE LOWER(username) = ?`, [cleanUsername]);

      if (!row || !verifyPassword(cleanPass, String(row.password_hash))) {
        res.status(401).json({ error: 'Username atau kata sandi tidak sesuai.' });
        return;
      }
      if (String(row.status) !== 'active') {
        res.status(403).json({ error: 'Akun Anda berstatus nonaktif. Hubungi Administrator.' });
        return;
      }

      const user = rowToUserProfile(row);
      const session = await createSession(user.uid);
      await writeServerAuditLog({
        actorUid: user.uid,
        actorName: user.displayName,
        actorRole: user.role,
        action: 'LOGIN',
        resourceType: 'session',
        summary: `Login ke sistem pusat (${user.role}).`,
      });
      setSessionCookie(req, res, session.token);
      res.json({ token: session.token, expiresAt: session.expiresAt, user });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Terjadi kesalahan saat memproses login.' });
    }
  });

  app.get('/api/auth/me', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      res.json({ user: req.user, revision: await getDataRevision() });
    } catch {
      res.status(500).json({ error: 'Gagal memuat profil pengguna.' });
    }
  });

  app.post('/api/auth/logout', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (req.tokenHash) await revokeSession(req.tokenHash);
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Gagal memproses keluar sesi.' });
    }
  });

  // --- USERS & RBAC (Admin only) ---
  app.get('/api/users', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!canManageRoles(req.user?.role)) {
        res.json({ users: req.user ? [req.user] : [] });
        return;
      }
      const rows = await dbAll<Record<string, unknown>>(`SELECT * FROM users ORDER BY created_at ASC`);
      res.json({ users: rows.map(rowToUserProfile) });
    } catch {
      res.status(500).json({ error: 'Gagal memuat daftar pengguna.' });
    }
  });

  app.post('/api/users', standardJson, requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { username, displayName, password, role, collectorName } = (req.body || {}) as {
        username?: string;
        displayName?: string;
        password?: string;
        role?: string;
        collectorName?: string;
      };
      const cleanUsername = String(username || '').trim().toLowerCase();
      const cleanName = String(displayName || '').trim();
      const cleanPass = String(password || '');
      const cleanRole = String(role || 'kolektor') as UserRole;

      if (!USERNAME_PATTERN.test(cleanUsername)) {
        res.status(400).json({ error: 'Username hanya boleh huruf kecil, angka, titik, garis bawah, atau strip (3-40 karakter).' });
        return;
      }
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
        return;
      }
      if (cleanPass.length < 6) {
        res.status(400).json({ error: 'Kata sandi awal minimal 6 karakter.' });
        return;
      }
      if (!VALID_ROLES.has(cleanRole)) {
        res.status(400).json({ error: 'Peran tidak valid.' });
        return;
      }

      const existing = await dbGet<{ uid: string }>(
        `SELECT uid FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?`,
        [cleanUsername, `user:${cleanUsername}`]
      );
      if (existing) {
        res.status(409).json({ error: 'Username tersebut sudah terdaftar.' });
        return;
      }

      const uid = `usr_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();
      await dbRun(
        `INSERT INTO users (uid, email, username, display_name, password_hash, role, status, collector_name, branch, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, 'Gresik', ?, ?)`,
        [
          uid,
          `user:${cleanUsername}`,
          cleanUsername,
          cleanName,
          hashPassword(cleanPass),
          cleanRole,
          String(collectorName || cleanName).trim(),
          now,
          now,
        ]
      );

      await writeServerAuditLog({
        actorUid: req.user!.uid,
        actorName: req.user!.displayName,
        actorRole: req.user!.role,
        action: 'UPDATE_ROLE',
        resourceType: 'user',
        resourceId: uid,
        summary: `Menambahkan akun staf ${cleanName} (${cleanUsername}, ${cleanRole}).`,
      });

      const row = await dbGet<Record<string, unknown>>(`SELECT * FROM users WHERE uid = ?`, [uid]);
      res.status(201).json({ user: rowToUserProfile(row!) });
    } catch {
      res.status(500).json({ error: 'Gagal menambahkan akun staf.' });
    }
  });

  app.patch('/api/users/:uid', standardJson, requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const targetUid = String(req.params.uid || '');
      const { role, status, collectorName, newPassword } = (req.body || {}) as {
        role?: string;
        status?: string;
        collectorName?: string;
        newPassword?: string;
      };
      const existing = await dbGet<Record<string, unknown>>(`SELECT * FROM users WHERE uid = ?`, [targetUid]);
      if (!existing) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }

      const nextRole = (role && VALID_ROLES.has(role as UserRole) ? role : String(existing.role)) as UserRole;
      const nextStatus = (status && VALID_STATUSES.has(status as UserStatus) ? status : String(existing.status)) as UserStatus;
      const nextCollector = collectorName !== undefined ? String(collectorName).trim() : String(existing.collector_name || '');

      if (targetUid === req.user!.uid && (nextRole !== 'admin' || nextStatus !== 'active')) {
        res.status(400).json({ error: 'Anda tidak dapat menonaktifkan atau menurunkan peran akun Anda sendiri.' });
        return;
      }

      const now = new Date().toISOString();
      if (newPassword && String(newPassword).length >= 6) {
        await dbRun(
          `UPDATE users SET role = ?, status = ?, collector_name = ?, password_hash = ?, updated_at = ?
           WHERE uid = ?`,
          [nextRole, nextStatus, nextCollector, hashPassword(String(newPassword)), now, targetUid]
        );
      } else {
        await dbRun(
          `UPDATE users SET role = ?, status = ?, collector_name = ?, updated_at = ?
           WHERE uid = ?`,
          [nextRole, nextStatus, nextCollector, now, targetUid]
        );
      }

      await writeServerAuditLog({
        actorUid: req.user!.uid,
        actorName: req.user!.displayName,
        actorRole: req.user!.role,
        action: 'UPDATE_ROLE',
        resourceType: 'user',
        resourceId: targetUid,
        summary: `Memperbarui akses ${String(existing.display_name)}: peran ${nextRole}, status ${nextStatus}.`,
      });

      const updated = await dbGet<Record<string, unknown>>(`SELECT * FROM users WHERE uid = ?`, [targetUid]);
      res.json({ user: rowToUserProfile(updated!) });
    } catch {
      res.status(500).json({ error: 'Gagal memperbarui pengguna.' });
    }
  });

  // --- DATASET REVISION & IMPORTS ---
  app.get('/api/dataset/revision', standardJson, requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const latest = await dbGet<{ import_id: string }>(
        `SELECT import_id FROM workbook_imports WHERE status != 'importing' ORDER BY imported_at DESC LIMIT 1`
      );
      res.json({
        revision: await getDataRevision(),
        latestImportId: latest?.import_id || '',
      });
    } catch {
      res.status(500).json({ error: 'Gagal memeriksa revisi data.' });
    }
  });

  app.get('/api/imports', standardJson, requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const rows = await dbAll<Record<string, unknown>>(
        `SELECT * FROM workbook_imports WHERE status != 'importing' ORDER BY imported_at DESC`
      );
      res.json({ imports: rows.map(rowToImport), revision: await getDataRevision() });
    } catch {
      res.status(500).json({ error: 'Gagal memuat daftar periode impor.' });
    }
  });

  // --- BATCH INSERT HELPERS (compatible with both PostgreSQL & SQLite) ---
  async function insertWorkbookSheets(importId: string, sheets: ParsedWorkbookBundle['sheets']) {
    const deduped = dedupeByKey(sheets || [], (s) => s.sheetId);
    const rows: SqlParam[][] = deduped.map((s) => [
      importId, s.sheetId, s.sheetName, s.category, s.rowCount, s.colCount,
      JSON.stringify(s.headers || []), s.errorCount, s.emptyCellCount,
      s.hiddenRowCount, s.hiddenColCount, s.externalRefCount, s.parseStatus,
    ]);
    await dbRunBatchInsert(
      `INSERT INTO workbook_sheets (
        import_id, sheet_id, sheet_name, category, row_count, col_count,
        headers_json, error_count, empty_cell_count, hidden_row_count,
        hidden_col_count, external_ref_count, parse_status
      )`,
      `(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      rows,
      `ON CONFLICT (import_id, sheet_id) DO UPDATE SET
        sheet_name = excluded.sheet_name,
        category = excluded.category,
        row_count = excluded.row_count,
        col_count = excluded.col_count,
        headers_json = excluded.headers_json,
        error_count = excluded.error_count,
        empty_cell_count = excluded.empty_cell_count,
        hidden_row_count = excluded.hidden_row_count,
        hidden_col_count = excluded.hidden_col_count,
        external_ref_count = excluded.external_ref_count,
        parse_status = excluded.parse_status`,
      50
    );
  }

  async function insertSummaryRowsBatch(importId: string, summaryRows: ParsedWorkbookBundle['summaryRows']) {
    const deduped = dedupeByKey(summaryRows || [], (sr) => sr.rowId);
    const rows: SqlParam[][] = deduped.map((sr) => [
      importId, sr.rowId, sr.sheetName, sr.rowIndex,
      JSON.stringify(sr.values || []), JSON.stringify(sr.formulas || []), sr.hasError ? 1 : 0,
    ]);
    await dbRunBatchInsert(
      `INSERT INTO summary_rows (import_id, row_id, sheet_name, row_index, values_json, formulas_json, has_error)`,
      `(?, ?, ?, ?, ?, ?, ?)`,
      rows,
      `ON CONFLICT (import_id, row_id) DO UPDATE SET
        sheet_name = excluded.sheet_name,
        row_index = excluded.row_index,
        values_json = excluded.values_json,
        formulas_json = excluded.formulas_json,
        has_error = excluded.has_error`,
      80
    );
  }

  async function insertContractsBatch(
    importId: string,
    contracts: ParsedWorkbookBundle['contracts'],
    contractsPii: ParsedWorkbookBundle['contractsPii'] | undefined,
    periodLabel: string,
    actorUid: string,
    actorName: string,
    now: string
  ) {
    const deduped = dedupeByKey(contracts || [], (c) => String(c.contractNo).toUpperCase());
    const rows: SqlParam[][] = deduped.map((c) => {
      const pii = contractsPii?.[c.contractKey];
      return [
        importId,
        String(c.contractNo).toUpperCase(),
        c.contractKey,
        c.customerInitials ?? null,
        pii?.customerName ?? null,
        pii?.billingAddress ?? null,
        pii?.phone ?? null,
        pii?.lkpComments ?? null,
        pii?.employmentInfo ?? null,
        pii?.residenceStatus ?? null,
        c.periodLabel ?? periodLabel ?? null,
        c.product ?? null,
        c.customerCategory ?? null,
        c.bucketAwal ?? null,
        c.bucketAktual ?? null,
        c.bucketPrediksi ?? null,
        c.bucketClosing ?? null,
        c.osPokok ?? null,
        c.osPokokAwal ?? null,
        c.angsTertunggak ?? null,
        c.amountPaid ?? null,
        c.overdueDays ?? null,
        c.odPrediksi ?? null,
        c.angsuranKe ?? null,
        c.tenor ?? null,
        c.dueDate ?? null,
        c.paidDate ?? null,
        c.paidType ?? null,
        c.aro ?? null,
        c.arh ?? null,
        c.fac1 ?? null,
        c.fac2 ?? null,
        c.faCor ?? null,
        c.sc ?? null,
        c.collector ?? null,
        c.classification ?? null,
        c.delqCode ?? null,
        c.statusKontrak ?? null,
        c.statusPembayaran ?? null,
        c.kecamatan ?? null,
        c.kelurahan ?? null,
        c.handlingStatus ?? 'Belum Dihubungi',
        c.operationalUpdateDate ?? null,
        c.officerNote ?? null,
        c.visitResult ?? null,
        c.followUpAction ?? null,
        c.extraNote ?? null,
        c.sourceSheet || 'ABR N',
        c.hasDuplicate ? 1 : 0,
        c.isPaidOff ? 1 : 0,
        1,
        actorUid,
        actorName,
        now,
      ];
    });
    await dbRunBatchInsert(
      `INSERT INTO contracts (${CONTRACT_COLUMNS.join(', ')})`,
      CONTRACT_PLACEHOLDER,
      rows,
      CONTRACT_UPDATE_CLAUSE,
      40
    );
  }

  async function insertPreviousContractsBatch(importId: string, prevList: ParsedWorkbookBundle['previousContracts']) {
    const deduped = dedupeByKey(prevList || [], (pc) => pc.contractKey);
    const rows: SqlParam[][] = deduped.map((pc) => [
      importId, pc.contractKey, String(pc.contractNo).toUpperCase(), JSON.stringify(pc),
    ]);
    await dbRunBatchInsert(
      `INSERT INTO previous_contracts (import_id, contract_key, contract_no, payload_json)`,
      `(?, ?, ?, ?)`,
      rows,
      `ON CONFLICT (import_id, contract_key) DO UPDATE SET
        contract_no = excluded.contract_no,
        payload_json = excluded.payload_json`,
      100
    );
  }

  async function insertVisitsBatch(
    importId: string,
    visits: ParsedWorkbookBundle['visits'],
    visitsPii: ParsedWorkbookBundle['visitsPii'] | undefined
  ) {
    const deduped = dedupeByKey(visits || [], (v) => v.visitId);
    const rows: SqlParam[][] = deduped.map((v) => {
      const vPii = visitsPii?.[v.visitId];
      return [
        importId, v.visitId, v.contractNo ?? null, v.visitDate ?? null, v.collector ?? null,
        v.kecamatan ?? null, v.lokasiKunjungan ?? null, v.bertemuDengan ?? null,
        v.statusKonsumen ?? null, v.statusAlamat ?? null, v.buktiPembayaran ?? null,
        v.infoPekerjaan ?? null, v.kasusUtama ?? null, v.layakWo ?? null,
        v.prediksiPenyelesaian ?? null, v.sourceRow || 0, vPii ? JSON.stringify(vPii) : null,
      ];
    });
    await dbRunBatchInsert(
      `INSERT INTO visits (
        import_id, visit_id, contract_no, visit_date, collector, kecamatan,
        lokasi_kunjungan, bertemu_dengan, status_konsumen, status_alamat,
        bukti_pembayaran, info_pekerjaan, kasus_utama, layak_wo,
        prediksi_penyelesaian, source_row, pii_json
      )`,
      `(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      rows,
      `ON CONFLICT (import_id, visit_id) DO UPDATE SET
        contract_no = excluded.contract_no,
        visit_date = excluded.visit_date,
        collector = excluded.collector,
        kecamatan = excluded.kecamatan,
        lokasi_kunjungan = excluded.lokasi_kunjungan,
        bertemu_dengan = excluded.bertemu_dengan,
        status_konsumen = excluded.status_konsumen,
        status_alamat = excluded.status_alamat,
        bukti_pembayaran = excluded.bukti_pembayaran,
        info_pekerjaan = excluded.info_pekerjaan,
        kasus_utama = excluded.kasus_utama,
        layak_wo = excluded.layak_wo,
        prediksi_penyelesaian = excluded.prediksi_penyelesaian,
        source_row = excluded.source_row,
        pii_json = excluded.pii_json`,
      60
    );
  }

  async function insertKpiRecordsBatch(importId: string, kpis: ParsedWorkbookBundle['kpiRecords']) {
    const deduped = dedupeByKey(kpis || [], (k) => k.kpiId);
    const rows: SqlParam[][] = deduped.map((k) => [importId, k.kpiId, JSON.stringify(k)]);
    await dbRunBatchInsert(
      `INSERT INTO kpi_records (import_id, kpi_id, payload_json)`,
      `(?, ?, ?)`,
      rows,
      `ON CONFLICT (import_id, kpi_id) DO UPDATE SET payload_json = excluded.payload_json`,
      100
    );
  }

  async function insertQualityIssuesBatch(importId: string, issues: ParsedWorkbookBundle['qualityIssues']) {
    const deduped = dedupeByKey(issues || [], (qi) => qi.issueId);
    const rows: SqlParam[][] = deduped.map((qi) => [importId, qi.issueId, JSON.stringify(qi)]);
    await dbRunBatchInsert(
      `INSERT INTO quality_issues (import_id, issue_id, payload_json)`,
      `(?, ?, ?)`,
      rows,
      `ON CONFLICT (import_id, issue_id) DO UPDATE SET payload_json = excluded.payload_json`,
      100
    );
  }

  async function loadSheetList(importId: string) {
    const sheetRows = await dbAll<Record<string, unknown>>(
      `SELECT * FROM workbook_sheets WHERE import_id = ?`,
      [importId]
    );
    return sheetRows.map((s) => ({
      sheetId: String(s.sheet_id),
      importId: String(s.import_id),
      sheetName: String(s.sheet_name),
      category: String(s.category),
      rowCount: Number(s.row_count) || 0,
      colCount: Number(s.col_count) || 0,
      headers: JSON.parse(String(s.headers_json || '[]')),
      errorCount: Number(s.error_count) || 0,
      emptyCellCount: Number(s.empty_cell_count) || 0,
      hiddenRowCount: Number(s.hidden_row_count) || 0,
      hiddenColCount: Number(s.hidden_col_count) || 0,
      externalRefCount: Number(s.external_ref_count) || 0,
      parseStatus: String(s.parse_status),
    }));
  }

  async function countTableRows(table: string, importId: string): Promise<number> {
    const row = await dbGet<{ cnt: string | number }>(
      `SELECT COUNT(*) AS cnt FROM ${table} WHERE import_id = ?`,
      [importId]
    );
    return Number(row?.cnt) || 0;
  }

  // Chunked import endpoints (safe for Vercel 4.5 MB serverless payload limit)
  app.post('/api/imports/start', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!canImportData(req.user?.role)) {
      res.status(403).json({ error: 'Hanya Administrator atau Kepala Cabang yang dapat melakukan impor data awal Excel.' });
      return;
    }

    try {
      const { periodLabel, fileName, fileSizeBytes, fileHash, referenceDate, sheets } = (req.body || {}) as {
        periodLabel?: string;
        fileName?: string;
        fileSizeBytes?: number;
        fileHash?: string;
        referenceDate?: string;
        sheets?: ParsedWorkbookBundle['sheets'];
      };

      const cleanFileName = String(fileName || '').trim();
      if (!cleanFileName) {
        res.status(400).json({ error: 'Nama file workbook wajib diisi.' });
        return;
      }

      const safeHash = String(fileHash || 'xlsx').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'xlsx';
      const importId = `imp_${Date.now()}_${safeHash}`;
      const now = new Date().toISOString();
      const safeSheets = Array.isArray(sheets) ? sheets : [];

      await withTransaction(async () => {
        await dbRun(
          `INSERT INTO workbook_imports (
            import_id, period_label, file_name, file_size_bytes, file_hash,
            sheet_count, total_contracts, total_visits, total_quality_issues,
            status, imported_by, imported_by_name, imported_at, reference_date
          ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 'importing', ?, ?, ?, ?)`,
          [
            importId,
            String(periodLabel || 'Periode Aktif'),
            cleanFileName,
            Number(fileSizeBytes) || 0,
            String(fileHash || ''),
            safeSheets.length,
            req.user!.uid,
            req.user!.displayName,
            now,
            referenceDate || now.slice(0, 10),
          ]
        );
        await insertWorkbookSheets(importId, safeSheets);
      });

      res.status(201).json({ importId });
    } catch (err) {
      console.error('Import start error:', err);
      res.status(500).json({ error: 'Gagal memulai sesi impor data awal ke database server.' });
    }
  });

  app.post('/api/imports/:importId/chunk', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!canImportData(req.user?.role)) {
      res.status(403).json({ error: 'Hanya Administrator atau Kepala Cabang yang dapat melakukan impor data awal Excel.' });
      return;
    }

    try {
      const importId = String(req.params.importId || '');
      const impRow = await dbGet<{ status: string; period_label: string }>(
        `SELECT status, period_label FROM workbook_imports WHERE import_id = ?`,
        [importId]
      );
      if (!impRow) {
        res.status(404).json({ error: 'Sesi impor tidak ditemukan.' });
        return;
      }
      if (impRow.status !== 'importing') {
        res.status(409).json({ error: 'Sesi impor ini sudah selesai dan tidak dapat diubah lagi.' });
        return;
      }

      const { kind, items, piiMap } = (req.body || {}) as {
        kind?: string;
        items?: unknown[];
        piiMap?: Record<string, unknown>;
      };

      if (!kind || !VALID_CHUNK_KINDS.has(kind)) {
        res.status(400).json({ error: 'Jenis bagian data impor tidak valid.' });
        return;
      }
      if (!Array.isArray(items) || items.length > MAX_CHUNK_ITEMS) {
        res.status(400).json({ error: 'Isi bagian data impor tidak valid atau terlalu banyak.' });
        return;
      }

      const now = new Date().toISOString();
      await withTransaction(async () => {
        switch (kind) {
          case 'summaryRows':
            await insertSummaryRowsBatch(importId, items as ParsedWorkbookBundle['summaryRows']);
            break;
          case 'contracts':
            await insertContractsBatch(
              importId,
              items as ParsedWorkbookBundle['contracts'],
              piiMap as ParsedWorkbookBundle['contractsPii'] | undefined,
              impRow.period_label || 'Periode Aktif',
              req.user!.uid,
              req.user!.displayName,
              now
            );
            break;
          case 'previousContracts':
            await insertPreviousContractsBatch(importId, items as ParsedWorkbookBundle['previousContracts']);
            break;
          case 'visits':
            await insertVisitsBatch(
              importId,
              items as ParsedWorkbookBundle['visits'],
              piiMap as ParsedWorkbookBundle['visitsPii'] | undefined
            );
            break;
          case 'kpiRecords':
            await insertKpiRecordsBatch(importId, items as ParsedWorkbookBundle['kpiRecords']);
            break;
          case 'qualityIssues':
            await insertQualityIssuesBatch(importId, items as ParsedWorkbookBundle['qualityIssues']);
            break;
        }
      });

      res.json({ ok: true, inserted: items.length });
    } catch (err) {
      console.error('Import chunk error:', err);
      res.status(500).json({ error: 'Gagal menyimpan sebagian data impor ke database server.' });
    }
  });

  app.post('/api/imports/:importId/finalize', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!canImportData(req.user?.role)) {
      res.status(403).json({ error: 'Hanya Administrator atau Kepala Cabang yang dapat melakukan impor data awal Excel.' });
      return;
    }

    try {
      const importId = String(req.params.importId || '');
      const impRow = await dbGet<{ status: string; file_name: string }>(
        `SELECT status, file_name FROM workbook_imports WHERE import_id = ?`,
        [importId]
      );
      if (!impRow) {
        res.status(404).json({ error: 'Sesi impor tidak ditemukan.' });
        return;
      }
      if (impRow.status !== 'importing') {
        res.status(409).json({ error: 'Sesi impor ini sudah difinalisasi.' });
        return;
      }

      const result = await withTransaction(async () => {
        const sheetCount = await countTableRows('workbook_sheets', importId);
        const totalContracts = await countTableRows('contracts', importId);
        const totalPrev = await countTableRows('previous_contracts', importId);
        const totalVisits = await countTableRows('visits', importId);
        const totalIssues = await countTableRows('quality_issues', importId);
        const status = totalIssues > 0 ? 'completed_with_warnings' : 'completed';

        await dbRun(
          `UPDATE workbook_imports
           SET sheet_count = ?, total_contracts = ?, total_visits = ?, total_quality_issues = ?, status = ?
           WHERE import_id = ?`,
          [sheetCount, totalContracts, totalVisits, totalIssues, status, importId]
        );

        await writeServerAuditLog({
          actorUid: req.user!.uid,
          actorName: req.user!.displayName,
          actorRole: req.user!.role,
          action: 'IMPORT_EXCEL',
          resourceType: 'workbook_import',
          resourceId: importId,
          summary: `Impor data awal ${impRow.file_name} (${sheetCount} sheet, ${totalContracts} kontrak master ABR N, ${totalPrev} pembanding ABR N-1).`,
        });

        const revision = await bumpDataRevision();
        return {
          revision,
          counts: {
            sheets: sheetCount,
            contracts: totalContracts,
            previousContracts: totalPrev,
            visits: totalVisits,
            qualityIssues: totalIssues,
          },
        };
      });

      res.json({ importId, ...result });
    } catch (err) {
      console.error('Import finalize error:', err);
      res.status(500).json({ error: 'Gagal menyelesaikan penyimpanan impor di database server.' });
    }
  });

  app.post('/api/imports/commit', importJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!canImportData(req.user?.role)) {
      res.status(403).json({ error: 'Hanya Administrator atau Kepala Cabang yang dapat melakukan impor data awal Excel.' });
      return;
    }

    try {
      const { bundle } = (req.body || {}) as { bundle?: ParsedWorkbookBundle };
      if (!bundle || !bundle.fileName || !Array.isArray(bundle.contracts)) {
        res.status(400).json({ error: 'Data workbook tidak lengkap atau tidak valid.' });
        return;
      }

      const importId = `imp_${Date.now()}_${String(bundle.fileHash || 'xlsx').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'xlsx'}`;
      const now = new Date().toISOString();
      const totalIssues = bundle.qualityIssues?.length || 0;
      const status = totalIssues > 0 ? 'completed_with_warnings' : 'completed';

      const revision = await withTransaction(async () => {
        await dbRun(
          `INSERT INTO workbook_imports (
            import_id, period_label, file_name, file_size_bytes, file_hash,
            sheet_count, total_contracts, total_visits, total_quality_issues,
            status, imported_by, imported_by_name, imported_at, reference_date
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            importId,
            String(bundle.periodLabel || 'Periode Aktif'),
            String(bundle.fileName),
            Number(bundle.fileSizeBytes) || 0,
            String(bundle.fileHash || ''),
            bundle.sheets?.length || 0,
            bundle.contracts.length,
            bundle.visits?.length || 0,
            totalIssues,
            status,
            req.user!.uid,
            req.user!.displayName,
            now,
            bundle.referenceDate || now.slice(0, 10),
          ]
        );

        await insertWorkbookSheets(importId, bundle.sheets || []);
        await insertSummaryRowsBatch(importId, bundle.summaryRows || []);
        await insertContractsBatch(
          importId,
          bundle.contracts,
          bundle.contractsPii,
          String(bundle.periodLabel || 'Periode Aktif'),
          req.user!.uid,
          req.user!.displayName,
          now
        );
        await insertPreviousContractsBatch(importId, bundle.previousContracts || []);
        await insertVisitsBatch(importId, bundle.visits || [], bundle.visitsPii);
        await insertKpiRecordsBatch(importId, bundle.kpiRecords || []);
        await insertQualityIssuesBatch(importId, bundle.qualityIssues || []);

        await writeServerAuditLog({
          actorUid: req.user!.uid,
          actorName: req.user!.displayName,
          actorRole: req.user!.role,
          action: 'IMPORT_EXCEL',
          resourceType: 'workbook_import',
          resourceId: importId,
          summary: `Impor data awal ${bundle.fileName} (${bundle.sheets?.length || 0} sheet, ${bundle.contracts.length} kontrak master ABR N, ${bundle.previousContracts?.length || 0} pembanding ABR N-1).`,
        });

        return bumpDataRevision();
      });

      res.status(201).json({ importId, revision });
    } catch (err) {
      console.error('Import error:', err);
      res.status(500).json({ error: 'Gagal menyimpan data impor awal ke database server.' });
    }
  });

  // Byte-budgeted paginated dataset reader (safe for Vercel 4.5 MB serverless response limit)
  app.get('/api/imports/:importId/dataset/part', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const importId = String(req.params.importId || '');
      const kind = String(req.query.kind || 'meta');
      const rawOffset = Number(req.query.offset ?? 0);
      const rawLimit = Number(req.query.limit ?? 400);
      const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;
      const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(Math.floor(rawLimit), 1000) : 400;

      const impRow = await dbGet<Record<string, unknown>>(
        `SELECT * FROM workbook_imports WHERE import_id = ?`,
        [importId]
      );
      if (!impRow) {
        res.status(404).json({ error: 'Arsip periode tidak ditemukan.' });
        return;
      }

      if (kind === 'meta') {
        res.json({
          importMeta: rowToImport(impRow),
          revision: await getDataRevision(),
          sheets: await loadSheetList(importId),
          counts: {
            summaryRows: await countTableRows('summary_rows', importId),
            contracts: await countTableRows('contracts', importId),
            previousContracts: await countTableRows('previous_contracts', importId),
            visits: await countTableRows('visits', importId),
            kpiRecords: await countTableRows('kpi_records', importId),
            qualityIssues: await countTableRows('quality_issues', importId),
          },
        });
        return;
      }

      if (!VALID_CHUNK_KINDS.has(kind)) {
        res.status(400).json({ error: 'Parameter kind tidak valid.' });
        return;
      }

      const allowPii = canAccessPii(req.user?.role);

      function trimToByteBudget<T, P = unknown>(
        rows: T[],
        total: number,
        getPii?: (item: T) => { key: string; value: P } | null
      ) {
        const outItems: T[] = [];
        const outPii: Record<string, P> | undefined = getPii ? {} : undefined;
        let usedBytes = 128;

        for (const item of rows) {
          let itemBytes = Buffer.byteLength(JSON.stringify(item), 'utf8') + 2;
          const piiEntry = getPii ? getPii(item) : null;
          if (piiEntry) {
            itemBytes +=
              Buffer.byteLength(JSON.stringify(piiEntry.key), 'utf8') +
              Buffer.byteLength(JSON.stringify(piiEntry.value), 'utf8') +
              4;
          }

          if (outItems.length > 0 && usedBytes + itemBytes > MAX_PART_RESPONSE_BYTES) {
            break;
          }
          outItems.push(item);
          if (piiEntry && outPii) {
            outPii[piiEntry.key] = piiEntry.value;
          }
          usedBytes += itemBytes;
        }

        const nextOffset = offset + outItems.length < total && outItems.length > 0 ? offset + outItems.length : null;
        return outPii
          ? { items: outItems, pii: outPii, nextOffset, total }
          : { items: outItems, nextOffset, total };
      }

      switch (kind) {
        case 'summaryRows': {
          const total = await countTableRows('summary_rows', importId);
          const rows = await dbAll<Record<string, unknown>>(
            `SELECT * FROM summary_rows WHERE import_id = ? ORDER BY row_id ASC LIMIT ? OFFSET ?`,
            [importId, limit, offset]
          );
          const items = rows.map((sr) => ({
            rowId: String(sr.row_id),
            importId: String(sr.import_id),
            sheetName: String(sr.sheet_name),
            rowIndex: Number(sr.row_index) || 0,
            values: JSON.parse(String(sr.values_json || '[]')),
            formulas: JSON.parse(String(sr.formulas_json || '[]')),
            hasError: Boolean(sr.has_error),
          }));
          res.json(trimToByteBudget(items, total));
          return;
        }
        case 'contracts': {
          const total = await countTableRows('contracts', importId);
          const rows = await dbAll<Record<string, unknown>>(
            `SELECT * FROM contracts WHERE import_id = ? ORDER BY contract_no ASC LIMIT ? OFFSET ?`,
            [importId, limit, offset]
          );
          const piiByContract = new Map<string, ReturnType<typeof rowToContractPii>>();
          if (allowPii) {
            for (const r of rows) {
              const p = rowToContractPii(r);
              piiByContract.set(p.contractKey, p);
            }
          }
          const items = rows.map(rowToContractOperational);
          res.json(
            trimToByteBudget(
              items,
              total,
              allowPii
                ? (op) => {
                    const p = piiByContract.get(op.contractKey);
                    return p ? { key: p.contractKey, value: p } : null;
                  }
                : undefined
            )
          );
          return;
        }
        case 'previousContracts': {
          const total = await countTableRows('previous_contracts', importId);
          const rows = await dbAll<{ payload_json: string }>(
            `SELECT payload_json FROM previous_contracts WHERE import_id = ? ORDER BY contract_key ASC LIMIT ? OFFSET ?`,
            [importId, limit, offset]
          );
          const items = rows.map((p) => JSON.parse(p.payload_json));
          res.json(trimToByteBudget(items, total));
          return;
        }
        case 'visits': {
          const total = await countTableRows('visits', importId);
          const rows = await dbAll<Record<string, unknown>>(
            `SELECT * FROM visits WHERE import_id = ? ORDER BY source_row ASC, visit_id ASC LIMIT ? OFFSET ?`,
            [importId, limit, offset]
          );
          const piiByVisit = new Map<string, ReturnType<typeof parseVisitPii>>();
          if (allowPii) {
            for (const vr of rows) {
              const vp = parseVisitPii(vr);
              if (vp) piiByVisit.set(vp.visitId, vp);
            }
          }
          const items = rows.map(rowToVisit);
          res.json(
            trimToByteBudget(
              items,
              total,
              allowPii
                ? (v) => {
                    const vp = piiByVisit.get(v.visitId);
                    return vp ? { key: vp.visitId, value: vp } : null;
                  }
                : undefined
            )
          );
          return;
        }
        case 'kpiRecords': {
          const total = await countTableRows('kpi_records', importId);
          const rows = await dbAll<{ payload_json: string }>(
            `SELECT payload_json FROM kpi_records WHERE import_id = ? ORDER BY kpi_id ASC LIMIT ? OFFSET ?`,
            [importId, limit, offset]
          );
          const items = rows.map((k) => JSON.parse(k.payload_json));
          res.json(trimToByteBudget(items, total));
          return;
        }
        case 'qualityIssues': {
          const total = await countTableRows('quality_issues', importId);
          const rows = await dbAll<{ payload_json: string }>(
            `SELECT payload_json FROM quality_issues WHERE import_id = ? ORDER BY issue_id ASC LIMIT ? OFFSET ?`,
            [importId, limit, offset]
          );
          const items = rows.map((q) => JSON.parse(q.payload_json));
          res.json(trimToByteBudget(items, total));
          return;
        }
      }
    } catch (err) {
      console.error('Dataset part error:', err);
      res.status(500).json({ error: 'Gagal memuat bagian data dari database server.' });
    }
  });

  app.get('/api/imports/:importId/dataset', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const importId = String(req.params.importId || '');
      const impRow = await dbGet<Record<string, unknown>>(
        `SELECT * FROM workbook_imports WHERE import_id = ?`,
        [importId]
      );
      if (!impRow) {
        res.status(404).json({ error: 'Arsip periode tidak ditemukan.' });
        return;
      }

      const allowPii = canAccessPii(req.user?.role);
      const sheets = await loadSheetList(importId);

      const sumRows = await dbAll<Record<string, unknown>>(
        `SELECT * FROM summary_rows WHERE import_id = ?`,
        [importId]
      );
      const summaryRows = sumRows.map((sr) => ({
        rowId: String(sr.row_id),
        importId: String(sr.import_id),
        sheetName: String(sr.sheet_name),
        rowIndex: Number(sr.row_index) || 0,
        values: JSON.parse(String(sr.values_json || '[]')),
        formulas: JSON.parse(String(sr.formulas_json || '[]')),
        hasError: Boolean(sr.has_error),
      }));

      const contractRows = await dbAll<Record<string, unknown>>(
        `SELECT * FROM contracts WHERE import_id = ? ORDER BY contract_no ASC`,
        [importId]
      );
      const contracts = contractRows.map(rowToContractOperational);
      const contractsPii: Record<string, ReturnType<typeof rowToContractPii>> = {};
      if (allowPii) {
        for (const r of contractRows) {
          const p = rowToContractPii(r);
          contractsPii[p.contractKey] = p;
        }
      }

      const prevRows = await dbAll<{ payload_json: string }>(
        `SELECT payload_json FROM previous_contracts WHERE import_id = ?`,
        [importId]
      );
      const previousContracts = prevRows.map((p) => JSON.parse(p.payload_json));

      const visitRows = await dbAll<Record<string, unknown>>(
        `SELECT * FROM visits WHERE import_id = ? ORDER BY source_row ASC`,
        [importId]
      );
      const visits = visitRows.map(rowToVisit);
      const visitsPii: Record<string, ReturnType<typeof parseVisitPii>> = {};
      if (allowPii) {
        for (const vr of visitRows) {
          const vp = parseVisitPii(vr);
          if (vp) visitsPii[vp.visitId] = vp;
        }
      }

      const kpiRows = await dbAll<{ payload_json: string }>(
        `SELECT payload_json FROM kpi_records WHERE import_id = ?`,
        [importId]
      );
      const kpiRecords = kpiRows.map((k) => JSON.parse(k.payload_json));

      const issueRows = await dbAll<{ payload_json: string }>(
        `SELECT payload_json FROM quality_issues WHERE import_id = ?`,
        [importId]
      );
      const qualityIssues = issueRows.map((q) => JSON.parse(q.payload_json));

      res.json({
        importMeta: rowToImport(impRow),
        revision: await getDataRevision(),
        sheets,
        summaryRows,
        contracts,
        contractsPii,
        previousContracts,
        visits,
        visitsPii,
        kpiRecords,
        qualityIssues,
      });
    } catch {
      res.status(500).json({ error: 'Gagal memuat data dari database server.' });
    }
  });

  app.delete('/api/imports/:importId', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!canImportData(req.user?.role)) {
      res.status(403).json({ error: 'Hanya Administrator atau Kepala Cabang yang dapat menghapus arsip impor.' });
      return;
    }
    try {
      const importId = String(req.params.importId || '');
      const existing = await dbGet<{ file_name: string }>(
        `SELECT file_name FROM workbook_imports WHERE import_id = ?`,
        [importId]
      );
      if (!existing) {
        res.status(404).json({ error: 'Arsip tidak ditemukan.' });
        return;
      }

      const revision = await withTransaction(async () => {
        await dbRun(`DELETE FROM workbook_imports WHERE import_id = ?`, [importId]);
        await writeServerAuditLog({
          actorUid: req.user!.uid,
          actorName: req.user!.displayName,
          actorRole: req.user!.role,
          action: 'DELETE_IMPORT',
          resourceType: 'workbook_import',
          resourceId: importId,
          summary: `Menghapus arsip periode ${existing.file_name}.`,
        });
        return bumpDataRevision();
      });
      res.json({ ok: true, revision });
    } catch {
      res.status(500).json({ error: 'Gagal menghapus arsip impor.' });
    }
  });

  // --- LIVE CONTRACT OPEN / EDIT ---
  app.post('/api/imports/:importId/contracts/:contractNo/open', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const importId = String(req.params.importId || '');
      const contractNo = decodeURIComponent(String(req.params.contractNo || '')).toUpperCase();
      const now = new Date().toISOString();
      await dbRun(
        `UPDATE contracts SET last_opened_at = ? WHERE import_id = ? AND contract_no = ?`,
        [now, importId, contractNo]
      );
      res.json({ ok: true, lastOpenedAt: now });
    } catch {
      res.status(500).json({ error: 'Gagal mencatat pembukaan kontrak.' });
    }
  });

  app.patch('/api/imports/:importId/contracts/:contractNo', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!canEditOperational(req.user?.role)) {
      res.status(403).json({ error: 'Peran Peninjau Terbatas tidak memiliki izin untuk mengubah data ABR N.' });
      return;
    }

    try {
      const importId = String(req.params.importId || '');
      const contractNo = decodeURIComponent(String(req.params.contractNo || '')).toUpperCase();
      const body = (req.body || {}) as {
        expectedVersion?: number;
        updates?: Record<string, unknown>;
        changeNote?: string;
        source?: ChangeSource;
        forceOverwrite?: boolean;
      };

      if (!body.updates || typeof body.updates !== 'object') {
        res.status(400).json({ error: 'Data pembaruan tidak valid.' });
        return;
      }

      const allowPii = canAccessPii(req.user?.role);
      const validation = validateContractUpdates(body.updates, allowPii);
      if (!validation.valid) {
        res.status(400).json({
          error: Object.values(validation.errors)[0] || 'Validasi data gagal.',
          fieldErrors: validation.errors,
        });
        return;
      }

      const cleanNote = String(body.changeNote || '').trim().slice(0, 500);
      const changeSource: ChangeSource =
        body.source === 'offline_sync' ? 'offline_sync' : 'web_update';

      const txResult = await withTransaction(async () => {
        const currentRow = await dbGet<Record<string, unknown>>(
          `SELECT * FROM contracts WHERE import_id = ? AND contract_no = ?`,
          [importId, contractNo]
        );

        if (!currentRow) {
          return { kind: 'not_found' as const };
        }

        const currentVersion = Number(currentRow.version) || 1;
        if (
          !body.forceOverwrite &&
          body.expectedVersion !== undefined &&
          Number(body.expectedVersion) !== currentVersion
        ) {
          return {
            kind: 'conflict' as const,
            serverSnapshot: {
              version: currentVersion,
              updatedByName: currentRow.updated_by_name ? String(currentRow.updated_by_name) : undefined,
              updatedAt: currentRow.updated_at ? String(currentRow.updated_at) : undefined,
              values: rowToEditableFlatObject(currentRow, allowPii),
            },
          };
        }

        const currentFlat = rowToEditableFlatObject(currentRow, allowPii);
        const diffs = computeFieldDiffs(currentFlat, validation.sanitized);

        if (diffs.length === 0) {
          return {
            kind: 'noop' as const,
            contract: rowToContractOperational(currentRow),
            pii: allowPii ? rowToContractPii(currentRow) : null,
            revision: await getDataRevision(),
          };
        }

        const setClauses: string[] = [];
        const params: SqlParam[] = [];

        for (const diff of diffs) {
          const col = FIELD_TO_COLUMN[diff.fieldName];
          if (!col) continue;
          setClauses.push(`${col} = ?`);
          const nextVal = validation.sanitized[diff.fieldName];
          params.push(nextVal === undefined ? null : nextVal);

          if (diff.fieldName === 'customerName' && typeof nextVal === 'string' && nextVal.trim()) {
            setClauses.push(`customer_initials = ?`);
            params.push(maskCustomerName(nextVal));
          }
        }

        const nextStatus = validation.sanitized.handlingStatus !== undefined
          ? String(validation.sanitized.handlingStatus || '')
          : String(currentRow.handling_status || '');
        if (/selesai|lunas|paid\s*off/i.test(nextStatus)) {
          setClauses.push(`is_paid_off = 1`);
        } else if (validation.sanitized.handlingStatus !== undefined) {
          const origStatus = String(currentRow.status_kontrak || '');
          const origPaid = /lunas|selesai|closed|paid\s*off/i.test(origStatus);
          setClauses.push(`is_paid_off = ?`);
          params.push(origPaid ? 1 : 0);
        }

        const now = new Date().toISOString();
        const nextVersion = currentVersion + 1;
        setClauses.push(`version = ?`, `updated_by_uid = ?`, `updated_by_name = ?`, `updated_at = ?`);
        params.push(nextVersion, req.user!.uid, req.user!.displayName, now);

        params.push(importId, contractNo);
        await dbRun(
          `UPDATE contracts SET ${setClauses.join(', ')} WHERE import_id = ? AND contract_no = ?`,
          params
        );

        for (const diff of diffs) {
          await dbRun(
            `INSERT INTO contract_change_history (
              import_id, contract_no, changed_by_uid, changed_by_name, changed_by_role,
              field_name, field_label, before_value, after_value, change_source, change_note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              importId,
              contractNo,
              req.user!.uid,
              req.user!.displayName,
              req.user!.role,
              diff.fieldName,
              FIELD_LABELS[diff.fieldName] || diff.fieldName,
              diff.beforeValue,
              diff.afterValue,
              changeSource,
              cleanNote || null,
              now,
            ]
          );
        }

        await writeServerAuditLog({
          actorUid: req.user!.uid,
          actorName: req.user!.displayName,
          actorRole: req.user!.role,
          action: 'UPDATE_CONTRACT',
          resourceType: 'contract',
          resourceId: contractNo,
          summary: `Memperbarui ${diffs.length} kolom pada kontrak ${contractNo} (${diffs.map((d) => FIELD_LABELS[d.fieldName] || d.fieldName).join(', ')}).`,
        });

        const revision = await bumpDataRevision();
        const updatedRow = await dbGet<Record<string, unknown>>(
          `SELECT * FROM contracts WHERE import_id = ? AND contract_no = ?`,
          [importId, contractNo]
        );

        return {
          kind: 'updated' as const,
          changedCount: diffs.length,
          contract: rowToContractOperational(updatedRow!),
          pii: allowPii ? rowToContractPii(updatedRow!) : null,
          revision,
        };
      });

      if (txResult.kind === 'not_found') {
        res.status(404).json({ error: `Kontrak ${contractNo} tidak ditemukan pada database pusat.` });
        return;
      }
      if (txResult.kind === 'conflict') {
        res.status(409).json({
          error: 'Data kontrak telah diperbarui lebih dulu oleh pengguna lain. Tinjau perbedaan sebelum menyimpan.',
          serverSnapshot: txResult.serverSnapshot,
        });
        return;
      }

      res.json(txResult);
    } catch (err) {
      console.error('Update contract error:', err);
      res.status(500).json({ error: 'Gagal menyimpan pembaruan kontrak ke database server.' });
    }
  });

  // --- IMMUTABLE CHANGE HISTORY & ROLLBACK ---
  app.get('/api/imports/:importId/history', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const importId = String(req.params.importId || '');
      const contractNo = String(req.query.contractNo || '').trim().toUpperCase();
      const search = String(req.query.q || '').trim().toUpperCase();
      const limit = Math.min(300, Math.max(20, Number(req.query.limit) || 120));

      let rows: Record<string, unknown>[];
      if (contractNo) {
        rows = await dbAll<Record<string, unknown>>(
          `SELECT * FROM contract_change_history
           WHERE import_id = ? AND contract_no = ?
           ORDER BY created_at DESC, id DESC
           LIMIT ?`,
          [importId, contractNo, limit]
        );
      } else if (search) {
        const pattern = `%${search}%`;
        rows = await dbAll<Record<string, unknown>>(
          `SELECT * FROM contract_change_history
           WHERE import_id = ? AND (
             UPPER(contract_no) LIKE ? OR
             UPPER(changed_by_name) LIKE ? OR
             UPPER(field_label) LIKE ? OR
             UPPER(COALESCE(change_note, '')) LIKE ?
           )
           ORDER BY created_at DESC, id DESC
           LIMIT ?`,
          [importId, pattern, pattern, pattern, pattern, limit]
        );
      } else {
        rows = await dbAll<Record<string, unknown>>(
          `SELECT * FROM contract_change_history
           WHERE import_id = ?
           ORDER BY created_at DESC, id DESC
           LIMIT ?`,
          [importId, limit]
        );
      }

      const allowPii = canAccessPii(req.user?.role);
      const history = rows.map((r) => {
        const h = rowToHistory(r);
        if (!allowPii && PII_EDIT_FIELDS.has(h.fieldName)) {
          return {
            ...h,
            beforeValue: h.beforeValue ? '[Dibatasi]' : null,
            afterValue: h.afterValue ? '[Dibatasi]' : null,
          };
        }
        return h;
      });

      res.json({ history });
    } catch {
      res.status(500).json({ error: 'Gagal memuat riwayat perubahan ABR N.' });
    }
  });

  app.post('/api/history/:id/revert', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!canRevertHistory(req.user?.role)) {
      res.status(403).json({ error: 'Hanya Administrator, Kepala Cabang, atau Kepala Unit yang dapat mengembalikan perubahan.' });
      return;
    }

    try {
      const historyId = Number(req.params.id);
      if (!Number.isInteger(historyId) || historyId <= 0) {
        res.status(400).json({ error: 'ID riwayat tidak valid.' });
        return;
      }

      const result = await withTransaction(async () => {
        const histRow = await dbGet<Record<string, unknown>>(
          `SELECT * FROM contract_change_history WHERE id = ?`,
          [historyId]
        );

        if (!histRow) {
          return { kind: 'not_found' as const };
        }

        const importId = String(histRow.import_id);
        const contractNo = String(histRow.contract_no);
        const fieldName = String(histRow.field_name);
        const col = FIELD_TO_COLUMN[fieldName];
        if (!col) {
          return { kind: 'invalid_field' as const };
        }

        const currentRow = await dbGet<Record<string, unknown>>(
          `SELECT * FROM contracts WHERE import_id = ? AND contract_no = ?`,
          [importId, contractNo]
        );

        if (!currentRow) {
          return { kind: 'contract_missing' as const };
        }

        const currentValRaw = currentRow[col];
        const currentValStr = currentValRaw === null || currentValRaw === undefined || currentValRaw === ''
          ? null
          : String(currentValRaw);

        const targetBeforeStr = histRow.before_value === null || histRow.before_value === undefined
          ? null
          : String(histRow.before_value);

        let restoredDbVal: string | number | null = targetBeforeStr;
        if (NUMERIC_FIELDS.has(fieldName)) {
          if (targetBeforeStr === null || targetBeforeStr === '') {
            restoredDbVal = null;
          } else {
            const parsedNum = Number(targetBeforeStr);
            restoredDbVal = Number.isFinite(parsedNum) ? parsedNum : null;
          }
        } else if (restoredDbVal === null) {
          restoredDbVal = '';
        }

        const now = new Date().toISOString();
        const nextVersion = (Number(currentRow.version) || 1) + 1;

        await dbRun(
          `UPDATE contracts
           SET ${col} = ?, version = ?, updated_by_uid = ?, updated_by_name = ?, updated_at = ?
           WHERE import_id = ? AND contract_no = ?`,
          [restoredDbVal, nextVersion, req.user!.uid, req.user!.displayName, now, importId, contractNo]
        );

        if (fieldName === 'customerName' && typeof restoredDbVal === 'string' && restoredDbVal.trim()) {
          await dbRun(
            `UPDATE contracts SET customer_initials = ? WHERE import_id = ? AND contract_no = ?`,
            [maskCustomerName(restoredDbVal), importId, contractNo]
          );
        }

        await dbRun(
          `INSERT INTO contract_change_history (
            import_id, contract_no, changed_by_uid, changed_by_name, changed_by_role,
            field_name, field_label, before_value, after_value, change_source,
            change_note, reverted_from_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'rollback', ?, ?, ?)`,
          [
            importId,
            contractNo,
            req.user!.uid,
            req.user!.displayName,
            req.user!.role,
            fieldName,
            FIELD_LABELS[fieldName] || fieldName,
            currentValStr,
            targetBeforeStr,
            `Pengembalian nilai dari riwayat #${historyId}`,
            historyId,
            now,
          ]
        );

        await writeServerAuditLog({
          actorUid: req.user!.uid,
          actorName: req.user!.displayName,
          actorRole: req.user!.role,
          action: 'ROLLBACK_CONTRACT',
          resourceType: 'contract',
          resourceId: contractNo,
          summary: `Mengembalikan kolom ${FIELD_LABELS[fieldName] || fieldName} pada ${contractNo} dari riwayat #${historyId}.`,
        });

        const revision = await bumpDataRevision();
        const updatedRow = await dbGet<Record<string, unknown>>(
          `SELECT * FROM contracts WHERE import_id = ? AND contract_no = ?`,
          [importId, contractNo]
        );
        return {
          kind: 'reverted' as const,
          contract: rowToContractOperational(updatedRow!),
          revision,
        };
      });

      if (result.kind === 'not_found') {
        res.status(404).json({ error: 'Entri riwayat tidak ditemukan.' });
        return;
      }
      if (result.kind === 'contract_missing') {
        res.status(404).json({ error: 'Kontrak terkait sudah tidak ada di database.' });
        return;
      }
      if (result.kind === 'invalid_field') {
        res.status(400).json({ error: 'Kolom pada riwayat tidak dapat dikembalikan.' });
        return;
      }

      res.json(result);
    } catch {
      res.status(500).json({ error: 'Gagal mengembalikan perubahan.' });
    }
  });

  // --- AUDIT LOGS ---
  app.get('/api/audit-logs', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!canViewAuditLogs(req.user?.role)) {
      res.status(403).json({ error: 'Peran akun Anda tidak dapat melihat audit log sistem.' });
      return;
    }
    try {
      const rows = await dbAll<Record<string, unknown>>(
        `SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 250`
      );
      res.json({
        logs: rows.map((r) => ({
          logId: String(r.log_id),
          actorUid: String(r.actor_uid),
          actorName: String(r.actor_name),
          actorRole: String(r.actor_role),
          action: String(r.action),
          resourceType: r.resource_type ? String(r.resource_type) : undefined,
          resourceId: r.resource_id ? String(r.resource_id) : undefined,
          summary: String(r.summary),
          timestamp: String(r.timestamp),
        })),
      });
    } catch {
      res.status(500).json({ error: 'Gagal memuat audit log sistem.' });
    }
  });

  app.post('/api/audit-logs', standardJson, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { action, resourceType, resourceId, summary } = (req.body || {}) as {
        action?: string;
        resourceType?: string;
        resourceId?: string;
        summary?: string;
      };
      if (!action || !summary) {
        res.status(400).json({ error: 'Data log tidak lengkap.' });
        return;
      }
      await writeServerAuditLog({
        actorUid: req.user!.uid,
        actorName: req.user!.displayName,
        actorRole: req.user!.role,
        action: String(action).slice(0, 60),
        resourceType: resourceType ? String(resourceType).slice(0, 60) : undefined,
        resourceId: resourceId ? String(resourceId).slice(0, 80) : undefined,
        summary: String(summary).slice(0, 400),
      });
      res.status(201).json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Gagal menulis audit log.' });
    }
  });

  // Unknown API route returns JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  return app;
}

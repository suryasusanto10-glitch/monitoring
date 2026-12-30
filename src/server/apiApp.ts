import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { db, bumpDataRevision, getDataRevision, withTransaction } from './db.ts';
import { seedInitialStaff } from './seedStaff.ts';
import {
  createSession,
  hashPassword,
  requireAuth,
  requireRole,
  revokeSession,
  rowToUserProfile,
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

export function createApiApp() {
  seedInitialStaff();
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const standardJson = express.json({ limit: '2mb' });
  const importJson = express.json({ limit: '50mb' });

  // Basic health probe
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, revision: getDataRevision() });
  });

  // --- AUTH ROUTES ---
  app.get('/api/auth/status', standardJson, (_req: Request, res: Response) => {
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as { cnt: number };
    const needsSetup = (countRow?.cnt || 0) === 0;
    res.json({ needsSetup });
  });

  app.post('/api/auth/setup', standardJson, (req: Request, res: Response) => {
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

      const result = withTransaction(() => {
        const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as { cnt: number };
        if ((countRow?.cnt || 0) > 0) {
          return null;
        }
        const uid = `usr_${crypto.randomBytes(6).toString('hex')}`;
        const now = new Date().toISOString();
        const passwordHash = hashPassword(cleanPass);
        db.prepare(`
          INSERT INTO users (uid, email, username, display_name, password_hash, role, status, collector_name, branch, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'admin', 'active', ?, 'Gresik', ?, ?)
        `).run(uid, `user:${cleanUsername}`, cleanUsername, cleanName, passwordHash, cleanName, now, now);

        const session = createSession(uid);
        writeServerAuditLog({
          actorUid: uid,
          actorName: cleanName,
          actorRole: 'admin',
          action: 'LOGIN',
          resourceType: 'user',
          resourceId: uid,
          summary: 'Inisialisasi akun Administrator pertama cabang Gresik.',
        });
        const userRow = db.prepare(`SELECT * FROM users WHERE uid = ?`).get(uid) as Record<string, unknown>;
        return { token: session.token, expiresAt: session.expiresAt, user: rowToUserProfile(userRow) };
      });

      if (!result) {
        res.status(409).json({ error: 'Akun staf sudah tersedia. Silakan masuk menggunakan username dan kata sandi Anda.' });
        return;
      }
      res.status(201).json(result);
    } catch {
      res.status(500).json({ error: 'Gagal menyiapkan akun Administrator.' });
    }
  });

  app.post('/api/auth/login', standardJson, (req: Request, res: Response) => {
    try {
      const { username, password } = (req.body || {}) as { username?: string; password?: string };
      const cleanUsername = String(username || '').trim().toLowerCase();
      const cleanPass = String(password || '');

      if (!cleanUsername || !cleanPass) {
        res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
        return;
      }

      const row = cleanUsername.includes('@')
        ? (db.prepare(`SELECT * FROM users WHERE LOWER(email) = ?`).get(cleanUsername) as Record<string, unknown> | undefined)
        : (db.prepare(`SELECT * FROM users WHERE LOWER(username) = ?`).get(cleanUsername) as Record<string, unknown> | undefined);
      if (!row || !verifyPassword(cleanPass, String(row.password_hash))) {
        res.status(401).json({ error: 'Username atau kata sandi tidak sesuai.' });
        return;
      }
      if (String(row.status) !== 'active') {
        res.status(403).json({ error: 'Akun Anda berstatus nonaktif. Hubungi Administrator.' });
        return;
      }

      const user = rowToUserProfile(row);
      const session = createSession(user.uid);
      writeServerAuditLog({
        actorUid: user.uid,
        actorName: user.displayName,
        actorRole: user.role,
        action: 'LOGIN',
        resourceType: 'session',
        summary: `Login ke sistem pusat (${user.role}).`,
      });
      res.json({ token: session.token, expiresAt: session.expiresAt, user });
    } catch {
      res.status(500).json({ error: 'Terjadi kesalahan saat memproses login.' });
    }
  });

  app.get('/api/auth/me', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user, revision: getDataRevision() });
  });

  app.post('/api/auth/logout', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.tokenHash) revokeSession(req.tokenHash);
    res.json({ ok: true });
  });

  // --- USERS & RBAC (Admin only) ---
  app.get('/api/users', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!canManageRoles(req.user?.role)) {
      res.json({ users: req.user ? [req.user] : [] });
      return;
    }
    const rows = db.prepare(`SELECT * FROM users ORDER BY created_at ASC`).all() as Record<string, unknown>[];
    res.json({ users: rows.map(rowToUserProfile) });
  });

  app.post('/api/users', standardJson, requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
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

      const existing = db
        .prepare(`SELECT uid FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?`)
        .get(cleanUsername, `user:${cleanUsername}`);
      if (existing) {
        res.status(409).json({ error: 'Username tersebut sudah terdaftar.' });
        return;
      }

      const uid = `usr_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO users (uid, email, username, display_name, password_hash, role, status, collector_name, branch, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'active', ?, 'Gresik', ?, ?)
      `).run(
        uid,
        `user:${cleanUsername}`,
        cleanUsername,
        cleanName,
        hashPassword(cleanPass),
        cleanRole,
        String(collectorName || cleanName).trim(),
        now,
        now
      );

      writeServerAuditLog({
        actorUid: req.user!.uid,
        actorName: req.user!.displayName,
        actorRole: req.user!.role,
        action: 'UPDATE_ROLE',
        resourceType: 'user',
        resourceId: uid,
        summary: `Menambahkan akun staf ${cleanName} (${cleanUsername}, ${cleanRole}).`,
      });

      const row = db.prepare(`SELECT * FROM users WHERE uid = ?`).get(uid) as Record<string, unknown>;
      res.status(201).json({ user: rowToUserProfile(row) });
    } catch {
      res.status(500).json({ error: 'Gagal menambahkan akun staf.' });
    }
  });

  app.patch('/api/users/:uid', standardJson, requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const targetUid = String(req.params.uid || '');
      const { role, status, collectorName, newPassword } = (req.body || {}) as {
        role?: string;
        status?: string;
        collectorName?: string;
        newPassword?: string;
      };
      const existing = db.prepare(`SELECT * FROM users WHERE uid = ?`).get(targetUid) as Record<string, unknown> | undefined;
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
        db.prepare(`
          UPDATE users SET role = ?, status = ?, collector_name = ?, password_hash = ?, updated_at = ?
          WHERE uid = ?
        `).run(nextRole, nextStatus, nextCollector, hashPassword(String(newPassword)), now, targetUid);
      } else {
        db.prepare(`
          UPDATE users SET role = ?, status = ?, collector_name = ?, updated_at = ?
          WHERE uid = ?
        `).run(nextRole, nextStatus, nextCollector, now, targetUid);
      }

      writeServerAuditLog({
        actorUid: req.user!.uid,
        actorName: req.user!.displayName,
        actorRole: req.user!.role,
        action: 'UPDATE_ROLE',
        resourceType: 'user',
        resourceId: targetUid,
        summary: `Memperbarui akses ${String(existing.display_name)}: peran ${nextRole}, status ${nextStatus}.`,
      });

      const updated = db.prepare(`SELECT * FROM users WHERE uid = ?`).get(targetUid) as Record<string, unknown>;
      res.json({ user: rowToUserProfile(updated) });
    } catch {
      res.status(500).json({ error: 'Gagal memperbarui pengguna.' });
    }
  });

  // --- DATASET REVISION & IMPORTS ---
  app.get('/api/dataset/revision', standardJson, requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const latest = db.prepare(`SELECT import_id FROM workbook_imports WHERE status != 'importing' ORDER BY imported_at DESC LIMIT 1`).get() as { import_id: string } | undefined;
    res.json({
      revision: getDataRevision(),
      latestImportId: latest?.import_id || '',
    });
  });

  app.get('/api/imports', standardJson, requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db.prepare(`SELECT * FROM workbook_imports WHERE status != 'importing' ORDER BY imported_at DESC`).all() as Record<string, unknown>[];
    res.json({ imports: rows.map(rowToImport), revision: getDataRevision() });
  });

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

  function insertWorkbookSheets(importId: string, sheets: ParsedWorkbookBundle['sheets']) {
    const insSheet = db.prepare(`
      INSERT OR REPLACE INTO workbook_sheets (
        import_id, sheet_id, sheet_name, category, row_count, col_count,
        headers_json, error_count, empty_cell_count, hidden_row_count,
        hidden_col_count, external_ref_count, parse_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of sheets || []) {
      insSheet.run(
        importId, s.sheetId, s.sheetName, s.category, s.rowCount, s.colCount,
        JSON.stringify(s.headers || []), s.errorCount, s.emptyCellCount,
        s.hiddenRowCount, s.hiddenColCount, s.externalRefCount, s.parseStatus
      );
    }
  }

  function insertSummaryRowsBatch(importId: string, rows: ParsedWorkbookBundle['summaryRows']) {
    const insSummary = db.prepare(`
      INSERT OR REPLACE INTO summary_rows (
        import_id, row_id, sheet_name, row_index, values_json, formulas_json, has_error
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const sr of rows || []) {
      insSummary.run(
        importId, sr.rowId, sr.sheetName, sr.rowIndex,
        JSON.stringify(sr.values || []), JSON.stringify(sr.formulas || []), sr.hasError ? 1 : 0
      );
    }
  }

  function insertContractsBatch(
    importId: string,
    contracts: ParsedWorkbookBundle['contracts'],
    contractsPii: ParsedWorkbookBundle['contractsPii'] | undefined,
    periodLabel: string,
    actorUid: string,
    actorName: string,
    now: string
  ) {
    const insContract = db.prepare(`
      INSERT OR REPLACE INTO contracts (
        import_id, contract_no, contract_key, customer_initials, customer_name,
        billing_address, phone, lkp_comments, employment_info, residence_status,
        period_label, product, customer_category, bucket_awal, bucket_aktual,
        bucket_prediksi, bucket_closing, os_pokok, os_pokok_awal, angs_tertunggak,
        amount_paid, overdue_days, od_prediksi, angsuran_ke, tenor, due_date,
        paid_date, paid_type, aro, arh, fac1, fac2, fa_cor, sc, collector,
        classification, delq_code, status_kontrak, status_pembayaran,
        kecamatan, kelurahan, handling_status, operational_update_date,
        officer_note, visit_result, follow_up_action, extra_note,
        source_sheet, has_duplicate, is_paid_off, version, updated_by_uid, updated_by_name, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        1, ?, ?, ?
      )
    `);
    for (const c of contracts) {
      const pii = contractsPii?.[c.contractKey];
      insContract.run(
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
        actorUid,
        actorName,
        now
      );
    }
  }

  function insertPreviousContractsBatch(importId: string, rows: ParsedWorkbookBundle['previousContracts']) {
    const insPrev = db.prepare(`
      INSERT OR REPLACE INTO previous_contracts (import_id, contract_key, contract_no, payload_json)
      VALUES (?, ?, ?, ?)
    `);
    for (const pc of rows || []) {
      insPrev.run(importId, pc.contractKey, String(pc.contractNo).toUpperCase(), JSON.stringify(pc));
    }
  }

  function insertVisitsBatch(
    importId: string,
    visits: ParsedWorkbookBundle['visits'],
    visitsPii: ParsedWorkbookBundle['visitsPii'] | undefined
  ) {
    const insVisit = db.prepare(`
      INSERT OR REPLACE INTO visits (
        import_id, visit_id, contract_no, visit_date, collector, kecamatan,
        lokasi_kunjungan, bertemu_dengan, status_konsumen, status_alamat,
        bukti_pembayaran, info_pekerjaan, kasus_utama, layak_wo,
        prediksi_penyelesaian, source_row, pii_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const v of visits || []) {
      const vPii = visitsPii?.[v.visitId];
      insVisit.run(
        importId, v.visitId, v.contractNo ?? null, v.visitDate ?? null, v.collector ?? null,
        v.kecamatan ?? null, v.lokasiKunjungan ?? null, v.bertemuDengan ?? null,
        v.statusKonsumen ?? null, v.statusAlamat ?? null, v.buktiPembayaran ?? null,
        v.infoPekerjaan ?? null, v.kasusUtama ?? null, v.layakWo ?? null,
        v.prediksiPenyelesaian ?? null, v.sourceRow || 0, vPii ? JSON.stringify(vPii) : null
      );
    }
  }

  function insertKpiRecordsBatch(importId: string, rows: ParsedWorkbookBundle['kpiRecords']) {
    const insKpi = db.prepare(`
      INSERT OR REPLACE INTO kpi_records (import_id, kpi_id, payload_json) VALUES (?, ?, ?)
    `);
    for (const k of rows || []) {
      insKpi.run(importId, k.kpiId, JSON.stringify(k));
    }
  }

  function insertQualityIssuesBatch(importId: string, rows: ParsedWorkbookBundle['qualityIssues']) {
    const insIssue = db.prepare(`
      INSERT OR REPLACE INTO quality_issues (import_id, issue_id, payload_json) VALUES (?, ?, ?)
    `);
    for (const qi of rows || []) {
      insIssue.run(importId, qi.issueId, JSON.stringify(qi));
    }
  }

  function loadSheetList(importId: string) {
    const sheetRows = db.prepare(`SELECT * FROM workbook_sheets WHERE import_id = ?`).all(importId) as Record<string, unknown>[];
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

  // Chunked import endpoints (safe for Vercel 4.5 MB serverless payload limit)
  app.post('/api/imports/start', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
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

      withTransaction(() => {
        db.prepare(`
          INSERT INTO workbook_imports (
            import_id, period_label, file_name, file_size_bytes, file_hash,
            sheet_count, total_contracts, total_visits, total_quality_issues,
            status, imported_by, imported_by_name, imported_at, reference_date
          ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 'importing', ?, ?, ?, ?)
        `).run(
          importId,
          String(periodLabel || 'Periode Aktif'),
          cleanFileName,
          Number(fileSizeBytes) || 0,
          String(fileHash || ''),
          safeSheets.length,
          req.user!.uid,
          req.user!.displayName,
          now,
          referenceDate || now.slice(0, 10)
        );

        insertWorkbookSheets(importId, safeSheets);
      });

      res.status(201).json({ importId });
    } catch (err) {
      console.error('Import start error:', err);
      res.status(500).json({ error: 'Gagal memulai sesi impor data awal ke database server.' });
    }
  });

  app.post('/api/imports/:importId/chunk', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!canImportData(req.user?.role)) {
      res.status(403).json({ error: 'Hanya Administrator atau Kepala Cabang yang dapat melakukan impor data awal Excel.' });
      return;
    }

    try {
      const importId = String(req.params.importId || '');
      const impRow = db.prepare(`SELECT status, period_label FROM workbook_imports WHERE import_id = ?`).get(importId) as
        | { status: string; period_label: string }
        | undefined;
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
      withTransaction(() => {
        switch (kind) {
          case 'summaryRows':
            insertSummaryRowsBatch(importId, items as ParsedWorkbookBundle['summaryRows']);
            break;
          case 'contracts':
            insertContractsBatch(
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
            insertPreviousContractsBatch(importId, items as ParsedWorkbookBundle['previousContracts']);
            break;
          case 'visits':
            insertVisitsBatch(
              importId,
              items as ParsedWorkbookBundle['visits'],
              piiMap as ParsedWorkbookBundle['visitsPii'] | undefined
            );
            break;
          case 'kpiRecords':
            insertKpiRecordsBatch(importId, items as ParsedWorkbookBundle['kpiRecords']);
            break;
          case 'qualityIssues':
            insertQualityIssuesBatch(importId, items as ParsedWorkbookBundle['qualityIssues']);
            break;
        }
      });

      res.json({ ok: true, inserted: items.length });
    } catch (err) {
      console.error('Import chunk error:', err);
      res.status(500).json({ error: 'Gagal menyimpan sebagian data impor ke database server.' });
    }
  });

  app.post('/api/imports/:importId/finalize', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!canImportData(req.user?.role)) {
      res.status(403).json({ error: 'Hanya Administrator atau Kepala Cabang yang dapat melakukan impor data awal Excel.' });
      return;
    }

    try {
      const importId = String(req.params.importId || '');
      const impRow = db.prepare(`SELECT status, file_name FROM workbook_imports WHERE import_id = ?`).get(importId) as
        | { status: string; file_name: string }
        | undefined;
      if (!impRow) {
        res.status(404).json({ error: 'Sesi impor tidak ditemukan.' });
        return;
      }
      if (impRow.status !== 'importing') {
        res.status(409).json({ error: 'Sesi impor ini sudah difinalisasi.' });
        return;
      }

      const result = withTransaction(() => {
        const countOf = (table: string) => {
          const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table} WHERE import_id = ?`).get(importId) as { cnt: number };
          return Number(row?.cnt) || 0;
        };
        const sheetCount = countOf('workbook_sheets');
        const totalContracts = countOf('contracts');
        const totalPrev = countOf('previous_contracts');
        const totalVisits = countOf('visits');
        const totalIssues = countOf('quality_issues');
        const status = totalIssues > 0 ? 'completed_with_warnings' : 'completed';

        db.prepare(`
          UPDATE workbook_imports
          SET sheet_count = ?, total_contracts = ?, total_visits = ?, total_quality_issues = ?, status = ?
          WHERE import_id = ?
        `).run(sheetCount, totalContracts, totalVisits, totalIssues, status, importId);

        writeServerAuditLog({
          actorUid: req.user!.uid,
          actorName: req.user!.displayName,
          actorRole: req.user!.role,
          action: 'IMPORT_EXCEL',
          resourceType: 'workbook_import',
          resourceId: importId,
          summary: `Impor data awal ${impRow.file_name} (${sheetCount} sheet, ${totalContracts} kontrak master ABR N, ${totalPrev} pembanding ABR N-1).`,
        });

        const revision = bumpDataRevision();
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

  app.post('/api/imports/commit', importJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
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

      const importId = `imp_${Date.now()}_${String(bundle.fileHash || 'xlsx').slice(0, 6)}`;
      const now = new Date().toISOString();
      const totalIssues = bundle.qualityIssues?.length || 0;
      const status = totalIssues > 0 ? 'completed_with_warnings' : 'completed';

      withTransaction(() => {
        db.prepare(`
          INSERT INTO workbook_imports (
            import_id, period_label, file_name, file_size_bytes, file_hash,
            sheet_count, total_contracts, total_visits, total_quality_issues,
            status, imported_by, imported_by_name, imported_at, reference_date
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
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
          bundle.referenceDate || now.slice(0, 10)
        );

        insertWorkbookSheets(importId, bundle.sheets || []);
        insertSummaryRowsBatch(importId, bundle.summaryRows || []);
        insertContractsBatch(
          importId,
          bundle.contracts,
          bundle.contractsPii,
          String(bundle.periodLabel || 'Periode Aktif'),
          req.user!.uid,
          req.user!.displayName,
          now
        );
        insertPreviousContractsBatch(importId, bundle.previousContracts || []);
        insertVisitsBatch(importId, bundle.visits || [], bundle.visitsPii);
        insertKpiRecordsBatch(importId, bundle.kpiRecords || []);
        insertQualityIssuesBatch(importId, bundle.qualityIssues || []);

        writeServerAuditLog({
          actorUid: req.user!.uid,
          actorName: req.user!.displayName,
          actorRole: req.user!.role,
          action: 'IMPORT_EXCEL',
          resourceType: 'workbook_import',
          resourceId: importId,
          summary: `Impor data awal ${bundle.fileName} (${bundle.sheets?.length || 0} sheet, ${bundle.contracts.length} kontrak master ABR N, ${bundle.previousContracts?.length || 0} pembanding ABR N-1).`,
        });

        bumpDataRevision();
      });

      res.status(201).json({ importId, revision: getDataRevision() });
    } catch (err) {
      console.error('Import error:', err);
      res.status(500).json({ error: 'Gagal menyimpan data impor awal ke database server.' });
    }
  });

  // Byte-budgeted paginated dataset reader (safe for Vercel 4.5 MB serverless response limit)
  app.get('/api/imports/:importId/dataset/part', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const importId = String(req.params.importId || '');
      const kind = String(req.query.kind || 'meta');
      const rawOffset = Number(req.query.offset ?? 0);
      const rawLimit = Number(req.query.limit ?? 400);
      const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;
      const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(Math.floor(rawLimit), 1000) : 400;

      const impRow = db.prepare(`SELECT * FROM workbook_imports WHERE import_id = ?`).get(importId) as Record<string, unknown> | undefined;
      if (!impRow) {
        res.status(404).json({ error: 'Arsip periode tidak ditemukan.' });
        return;
      }

      if (kind === 'meta') {
        const countOf = (table: string) => {
          const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table} WHERE import_id = ?`).get(importId) as { cnt: number };
          return Number(row?.cnt) || 0;
        };
        res.json({
          importMeta: rowToImport(impRow),
          revision: getDataRevision(),
          sheets: loadSheetList(importId),
          counts: {
            summaryRows: countOf('summary_rows'),
            contracts: countOf('contracts'),
            previousContracts: countOf('previous_contracts'),
            visits: countOf('visits'),
            kpiRecords: countOf('kpi_records'),
            qualityIssues: countOf('quality_issues'),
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
          const total = Number((db.prepare(`SELECT COUNT(*) AS cnt FROM summary_rows WHERE import_id = ?`).get(importId) as { cnt: number }).cnt) || 0;
          const rows = db.prepare(`SELECT * FROM summary_rows WHERE import_id = ? ORDER BY row_id ASC LIMIT ? OFFSET ?`).all(importId, limit, offset) as Record<string, unknown>[];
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
          const total = Number((db.prepare(`SELECT COUNT(*) AS cnt FROM contracts WHERE import_id = ?`).get(importId) as { cnt: number }).cnt) || 0;
          const rows = db.prepare(`SELECT * FROM contracts WHERE import_id = ? ORDER BY contract_no ASC LIMIT ? OFFSET ?`).all(importId, limit, offset) as Record<string, unknown>[];
          const piiByContract = new Map<string, ReturnType<typeof rowToContractPii>>();
          if (allowPii) {
            for (const r of rows) {
              const p = rowToContractPii(r);
              piiByContract.set(p.contractKey, p);
            }
          }
          const items = rows.map(rowToContractOperational);
          const out = trimToByteBudget(
            items,
            total,
            allowPii
              ? (op) => {
                  const p = piiByContract.get(op.contractKey);
                  return p ? { key: p.contractKey, value: p } : null;
                }
              : undefined
          );
          res.json(out);
          return;
        }
        case 'previousContracts': {
          const total = Number((db.prepare(`SELECT COUNT(*) AS cnt FROM previous_contracts WHERE import_id = ?`).get(importId) as { cnt: number }).cnt) || 0;
          const rows = db.prepare(`SELECT payload_json FROM previous_contracts WHERE import_id = ? ORDER BY contract_key ASC LIMIT ? OFFSET ?`).all(importId, limit, offset) as { payload_json: string }[];
          const items = rows.map((p) => JSON.parse(p.payload_json));
          res.json(trimToByteBudget(items, total));
          return;
        }
        case 'visits': {
          const total = Number((db.prepare(`SELECT COUNT(*) AS cnt FROM visits WHERE import_id = ?`).get(importId) as { cnt: number }).cnt) || 0;
          const rows = db.prepare(`SELECT * FROM visits WHERE import_id = ? ORDER BY source_row ASC, visit_id ASC LIMIT ? OFFSET ?`).all(importId, limit, offset) as Record<string, unknown>[];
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
          const total = Number((db.prepare(`SELECT COUNT(*) AS cnt FROM kpi_records WHERE import_id = ?`).get(importId) as { cnt: number }).cnt) || 0;
          const rows = db.prepare(`SELECT payload_json FROM kpi_records WHERE import_id = ? ORDER BY kpi_id ASC LIMIT ? OFFSET ?`).all(importId, limit, offset) as { payload_json: string }[];
          const items = rows.map((k) => JSON.parse(k.payload_json));
          res.json(trimToByteBudget(items, total));
          return;
        }
        case 'qualityIssues': {
          const total = Number((db.prepare(`SELECT COUNT(*) AS cnt FROM quality_issues WHERE import_id = ?`).get(importId) as { cnt: number }).cnt) || 0;
          const rows = db.prepare(`SELECT payload_json FROM quality_issues WHERE import_id = ? ORDER BY issue_id ASC LIMIT ? OFFSET ?`).all(importId, limit, offset) as { payload_json: string }[];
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

  app.get('/api/imports/:importId/dataset', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const importId = String(req.params.importId || '');
      const impRow = db.prepare(`SELECT * FROM workbook_imports WHERE import_id = ?`).get(importId) as Record<string, unknown> | undefined;
      if (!impRow) {
        res.status(404).json({ error: 'Arsip periode tidak ditemukan.' });
        return;
      }

      const allowPii = canAccessPii(req.user?.role);
      const sheets = loadSheetList(importId);

      const sumRows = db.prepare(`SELECT * FROM summary_rows WHERE import_id = ?`).all(importId) as Record<string, unknown>[];
      const summaryRows = sumRows.map((sr) => ({
        rowId: String(sr.row_id),
        importId: String(sr.import_id),
        sheetName: String(sr.sheet_name),
        rowIndex: Number(sr.row_index) || 0,
        values: JSON.parse(String(sr.values_json || '[]')),
        formulas: JSON.parse(String(sr.formulas_json || '[]')),
        hasError: Boolean(sr.has_error),
      }));

      const contractRows = db.prepare(`SELECT * FROM contracts WHERE import_id = ? ORDER BY contract_no ASC`).all(importId) as Record<string, unknown>[];
      const contracts = contractRows.map(rowToContractOperational);
      const contractsPii: Record<string, ReturnType<typeof rowToContractPii>> = {};
      if (allowPii) {
        for (const r of contractRows) {
          const p = rowToContractPii(r);
          contractsPii[p.contractKey] = p;
        }
      }

      const prevRows = db.prepare(`SELECT payload_json FROM previous_contracts WHERE import_id = ?`).all(importId) as { payload_json: string }[];
      const previousContracts = prevRows.map((p) => JSON.parse(p.payload_json));

      const visitRows = db.prepare(`SELECT * FROM visits WHERE import_id = ? ORDER BY source_row ASC`).all(importId) as Record<string, unknown>[];
      const visits = visitRows.map(rowToVisit);
      const visitsPii: Record<string, ReturnType<typeof parseVisitPii>> = {};
      if (allowPii) {
        for (const vr of visitRows) {
          const vp = parseVisitPii(vr);
          if (vp) visitsPii[vp.visitId] = vp;
        }
      }

      const kpiRows = db.prepare(`SELECT payload_json FROM kpi_records WHERE import_id = ?`).all(importId) as { payload_json: string }[];
      const kpiRecords = kpiRows.map((k) => JSON.parse(k.payload_json));

      const issueRows = db.prepare(`SELECT payload_json FROM quality_issues WHERE import_id = ?`).all(importId) as { payload_json: string }[];
      const qualityIssues = issueRows.map((q) => JSON.parse(q.payload_json));

      res.json({
        importMeta: rowToImport(impRow),
        revision: getDataRevision(),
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

  app.delete('/api/imports/:importId', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!canImportData(req.user?.role)) {
      res.status(403).json({ error: 'Hanya Administrator atau Kepala Cabang yang dapat menghapus arsip impor.' });
      return;
    }
    const importId = String(req.params.importId || '');
    const existing = db.prepare(`SELECT file_name FROM workbook_imports WHERE import_id = ?`).get(importId) as { file_name: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Arsip tidak ditemukan.' });
      return;
    }

    withTransaction(() => {
      db.prepare(`DELETE FROM workbook_imports WHERE import_id = ?`).run(importId);
      writeServerAuditLog({
        actorUid: req.user!.uid,
        actorName: req.user!.displayName,
        actorRole: req.user!.role,
        action: 'DELETE_IMPORT',
        resourceType: 'workbook_import',
        resourceId: importId,
        summary: `Menghapus arsip periode ${existing.file_name}.`,
      });
      bumpDataRevision();
    });
    res.json({ ok: true, revision: getDataRevision() });
  });

  // --- LIVE CONTRACT OPEN / EDIT ---
  app.post('/api/imports/:importId/contracts/:contractNo/open', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const importId = String(req.params.importId || '');
    const contractNo = decodeURIComponent(String(req.params.contractNo || '')).toUpperCase();
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE contracts SET last_opened_at = ? WHERE import_id = ? AND contract_no = ?
    `).run(now, importId, contractNo);
    res.json({ ok: true, lastOpenedAt: now });
  });

  app.patch('/api/imports/:importId/contracts/:contractNo', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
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

      const txResult = withTransaction(() => {
        const currentRow = db.prepare(`
          SELECT * FROM contracts WHERE import_id = ? AND contract_no = ?
        `).get(importId, contractNo) as Record<string, unknown> | undefined;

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
            revision: getDataRevision(),
          };
        }

        const setClauses: string[] = [];
        const params: (string | number | null)[] = [];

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
        db.prepare(`
          UPDATE contracts SET ${setClauses.join(', ')}
          WHERE import_id = ? AND contract_no = ?
        `).run(...params);

        const insHistory = db.prepare(`
          INSERT INTO contract_change_history (
            import_id, contract_no, changed_by_uid, changed_by_name, changed_by_role,
            field_name, field_label, before_value, after_value, change_source, change_note, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const diff of diffs) {
          insHistory.run(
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
            now
          );
        }

        writeServerAuditLog({
          actorUid: req.user!.uid,
          actorName: req.user!.displayName,
          actorRole: req.user!.role,
          action: 'UPDATE_CONTRACT',
          resourceType: 'contract',
          resourceId: contractNo,
          summary: `Memperbarui ${diffs.length} kolom pada kontrak ${contractNo} (${diffs.map((d) => FIELD_LABELS[d.fieldName] || d.fieldName).join(', ')}).`,
        });

        const revision = bumpDataRevision();
        const updatedRow = db.prepare(`
          SELECT * FROM contracts WHERE import_id = ? AND contract_no = ?
        `).get(importId, contractNo) as Record<string, unknown>;

        return {
          kind: 'updated' as const,
          changedCount: diffs.length,
          contract: rowToContractOperational(updatedRow),
          pii: allowPii ? rowToContractPii(updatedRow) : null,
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
  app.get('/api/imports/:importId/history', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const importId = String(req.params.importId || '');
      const contractNo = String(req.query.contractNo || '').trim().toUpperCase();
      const search = String(req.query.q || '').trim().toUpperCase();
      const limit = Math.min(300, Math.max(20, Number(req.query.limit) || 120));

      let rows: Record<string, unknown>[];
      if (contractNo) {
        rows = db.prepare(`
          SELECT * FROM contract_change_history
          WHERE import_id = ? AND contract_no = ?
          ORDER BY created_at DESC, id DESC
          LIMIT ?
        `).all(importId, contractNo, limit) as Record<string, unknown>[];
      } else if (search) {
        const pattern = `%${search}%`;
        rows = db.prepare(`
          SELECT * FROM contract_change_history
          WHERE import_id = ? AND (
            UPPER(contract_no) LIKE ? OR
            UPPER(changed_by_name) LIKE ? OR
            UPPER(field_label) LIKE ? OR
            UPPER(COALESCE(change_note, '')) LIKE ?
          )
          ORDER BY created_at DESC, id DESC
          LIMIT ?
        `).all(importId, pattern, pattern, pattern, pattern, limit) as Record<string, unknown>[];
      } else {
        rows = db.prepare(`
          SELECT * FROM contract_change_history
          WHERE import_id = ?
          ORDER BY created_at DESC, id DESC
          LIMIT ?
        `).all(importId, limit) as Record<string, unknown>[];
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

  app.post('/api/history/:id/revert', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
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

      const result = withTransaction(() => {
        const histRow = db.prepare(`
          SELECT * FROM contract_change_history WHERE id = ?
        `).get(historyId) as Record<string, unknown> | undefined;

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

        const currentRow = db.prepare(`
          SELECT * FROM contracts WHERE import_id = ? AND contract_no = ?
        `).get(importId, contractNo) as Record<string, unknown> | undefined;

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

        db.prepare(`
          UPDATE contracts
          SET ${col} = ?, version = ?, updated_by_uid = ?, updated_by_name = ?, updated_at = ?
          WHERE import_id = ? AND contract_no = ?
        `).run(restoredDbVal, nextVersion, req.user!.uid, req.user!.displayName, now, importId, contractNo);

        if (fieldName === 'customerName' && typeof restoredDbVal === 'string' && restoredDbVal.trim()) {
          db.prepare(`UPDATE contracts SET customer_initials = ? WHERE import_id = ? AND contract_no = ?`)
            .run(maskCustomerName(restoredDbVal), importId, contractNo);
        }

        db.prepare(`
          INSERT INTO contract_change_history (
            import_id, contract_no, changed_by_uid, changed_by_name, changed_by_role,
            field_name, field_label, before_value, after_value, change_source,
            change_note, reverted_from_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'rollback', ?, ?, ?)
        `).run(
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
          now
        );

        writeServerAuditLog({
          actorUid: req.user!.uid,
          actorName: req.user!.displayName,
          actorRole: req.user!.role,
          action: 'ROLLBACK_CONTRACT',
          resourceType: 'contract',
          resourceId: contractNo,
          summary: `Mengembalikan kolom ${FIELD_LABELS[fieldName] || fieldName} pada ${contractNo} dari riwayat #${historyId}.`,
        });

        const revision = bumpDataRevision();
        const updatedRow = db.prepare(`SELECT * FROM contracts WHERE import_id = ? AND contract_no = ?`).get(importId, contractNo) as Record<string, unknown>;
        return {
          kind: 'reverted' as const,
          contract: rowToContractOperational(updatedRow),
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
  app.get('/api/audit-logs', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!canViewAuditLogs(req.user?.role)) {
      res.status(403).json({ error: 'Peran akun Anda tidak dapat melihat audit log sistem.' });
      return;
    }
    const rows = db.prepare(`SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 250`).all() as Record<string, unknown>[];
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
  });

  app.post('/api/audit-logs', standardJson, requireAuth, (req: AuthenticatedRequest, res: Response) => {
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
    writeServerAuditLog({
      actorUid: req.user!.uid,
      actorName: req.user!.displayName,
      actorRole: req.user!.role,
      action: String(action).slice(0, 60),
      resourceType: resourceType ? String(resourceType).slice(0, 60) : undefined,
      resourceId: resourceId ? String(resourceId).slice(0, 80) : undefined,
      summary: String(summary).slice(0, 400),
    });
    res.status(201).json({ ok: true });
  });

  // Unknown API route returns JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });


  return app;
}

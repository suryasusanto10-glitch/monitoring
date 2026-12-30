import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg, { type Pool, type PoolClient } from 'pg';

export type SqlParam = string | number | boolean | null;

const INVALID_PG_HOSTS = new Set(['base', 'host', 'hostname', 'example.com']);

/**
 * Normalizes and validates a PostgreSQL connection URL.
 * Rejects placeholders or non-URL strings that cause `pg-connection-string`
 * to fall back to the bogus hostname `base` (`ENOTFOUND base`).
 */
export function normalizePostgresUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;

  // Strip accidental `VAR_NAME=` prefix
  value = value.replace(/^(DATABASE_URL|POSTGRES_URL|POSTGRES_PRISMA_URL|NEON_DATABASE_URL)\s*=\s*/i, '').trim();

  // Strip accidental Neon CLI copy prefix like `psql 'postgresql://...'`
  if (/^psql\s+/i.test(value)) {
    value = value.replace(/^psql\s+/i, '').trim();
  }

  // Strip matching outer quotes
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      return null;
    }
    const host = parsed.hostname.trim().toLowerCase();
    if (!host || INVALID_PG_HOSTS.has(host)) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

let warnedInvalidPgUrl = false;

function resolveActivePostgresUrl(): string | null {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.NEON_DATABASE_URL,
  ];
  for (const raw of candidates) {
    if (!raw || !raw.trim()) continue;
    const normalized = normalizePostgresUrl(raw);
    if (normalized) return normalized;
    if (!warnedInvalidPgUrl) {
      warnedInvalidPgUrl = true;
      console.warn('[db] Ignoring non-PostgreSQL or placeholder database URL; falling back to SQLite.');
    }
  }
  return null;
}

export const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

export function getDbDriver(): 'postgres' | 'sqlite' {
  return resolveActivePostgresUrl() ? 'postgres' : 'sqlite';
}

export function isEphemeralStorage(): boolean {
  return getDbDriver() === 'sqlite' && IS_SERVERLESS;
}

let sqliteDb: DatabaseSync | null = null;
let pgPool: Pool | null = null;
let pgPoolUrl: string | null = null;
let schemaReadyPromise: Promise<void> | null = null;
let sqliteTxChain: Promise<void> = Promise.resolve();

const pgTxStorage = new AsyncLocalStorage<PoolClient>();
const sqliteTxActive = new AsyncLocalStorage<boolean>();

function shouldUsePgSsl(url: string): boolean {
  if (/sslmode=disable/i.test(url)) return false;
  if (/localhost|127\.0\.0\.1/i.test(url)) return false;
  return true;
}

export function getSqliteDb(): DatabaseSync {
  if (!sqliteDb) {
    const dataDir = IS_SERVERLESS
      ? path.join(os.tmpdir(), 'gresik-data')
      : path.resolve(process.cwd(), 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    const dbPath = path.join(dataDir, 'gresik.sqlite');
    sqliteDb = new DatabaseSync(dbPath);
    sqliteDb.exec('PRAGMA journal_mode = WAL;');
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
    sqliteDb.exec('PRAGMA busy_timeout = 5000;');
  }
  return sqliteDb;
}

function getPgPool(): Pool {
  const url = resolveActivePostgresUrl();
  if (!url) {
    throw new Error('Valid PostgreSQL URL is not configured.');
  }
  if (!pgPool || pgPoolUrl !== url) {
    pgPoolUrl = url;
    pgPool = new pg.Pool({
      connectionString: url,
      max: IS_SERVERLESS ? 4 : 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      ssl: shouldUsePgSsl(url) ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pgPool;
}

/**
 * Converts `?` SQL placeholders into PostgreSQL `$1, $2, ...` placeholders
 * while leaving `?` characters inside single-quoted string literals untouched.
 */
export function toPgPlaceholders(sql: string): string {
  let out = '';
  let index = 1;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (ch === '?' && !inSingleQuote) {
      out += `$${index}`;
      index += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

const SQLITE_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    uid TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    username TEXT,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'kolektor',
    status TEXT NOT NULL DEFAULT 'active',
    collector_name TEXT DEFAULT '',
    branch TEXT DEFAULT 'Gresik',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meta_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workbook_imports (
    import_id TEXT PRIMARY KEY,
    period_label TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    file_hash TEXT,
    sheet_count INTEGER NOT NULL DEFAULT 0,
    total_contracts INTEGER NOT NULL DEFAULT 0,
    total_visits INTEGER NOT NULL DEFAULT 0,
    total_quality_issues INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    imported_by TEXT NOT NULL,
    imported_by_name TEXT,
    imported_at TEXT NOT NULL,
    reference_date TEXT
  );

  CREATE TABLE IF NOT EXISTS workbook_sheets (
    import_id TEXT NOT NULL,
    sheet_id TEXT NOT NULL,
    sheet_name TEXT NOT NULL,
    category TEXT NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    col_count INTEGER NOT NULL DEFAULT 0,
    headers_json TEXT NOT NULL DEFAULT '[]',
    error_count INTEGER NOT NULL DEFAULT 0,
    empty_cell_count INTEGER NOT NULL DEFAULT 0,
    hidden_row_count INTEGER NOT NULL DEFAULT 0,
    hidden_col_count INTEGER NOT NULL DEFAULT 0,
    external_ref_count INTEGER NOT NULL DEFAULT 0,
    parse_status TEXT NOT NULL,
    PRIMARY KEY (import_id, sheet_id),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS summary_rows (
    import_id TEXT NOT NULL,
    row_id TEXT NOT NULL,
    sheet_name TEXT NOT NULL,
    row_index INTEGER NOT NULL,
    values_json TEXT NOT NULL DEFAULT '[]',
    formulas_json TEXT NOT NULL DEFAULT '[]',
    has_error INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (import_id, row_id),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS contracts (
    import_id TEXT NOT NULL,
    contract_no TEXT NOT NULL,
    contract_key TEXT NOT NULL,
    customer_initials TEXT,
    customer_name TEXT,
    billing_address TEXT,
    phone TEXT,
    lkp_comments TEXT,
    employment_info TEXT,
    residence_status TEXT,
    period_label TEXT,
    product TEXT,
    customer_category TEXT,
    bucket_awal TEXT,
    bucket_aktual TEXT,
    bucket_prediksi TEXT,
    bucket_closing TEXT,
    os_pokok REAL,
    os_pokok_awal REAL,
    angs_tertunggak REAL,
    amount_paid REAL,
    overdue_days REAL,
    od_prediksi REAL,
    angsuran_ke REAL,
    tenor REAL,
    due_date TEXT,
    paid_date TEXT,
    paid_type TEXT,
    aro TEXT,
    arh TEXT,
    fac1 TEXT,
    fac2 TEXT,
    fa_cor TEXT,
    sc TEXT,
    collector TEXT,
    classification TEXT,
    delq_code TEXT,
    status_kontrak TEXT,
    status_pembayaran TEXT,
    kecamatan TEXT,
    kelurahan TEXT,
    handling_status TEXT,
    operational_update_date TEXT,
    officer_note TEXT,
    visit_result TEXT,
    follow_up_action TEXT,
    extra_note TEXT,
    source_sheet TEXT NOT NULL DEFAULT 'ABR N',
    has_duplicate INTEGER NOT NULL DEFAULT 0,
    is_paid_off INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    updated_by_uid TEXT,
    updated_by_name TEXT,
    updated_at TEXT,
    last_opened_at TEXT,
    PRIMARY KEY (import_id, contract_no),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_contracts_lookup
    ON contracts(import_id, collector, bucket_aktual);
  CREATE INDEX IF NOT EXISTS idx_contracts_updated
    ON contracts(import_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS previous_contracts (
    import_id TEXT NOT NULL,
    contract_key TEXT NOT NULL,
    contract_no TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    PRIMARY KEY (import_id, contract_key),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS visits (
    import_id TEXT NOT NULL,
    visit_id TEXT NOT NULL,
    contract_no TEXT,
    visit_date TEXT,
    collector TEXT,
    kecamatan TEXT,
    lokasi_kunjungan TEXT,
    bertemu_dengan TEXT,
    status_konsumen TEXT,
    status_alamat TEXT,
    bukti_pembayaran TEXT,
    info_pekerjaan TEXT,
    kasus_utama TEXT,
    layak_wo TEXT,
    prediksi_penyelesaian TEXT,
    source_row INTEGER NOT NULL DEFAULT 0,
    pii_json TEXT,
    PRIMARY KEY (import_id, visit_id),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS kpi_records (
    import_id TEXT NOT NULL,
    kpi_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    PRIMARY KEY (import_id, kpi_id),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS quality_issues (
    import_id TEXT NOT NULL,
    issue_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    PRIMARY KEY (import_id, issue_id),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS contract_change_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    import_id TEXT NOT NULL,
    contract_no TEXT NOT NULL,
    changed_by_uid TEXT NOT NULL,
    changed_by_name TEXT NOT NULL,
    changed_by_role TEXT NOT NULL,
    field_name TEXT NOT NULL,
    field_label TEXT NOT NULL,
    before_value TEXT,
    after_value TEXT,
    change_source TEXT NOT NULL,
    change_note TEXT,
    reverted_from_id INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_history_import_created
    ON contract_change_history(import_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_history_contract
    ON contract_change_history(import_id, contract_no, created_at DESC);

  CREATE TABLE IF NOT EXISTS audit_logs (
    log_id TEXT PRIMARY KEY,
    actor_uid TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    resource_type TEXT,
    resource_id TEXT,
    summary TEXT NOT NULL,
    timestamp TEXT NOT NULL
  );
`;

const POSTGRES_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    uid TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    username TEXT,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'kolektor',
    status TEXT NOT NULL DEFAULT 'active',
    collector_name TEXT DEFAULT '',
    branch TEXT DEFAULT 'Gresik',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username);

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meta_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workbook_imports (
    import_id TEXT PRIMARY KEY,
    period_label TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL DEFAULT 0,
    file_hash TEXT,
    sheet_count INTEGER NOT NULL DEFAULT 0,
    total_contracts INTEGER NOT NULL DEFAULT 0,
    total_visits INTEGER NOT NULL DEFAULT 0,
    total_quality_issues INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    imported_by TEXT NOT NULL,
    imported_by_name TEXT,
    imported_at TEXT NOT NULL,
    reference_date TEXT
  );

  CREATE TABLE IF NOT EXISTS workbook_sheets (
    import_id TEXT NOT NULL,
    sheet_id TEXT NOT NULL,
    sheet_name TEXT NOT NULL,
    category TEXT NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    col_count INTEGER NOT NULL DEFAULT 0,
    headers_json TEXT NOT NULL DEFAULT '[]',
    error_count INTEGER NOT NULL DEFAULT 0,
    empty_cell_count INTEGER NOT NULL DEFAULT 0,
    hidden_row_count INTEGER NOT NULL DEFAULT 0,
    hidden_col_count INTEGER NOT NULL DEFAULT 0,
    external_ref_count INTEGER NOT NULL DEFAULT 0,
    parse_status TEXT NOT NULL,
    PRIMARY KEY (import_id, sheet_id),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS summary_rows (
    import_id TEXT NOT NULL,
    row_id TEXT NOT NULL,
    sheet_name TEXT NOT NULL,
    row_index INTEGER NOT NULL,
    values_json TEXT NOT NULL DEFAULT '[]',
    formulas_json TEXT NOT NULL DEFAULT '[]',
    has_error INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (import_id, row_id),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS contracts (
    import_id TEXT NOT NULL,
    contract_no TEXT NOT NULL,
    contract_key TEXT NOT NULL,
    customer_initials TEXT,
    customer_name TEXT,
    billing_address TEXT,
    phone TEXT,
    lkp_comments TEXT,
    employment_info TEXT,
    residence_status TEXT,
    period_label TEXT,
    product TEXT,
    customer_category TEXT,
    bucket_awal TEXT,
    bucket_aktual TEXT,
    bucket_prediksi TEXT,
    bucket_closing TEXT,
    os_pokok DOUBLE PRECISION,
    os_pokok_awal DOUBLE PRECISION,
    angs_tertunggak DOUBLE PRECISION,
    amount_paid DOUBLE PRECISION,
    overdue_days DOUBLE PRECISION,
    od_prediksi DOUBLE PRECISION,
    angsuran_ke DOUBLE PRECISION,
    tenor DOUBLE PRECISION,
    due_date TEXT,
    paid_date TEXT,
    paid_type TEXT,
    aro TEXT,
    arh TEXT,
    fac1 TEXT,
    fac2 TEXT,
    fa_cor TEXT,
    sc TEXT,
    collector TEXT,
    classification TEXT,
    delq_code TEXT,
    status_kontrak TEXT,
    status_pembayaran TEXT,
    kecamatan TEXT,
    kelurahan TEXT,
    handling_status TEXT,
    operational_update_date TEXT,
    officer_note TEXT,
    visit_result TEXT,
    follow_up_action TEXT,
    extra_note TEXT,
    source_sheet TEXT NOT NULL DEFAULT 'ABR N',
    has_duplicate INTEGER NOT NULL DEFAULT 0,
    is_paid_off INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    updated_by_uid TEXT,
    updated_by_name TEXT,
    updated_at TEXT,
    last_opened_at TEXT,
    PRIMARY KEY (import_id, contract_no),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_contracts_lookup
    ON contracts(import_id, collector, bucket_aktual);
  CREATE INDEX IF NOT EXISTS idx_contracts_updated
    ON contracts(import_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS previous_contracts (
    import_id TEXT NOT NULL,
    contract_key TEXT NOT NULL,
    contract_no TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    PRIMARY KEY (import_id, contract_key),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS visits (
    import_id TEXT NOT NULL,
    visit_id TEXT NOT NULL,
    contract_no TEXT,
    visit_date TEXT,
    collector TEXT,
    kecamatan TEXT,
    lokasi_kunjungan TEXT,
    bertemu_dengan TEXT,
    status_konsumen TEXT,
    status_alamat TEXT,
    bukti_pembayaran TEXT,
    info_pekerjaan TEXT,
    kasus_utama TEXT,
    layak_wo TEXT,
    prediksi_penyelesaian TEXT,
    source_row INTEGER NOT NULL DEFAULT 0,
    pii_json TEXT,
    PRIMARY KEY (import_id, visit_id),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS kpi_records (
    import_id TEXT NOT NULL,
    kpi_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    PRIMARY KEY (import_id, kpi_id),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS quality_issues (
    import_id TEXT NOT NULL,
    issue_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    PRIMARY KEY (import_id, issue_id),
    FOREIGN KEY (import_id) REFERENCES workbook_imports(import_id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS contract_change_history (
    id BIGSERIAL PRIMARY KEY,
    import_id TEXT NOT NULL,
    contract_no TEXT NOT NULL,
    changed_by_uid TEXT NOT NULL,
    changed_by_name TEXT NOT NULL,
    changed_by_role TEXT NOT NULL,
    field_name TEXT NOT NULL,
    field_label TEXT NOT NULL,
    before_value TEXT,
    after_value TEXT,
    change_source TEXT NOT NULL,
    change_note TEXT,
    reverted_from_id BIGINT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_history_import_created
    ON contract_change_history(import_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_history_contract
    ON contract_change_history(import_id, contract_no, created_at DESC);

  CREATE TABLE IF NOT EXISTS audit_logs (
    log_id TEXT PRIMARY KEY,
    actor_uid TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    resource_type TEXT,
    resource_id TEXT,
    summary TEXT NOT NULL,
    timestamp TEXT NOT NULL
  );
`;

export function ensureDbSchema(): Promise<void> {
  if (schemaReadyPromise) return schemaReadyPromise;
  schemaReadyPromise = (async () => {
    if (getDbDriver() === 'postgres') {
      const pool = getPgPool();
      await pool.query(POSTGRES_SCHEMA_SQL);
    } else {
      const db = getSqliteDb();
      db.exec(SQLITE_SCHEMA_SQL);
      const userCols = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
      if (!userCols.some((col) => col.name === 'username')) {
        db.exec(`ALTER TABLE users ADD COLUMN username TEXT;`);
      }
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username);`);
    }
  })().catch((err) => {
    schemaReadyPromise = null;
    throw err;
  });
  return schemaReadyPromise;
}

function normalizeSqliteParams(params: SqlParam[]): Array<string | number | null> {
  return params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p));
}

export async function dbGet<T = Record<string, unknown>>(
  sql: string,
  params: SqlParam[] = []
): Promise<T | undefined> {
  if (getDbDriver() === 'postgres') {
    const pgSql = toPgPlaceholders(sql);
    const client = pgTxStorage.getStore();
    const res = client
      ? await client.query(pgSql, params)
      : await getPgPool().query(pgSql, params);
    return (res.rows[0] as T | undefined) ?? undefined;
  }
  const db = getSqliteDb();
  return db.prepare(sql).get(...normalizeSqliteParams(params)) as T | undefined;
}

export async function dbAll<T = Record<string, unknown>>(
  sql: string,
  params: SqlParam[] = []
): Promise<T[]> {
  if (getDbDriver() === 'postgres') {
    const pgSql = toPgPlaceholders(sql);
    const client = pgTxStorage.getStore();
    const res = client
      ? await client.query(pgSql, params)
      : await getPgPool().query(pgSql, params);
    return res.rows as T[];
  }
  const db = getSqliteDb();
  return db.prepare(sql).all(...normalizeSqliteParams(params)) as T[];
}

export async function dbRun(sql: string, params: SqlParam[] = []): Promise<void> {
  if (getDbDriver() === 'postgres') {
    const pgSql = toPgPlaceholders(sql);
    const client = pgTxStorage.getStore();
    if (client) {
      await client.query(pgSql, params);
    } else {
      await getPgPool().query(pgSql, params);
    }
    return;
  }
  const db = getSqliteDb();
  db.prepare(sql).run(...normalizeSqliteParams(params));
}

/**
 * Multi-row parameterized insert helper so large Excel chunks commit rapidly over PostgreSQL.
 */
export async function dbRunBatchInsert(
  sqlPrefix: string,
  rowPlaceholder: string,
  rows: SqlParam[][],
  conflictClause: string,
  chunkSize = 50
): Promise<void> {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    const valuesSql = slice.map(() => rowPlaceholder).join(', ');
    const params: SqlParam[] = [];
    for (const r of slice) {
      for (const v of r) params.push(v);
    }
    await dbRun(`${sqlPrefix} VALUES ${valuesSql} ${conflictClause}`, params);
  }
}

export async function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  if (getDbDriver() === 'postgres') {
    const existingClient = pgTxStorage.getStore();
    if (existingClient) return fn();

    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const result = await pgTxStorage.run(client, fn);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  if (sqliteTxActive.getStore()) return fn();

  // Serialize async SQLite transactions so concurrent requests never collide on BEGIN IMMEDIATE.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const previous = sqliteTxChain;
  sqliteTxChain = previous.then(() => gate);
  await previous;

  const db = getSqliteDb();
  try {
    db.exec('BEGIN IMMEDIATE;');
    const result = await sqliteTxActive.run(true, fn);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback failure if SQLite already rolled back
    }
    throw err;
  } finally {
    release();
  }
}

export async function getDataRevision(): Promise<number> {
  const row = await dbGet<{ value: string }>(
    `SELECT value FROM meta_state WHERE key = 'data_revision'`
  );
  return row ? Number(row.value) || 0 : 0;
}

export async function bumpDataRevision(): Promise<number> {
  const next = (await getDataRevision()) + 1;
  await dbRun(
    `INSERT INTO meta_state (key, value) VALUES ('data_revision', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [String(next)]
  );
  return next;
}

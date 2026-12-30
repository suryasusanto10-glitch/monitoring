import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS
  ? path.join(os.tmpdir(), 'gresik-data')
  : path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'gresik.sqlite');

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

db.exec(`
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
`);

// Safe migration for pre-existing SQLite databases lacking the `username` column.
const userCols = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
if (!userCols.some((col) => col.name === 'username')) {
  db.exec(`ALTER TABLE users ADD COLUMN username TEXT;`);
}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username);`);

export function getDataRevision(): number {
  const row = db.prepare(`SELECT value FROM meta_state WHERE key = 'data_revision'`).get() as { value: string } | undefined;
  return row ? Number(row.value) || 0 : 0;
}

export function bumpDataRevision(): number {
  const next = getDataRevision() + 1;
  db.prepare(`
    INSERT INTO meta_state (key, value) VALUES ('data_revision', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(String(next));
  return next;
}

export function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

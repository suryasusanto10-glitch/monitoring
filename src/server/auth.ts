import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { dbGet, dbRun } from './db.ts';
import type { UserProfile, UserRole, UserStatus } from '../types/collection.ts';

export const SESSION_COOKIE_NAME = 'gresik_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  tokenHash?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const encoded = encodeURIComponent(token);
  const https = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encoded}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (https) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (https) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export async function createSession(uid: string): Promise<{ token: string; expiresAt: string }> {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + 1000 * SESSION_TTL_SECONDS);
  await dbRun(
    `INSERT INTO sessions (token_hash, uid, expires_at, created_at)
     VALUES (?, ?, ?, ?)`,
    [tokenHash, uid, expires.toISOString(), now.toISOString()]
  );
  return { token, expiresAt: expires.toISOString() };
}

export async function revokeSession(tokenHash: string): Promise<void> {
  await dbRun(`DELETE FROM sessions WHERE token_hash = ?`, [tokenHash]);
}

export function rowToUserProfile(row: Record<string, unknown>): UserProfile {
  const rawEmail = String(row.email || '');
  const username = row.username
    ? String(row.username)
    : rawEmail.startsWith('user:')
      ? rawEmail.slice('user:'.length)
      : rawEmail;
  return {
    uid: String(row.uid),
    username,
    email: rawEmail.startsWith('user:') ? undefined : rawEmail,
    displayName: String(row.display_name || ''),
    role: String(row.role || 'kolektor') as UserRole,
    status: String(row.status || 'active') as UserStatus,
    collectorName: row.collector_name ? String(row.collector_name) : '',
    branch: row.branch ? String(row.branch) : 'Gresik',
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function writeServerAuditLog(params: {
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  resourceType?: string;
  resourceId?: string;
  summary: string;
}): Promise<void> {
  const logId = `log_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  await dbRun(
    `INSERT INTO audit_logs (log_id, actor_uid, actor_name, actor_role, action, resource_type, resource_id, summary, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      logId,
      params.actorUid,
      params.actorName,
      params.actorRole,
      params.action,
      params.resourceType || null,
      params.resourceId || null,
      params.summary,
      new Date().toISOString(),
    ]
  );
}

function hasValidCookieCsrf(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    let token = '';
    let viaCookie = false;

    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
      token = header.slice('Bearer '.length).trim();
    }

    if (!token) {
      const cookieToken = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
      if (cookieToken) {
        token = cookieToken;
        viaCookie = true;
      }
    }

    if (!token) {
      res.status(401).json({ error: 'Sesi login diperlukan. Silakan masuk terlebih dahulu.' });
      return;
    }

    if (viaCookie && !hasValidCookieCsrf(req)) {
      res.status(403).json({ error: 'Permintaan lintas situs ditolak.' });
      return;
    }

    const tokenHash = hashToken(token);
    const row = await dbGet<Record<string, unknown>>(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.uid = s.uid
       WHERE s.token_hash = ?`,
      [tokenHash]
    );

    if (!row) {
      res.status(401).json({ error: 'Sesi berakhir atau tidak ditemukan. Silakan masuk kembali.' });
      return;
    }

    if (Date.parse(String(row.expires_at)) < Date.now()) {
      await revokeSession(tokenHash);
      res.status(401).json({ error: 'Sesi telah kedaluwarsa. Silakan masuk kembali.' });
      return;
    }

    if (String(row.status) !== 'active') {
      res.status(403).json({ error: 'Akun Anda berstatus nonaktif. Hubungi Administrator.' });
      return;
    }

    req.user = rowToUserProfile(row);
    req.tokenHash = tokenHash;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(500).json({ error: 'Gagal memverifikasi sesi pada server.' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Sesi login diperlukan.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Peran akun Anda tidak memiliki izin untuk tindakan ini.' });
      return;
    }
    next();
  };
}

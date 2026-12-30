import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import type { UserProfile, UserRole, UserStatus } from '../types/collection.ts';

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

export function createSession(uid: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7); // 7 days
  db.prepare(`
    INSERT INTO sessions (token_hash, uid, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, uid, expires.toISOString(), now.toISOString());
  return { token, expiresAt: expires.toISOString() };
}

export function revokeSession(tokenHash: string): void {
  db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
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

export function writeServerAuditLog(params: {
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  resourceType?: string;
  resourceId?: string;
  summary: string;
}): void {
  const logId = `log_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  db.prepare(`
    INSERT INTO audit_logs (log_id, actor_uid, actor_name, actor_role, action, resource_type, resource_id, summary, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    logId,
    params.actorUid,
    params.actorName,
    params.actorRole,
    params.action,
    params.resourceType || null,
    params.resourceId || null,
    params.summary,
    new Date().toISOString()
  );
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi login diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token sesi tidak valid.' });
    return;
  }

  const tokenHash = hashToken(token);
  const row = db.prepare(`
    SELECT u.*, s.expires_at
    FROM sessions s
    JOIN users u ON u.uid = s.uid
    WHERE s.token_hash = ?
  `).get(tokenHash) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(401).json({ error: 'Sesi berakhir atau tidak ditemukan. Silakan masuk kembali.' });
    return;
  }

  if (Date.parse(String(row.expires_at)) < Date.now()) {
    revokeSession(tokenHash);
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

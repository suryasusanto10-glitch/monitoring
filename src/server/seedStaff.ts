import crypto from 'node:crypto';
import { dbGet, dbRun } from './db.ts';
import { hashPassword } from './auth.ts';
import type { UserRole } from '../types/collection.ts';

interface StaffSeedEntry {
  displayName: string;
  username: string;
  password: string;
  role: UserRole;
  collectorName: string;
}

// Initial branch staff accounts provided by the branch administrator.
// Passwords are stored server-side only and hashed with scrypt before saving to the database.
const INITIAL_STAFF: StaffSeedEntry[] = [
  { displayName: 'Maftuhin', username: 'maftuhin', password: 'P4xN8b', role: 'admin', collectorName: 'Maftuhin' },
  { displayName: 'Tirta Eka Prastyo', username: 'tirta.prastyo', password: 'R9cT3w', role: 'admin', collectorName: 'Tirta Eka Prastyo' },
  { displayName: 'Dimas Dwi Candra', username: 'dimas.candra', password: 'H6vL2k', role: 'kolektor', collectorName: 'Dimas Dwi Candra' },
  { displayName: 'Ady Nugroho Dwi Yulianto', username: 'ady.nugroho', password: 'B8qM5z', role: 'kolektor', collectorName: 'Ady Nugroho Dwi Yulianto' },
  { displayName: 'Muhammad Firman Saputra', username: 'muhammad.firman', password: 'W3jK7p', role: 'kolektor', collectorName: 'Muhammad Firman Saputra' },
  { displayName: 'Arfian Fansa Putra Pradana', username: 'arfian.pradana', password: 'N5rD9x', role: 'kolektor', collectorName: 'Arfian Fansa Putra Pradana' },
  { displayName: 'Rangga Adi Kusuma', username: 'rangga.kusuma', password: 'C2tY6m', role: 'kolektor', collectorName: 'Rangga Adi Kusuma' },
  { displayName: 'Syaiful Anam', username: 'syaiful.anam', password: 'F8pA4n', role: 'kolektor', collectorName: 'Syaiful Anam' },
  { displayName: 'Ahmad Dani Moh. Kholif', username: 'ahmad.dani', password: 'J3wR7c', role: 'kolektor', collectorName: 'Ahmad Dani Moh. Kholif' },
  { displayName: 'Muhammad Danial Danish', username: 'danial.danish', password: 'X6kB2q', role: 'kolektor', collectorName: 'Muhammad Danial Danish' },
  { displayName: 'Umul Sudarmaji', username: 'umul.sudarmaji', password: 'Z4nH8v', role: 'kolektor', collectorName: 'Umul Sudarmaji' },
];

export async function seedInitialStaff(): Promise<number> {
  let inserted = 0;
  const now = new Date().toISOString();

  for (const staff of INITIAL_STAFF) {
    const cleanUsername = staff.username.trim().toLowerCase();
    const existing = await dbGet<{ uid: string }>(
      `SELECT uid FROM users WHERE LOWER(username) = ?`,
      [cleanUsername]
    );
    if (existing) continue;

    // Legacy column `email` has UNIQUE NOT NULL; keep an internal non-email-login key there.
    const internalKey = `user:${cleanUsername}`;
    const uid = `usr_${crypto.createHash('sha256').update(cleanUsername).digest('hex').slice(0, 12)}`;
    const passwordHash = hashPassword(staff.password);
    await dbRun(
      `INSERT INTO users (
        uid, email, username, display_name, password_hash, role, status, collector_name, branch, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, 'active', ?, 'Gresik', ?, ?)
      ON CONFLICT (uid) DO NOTHING`,
      [
        uid,
        internalKey,
        cleanUsername,
        staff.displayName,
        passwordHash,
        staff.role,
        staff.collectorName,
        now,
        now,
      ]
    );
    inserted += 1;
  }

  return inserted;
}

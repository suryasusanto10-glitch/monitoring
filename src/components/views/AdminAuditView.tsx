import { useEffect, useState, type FormEvent } from 'react';
import { UserPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  apiCreateUser,
  apiGetAuditLogs,
  apiGetUsers,
  apiUpdateUser,
} from '../../lib/apiClient';
import { ROLE_LABELS, canManageRoles, canViewAuditLogs } from '../../lib/constants';
import { formatDateTimeJakarta } from '../../lib/format';
import type { AuditLog, UserProfile, UserRole, UserStatus } from '../../types/collection';

export function AdminAuditView() {
  const { profile } = useApp();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('kolektor');
  const [newCollector, setNewCollector] = useState('');
  const [creating, setCreating] = useState(false);

  const allowManage = canManageRoles(profile?.role);
  const allowLogs = canViewAuditLogs(profile?.role);

  const loadData = async () => {
    setErrorMsg(null);
    try {
      const userRes = await apiGetUsers();
      setUsers(userRes.users);
      if (allowLogs) {
        const logRes = await apiGetAuditLogs();
        setLogs(logRes.logs);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data pengguna atau audit log.');
    }
  };

  useEffect(() => {
    void loadData();
  }, [profile?.uid]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setCreating(true);
    try {
      await apiCreateUser({
        displayName: newName.trim(),
        username: newUsername.trim(),
        password: newPass,
        role: newRole,
        collectorName: newCollector.trim(),
      });
      setNewName('');
      setNewUsername('');
      setNewPass('');
      setNewCollector('');
      setSuccessMsg('Akun staf berhasil ditambahkan ke server pusat.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambahkan akun staf.');
    } finally {
      setCreating(false);
    }
  };

  const handleRoleUpdate = async (u: UserProfile, role: UserRole, status: UserStatus) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await apiUpdateUser(u.uid, { role, status, collectorName: u.collectorName || '' });
      setSuccessMsg(`Hak akses ${u.displayName} diperbarui.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui peran pengguna.');
    }
  };

  return (
    <div className="space-y-6">
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
          {successMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {allowManage && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <UserPlus className="w-4 h-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-slate-900">Tambah Akun Staf Baru</h2>
          </div>
          <form onSubmit={(e) => void handleCreateUser(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nama lengkap staf"
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="Username (cth: budi.santoso)"
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="password"
              required
              minLength={6}
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="Kata sandi awal (min. 6)"
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 text-xs"
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-xs"
            >
              {Object.entries(ROLE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <button
              type="submit"
              disabled={creating}
              className="min-h-[44px] px-4 rounded-xl bg-[#0B1B32] text-white text-xs font-semibold hover:bg-[#132A4A] disabled:opacity-60"
            >
              {creating ? 'Menyimpan...' : 'Buat Akun'}
            </button>
          </form>
        </div>
      )}

      {/* Users & RBAC Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Daftar Akun &amp; Hak Akses Server</h2>
          <p className="text-xs text-slate-500">
            Seluruh izin akses divalidasi langsung di server pusat untuk setiap permintaan.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Nama</th>
                <th className="py-2.5 px-4 font-semibold">Username</th>
                <th className="py-2.5 px-4 font-semibold">Peran</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
                <th className="py-2.5 px-4 font-semibold">Edit ABR N</th>
                <th className="py-2.5 px-4 font-semibold">Akses PII</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf = u.uid === profile?.uid;
                const canEdit = u.role !== 'viewer';
                const pii = u.role === 'admin' || u.role === 'kacab' || u.role === 'kanit';
                return (
                  <tr key={u.uid}>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">{u.displayName}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">{u.username || u.email || '—'}</td>
                    <td className="py-2.5 px-4">
                      <select
                        aria-label={`Peran untuk ${u.displayName}`}
                        disabled={!allowManage || isSelf}
                        value={u.role}
                        onChange={(e) => void handleRoleUpdate(u, e.target.value as UserRole, u.status)}
                        className="h-9 px-2 text-xs border border-slate-200 rounded-lg bg-white disabled:opacity-60"
                      >
                        {Object.entries(ROLE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        aria-label={`Status untuk ${u.displayName}`}
                        disabled={!allowManage || isSelf}
                        value={u.status}
                        onChange={(e) => void handleRoleUpdate(u, u.role, e.target.value as UserStatus)}
                        className="h-9 px-2 text-xs border border-slate-200 rounded-lg bg-white disabled:opacity-60"
                      >
                        <option value="active">Aktif</option>
                        <option value="inactive">Nonaktif</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4">{canEdit ? 'Diizinkan' : 'Hanya Lihat'}</td>
                    <td className="py-2.5 px-4">{pii ? 'Diizinkan' : 'Dibatasi'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Logs */}
      {allowLogs && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Audit Log Aktivitas Server</h2>
            <p className="text-xs text-slate-500">Tercatat terpusat di database server (zona waktu Asia/Jakarta)</p>
          </div>
          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Waktu (WIB)</th>
                  <th className="py-2.5 px-4 font-semibold">Pengguna</th>
                  <th className="py-2.5 px-4 font-semibold">Peran</th>
                  <th className="py-2.5 px-4 font-semibold">Aksi</th>
                  <th className="py-2.5 px-4 font-semibold">Ringkasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Belum ada aktivitas tercatat.
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.logId || `${l.actorUid}_${l.action}`}>
                      <td className="py-2.5 px-4 font-mono whitespace-nowrap text-slate-500">
                        {formatDateTimeJakarta(l.timestamp)}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">{l.actorName}</td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{l.actorRole}</td>
                      <td className="py-2.5 px-4 font-mono text-[#0B1B32] whitespace-nowrap">{l.action}</td>
                      <td className="py-2.5 px-4 text-slate-600">{l.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

import type { OfflineDraft } from '../types/collection';

const DB_NAME = 'gresik_offline_drafts_v1';
const DB_VERSION = 1;
const STORE_DRAFTS = 'drafts';
const STORE_RECENT = 'recent_opened';

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS, { keyPath: 'draftId' });
      }
      if (!db.objectStoreNames.contains(STORE_RECENT)) {
        db.createObjectStore(STORE_RECENT, { keyPath: 'contractNo' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka penyimpanan draft offline.'));
  });
}

export async function listOfflineDrafts(): Promise<OfflineDraft[]> {
  try {
    const db = await openQueueDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, 'readonly');
      const req = tx.objectStore(STORE_DRAFTS).getAll();
      req.onsuccess = () => {
        const list = (req.result || []) as OfflineDraft[];
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveOfflineDraft(draft: OfflineDraft): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DRAFTS, 'readwrite');
    tx.objectStore(STORE_DRAFTS).put(draft);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeOfflineDraft(draftId: string): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DRAFTS, 'readwrite');
    tx.objectStore(STORE_DRAFTS).delete(draftId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export interface RecentOpenedEntry {
  contractNo: string;
  openedAt: string;
}

export async function recordRecentOpenedLocal(contractNo: string): Promise<void> {
  try {
    const db = await openQueueDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_RECENT, 'readwrite');
      tx.objectStore(STORE_RECENT).put({ contractNo, openedAt: new Date().toISOString() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

export async function listRecentOpenedLocal(): Promise<RecentOpenedEntry[]> {
  try {
    const db = await openQueueDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RECENT, 'readonly');
      const req = tx.objectStore(STORE_RECENT).getAll();
      req.onsuccess = () => {
        const list = (req.result || []) as RecentOpenedEntry[];
        list.sort((a, b) => b.openedAt.localeCompare(a.openedAt));
        resolve(list.slice(0, 30));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

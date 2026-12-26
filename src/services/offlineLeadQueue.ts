import type {
  AgentLeadSource,
  AgentLeadStage,
  AgentProduct,
  LeadSource,
} from '../types/agent';
import { getSupabaseAccessToken, getSupabaseConfig } from '../lib/supabaseConfig';

/**
 * Strictly per-user IndexedDB offline storage (TC25 & TC27).
 * - Never cached or intercepted by sw.js.
 * - lead_queue stores unsynced draft leads strictly scoped by ownerUserId.
 * - catalog_cache stores ONLY reference lookup lists (stages, products, sources)
 *   so Add Customer opens cleanly offline — NEVER leads or other users' data.
 */

const DB_NAME = 'leadtrack-offline-v1';
const DB_VERSION = 1;
const QUEUE_STORE = 'lead_queue';
const CATALOG_STORE = 'catalog_cache';

export type OfflineLeadStatus = 'pending' | 'duplicate_blocked' | 'error';

export interface OfflineLeadPayload {
  readonly prospectName: string;
  readonly mobileNumber: string;
  readonly productId: string;
  readonly stageId: string;
  readonly email?: string;
  readonly occupation?: string;
  readonly area?: string;
  readonly address?: string;
  readonly city?: string;
  readonly state?: string;
  readonly pinCode?: string;
  readonly leadSource: LeadSource;
  readonly expectedPremium: number;
  readonly dateOfBirth?: string;
  readonly notes?: string;
  readonly nextFollowUpDate?: string;
  readonly nextFollowUpTime?: string;
}

export interface QueuedOfflineLead {
  readonly clientRequestId: string;
  readonly ownerUserId: string;
  readonly doId: string;
  readonly payload: OfflineLeadPayload;
  readonly status: OfflineLeadStatus;
  readonly errorMessage: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CachedCatalog {
  readonly ownerUserId: string;
  readonly assignedDoId: string | null;
  readonly stages: readonly AgentLeadStage[];
  readonly products: readonly AgentProduct[];
  readonly leadSources: readonly AgentLeadSource[];
  readonly cachedAt: string;
}

export interface SyncBatchSummary {
  readonly synced: number;
  readonly alreadySynced: number;
  readonly duplicateBlocked: number;
  readonly keptForRetry: number;
  readonly message: string;
}

type SyncRpcResponse = {
  status?: 'synced' | 'already_synced' | 'duplicate_mobile';
  lead_id?: string | null;
  follow_up_id?: string | null;
  message?: string;
};

const listeners = new Set<() => void>();

function emitQueueChange(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeOfflineQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        const store = db.createObjectStore(QUEUE_STORE, { keyPath: 'clientRequestId' });
        store.createIndex('by_owner', 'ownerUserId', { unique: false });
      }
      if (!db.objectStoreNames.contains(CATALOG_STORE)) {
        db.createObjectStore(CATALOG_STORE, { keyPath: 'ownerUserId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open offline database.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

export async function saveCatalogCache(cache: Omit<CachedCatalog, 'cachedAt'>): Promise<void> {
  if (!cache.ownerUserId) return;
  try {
    const db = await openDb();
    const tx = db.transaction(CATALOG_STORE, 'readwrite');
    tx.objectStore(CATALOG_STORE).put({
      ...cache,
      cachedAt: new Date().toISOString(),
    });
    await txDone(tx);
    db.close();
  } catch {
    // Non-fatal: online flows continue normally
  }
}

export async function loadCatalogCache(ownerUserId: string): Promise<CachedCatalog | null> {
  if (!ownerUserId) return null;
  try {
    const db = await openDb();
    const tx = db.transaction(CATALOG_STORE, 'readonly');
    const result = await new Promise<CachedCatalog | undefined>((resolve, reject) => {
      const req = tx.objectStore(CATALOG_STORE).get(ownerUserId);
      req.onsuccess = () => resolve(req.result as CachedCatalog | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!result || result.ownerUserId !== ownerUserId) return null;
    return result;
  } catch {
    return null;
  }
}

export async function clearCatalogCacheForUser(ownerUserId: string): Promise<void> {
  if (!ownerUserId) return;
  try {
    const db = await openDb();
    const tx = db.transaction(CATALOG_STORE, 'readwrite');
    tx.objectStore(CATALOG_STORE).delete(ownerUserId);
    await txDone(tx);
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function listQueuedLeadsForUser(ownerUserId: string): Promise<readonly QueuedOfflineLead[]> {
  if (!ownerUserId) return [];
  try {
    const db = await openDb();
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    const index = tx.objectStore(QUEUE_STORE).index('by_owner');
    const rows = await new Promise<QueuedOfflineLead[]>((resolve, reject) => {
      const req = index.getAll(IDBKeyRange.only(ownerUserId));
      req.onsuccess = () => resolve((req.result as QueuedOfflineLead[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows
      .filter((r) => r.ownerUserId === ownerUserId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function getUnsyncedCountForUser(ownerUserId: string): Promise<number> {
  const rows = await listQueuedLeadsForUser(ownerUserId);
  return rows.length;
}

export async function enqueueOfflineLead(
  ownerUserId: string,
  doId: string,
  payload: OfflineLeadPayload
): Promise<QueuedOfflineLead> {
  const now = new Date().toISOString();
  const item: QueuedOfflineLead = {
    clientRequestId: generateUuid(),
    ownerUserId,
    doId,
    payload,
    status: 'pending',
    errorMessage: 'Saved offline on this device. Will sync automatically when online.',
    createdAt: now,
    updatedAt: now,
  };
  const db = await openDb();
  const tx = db.transaction(QUEUE_STORE, 'readwrite');
  tx.objectStore(QUEUE_STORE).put(item);
  await txDone(tx);
  db.close();
  emitQueueChange();
  return item;
}

export async function updateQueuedLead(
  ownerUserId: string,
  clientRequestId: string,
  patch: Partial<Pick<QueuedOfflineLead, 'payload' | 'status' | 'errorMessage'>>
): Promise<QueuedOfflineLead | null> {
  const db = await openDb();
  const tx = db.transaction(QUEUE_STORE, 'readwrite');
  const store = tx.objectStore(QUEUE_STORE);
  const existing = await new Promise<QueuedOfflineLead | undefined>((resolve, reject) => {
    const req = store.get(clientRequestId);
    req.onsuccess = () => resolve(req.result as QueuedOfflineLead | undefined);
    req.onerror = () => reject(req.error);
  });
  if (!existing || existing.ownerUserId !== ownerUserId) {
    db.close();
    return null;
  }
  const updated: QueuedOfflineLead = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  store.put(updated);
  await txDone(tx);
  db.close();
  emitQueueChange();
  return updated;
}

export async function discardQueuedLeadForUser(
  ownerUserId: string,
  clientRequestId: string
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(QUEUE_STORE, 'readwrite');
  const store = tx.objectStore(QUEUE_STORE);
  const existing = await new Promise<QueuedOfflineLead | undefined>((resolve, reject) => {
    const req = store.get(clientRequestId);
    req.onsuccess = () => resolve(req.result as QueuedOfflineLead | undefined);
    req.onerror = () => reject(req.error);
  });
  if (existing && existing.ownerUserId === ownerUserId) {
    store.delete(clientRequestId);
  }
  await txDone(tx);
  db.close();
  emitQueueChange();
}

export async function clearQueuedLeadsForUser(ownerUserId: string): Promise<void> {
  if (!ownerUserId) return;
  const rows = await listQueuedLeadsForUser(ownerUserId);
  if (rows.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(QUEUE_STORE, 'readwrite');
  const store = tx.objectStore(QUEUE_STORE);
  for (const row of rows) {
    if (row.ownerUserId === ownerUserId) {
      store.delete(row.clientRequestId);
    }
  }
  await txDone(tx);
  db.close();
  emitQueueChange();
}

async function checkLeadAlreadySyncedByRequestId(
  url: string,
  anonKey: string,
  accessToken: string,
  ownerUserId: string,
  clientRequestId: string
): Promise<boolean> {
  try {
    const res = await fetch(
      `${url}/rest/v1/leads?agent_id=eq.${encodeURIComponent(ownerUserId)}&client_request_id=eq.${encodeURIComponent(clientRequestId)}&select=id&limit=1`,
      {
        method: 'GET',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    if (!res.ok) return false;
    const rows = (await res.json()) as { id: string }[];
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return err instanceof TypeError;
}

/**
 * Syncs ONLY the currently authenticated user's queued leads using atomic
 * public.sync_offline_lead() RPC (idempotent by (agent_id, client_request_id)).
 * - Network error / 401 expired session / 5xx => kept as 'pending' for retry.
 * - Any 23505 => checks (agent_id, client_request_id) first before marking duplicate_blocked.
 * - Duplicate mobile => kept in queue as 'duplicate_blocked' so agent can correct or discard.
 */
export async function syncQueuedLeadsForUser(ownerUserId: string): Promise<SyncBatchSummary> {
  const queue = await listQueuedLeadsForUser(ownerUserId);
  const toTry = queue.filter((item) => item.status === 'pending' || item.status === 'error');
  if (toTry.length === 0) {
    const dupCount = queue.filter((item) => item.status === 'duplicate_blocked').length;
    return {
      synced: 0,
      alreadySynced: 0,
      duplicateBlocked: dupCount,
      keptForRetry: 0,
      message: dupCount > 0 ? `${dupCount} duplicate lead(s) need review.` : 'All leads are synced.',
    };
  }

  const config = getSupabaseConfig();
  const accessToken = getSupabaseAccessToken();
  if (!config.isConfigured || !accessToken) {
    return {
      synced: 0,
      alreadySynced: 0,
      duplicateBlocked: queue.filter((i) => i.status === 'duplicate_blocked').length,
      keptForRetry: toTry.length,
      message: 'Session expired or unavailable. Queued leads are kept safely for retry after signing in.',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      synced: 0,
      alreadySynced: 0,
      duplicateBlocked: queue.filter((i) => i.status === 'duplicate_blocked').length,
      keptForRetry: toTry.length,
      message: 'You are offline. Queued leads remain saved on this device.',
    };
  }

  let synced = 0;
  let alreadySynced = 0;
  let duplicateBlocked = 0;
  let keptForRetry = 0;

  for (const item of toTry) {
    try {
      const res = await fetch(`${config.url}/rest/v1/rpc/sync_offline_lead`, {
        method: 'POST',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_client_request_id: item.clientRequestId,
          p_prospect_name: item.payload.prospectName,
          p_mobile_number: item.payload.mobileNumber,
          p_product_id: item.payload.productId,
          p_stage_id: item.payload.stageId,
          p_email: item.payload.email?.trim() || null,
          p_occupation: item.payload.occupation?.trim() || null,
          p_area: item.payload.area?.trim() || null,
          p_address: item.payload.address?.trim() || null,
          p_city: item.payload.city?.trim() || null,
          p_state: item.payload.state?.trim() || null,
          p_pin_code: item.payload.pinCode?.trim() || null,
          p_lead_source: item.payload.leadSource,
          p_expected_premium: Number(item.payload.expectedPremium) || 0,
          p_date_of_birth: item.payload.dateOfBirth?.trim() || null,
          p_notes: item.payload.notes?.trim() || null,
          p_follow_up_date: item.payload.nextFollowUpDate?.trim() || null,
          p_follow_up_time: item.payload.nextFollowUpTime?.trim()
            ? `${item.payload.nextFollowUpTime.trim()}:00`.slice(0, 8)
            : '10:00:00',
        }),
      });

      if (res.status === 401 || res.status >= 500) {
        keptForRetry += 1;
        await updateQueuedLead(ownerUserId, item.clientRequestId, {
          status: 'pending',
          errorMessage:
            res.status === 401
              ? 'Session expired. Sign in again to retry syncing this lead.'
              : 'Temporary server error. Kept safely for retry.',
        });
        continue;
      }

      const raw = await res.text();
      let parsed: (SyncRpcResponse & { code?: string; message?: string }) | null = null;
      try {
        parsed = raw ? (JSON.parse(raw) as SyncRpcResponse & { code?: string; message?: string }) : null;
      } catch {
        parsed = null;
      }

      if (!res.ok) {
        // Explicit rule #2: On ANY 23505, check (agent_id, client_request_id) FIRST
        if (parsed?.code === '23505' || res.status === 409) {
          const exists = await checkLeadAlreadySyncedByRequestId(
            config.url,
            config.anonKey,
            accessToken,
            ownerUserId,
            item.clientRequestId
          );
          if (exists) {
            alreadySynced += 1;
            await discardQueuedLeadForUser(ownerUserId, item.clientRequestId);
            continue;
          }
          duplicateBlocked += 1;
          await updateQueuedLead(ownerUserId, item.clientRequestId, {
            status: 'duplicate_blocked',
            errorMessage:
              "Duplicate mobile number: a lead with this mobile already exists in your DO's team. Edit the mobile number to retry, or discard.",
          });
          continue;
        }

        keptForRetry += 1;
        await updateQueuedLead(ownerUserId, item.clientRequestId, {
          status: 'error',
          errorMessage: parsed?.message ?? `Sync failed (HTTP ${res.status}). Kept for retry.`,
        });
        continue;
      }

      if (parsed?.status === 'already_synced') {
        alreadySynced += 1;
        await discardQueuedLeadForUser(ownerUserId, item.clientRequestId);
      } else if (parsed?.status === 'duplicate_mobile') {
        // Double-check client_request_id just in case
        const exists = await checkLeadAlreadySyncedByRequestId(
          config.url,
          config.anonKey,
          accessToken,
          ownerUserId,
          item.clientRequestId
        );
        if (exists) {
          alreadySynced += 1;
          await discardQueuedLeadForUser(ownerUserId, item.clientRequestId);
        } else {
          duplicateBlocked += 1;
          await updateQueuedLead(ownerUserId, item.clientRequestId, {
            status: 'duplicate_blocked',
            errorMessage:
              parsed.message ??
              "Duplicate mobile number: a lead with this mobile already exists in your DO's team. Edit the mobile number to retry, or discard.",
          });
        }
      } else {
        synced += 1;
        await discardQueuedLeadForUser(ownerUserId, item.clientRequestId);
      }
    } catch {
      // Network drop / lost response: keep pending with the same clientRequestId so retry is exact-once
      keptForRetry += 1;
      await updateQueuedLead(ownerUserId, item.clientRequestId, {
        status: 'pending',
        errorMessage: 'Network error or lost response. Kept safely for automatic retry.',
      });
    }
  }

  const remainingDups = (await listQueuedLeadsForUser(ownerUserId)).filter(
    (r) => r.status === 'duplicate_blocked'
  ).length;

  const parts: string[] = [];
  if (synced > 0) parts.push(`${synced} synced`);
  if (alreadySynced > 0) parts.push(`${alreadySynced} already synced`);
  if (remainingDups > 0) parts.push(`${remainingDups} duplicate blocked`);
  if (keptForRetry > 0) parts.push(`${keptForRetry} kept for retry`);

  return {
    synced,
    alreadySynced,
    duplicateBlocked: remainingDups,
    keptForRetry,
    message: parts.length > 0 ? parts.join(' · ') : 'All leads are synced.',
  };
}

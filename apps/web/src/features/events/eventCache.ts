import type { EventSnapshot } from "@infant-time/supabase/supabaseRepository";

const storeName = "snapshots";
const ttl = 24 * 60 * 60 * 1000;
type CacheKey = [project: string, userId: string, babyId: string];
let opening: Promise<IDBDatabase> | undefined;

function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("infant-time-remote-events", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName).createIndex("expiresAt", "expiresAt");
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        opening = undefined;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Event cache unavailable"));
  }).catch((error) => {
    opening = undefined;
    throw error;
  });
  return opening;
}

// Enqueue transactions on the same connection in invocation order, including sign-out cleanup.
async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore, result: (value: T) => void) => void) {
  // A suspended WebView may leave IDB pending indefinitely. Queue cleanup even if
  // the caller's wait expires so it still runs when the transaction resumes.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), 350); });
  const operation = database().then((db) => new Promise<T | undefined>((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    let result: T | undefined;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
    action(transaction.objectStore(storeName), (value) => { result = value; });
  }));
  try {
    return await Promise.race([operation, timeout]);
  } catch {
    // Private browsing, quotas and storage eviction must not block remote reads or writes.
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export function readEventCache(key: CacheKey) {
  return transact<EventSnapshot>("readwrite", (store, result) => {
    const now = Date.now();
    const expired = store.index("expiresAt").openKeyCursor(IDBKeyRange.upperBound(now));
    expired.onsuccess = () => {
      const cursor = expired.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    const request = store.get(key);
    request.onsuccess = () => {
      const entry = request.result;
      if (entry?.expiresAt > now && Array.isArray(entry.snapshot?.events) &&
          entry.snapshot.versions && typeof entry.snapshot.versions === "object" &&
          entry.snapshot.events.every((event: { babyId?: string } | null) => event?.babyId === key[2])) {
        result(entry.snapshot);
      }
    };
  });
}

export function writeEventCache(key: CacheKey, snapshot: EventSnapshot) {
  return transact("readwrite", (store) => {
    store.put({ expiresAt: Date.now() + ttl, snapshot }, key);
  });
}

export function removeEventCache(key: CacheKey) {
  return transact("readwrite", (store) => { store.delete(key); });
}

export function pruneUserEventCache(project: string, userId: string, allowedBabyIds: string[] = []) {
  return transact("readwrite", (store) => {
    const range = IDBKeyRange.bound([project, userId], [project, userId, []]);
    if (!allowedBabyIds.length) {
      store.delete(range);
      return;
    }
    const allowed = new Set(allowedBabyIds);
    const request = store.openKeyCursor(range);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (!allowed.has((cursor.key as CacheKey)[2])) store.delete(cursor.primaryKey);
      cursor.continue();
    };
  });
}

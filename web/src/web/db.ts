// Tiny IndexedDB wrapper shared by the page and the service worker (sw.js mirrors DB_NAME,
// DB_VERSION and the store names). Stores:
//   kv      key -> value: settings, events (masked only), drill sessions
//   netlog  autoIncrement: every network request the page or the service worker made
export const DB_NAME = 'jaga'
export const DB_VERSION = 1

export interface NetEntry { id?: number; at: number; host: string; path: string; purpose: string; bytesOut: number; bytesIn: number; ok: boolean; by: 'page' | 'service worker' }

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
}

export function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION)
    r.onupgradeneeded = () => {
      const db = r.result
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
      if (!db.objectStoreNames.contains('netlog')) db.createObjectStore('netlog', { keyPath: 'id', autoIncrement: true })
    }
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}

export async function kvGetAll(db: IDBDatabase): Promise<Map<string, unknown>> {
  const tx = db.transaction('kv', 'readonly')
  const store = tx.objectStore('kv')
  const [keys, values] = await Promise.all([req(store.getAllKeys()), req(store.getAll())])
  return new Map(keys.map((k, i) => [String(k), values[i]]))
}

export function kvPut(db: IDBDatabase, key: string, value: unknown): Promise<unknown> {
  return req(db.transaction('kv', 'readwrite').objectStore('kv').put(value, key))
}

export function netAdd(db: IDBDatabase, e: NetEntry): Promise<unknown> {
  return req(db.transaction('netlog', 'readwrite').objectStore('netlog').add(e))
}

export function netAll(db: IDBDatabase): Promise<NetEntry[]> {
  return req(db.transaction('netlog', 'readonly').objectStore('netlog').getAll()) as Promise<NetEntry[]>
}

export async function clearAll(db: IDBDatabase): Promise<void> {
  const tx = db.transaction(['kv', 'netlog'], 'readwrite')
  tx.objectStore('kv').clear()
  tx.objectStore('netlog').clear()
  await new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error) })
}

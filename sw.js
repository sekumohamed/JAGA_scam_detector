// JAGA service worker (web-first, TBD-16). Built from web/sw/sw.js by the plugin in
// vite.config.ts, which fills in the list of app files. Three jobs:
//   1. offline: keep JAGA's own files in a cache and answer from it
//   2. Share to JAGA: receive text shared from WhatsApp or Messages (Web Share Target, POST) and
//      hand it to the page IN MEMORY, once. The text is never written to storage or sent anywhere.
//   3. receipt: log every request this worker sends to the network (IndexedDB "netlog"), so the
//      Privacy Receipt can list it.
const ASSETS = ["./","assets/browserBridge-DeFxq7Qx.js","assets/index-B1yEOHij.css","assets/index-DQQTd10l.js","assets/modelData-DVbQCVMG.js","assets/secondOpinion-DR84_Osm.js","icons/icon-192.png","icons/icon-512.png","icons/maskable-512.png","manifest.webmanifest"]
const VERSION = "bb92172c5693"
const CACHE = 'jaga-' + VERSION
const DB_NAME = 'jaga'          // same as web/src/web/db.ts
const DB_VERSION = 1

let shared = null               // text shared to JAGA, waiting for the page to take it
let sharedTaken = null

function openDb() {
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

async function logRequest(url, purpose, res) {
  try {
    const u = new URL(url)
    let bytes = 0
    try { bytes = (await res.clone().blob()).size } catch (e) { /* opaque */ }
    const db = await openDb()
    await new Promise((ok, fail) => {
      const tx = db.transaction('netlog', 'readwrite')
      tx.objectStore('netlog').add({ at: Date.now(), host: u.host, path: u.pathname, purpose, bytesOut: 0, bytesIn: bytes,
        ok: res.ok, by: 'service worker' })
      tx.oncomplete = ok
      tx.onerror = () => fail(tx.error)
    })
    const clients = await self.clients.matchAll({ includeUncontrolled: true })
    clients.forEach((c) => c.postMessage({ type: 'netlog' }))
  } catch (e) { /* logging must never break the app */ }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    for (const a of ASSETS) {
      const url = new URL(a, self.registration.scope).href
      const res = await fetch(new Request(url, { cache: 'reload' }))
      await logRequest(url, 'save an app file for offline use', res)
      if (res.ok) await cache.put(url, res)
    }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('jaga-') && k !== CACHE) await caches.delete(k)
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return            // JAGA requests nothing elsewhere

  if (req.method === 'POST' && url.pathname.endsWith('/share')) {
    event.respondWith((async () => {
      const form = await req.formData()
      const parts = ['title', 'text', 'url'].map((k) => form.get(k)).filter((v) => typeof v === 'string' && v.trim())
      const joined = parts.join('\n')
      // a signed hand-off from the JAGA phone app (masked text only) may be longer than a message
      shared = joined.startsWith('JAGA-HANDOFF/') ? joined.slice(0, 400000) : joined.slice(0, 4000)
      return Response.redirect(new URL('./#/check/shared', self.registration.scope).href, 303)
    })())
    // stay alive until the page takes the text, or 30 s; then forget it
    event.waitUntil(new Promise((resolve) => { sharedTaken = resolve; setTimeout(() => { shared = null; resolve() }, 30000) }))
    return
  }
  if (req.method !== 'GET') return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const key = req.mode === 'navigate' ? new URL('./', self.registration.scope).href : req.url
    const hit = await cache.match(key, { ignoreSearch: true })
    if (hit) return hit
    const res = await fetch(req)
    event.waitUntil(logRequest(req.url, req.mode === 'navigate' ? 'load the app page' : 'load an app file', res))
    return res
  })())
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'take-shared' && event.ports[0]) {
    event.ports[0].postMessage({ text: shared })
    shared = null
    if (sharedTaken) { sharedTaken(); sharedTaken = null }
  }
})

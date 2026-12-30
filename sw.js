// JAGA service worker (web-first, TBD-16). Built from web/sw/sw.js by the plugin in
// vite.config.ts, which fills in the list of app files. Three jobs:
//   1. offline: keep JAGA's own files in a cache and answer from it
//   2. Share to JAGA: receive text shared from WhatsApp or Messages (Web Share Target, POST) and
//      hand it to the page IN MEMORY, once. The text is never written to storage or sent anywhere.
//   3. receipt: log every request this worker sends to the network (IndexedDB "netlog"), so the
//      Privacy Receipt can list it.
const ASSETS = ["./","assets/browserBridge-DnCPpirj.js","assets/index-B1yEOHij.css","assets/index-BvR-W3sB.js","assets/modelData-DVbQCVMG.js","assets/preload-helper-zXA_Xm6D.js","assets/rolldown-runtime-BrYIpvk5.js","assets/secondOpinion-NABiUxup.js","assets/voice-DWen9OEf.js","icons/icon-192.png","icons/icon-512.png","icons/maskable-512.png","manifest.webmanifest"]
const VERSION = "a0dc8f2927e9"
const CACHE = 'jaga-' + VERSION
// Voice model files (about 70 MB) are not in ASSETS: they are saved here the first time the person
// checks a voice note, and kept across app updates while their file names stay the same.
const VOICE = 'jaga-voice'
const VOICE_FILES = ["assets/transformers.web-D7mhSAtC.js","assets/voiceDecoder-Bf9p4umw.js","assets/voiceEncoder-CT3f6Qa-.js","assets/voiceEngine-Cs8qFMPJ.js","assets/voiceText-53WnydRj.js"]
const isVoice = (p) => /\/assets\/(voice[A-Z]|transformers)[^/]*\.js$/.test(p)
const DB_NAME = 'jaga'          // same as web/src/web/db.ts
const DB_VERSION = 1

let shared = null               // text shared to JAGA, waiting for the page to take it
let sharedAudio = null          // a voice note shared to JAGA, in memory only, until the page takes it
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
    for (const k of await caches.keys()) if (k.startsWith('jaga-') && k !== CACHE && k !== VOICE) await caches.delete(k)
    // drop voice files that this version no longer uses
    const vc = await caches.open(VOICE)
    const used = new Set(VOICE_FILES.map((a) => new URL(a, self.registration.scope).pathname))
    for (const r of await vc.keys()) if (!used.has(new URL(r.url).pathname)) await vc.delete(r)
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
      const audio = form.get('audio')
      sharedAudio = audio && typeof audio !== 'string' && audio.size > 0 && audio.size <= 25000000 ? audio : null
      const parts = ['title', 'text', 'url'].map((k) => form.get(k)).filter((v) => typeof v === 'string' && v.trim())
      const joined = parts.join('\n')
      // a signed hand-off from the JAGA phone app (masked text only) may be longer than a message
      shared = joined.startsWith('JAGA-HANDOFF/') ? joined.slice(0, 400000) : joined.slice(0, 4000)
      return Response.redirect(new URL('./#/check/shared', self.registration.scope).href, 303)
    })())
    // stay alive until the page takes the text, or 30 s; then forget it
    event.waitUntil(new Promise((resolve) => { sharedTaken = resolve; setTimeout(() => { shared = null; sharedAudio = null; resolve() }, 30000) }))
    return
  }
  if (req.method !== 'GET') return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const key = req.mode === 'navigate' ? new URL('./', self.registration.scope).href : req.url
    const voice = isVoice(url.pathname)
    const hit = await (voice ? caches.open(VOICE) : Promise.resolve(cache)).then((c) => c.match(key, { ignoreSearch: true }))
    if (hit) return hit
    const res = await fetch(req)
    event.waitUntil(logRequest(req.url, voice ? 'load the voice model (once)' : req.mode === 'navigate' ? 'load the app page' : 'load an app file', res))
    if (voice && res.ok) event.waitUntil(caches.open(VOICE).then((c) => c.put(key, res.clone())))
    return res
  })())
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'take-shared' && event.ports[0]) {
    event.ports[0].postMessage({ text: shared, audio: sharedAudio })
    shared = null
    sharedAudio = null
    if (sharedTaken) { sharedTaken(); sharedTaken = null }
  }
})

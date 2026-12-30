// Voice-note check (REQ-INT-12/16, OPT-01): an audio file the person picks or shares is turned into
// text ON THIS DEVICE with Whisper tiny (OpenAI, made into ONNX by tools/make_whisper.py), then checked
// like any pasted message. No microphone, no call recording, no voiceprint: the audio is decoded in
// memory, transcribed, and the buffers are wiped; nothing of the audio is stored.
// The page can still open no connection (connect-src 'none'): model and engine bytes arrive inside
// JAGA's own lazily loaded files, and each is checked against MANIFEST.json before use.

export const VOICE_LANGS = ['en', 'ms'] as const

/** Bytes the first voice check loads (model + engine), from MANIFEST.json and the engine file. */
export async function voiceDownloadBytes(): Promise<number> {
  const { manifest } = await import('./voiceText')
  const files = manifest.files as Record<string, { bytes: number }>
  return Object.values(files).reduce((s, f) => s + f.bytes, 0) + ENGINE_BYTES
}
const ENGINE_BYTES = 12_000_000

function fromDataUrl(u: string): Uint8Array {
  const s = atob(u.slice(u.indexOf(',') + 1))
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

async function sha256(b: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', b as BufferSource)
  return Array.from(new Uint8Array(d), x => x.toString(16).padStart(2, '0')).join('')
}

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>
let asr: Promise<Asr> | null = null

/** Loads the engine and model once per page; progress 0..1 while the files load. */
export function loadVoice(progress?: (p: number) => void): Promise<Asr> {
  if (asr) return asr
  asr = (async () => {
    const [{ manifest, FILES }, enc, dec, eng] = await Promise.all([
      import('./voiceText'),
      import('./voiceEncoder').then(m => { progress?.(0.3); return m.default }),
      import('./voiceDecoder').then(m => { progress?.(0.8); return m.default }),
      import('./voiceEngine').then(m => m.default),
    ])
    const files = manifest.files as Record<string, { sha256: string }>
    const blobs: Record<string, Uint8Array> = {
      'onnx/encoder_model_quantized.onnx': fromDataUrl(enc),
      'onnx/decoder_model_merged_quantized.onnx': fromDataUrl(dec),
    }
    for (const [name, b] of Object.entries(blobs))
      if ((await sha256(b)) !== files[name].sha256) throw new Error('voice model check failed: ' + name)
    for (const [name, s] of Object.entries(FILES)) blobs[name] = new TextEncoder().encode(s)
    progress?.(0.9)

    const T = await import('@huggingface/transformers')
    const env = T.env
    env.allowRemoteModels = false
    env.allowLocalModels = true
    env.localModelPath = '/jaga-voice/'
    env.useBrowserCache = false
    env.useFSCache = false
    env.useWasmCache = false
    env.useCustomCache = true
    // Every model file is answered from memory; nothing is fetched.
    env.customCache = {
      match: async (key: string | Request) => {
        const k = typeof key === 'string' ? key : key.url
        const name = Object.keys(blobs).find(n => k.endsWith('/' + n))
        return name ? new Response(blobs[name] as BodyInit, { status: 200 }) : undefined
      },
      put: async () => undefined,
    }
    const onnx = env.backends.onnx as { wasm: Record<string, unknown> }
    onnx.wasm.wasmBinary = fromDataUrl(eng)
    // transformers.js points the engine at a CDN by default; JAGA's bundled copy is used instead
    delete onnx.wasm.wasmPaths
    onnx.wasm.numThreads = 1          // no cross-origin isolation on a static host
    onnx.wasm.proxy = false
    const p = await T.pipeline('automatic-speech-recognition', 'whisper-tiny', { device: 'wasm', dtype: 'q8' })
    progress?.(1)
    return p as unknown as Asr
  })()
  asr.catch(() => { asr = null })
  return asr
}

/** Decodes an audio file in memory to 16 kHz mono. The caller's file is not kept. */
export async function decodeAudio(file: Blob): Promise<Float32Array> {
  const buf = await file.arrayBuffer()
  const Ctx = window.OfflineAudioContext
  const probe = new AudioContext()
  let decoded: AudioBuffer
  try { decoded = await probe.decodeAudioData(buf) } finally { void probe.close() }
  const len = Math.ceil(decoded.duration * 16000)
  const off = new Ctx(1, Math.max(1, len), 16000)
  const src = off.createBufferSource()
  src.buffer = decoded
  src.connect(off.destination)
  src.start()
  const out = await off.startRendering()
  return out.getChannelData(0).slice()
}

export type Transcript = { text: string; seconds: number; tookMs: number }

/** Transcribes one voice note and wipes the audio from memory afterwards. */
/** Words Whisper tiny often mishears in Malaysian voice notes (the currency, mostly). */
export function fixUp(text: string): string {
  return text
    .replace(/(\d[\d,.]*)\s*(ring\s?(it|get|git|gate)|ringet)\b/gi, '$1 ringgit')
    .replace(/\bring\s?(it|git) malaysia\b/gi, 'ringgit Malaysia')
}

export async function transcribe(file: Blob, lang: (typeof VOICE_LANGS)[number], progress?: (p: number) => void): Promise<Transcript> {
  const run = await loadVoice(progress)
  const audio = await decodeAudio(file)
  const t0 = performance.now()
  try {
    const r = await run(audio, { chunk_length_s: 30, stride_length_s: 5, task: 'transcribe', language: lang === 'ms' ? 'malay' : 'english', return_timestamps: false })
    const text = fixUp((Array.isArray(r) ? r.map(x => x.text).join(' ') : r.text).replace(/\s+/g, ' ').trim())
    return { text, seconds: audio.length / 16000, tookMs: Math.round(performance.now() - t0) }
  } finally {
    audio.fill(0)                       // the audio is not kept, in storage or in memory
  }
}

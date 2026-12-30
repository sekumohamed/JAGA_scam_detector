import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// One build, two homes:
//   * the Android app bundles dist/web as assets and shows it in a WebView with no network port (D6)
//   * the browser (web-first, TBD-16) loads the same files as an installable offline web app
// The page itself opens no connections: the content policy below says connect-src 'none'.

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'", // the on-device voice check compiles its WebAssembly engine; no network is allowed either way
  "style-src 'self' 'unsafe-inline'", // React style attributes
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",               // no fetch, XHR, WebSocket or beacon: message text cannot leave
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ')

/** The share target accepts voice notes only once the voice check has passed its gate (voice-model/GATE.json). */
function voiceShare(): Plugin {
  return {
    name: 'jaga-voice-share',
    apply: 'build',
    writeBundle(opts) {
      const gate = JSON.parse(readFileSync(resolve(import.meta.dirname, 'voice-model/GATE.json'), 'utf-8'))
      if (gate.passed.length > 0 || process.env.VITE_VOICE_TEST === '1') return
      const f = join(opts.dir ?? '', 'manifest.webmanifest')
      const j = JSON.parse(readFileSync(f, 'utf-8'))
      delete j.share_target.params.files
      writeFileSync(f, JSON.stringify(j, null, 2) + '\n')
    },
  }
}

function publicFiles(dir: string, base = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? publicFiles(join(dir, d.name), `${base}${d.name}/`) : [`${base}${d.name}`])
}

/** `virtual:ort-wasm`: ONNX Runtime's WebAssembly engine as a base64 data URL (src/voice/voiceEngine.ts).
 *  The bundler's own ?inline does not handle .wasm files on Windows. */
function ortWasm(): Plugin {
  const id = 'virtual:ort-wasm'
  return {
    name: 'jaga-ort-wasm',
    resolveId: (s) => (s === id ? '\0' + id : null),
    load(s) {
      if (s !== '\0' + id) return null
      const b = readFileSync(resolve(import.meta.dirname, 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'))
      return `export default ${JSON.stringify('data:application/wasm;base64,' + b.toString('base64'))}`
    },
  }
}

/** Builds sw.js with the list of app files to keep offline, and adds the content policy. */
function jagaPwa(): Plugin {
  return {
    name: 'jaga-pwa',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
    generateBundle(_opts, bundle) {
      // Voice model files are big (about 70 MB): kept out of the offline list, loaded only when the
      // person first checks a voice note, then kept by the service worker (sw/sw.js, VOICE).
      const assets = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html' && !/^assets\/voice[A-Z]/.test(f) && !/^assets\/transformers/.test(f) && !/\.wasm$/.test(f)), ...publicFiles(resolve(import.meta.dirname, 'public'))].sort()
      const version = createHash('sha256').update(assets.join('\n')).digest('hex').slice(0, 12)
      const src = readFileSync(resolve(import.meta.dirname, 'sw/sw.js'), 'utf-8')
        .replace('__JAGA_ASSETS__', JSON.stringify(assets))
        .replace('__JAGA_VERSION__', JSON.stringify(version))
        .replace('__JAGA_VOICE__', JSON.stringify(Object.keys(bundle).filter((f) => /^assets\/(voice[A-Z]|transformers)/.test(f)).sort()))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src })
    },
  }
}

export default defineConfig({
  plugins: [react(), ortWasm(), jagaPwa(), voiceShare()],
  base: './',
  build: {
    outDir: process.env.VITE_VOICE_TEST === '1' ? 'dist/voicetest' : 'dist/web',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    sourcemap: false,
    modulePreload: { polyfill: false }, // the polyfill would use fetch()
    target: 'es2022',                   // top-level await in bridge.ts
  },
  server: { fs: { allow: ['..'] } },
  assetsInclude: ['**/*.bin', '**/*.onnx'], // model weights (rules/model, voice-model), imported with ?inline
  // The voice check runs ONNX Runtime's plain WebAssembly build (no WebGPU), fed from memory (src/voice).
  resolve: { alias: { 'onnxruntime-web/webgpu': 'onnxruntime-web/wasm' } },
})

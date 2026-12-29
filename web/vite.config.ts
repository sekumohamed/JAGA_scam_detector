import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// One build, two homes:
//   * the Android app bundles dist/web as assets and shows it in a WebView with no network port (D6)
//   * the browser (web-first, TBD-16) loads the same files as an installable offline web app
// The page itself opens no connections: the content policy below says connect-src 'none'.

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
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

function publicFiles(dir: string, base = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? publicFiles(join(dir, d.name), `${base}${d.name}/`) : [`${base}${d.name}`])
}

/** Builds sw.js with the list of app files to keep offline, and adds the content policy. */
function jagaPwa(): Plugin {
  return {
    name: 'jaga-pwa',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
    generateBundle(_opts, bundle) {
      const assets = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html'), ...publicFiles(resolve(import.meta.dirname, 'public'))].sort()
      const version = createHash('sha256').update(assets.join('\n')).digest('hex').slice(0, 12)
      const src = readFileSync(resolve(import.meta.dirname, 'sw/sw.js'), 'utf-8')
        .replace('__JAGA_ASSETS__', JSON.stringify(assets))
        .replace('__JAGA_VERSION__', JSON.stringify(version))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src })
    },
  }
}

export default defineConfig({
  plugins: [react(), jagaPwa()],
  base: './',
  build: {
    outDir: 'dist/web',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    sourcemap: false,
    modulePreload: { polyfill: false }, // the polyfill would use fetch()
    target: 'es2022',                   // top-level await in bridge.ts
  },
  server: { fs: { allow: ['..'] } },
  assetsInclude: ['**/*.bin'],          // the English beta model weights (rules/model), imported with ?inline
})

// The shipped English beta model (rules/model), bundled into the app: the page's content policy
// forbids fetch(), so the 384 KB of weights travel inside this lazily loaded module and are checked
// against their SHA-256 before use (HashedClassifier.load).
import meta from '../../rules/model/jaga-clf.json'
import cal from '../../rules/model/conformal.json'
import binUrl from '../../rules/model/jaga-clf.bin?inline'

export { meta, cal }

export function weights(): Uint8Array {
  const s = atob(binUrl.slice(binUrl.indexOf(',') + 1))
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

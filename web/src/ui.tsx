import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { platform } from './bridge'
import { t, t as tr } from './i18n'
import type { Category, Lang, Span } from './types'

// ---------------- routing (hash based, so Android back works through WebView history) ----------------

export function useRoute(): string[] {
  const read = () => (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean)
  const [parts, setParts] = useState(read)
  useEffect(() => {
    const on = () => { setParts(read()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return parts
}

export const go = (path: string) => { location.hash = '#/' + path.replace(/^\//, '') }

// ---------------- formatting ----------------

export function fmtTime(t: number | null | undefined): string {
  if (!t) return '-'
  const d = new Date(t)
  const same = new Date().toDateString() === d.toDateString()
  return same
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export { CATEGORY_TITLE } from './categories'

const CATEGORY_SHORT: Record<Category, string> = {
  CRITICAL: 'Critical', HIGH: 'High', ELEVATED: 'Elevated', CAUTION: 'Caution', INSUFFICIENT: 'No signs',
}

export function CategoryChip({ category, small }: { category: Category | null; small?: boolean }) {
  const c = category ?? 'NONE'
  return <span className={`chip cat-${c.toLowerCase()} ${small ? 'chip-sm' : ''}`}>{t(category ? CATEGORY_SHORT[category] : 'Not analysed')}</span>
}

// ---------------- highlighted masked text ----------------

/** Renders masked text with rule evidence (strong) and warning-sign words (underlined). */
export function Highlighted({ text, evidence, signals = [], picked, onPick }: {
  text: string
  evidence: Span[]
  signals?: Span[]
  picked?: Set<number>
  onPick?: (cp: number) => void
}) {
  const cps = Array.from(text) // offsets are Unicode code points
  const ev = new Array<boolean>(cps.length).fill(false)
  const sg = new Array<boolean>(cps.length).fill(false)
  for (const [s, e] of evidence) for (let i = s; i < e && i < cps.length; i++) ev[i] = true
  for (const [s, e] of signals) for (let i = s; i < e && i < cps.length; i++) sg[i] = true

  if (onPick) {
    // spot-the-tactic: tap words; every word is one button
    const words: { s: number; e: number }[] = []
    let i = 0
    while (i < cps.length) {
      if (/\s/u.test(cps[i])) { i++; continue }
      const s = i
      while (i < cps.length && !/\s/u.test(cps[i])) i++
      words.push({ s, e: i })
    }
    const out: ReactNode[] = []
    let last = 0
    words.forEach(w => {
      if (w.s > last) out.push(cps.slice(last, w.s).join(''))
      const on = picked?.has(w.s)
      out.push(<button key={w.s} className={`word ${on ? 'word-on' : ''}`} onClick={() => onPick(w.s)}>{cps.slice(w.s, w.e).join('')}</button>)
      last = w.e
    })
    if (last < cps.length) out.push(cps.slice(last).join(''))
    return <p className="masked">{out}</p>
  }

  const out: ReactNode[] = []
  let i = 0
  while (i < cps.length) {
    const k = (ev[i] ? 2 : 0) + (sg[i] ? 1 : 0)
    let j = i
    while (j < cps.length && (ev[j] ? 2 : 0) + (sg[j] ? 1 : 0) === k) j++
    const s = cps.slice(i, j).join('')
    const body = withTags(s, i)
    out.push(k >= 2 ? <mark key={i} className="ev">{body}</mark> : k === 1 ? <span key={i} className="sig">{body}</span> : <Fragment key={i}>{body}</Fragment>)
    i = j
  }
  return <p className="masked">{out}</p>
}

/**
 * JAGA's own placeholders, drawn as chips so they cannot be mistaken for message text. The masker
 * gives any bracketed tag typed by the sender full-width brackets (TBD-24), so only these exact
 * ASCII tokens ever become chips.
 */
const TAGS: Record<string, string> = {
  '[URL]': 'link', '[PHONE]': 'phone no.', '[ACCOUNT]': 'account no.', '[CARD]': 'card no.',
  '[OTP]': 'code', '[EMAIL]': 'email', '[NUMBER]': 'number',
}
const TAG_RE = /\[(?:URL|PHONE|ACCOUNT|CARD|OTP|EMAIL|NUMBER)\]/g

export function Tag({ t }: { t: string }) {
  return <span className="jtag" role="img" aria-label={`${TAGS[t]} hidden by JAGA`} title={tr('Hidden by JAGA')}>{TAGS[t]}</span>
}

function withTags(s: string, key: number): ReactNode {
  const parts: ReactNode[] = []
  let last = 0
  for (const m of s.matchAll(TAG_RE)) {
    if (m.index! > last) parts.push(s.slice(last, m.index))
    parts.push(<Tag key={`${key}-${m.index}`} t={m[0]} />)
    last = m.index! + m[0].length
  }
  if (!parts.length) return s
  if (last < s.length) parts.push(s.slice(last))
  return parts
}

// ---------------- layout pieces ----------------

export function Shield({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="sg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5eead4" /><stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <path d="M16 2 4 6.5v8.2C4 22.4 9.2 28.3 16 30c6.8-1.7 12-7.6 12-15.3V6.5Z" fill="none" stroke="url(#sg)" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="m10.5 16 4 4 7-8" fill="none" stroke="url(#sg)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Header({ title, back }: { title?: string; back?: boolean }) {
  return (
    <header className="top">
      {back
        ? <button className="icon-btn" aria-label={t('Back')} onClick={() => history.length > 1 ? history.back() : go('')}>‹</button>
        : <span className="brand"><Shield /><span>{t('JAGA')}</span></span>}
      {title && <h1 className="top-title">{title}</h1>}
    </header>
  )
}

const NAV: { path: string; label: string; icon: string; web?: boolean; android?: boolean }[] = [
  { path: '', label: 'Home', icon: 'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z' },
  { path: 'check', label: 'Check', icon: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4', web: true },
  { path: 'history', label: 'History', icon: 'M12 7v5l3 2M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9Z' },
  { path: 'drill', label: 'Drill', icon: 'M8 5v14l11-7Z' },
  { path: 'ask', label: 'Ask', icon: 'M4 5h16v11H9l-5 4Zm5 5h.01M12 10h.01M15 10h.01' },
  { path: 'setup', label: 'Setup', android: true, icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2.2-1.3L14.4 3h-4l-.4 2.4a7.5 7.5 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2.2 1.3l.4 2.4h4l.4-2.4a7.5 7.5 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6a7.4 7.4 0 0 0 .1-1.3Z' },
]

export function BottomNav({ current }: { current: string }) {
  return (
    <nav className="bottom" aria-label={t('Main')}>
      {NAV.filter(n => platform === 'web' ? !n.android : !n.web).map(n => (
        <a key={n.path} href={'#/' + n.path} className={current === n.path ? 'on' : ''} aria-current={current === n.path ? 'page' : undefined}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={n.icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /></svg>
          <span>{t(n.label)}</span>
        </a>
      ))}
    </nav>
  )
}

export function LangToggle({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <div className="seg" role="group" aria-label={t('Language')}>
      {(['en', 'ms'] as Lang[]).map(l => (
        <button key={l} className={lang === l ? 'on' : ''} onClick={() => onChange(l)} aria-pressed={lang === l}>
          {l === 'en' ? 'English' : 'Bahasa Melayu'}
        </button>
      ))}
    </div>
  )
}

export function Card({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return onClick
    ? <button className={`card card-btn ${className}`} onClick={onClick}>{children}</button>
    : <section className={`card ${className}`}>{children}</section>
}

/** Shown when a new version of the installed web app has taken over: the open page still runs the old code. */
export function UpdateBanner() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const on = () => setReady(true)
    window.addEventListener('jaga-update-ready', on)
    return () => window.removeEventListener('jaga-update-ready', on)
  }, [])
  if (!ready) return null
  return (
    <div className="update-banner" role="status">
      <span>{t('A new version of JAGA is ready.')}</span>
      <button className="btn btn-primary" onClick={() => location.reload()}>{t('Reload')}</button>
    </div>
  )
}

export function Toast({ text }: { text: string | null }) {
  return text ? <div className="toast" role="status">{text}</div> : null
}

/** Polls a loader every few seconds and when the app comes back to the front. */
export function usePoll<T>(load: () => T, ms = 2500, deps: unknown[] = []): [T | null, () => void] {
  const [v, setV] = useState<T | null>(null)
  const refresh = () => { try { setV(load()) } catch { /* bridge missing */ } }
  useEffect(() => {
    refresh()
    const t = setInterval(refresh, ms)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return [v, refresh]
}

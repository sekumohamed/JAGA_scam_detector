import { api, platform } from './bridge'
import { caseReport, reportFileName } from './caseReport'
import type { EventDetail } from './types'

/** Saves (web) or shares (phone app) the report. Returns a short note for the screen. */
export function saveCaseReport(e: EventDetail): string {
  const text = caseReport(e, api.status().rulesVersion)
  const name = reportFileName(e)
  if (platform === 'android') {
    const r = api.shareReport(name, text)
    return r?.ok ? 'Choose where to save or send it.' : 'Could not open the share menu.'
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  api.recordExport(e.id, 'case-report')
  return `Saved as ${name} in your downloads.`
}

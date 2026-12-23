// Authored content bundled at build time. The same files feed the Python and Kotlin checks.
import drillJson from '../../rules/drill/scenarios.json'
import transferJson from '../../rules/templates/before_you_transfer.json'
import type { DrillFile, TransferTemplate } from './types'

export const DRILL = drillJson as unknown as DrillFile
export const TRANSFER = transferJson as unknown as TransferTemplate

/** The fictional SMS used for the recorded demo fallback (REQ-DRL-07). Its link can never work. */
export const SAMPLE_SMS = 'Bank Seroja: Your account has been suspended. Verify now at https://seroja-secure.invalid/login'

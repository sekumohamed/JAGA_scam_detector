// The voice check stays off until it passes its own test (owner, 30 Dec 2026; plan Phase 7: "each passes
// its own gate, or stays disabled"). voice-model/GATE.json is written only by tests/voice-gate.mjs from
// human-recorded voice notes; the app shows the voice check for the languages listed in "passed".
// VITE_VOICE_TEST=1 builds a copy with the gate open, used only by that test.
import gate from '../../voice-model/GATE.json'

export const VOICE_PASSED: readonly ('en' | 'ms')[] =
  import.meta.env.VITE_VOICE_TEST === '1' ? ['en', 'ms'] : (gate.passed as ('en' | 'ms')[]).filter((l) => l === 'en' || l === 'ms')
export const voiceOn = () => VOICE_PASSED.length > 0

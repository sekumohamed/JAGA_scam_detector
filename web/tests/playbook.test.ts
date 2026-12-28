import { describe, expect, it } from 'vitest'
import spec from '../../rules/spec/jaga-rules.json'
import { PLAYBOOK_STEP } from '../src/playbook'

describe('next steps on the message screen', () => {
  it('every playbook id in the rules has a plain step, so no raw id is shown', () => {
    const ids = new Set((spec as unknown as { rules: { playbook?: string }[] }).rules.map((r) => r.playbook).filter(Boolean) as string[])
    for (const id of ids) expect(PLAYBOOK_STEP[id], id).toMatch(/\w+ \w+/)
  })
})

import { describe, expect, it } from 'vitest'

import en from '#/i18n/locales/en'

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort()
}

describe('gateway translations', () => {
  it('summarize compaction and tool counts with their values', () => {
    const { summary } = en.gateway.profiles
    expect(placeholders(summary.compactionOn)).toEqual(['percent'])
    for (const key of ['toolsEnabled_one', 'toolsEnabled_other'] as const) {
      expect(placeholders(summary[key])).toEqual(['count'])
    }
  })
})

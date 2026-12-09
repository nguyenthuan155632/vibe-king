import { describe, expect, it } from 'vitest'
import { resources } from './resources'

function flatten(value: unknown, prefix = ''): Record<string, string> {
  if (typeof value === 'string') return { [prefix]: value }
  return Object.assign(
    {},
    ...Object.entries(value as Record<string, unknown>).map(([key, child]) =>
      flatten(child, prefix ? `${prefix}.${key}` : key),
    ),
  )
}

describe('all Studio translation resources', () => {
  const english = flatten(resources.en)

  it('has no empty translations', () => {
    expect(Object.keys(english).length).toBeGreaterThan(0)
    for (const [key, text] of Object.entries(english)) {
      expect(text.trim(), key).not.toBe('')
    }
  })
})

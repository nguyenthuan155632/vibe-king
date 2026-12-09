import { describe, expect, it } from 'vitest'

import {
  cleanVikingUri,
  isDirectorySemanticSidecarUri,
  retrievalResultNameFromUri,
} from '#/shared/lib/viking-uri'

describe('cleanVikingUri', () => {
  it('keeps spaces in direct viking uri values', () => {
    expect(
      cleanVikingUri(
        'viking://user/default/memories/events/2026/06/01/VibeKing Agent résumé café.md',
      ),
    ).toBe(
      'viking://user/default/memories/events/2026/06/01/VibeKing Agent résumé café.md',
    )
  })

  it('still extracts a uri from prose', () => {
    expect(cleanVikingUri('see viking://user/default/memory.md now')).toBe(
      'viking://user/default/memory.md',
    )
  })
})

describe('retrievalResultNameFromUri', () => {
  it.each(['.abstract.md', '.overview.md'])(
    'adds the summarized directory to %s results',
    (sidecar) => {
      const uri = `viking://resources/vibeking-release/${sidecar}`

      expect(isDirectorySemanticSidecarUri(uri)).toBe(true)
      expect(retrievalResultNameFromUri(uri)).toBe(
        `vibeking-release/${sidecar}`,
      )
    },
  )

  it('keeps ordinary result names unchanged', () => {
    expect(
      retrievalResultNameFromUri(
        'viking://resources/vibeking-release/README.md',
      ),
    ).toBe('README.md')
  })
})

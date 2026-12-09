import { describe, expect, it } from 'vitest'

import {
  cleanVibeUri,
  isDirectorySemanticSidecarUri,
  retrievalResultNameFromUri,
} from '#/shared/lib/vibe-uri'

describe('cleanVibeUri', () => {
  it('keeps spaces in direct vibe uri values', () => {
    expect(
      cleanVibeUri(
        'vibe://user/default/memories/events/2026/06/01/VibeKing Agent résumé café.md',
      ),
    ).toBe(
      'vibe://user/default/memories/events/2026/06/01/VibeKing Agent résumé café.md',
    )
  })

  it('still extracts a uri from prose', () => {
    expect(cleanVibeUri('see vibe://user/default/memory.md now')).toBe(
      'vibe://user/default/memory.md',
    )
  })
})

describe('retrievalResultNameFromUri', () => {
  it.each(['.abstract.md', '.overview.md'])(
    'adds the summarized directory to %s results',
    (sidecar) => {
      const uri = `vibe://resources/vibeking-release/${sidecar}`

      expect(isDirectorySemanticSidecarUri(uri)).toBe(true)
      expect(retrievalResultNameFromUri(uri)).toBe(
        `vibeking-release/${sidecar}`,
      )
    },
  )

  it('keeps ordinary result names unchanged', () => {
    expect(
      retrievalResultNameFromUri(
        'vibe://resources/vibeking-release/README.md',
      ),
    ).toBe('README.md')
  })
})

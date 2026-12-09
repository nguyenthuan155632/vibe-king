import { normalizeDirUri } from '#/shared/lib/vibe-uri'

import { KNOWN_VIBE_SCOPES } from '#/features/workbench/retrieval/constants/retrieval'
import type { RetrievalScope } from '#/features/workbench/retrieval/types/retrieval'

export function normalizeScopeInput(value: string): string | undefined {
  const trimmed = value.trim()
  if (!trimmed || trimmed === '/' || trimmed === 'vibe://') {
    return undefined
  }

  if (trimmed.startsWith('vibe://')) {
    return normalizeDirUri(trimmed)
  }

  const path = trimmed.replace(/^\/+/, '')
  if (!path) {
    return undefined
  }

  const [scope] = path.split('/')
  const scopedPath = KNOWN_VIBE_SCOPES.has(scope) ? path : `resources/${path}`
  return normalizeDirUri(`vibe://${scopedPath}`)
}

export function resolveScopeTargetUri(
  scope: RetrievalScope,
  customPathInput: string,
): string | undefined {
  if (scope === 'all') {
    return undefined
  }

  if (scope === 'resources') {
    return 'vibe://resources/'
  }

  return normalizeScopeInput(customPathInput)
}

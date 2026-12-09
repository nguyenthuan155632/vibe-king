import type { ConnectionDraft } from '#/features/connection/lib/types'
import { createApiKeyHeaders } from '#/shared/api/auth'
import type { ServerMode } from '#/shared/types/auth'

export function createConnectionHealthHeaders(
  connection: ConnectionDraft,
  credential: 'control' | 'data' = 'control',
  serverMode?: ServerMode,
): Record<string, string> {
  const headers: Record<string, string> = {}
  const apiKey =
    serverMode === 'trusted'
      ? connection.adminApiKey || connection.apiKey
      : credential === 'data'
        ? connection.apiKey
        : connection.adminApiKey || connection.apiKey
  if (!apiKey) return headers
  Object.assign(headers, createApiKeyHeaders(apiKey))
  const assertedIdentity = !(
    serverMode === 'trusted' && credential === 'control'
  )
  if (assertedIdentity && connection.accountId) {
    headers['X-VibeKing-Account'] = connection.accountId
  }
  if (assertedIdentity && connection.userId) {
    headers['X-VibeKing-User'] = connection.userId
  }
  return headers
}

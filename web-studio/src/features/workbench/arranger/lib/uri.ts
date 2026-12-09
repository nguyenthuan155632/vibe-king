import i18n from '#/i18n/core'

const VIBE_URI = /^vibe:\/\/([a-zA-Z0-9._-]+)(?:\/(.*))?$/

export const LIVE_CONTEXT_EXTENSION = '.md'

export function normalizeVibeUri(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  const match = VIBE_URI.exec(trimmed)
  if (!match || !match[1]) {
    throw new Error(i18n.t('arranger:validation.validVibeUri'))
  }

  const segments = (match[2] || '').split('/').filter(Boolean)
  if (segments.some((segment) => segment === '.' || segment === '..')) {
    throw new Error(i18n.t('arranger:validation.noRelativePathSegments'))
  }
  return `vibe://${match[1]}${segments.length ? `/${segments.join('/')}` : ''}`
}

export function isWithinRoot(uri: string, rootUri: string): boolean {
  const uriValue = normalizeVibeUri(uri)
  const rootValue = normalizeVibeUri(rootUri)
  return uriValue === rootValue || uriValue.startsWith(`${rootValue}/`)
}

export function toggleExpandedUri(
  expanded: ReadonlySet<string>,
  uri: string,
): Set<string> {
  const target = normalizeVibeUri(uri)
  const isExpanded = [...expanded].some(
    (current) => normalizeVibeUri(current) === target,
  )
  if (!isExpanded) return new Set([...expanded, uri])

  return new Set(
    [...expanded].filter((current) => !isWithinRoot(current, target)),
  )
}

export function joinVibeUri(parent: string, name: string): string {
  const cleanName = name.trim()
  if (
    !cleanName ||
    cleanName.includes('/') ||
    cleanName === '.' ||
    cleanName === '..'
  ) {
    throw new Error(i18n.t('arranger:validation.singlePathSegment'))
  }
  return `${normalizeVibeUri(parent)}/${cleanName}`
}

export function parentVibeUri(uri: string): string {
  const normalized = normalizeVibeUri(uri)
  const schemeIndex = normalized.indexOf('://')
  const slash = normalized.lastIndexOf('/')
  if (slash <= schemeIndex + 2) {
    return normalized
  }
  return normalized.slice(0, slash)
}

export function nameFromVibeUri(uri: string): string {
  return normalizeVibeUri(uri).split('/').pop() || ''
}

export function defaultCopyTargetUri(
  sourceUri: string,
  isDirectory: boolean,
): string {
  const name = nameFromVibeUri(sourceUri)
  const extensionIndex = isDirectory ? -1 : name.lastIndexOf('.')
  const copyName =
    extensionIndex > 0
      ? `${name.slice(0, extensionIndex)}-copy${name.slice(extensionIndex)}`
      : `${name}-copy`
  return joinVibeUri(parentVibeUri(sourceUri), copyName)
}

export function mcpServerNameFromToolUri(uri: string): string | null {
  try {
    const match =
      /^vibe:\/\/(?:agent|user\/[^/]+)\/tools\/([^/]+)\/[^/]+\.json$/.exec(
        normalizeVibeUri(uri),
      )
    return match?.[1] || null
  } catch {
    return null
  }
}

export function resolveMountNodeUri(
  parentUri: string,
  name: string,
  existingUri?: string,
): string {
  const uri = joinVibeUri(
    existingUri ? parentVibeUri(existingUri) : parentUri,
    name,
  )
  return uri.toLowerCase().endsWith(LIVE_CONTEXT_EXTENSION)
    ? uri
    : `${uri}${LIVE_CONTEXT_EXTENSION}`
}

export function assertMutationBoundary(
  source: string,
  target: string | undefined,
  rootUri: string,
): void {
  const root = normalizeVibeUri(rootUri)
  if (normalizeVibeUri(source) === root) {
    throw new Error(i18n.t('arranger:validation.rootImmutable'))
  }
  if (target && !isWithinRoot(target, root)) {
    throw new Error(i18n.t('arranger:validation.destinationOutsideRoot'))
  }
  if (
    target &&
    (normalizeVibeUri(target) === normalizeVibeUri(source) ||
      normalizeVibeUri(target).startsWith(`${normalizeVibeUri(source)}/`))
  ) {
    throw new Error(i18n.t('arranger:validation.destinationInsideSource'))
  }
}

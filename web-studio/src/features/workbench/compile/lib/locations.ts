export function sourceUris(value: string) {
  return [
    ...new Set(
      value
        .split('\n')
        .map((uri) => uri.trim().replace(/\/$/, ''))
        .filter(Boolean),
    ),
  ]
}

export function locationLabel(uri: string, userRoot: string) {
  const clean = uri.replace(/\/$/, '')
  const mine = userRoot.replace(/\/$/, '')
  if (clean === mine || clean.startsWith(`${mine}/`))
    return {
      scope: 'personalSpace' as const,
      path: clean.slice(mine.length + 1),
    }
  if (clean === 'vibe://resources' || clean.startsWith('vibe://resources/'))
    return {
      scope: 'sharedSpace' as const,
      path: clean.slice('vibe://resources/'.length),
    }
  return { scope: 'otherLocation' as const, path: clean }
}

export function targetError(uri: string) {
  if (!uri.trim()) return 'targetRequired' as const
  if (
    !uri.startsWith('vibe://') ||
    /[\\\r\n]/.test(uri) ||
    uri
      .slice(9)
      .split('/')
      .some((part) => part === '.' || part === '..')
  )
    return 'invalidUri' as const
  if (
    /^vibe:\/\/(?:resources|user\/[^/]+\/resources)\/?$/.test(uri) ||
    uri === 'vibe://' ||
    uri.startsWith('vibe://system/')
  )
    return 'targetRootInvalid' as const
  return null
}

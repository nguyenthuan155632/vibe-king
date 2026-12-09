export type ServiceProvider = 'opensource' | 'unknown'
export type ServiceSelection = 'auto' | 'opensource'
export type StudioDomain = 'workspace' | 'extensions' | 'management'

// Stored connections may still name a service type that was removed.
export function isSupportedServiceSelection(
  value: unknown,
): value is ServiceSelection | undefined {
  return value === undefined || value === 'auto' || value === 'opensource'
}

// Any HTTP(S) address is a self-run server; an unfinished URL is not classified.
export function identifyServiceProvider(baseUrl: string): ServiceProvider {
  try {
    const { protocol } = new URL(baseUrl)
    if (['http:', 'https:'].includes(protocol)) return 'opensource'
  } catch {
    // An unfinished URL is not a deployment classification.
  }
  return 'unknown'
}

// Configuration can be edited before authentication succeeds. It does not grant access.
export function resolveConfiguredServiceProvider(
  baseUrl: string,
  selection: ServiceSelection = 'auto',
): ServiceProvider {
  return selection === 'auto' ? identifyServiceProvider(baseUrl) : selection
}

export const STUDIO_FEATURES = [
  { id: 'filesystem', domain: 'workspace', to: '/filesystem' },
  { id: 'directory', domain: 'workspace', to: '/directory' },
  { id: 'memories', domain: 'workspace', to: '/memories' },
  { id: 'retrieval', domain: 'workspace', to: '/retrieval' },
  { id: 'skills', domain: 'workspace', to: '/skills' },
  { id: 'sessions', domain: 'workspace', to: '/sessions' },
  { id: 'tasks', domain: 'workspace', to: '/tasks' },
  // These pages need a recognised server; they stay hidden until it is known.
  { id: 'home', domain: 'extensions', to: '/home' },
  { id: 'arranger', domain: 'extensions', to: '/arranger' },
  { id: 'compile', domain: 'extensions', to: '/compile' },
  { id: 'agentExperience', domain: 'extensions', to: '/agent-experience' },
  { id: 'requestLogs', domain: 'extensions', to: '/request-logs' },
  { id: 'watches', domain: 'extensions', to: '/watches' },
  { id: 'monitoring', domain: 'extensions', to: '/monitoring' },
  { id: 'configuration', domain: 'management', to: '/admin/configuration' },
  {
    id: 'agentEvolutionSettings',
    domain: 'management',
    to: '/admin/agent-evolution',
  },
  { id: 'users', domain: 'management', to: '/admin/users' },
  { id: 'permissions', domain: 'management', to: '/permissions' },
] as const satisfies ReadonlyArray<{
  id: string
  domain: StudioDomain
  to: string
}>

export function featureForPath(pathname: string) {
  return STUDIO_FEATURES.find(
    (f) => pathname === f.to || pathname.startsWith(`${f.to}/`),
  )
}

export function isStudioFeatureVisible(
  provider: ServiceProvider,
  feature: (typeof STUDIO_FEATURES)[number],
): boolean {
  return feature.domain === 'workspace' || provider === 'opensource'
}

import { resolveStudioManagementCapabilities } from '#/features/connection/lib/studio-permissions'
import {
  featureForPath,
  identifyServiceProvider,
  isStudioFeatureVisible,
  isSupportedServiceSelection,
  resolveConfiguredServiceProvider,
} from '#/shared/lib/studio-service'
import { describe, expect, it } from 'vitest'

describe('service and permission boundaries', () => {
  it.each([
    'http://10.37.244.186:8020',
    'http://172.16.0.1:1933',
    'http://172.31.255.255:1933',
    'http://192.168.1.20:1933',
    'http://127.0.0.2:1933',
    'http://[::1]:1933',
    'http://203.0.113.1:1933',
    'http://localhost:1933',
    'https://custom.company.example/vibeking',
  ])('treats deployment %s as a self-run server', (url) => {
    expect(identifyServiceProvider(url)).toBe('opensource')
    expect(resolveConfiguredServiceProvider(url)).toBe('opensource')
    expect(resolveConfiguredServiceProvider(url, 'opensource')).toBe(
      'opensource',
    )
  })
  it.each(['not a URL', '', 'file:///tmp/vibeking'])(
    'keeps ambiguous deployment %s unconfirmed',
    (url) => {
      expect(identifyServiceProvider(url)).toBe('unknown')
    },
  )
  it('accepts only the service selections that still exist', () => {
    for (const value of [undefined, 'auto', 'opensource'])
      expect(isSupportedServiceSelection(value)).toBe(true)
    for (const value of ['volcengine', 'other', null, 1])
      expect(isSupportedServiceSelection(value)).toBe(false)
  })
  it('never maps an unknown admin/root data identity into native management', () => {
    for (const role of ['admin', 'root'] as const) {
      expect(
        resolveStudioManagementCapabilities({
          serviceProvider: 'unknown',
          hasControlCredential: true,
          isRoleLoading: false,
          role,
          serverMode: 'api_key',
        }),
      ).toEqual({ canManageAccounts: false, canManageUsers: false })
    }
  })
  it('guards nested deep links with the same domain as navigation', () => {
    expect(featureForPath('/admin/users/memory-templates')?.domain).toBe(
      'management',
    )
    expect(featureForPath('/filesystem')?.domain).toBe('workspace')
    expect(featureForPath('/directory')?.domain).toBe('workspace')
  })
})

describe('feature visibility', () => {
  it.each([
    '/home',
    '/arranger',
    '/compile',
    '/monitoring',
    '/admin/users',
    '/filesystem',
  ])('shows %s for a self-run server', (path) => {
    expect(isStudioFeatureVisible('opensource', featureForPath(path)!)).toBe(
      true,
    )
  })
  it('keeps only workspace navigation while the server is unconfirmed', () => {
    for (const path of ['/home', '/arranger', '/monitoring', '/admin/users'])
      expect(isStudioFeatureVisible('unknown', featureForPath(path)!)).toBe(
        false,
      )
    expect(
      isStudioFeatureVisible('unknown', featureForPath('/directory')!),
    ).toBe(true)
  })
})

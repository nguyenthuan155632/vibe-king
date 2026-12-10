import { describe, expect, it } from 'vitest'

import {
  canEditStudioConfiguration,
  resolveStudioManagementCapabilities,
} from '#/features/connection/lib/studio-permissions'

describe('resolveStudioManagementCapabilities', () => {
  it('allows a validated root control credential to manage accounts and users', () => {
    expect(
      resolveStudioManagementCapabilities({
        hasControlCredential: true,
        isRoleLoading: false,
        role: 'root',
        serverMode: 'api_key',
      }),
    ).toEqual({
      canManageAccounts: true,
      canManageUsers: true,
    })
  })

  it('allows a verified trusted Root key to manage accounts and users', () => {
    expect(
      resolveStudioManagementCapabilities({
        hasControlCredential: true,
        isRoleLoading: false,
        role: 'root',
        serverMode: 'trusted',
      }),
    ).toEqual({
      canManageAccounts: true,
      canManageUsers: true,
    })
  })

  it('limits account admins to user management', () => {
    expect(
      resolveStudioManagementCapabilities({
        hasControlCredential: true,
        isRoleLoading: false,
        role: 'admin',
        serverMode: 'api_key',
      }),
    ).toEqual({
      canManageAccounts: false,
      canManageUsers: true,
    })
  })

  it('does not expose management to ordinary users', () => {
    expect(
      resolveStudioManagementCapabilities({
        hasControlCredential: true,
        isRoleLoading: false,
        role: 'user',
        serverMode: 'api_key',
      }),
    ).toEqual({
      canManageAccounts: false,
      canManageUsers: false,
    })
  })

  it('does not infer permissions from an unverified input value', () => {
    expect(
      resolveStudioManagementCapabilities({
        hasControlCredential: true,
        isRoleLoading: true,
        role: 'unknown',
        serverMode: 'api_key',
      }),
    ).toEqual({
      canManageAccounts: false,
      canManageUsers: false,
    })
  })
})

describe('new management feature permissions', () => {
  const input = {
    serviceProvider: 'opensource' as const,
    hasControlCredential: true,
    isRoleLoading: false,
    role: 'root' as const,
    serverMode: 'api_key' as const,
  }
  it('requires authenticated ROOT to edit configuration', () => {
    expect(
      canEditStudioConfiguration({ ...input, serverMode: 'trusted' }),
    ).toBe(true)
    expect(canEditStudioConfiguration({ ...input, role: 'admin' })).toBe(false)
  })
  it('never grants unknown connections native management', () => {
    expect(
      canEditStudioConfiguration({ ...input, serviceProvider: 'unknown' }),
    ).toBe(false)
  })
})

it('lets the local root edit server configuration in development mode, without administration', () => {
  const input = {
    serverMode: 'dev' as const,
    role: 'root' as const,
    isRoleLoading: false,
    hasControlCredential: false,
  }
  expect(
    canEditStudioConfiguration({ ...input, serviceProvider: 'opensource' }),
  ).toBe(true)
  expect(
    canEditStudioConfiguration({
      ...input,
      serviceProvider: 'opensource',
      role: 'user',
    }),
  ).toBe(false)
  expect(resolveStudioManagementCapabilities(input)).toEqual({
    canManageAccounts: false,
    canManageUsers: false,
  })
})

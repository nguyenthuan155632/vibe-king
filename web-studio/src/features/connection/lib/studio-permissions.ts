import type { ConnectionRole } from '#/features/connection/lib/types'
import type { ServiceProvider } from '#/shared/lib/studio-service'
import type { ServerMode } from '#/shared/types/auth'

export type StudioManagementCapabilities = {
  canManageAccounts: boolean
  canManageUsers: boolean
}

export function resolveStudioManagementCapabilities({
  serviceProvider = 'opensource',
  hasControlCredential,
  isRoleLoading,
  role,
  serverMode,
}: {
  serviceProvider?: ServiceProvider
  hasControlCredential: boolean
  isRoleLoading: boolean
  role: ConnectionRole
  serverMode: ServerMode
}): StudioManagementCapabilities {
  if (
    serviceProvider !== 'opensource' ||
    isRoleLoading ||
    serverMode === 'dev' ||
    !hasControlCredential
  ) {
    return {
      canManageAccounts: false,
      canManageUsers: false,
    }
  }

  return {
    canManageAccounts: role === 'root',
    canManageUsers: role === 'root' || role === 'admin',
  }
}

type ManagementInput = Parameters<typeof resolveStudioManagementCapabilities>[0]

export function canEditStudioConfiguration(input: ManagementInput): boolean {
  // Dev mode has no keys: its only user is the local root, who owns ov.conf.
  if (input.serverMode === 'dev')
    return (
      (input.serviceProvider ?? 'opensource') === 'opensource' &&
      !input.isRoleLoading &&
      input.role === 'root'
    )
  return (
    (input.serverMode === 'api_key' || input.serverMode === 'trusted') &&
    resolveStudioManagementCapabilities(input).canManageAccounts
  )
}

import { useAppConnection } from '#/features/connection/hooks/use-app-connection'
import { useStudioService } from '#/features/connection/hooks/use-studio-service'
import {
  connectionSettingsPath,
  isConnectionSettingsPath,
  isManagementPath,
  isServerConfigurationPath,
  isSharedStudioPath,
} from '#/features/connection/lib/studio-mode'
import { resolveStudioManagementCapabilities } from '#/features/connection/lib/studio-permissions'
import { featureForPath } from '#/shared/lib/studio-service'
import { Button } from '#/shared/ui/button'
import { Link, useRouterState } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export function StudioFeatureBoundary({ children }: { children: ReactNode }) {
  const { t } = useTranslation('studio')
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const {
    connection,
    connectionRole,
    isConnectionRoleLoading,
    serverMode,
    studioMode,
  } = useAppConnection()
  const service = useStudioService()
  const feature = featureForPath(pathname)
  if (isConnectionSettingsPath(pathname) || pathname === '/') return children
  // In dev mode the local root edits ov.conf without a management key.
  const localConfiguration =
    serverMode === 'dev' &&
    connectionRole === 'root' &&
    isServerConfigurationPath(pathname)
  let reason: string | undefined
  if (serverMode === 'trusted' && !connection.adminApiKey.trim())
    reason = 'trustedCredentialRequired'
  else if (!service.ready)
    reason = service.isChecking ? 'checking' : 'connectionFailed'
  else if (service.provider === 'unknown') reason = 'unknownProvider'
  else if (feature?.domain === 'management' && isConnectionRoleLoading)
    reason = 'checking'
  else if (feature?.domain === 'management' && !localConfiguration) {
    const permissions = resolveStudioManagementCapabilities({
      serviceProvider: service.provider,
      hasControlCredential: Boolean(connection.adminApiKey.trim()),
      isRoleLoading: isConnectionRoleLoading,
      role: connectionRole,
      serverMode,
    })
    if (serverMode === 'dev' || !permissions.canManageUsers)
      reason = 'managementRequired'
  }
  if (
    !reason &&
    !isManagementPath(pathname) &&
    !isSharedStudioPath(pathname) &&
    serverMode === 'api_key' &&
    !connection.apiKey &&
    connection.adminApiKey
  )
    reason = 'managementRequired'
  if (!reason) return children
  return (
    <section
      className="mx-auto grid w-full max-w-xl gap-4 rounded-xl border bg-card p-6"
      aria-live="polite"
    >
      <h1 className="text-lg font-medium">{t(`states.${reason}.title`)}</h1>
      <p className="text-sm text-muted-foreground">
        {t(`states.${reason}.description`)}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          nativeButton={false}
          render={<Link to={connectionSettingsPath(pathname, studioMode)} />}
        >
          {t('connectionSettings')}
        </Button>
        <Button
          nativeButton={false}
          variant="outline"
          render={<Link to="/filesystem" />}
        >
          {t('directory')}
        </Button>
      </div>
    </section>
  )
}

import { IdentityScopedAppShell } from '#/app/layouts/connection-boundary'
import { StudioSetup } from '#/features/connection/components/studio-setup'
import { AppConnectionProvider } from '#/features/connection/hooks/use-app-connection'
import {
  needsStudioSetup,
  studioSetupDestination,
} from '#/features/connection/lib/onboarding'
import { Navigate, useNavigate, useRouterState } from '@tanstack/react-router'
import * as React from 'react'

export function AppShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate()
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const [needsSetup, setNeedsSetup] = React.useState(needsStudioSetup)
  if (pathname === '/config')
    return <Navigate replace to={needsSetup ? '/onboarding' : '/settings'} />
  if (pathname === '/onboarding' && !needsSetup)
    return <Navigate replace to="/settings" />
  if (pathname === '/onboarding')
    return (
      <StudioSetup
        canReturnToWorkspace={!needsSetup}
        onCancel={() => {
          if (needsSetup) {
            window.location.assign('https://docs.vibeking.invalid/')
          } else {
            void navigate({ to: '/', replace: true })
          }
        }}
        onComplete={(connection) => {
          setNeedsSetup(false)
          void navigate({
            to: studioSetupDestination(connection),
          })
        }}
      />
    )
  if (needsSetup) return <Navigate replace to="/onboarding" />
  return (
    <AppConnectionProvider>
      <IdentityScopedAppShell>{children}</IdentityScopedAppShell>
    </AppConnectionProvider>
  )
}

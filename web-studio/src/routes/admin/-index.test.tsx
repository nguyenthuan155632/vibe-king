// @vitest-environment jsdom
import { Route } from '#/routes/admin/index'
import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  Navigate: ({ to }: { to: string }) => <output>{to}</output>,
}))
const state = vi.hoisted(() => ({ serverMode: 'api_key' }))
vi.mock('#/features/connection/hooks/use-app-connection', () => ({
  useAppConnection: () => ({ serverMode: state.serverMode }),
}))
afterEach(cleanup)
it.each([
  ['api_key', '/admin/users'],
  ['dev', '/admin/configuration/server'],
])(
  'opens a page directly instead of an empty landing page (%s)',
  async (serverMode, target) => {
    state.serverMode = serverMode
    const Index = Route.options.component as ComponentType & {
      preload?: () => Promise<unknown>
    }
    await Index.preload?.()
    render(<Index />)
    expect(screen.getByText(target)).toBeTruthy()
  },
)

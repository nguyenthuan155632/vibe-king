// @vitest-environment jsdom
import { Route } from '#/routes/index'
import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  provider: 'opensource',
  connection: {
    baseUrl: 'http://service.test',
    apiKey: 'user-key',
    adminApiKey: '',
    accountId: 'default',
    userId: 'alice',
  },
  connectionRole: 'user',
  isConnectionRoleLoading: false,
  serverMode: 'api_key',
}))
vi.mock('#/features/connection/hooks/use-studio-service', () => ({
  useStudioService: () => ({ provider: state.provider }),
}))
vi.mock('#/features/connection/hooks/use-app-connection', () => ({
  useAppConnection: () => state,
}))
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Navigate: ({ to }: { to: string }) => <output>{to}</output>,
}))
afterEach(cleanup)
it('routes the home page to the workbench home', async () => {
  const Index = Route.options.component as ComponentType & {
    preload?: () => Promise<unknown>
  }
  await Index.preload?.()
  render(<Index />)
  expect(screen.getByText('/home')).toBeTruthy()
})

it('routes hosted VibeKing connections to the filesystem', async () => {
  state.provider = 'volcengine'
  const Index = Route.options.component as ComponentType & {
    preload?: () => Promise<unknown>
  }
  await Index.preload?.()
  render(<Index />)
  expect(screen.getByText('/filesystem')).toBeTruthy()
})

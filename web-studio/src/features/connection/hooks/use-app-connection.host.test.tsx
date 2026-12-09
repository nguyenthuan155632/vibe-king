// @vitest-environment jsdom
import { AppConnectionProvider } from '#/features/connection/hooks/use-app-connection'
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const { health, navigate } = vi.hoisted(() => ({
  health: vi.fn(),
  navigate: vi.fn(),
}))
vi.mock('#/features/connection/lib/health', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchServerHealth: health,
}))
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  useRouterState: () => '/',
}))
afterEach(() => {
  cleanup()
  health.mockReset()
  localStorage.removeItem('ov_console_connection')
  window.history.replaceState(null, '', '/')
})

it('does not show filesystem data cached for the previous user after re-entering from config', () => {
  const queryClient = new QueryClient()
  const key = ['viking-fs-ls', 'viking://', {}]
  queryClient.setQueryData(key, 'previous-user-files')
  localStorage.setItem(
    'ov_console_connection',
    JSON.stringify({
      baseUrl: 'https://current-ov.example',
      accountId: 'default',
      userId: 'new-user',
      apiKey: 'new-user-key',
      adminApiKey: '',
    }),
  )
  health.mockImplementation(() => new Promise(() => {}))
  function Filesystem() {
    const { data } = useQuery({
      queryKey: key,
      queryFn: () => new Promise<string>(() => {}),
      staleTime: 30_000,
    })
    return <output data-testid="files">{data ?? 'loading'}</output>
  }
  render(
    <QueryClientProvider client={queryClient}>
      <AppConnectionProvider>
        <Filesystem />
      </AppConnectionProvider>
    </QueryClientProvider>,
  )
  expect(screen.getByTestId('files').textContent).toBe('loading')
  queryClient.clear()
})

// Persistence is tested separately with real Web Crypto in credential-storage.test.ts.
vi.mock('#/features/connection/lib/credential-storage', () => ({
  readCredentialStorage: (key: string) => localStorage.getItem(key),
  writeCredentialStorage: (key: string, value: string) =>
    localStorage.setItem(key, value),
  flushCredentialStorage: async () => {},
}))

// @vitest-environment jsdom
import type * as SessionApi from '#/features/workbench/sessions/lib/api'
import { useSessionMessages } from '#/features/workbench/sessions/lib/use-sessions'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ fetchMessages: vi.fn() }))
vi.mock('#/features/workbench/sessions/lib/api', async (original) => ({
  ...(await original<typeof SessionApi>()),
  fetchSession: vi.fn().mockResolvedValue({ commit_count: 1 }),
  fetchSessionMessages: state.fetchMessages,
}))
afterEach(cleanup)

it('loads session history through the archive API with the fetched session', async () => {
  state.fetchMessages.mockResolvedValue([
    { id: 'api', role: 'user', parts: [{ type: 'text', text: 'api' }] },
  ])
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  try {
    const view = renderHook(() => useSessionMessages('s'), { wrapper })
    await waitFor(() => expect(view.result.current.data?.[0].id).toBe('api'))
    expect(state.fetchMessages.mock.lastCall).toEqual([
      's',
      { commit_count: 1 },
    ])
  } finally {
    client.clear()
  }
})

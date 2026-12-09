// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '#/i18n'
import { ManagementKeyError } from '../lib/management-key'
import { ManagementKeyDialog } from './management-key-dialog'

const mocks = vi.hoisted(() => ({
  connection: {
    baseUrl: 'http://ov.test',
    accountId: 'a',
    userId: 'alice',
    apiKey: 'alice-key',
    adminApiKey: '',
    serviceSelection: 'opensource',
  },
  verify: vi.fn(),
  save: vi.fn(),
  flush: vi.fn(),
  navigate: vi.fn(),
  toast: vi.fn(),
}))
vi.mock('#/features/connection/hooks/use-app-connection', () => ({
  useAppConnection: () => ({
    connection: mocks.connection,
    saveConnection: mocks.save,
  }),
}))
vi.mock('#/features/connection/lib/management-key', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  verifyManagementKey: mocks.verify,
}))
vi.mock('#/features/connection/lib/credential-storage', () => ({
  flushCredentialStorage: mocks.flush,
}))
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigate }))
vi.mock('sonner', () => ({ toast: { error: mocks.toast } }))
beforeEach(() => {
  vi.clearAllMocks()
  mocks.verify.mockResolvedValue('control-key')
  mocks.flush.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
})
async function open() {
  render(<ManagementKeyDialog />)
  fireEvent.click(screen.getByRole('button', { name: 'Admin console' }))
  await screen.findByRole('dialog', { name: 'Configure management access' })
}

it('keeps the entry available without credentials and opens guidance without making a management request', async () => {
  await open()
  expect(screen.getByText('http://ov.test')).toBeTruthy()
  expect(
    screen.getByText(
      /An Account Admin manages only the Account its key belongs to/,
    ),
  ).toBeTruthy()
  expect(mocks.verify).not.toHaveBeenCalled()
  expect(mocks.save).not.toHaveBeenCalled()
  expect(
    screen
      .getByRole('button', {
        name: 'Verify and enter management',
      })
      .hasAttribute('disabled'),
  ).toBe(true)
})

it('saves the verified control key without changing the User identity and waits for persistence before entering', async () => {
  await open()
  let finish!: () => void
  mocks.flush.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )
  fireEvent.change(screen.getByLabelText('Management API Key'), {
    target: { value: 'control-key' },
  })
  fireEvent.click(
    screen.getByRole('button', { name: 'Verify and enter management' }),
  )
  await waitFor(() =>
    expect(mocks.save).toHaveBeenCalledWith({
      ...mocks.connection,
      adminApiKey: 'control-key',
    }),
  )
  expect(mocks.navigate).not.toHaveBeenCalled()
  await act(async () => finish())
  await waitFor(() =>
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/admin' }),
  )
})

it('rejects an ordinary User key with actionable guidance, preserving all saved credentials', async () => {
  mocks.verify.mockRejectedValue(new ManagementKeyError('notAdmin'))
  await open()
  fireEvent.change(screen.getByLabelText('Management API Key'), {
    target: { value: 'ordinary-key' },
  })
  fireEvent.click(
    screen.getByRole('button', { name: 'Verify and enter management' }),
  )
  expect((await screen.findByRole('alert')).textContent).toBe(
    'This is a regular User API Key. Enter a Root or Account Admin API Key.',
  )
  expect(mocks.save).not.toHaveBeenCalled()
  expect(mocks.navigate).not.toHaveBeenCalled()
})

it('aborts validation on cancel and never saves a late response', async () => {
  let finish!: (key: string) => void
  mocks.verify.mockReturnValue(
    new Promise<string>((resolve) => {
      finish = resolve
    }),
  )
  await open()
  fireEvent.change(screen.getByLabelText('Management API Key'), {
    target: { value: 'control-key' },
  })
  fireEvent.click(
    screen.getByRole('button', { name: 'Verify and enter management' }),
  )
  const signal = mocks.verify.mock.calls[0][2] as AbortSignal
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(signal.aborted).toBe(true)
  await act(async () => finish('control-key'))
  expect(mocks.save).not.toHaveBeenCalled()
  expect(mocks.navigate).not.toHaveBeenCalled()
})

// @vitest-environment jsdom
import { StudioSetup } from '#/features/connection/components/studio-setup'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  complete: vi.fn(),
  theme: vi.fn(),
}))
vi.mock('#/features/connection/components/setup-identity-directory', () => ({
  SetupIdentityDirectory: ({
    onSelect,
  }: {
    onSelect: (identity: { accountId: string; userId: string }) => void
  }) => (
    <button
      type="button"
      onClick={() => onSelect({ accountId: 'team', userId: 'alice' })}
    >
      choose-directory-user
    </button>
  ),
}))
vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: 'system', setTheme: mocks.theme }),
}))
vi.mock('react-i18next', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      language: 'en',
      resolvedLanguage: 'en',
    },
  }),
}))
vi.mock('#/features/connection/lib/onboarding', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  markStudioSetupPending: vi.fn(),
  verifyStudioSetup: mocks.verify,
  completeStudioSetup: mocks.complete,
}))
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

it('groups workspace choices by endpoint despite different identities and credentials, keeping the active profile', async () => {
  const connection = {
    serviceSelection: 'opensource',
    baseUrl: 'http://127.0.0.1:1933',
    apiKey: '',
    adminApiKey: '',
    accountId: 'default',
    userId: 'default',
  }
  localStorage.setItem(
    'ov_console_connection_profiles',
    JSON.stringify({
      activeId: 'second',
      profiles: [
        {
          id: 'first',
          name: 'Default',
          connection: {
            ...connection,
            baseUrl: connection.baseUrl + '/',
            userId: 'alice',
            apiKey: 'alice-key',
          },
        },
        {
          id: 'second',
          name: 'Open source',
          connection: { ...connection, userId: '' },
        },
        {
          id: 'third',
          name: 'Remote',
          connection: { ...connection, baseUrl: 'https://remote.test/ov' },
        },
      ],
    }),
  )
  render(<StudioSetup onComplete={vi.fn()} />)
  const selector = screen.getByRole('combobox', {
    name: 'connectionChoice',
  })
  expect(selector.textContent).toContain('openSourceConnection · ')
  const user = userEvent.setup()
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  fireEvent.click(screen.getByRole('button', { name: 'advanced' }))
  expect(
    screen.getByLabelText<HTMLInputElement>('settings:fields.user').value,
  ).toBe('')
  fireEvent.click(screen.getByRole('button', { name: 'back' }))
  await user.click(screen.getByRole('combobox', { name: 'connectionChoice' }))
  expect(await screen.findAllByRole('option')).toHaveLength(3)
  expect(
    screen.getAllByRole('option', {
      name: 'openSourceConnection · 127.0.0.1:1933',
    }),
  ).toHaveLength(1)
  expect(screen.queryByRole('option', { name: 'Default' })).toBeNull()
  await user.click(
    screen.getByRole('option', { name: 'openSourceConnection · remote.test' }),
  )
  expect(
    screen.getByRole('combobox', { name: 'connectionChoice' }).textContent,
  ).toContain('openSourceConnection · remote.test')
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  expect(screen.getAllByText('https://remote.test/ov').length).toBeGreaterThan(
    0,
  )
  fireEvent.click(screen.getByRole('button', { name: 'back' }))
  await user.click(screen.getByRole('combobox', { name: 'connectionChoice' }))
  await user.click(await screen.findByRole('option', { name: 'newConnection' }))
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'next' }).disabled,
  ).toBe(true)
  expect(
    screen.getByLabelText<HTMLInputElement>('settings:fields.baseUrl').value,
  ).toBe('')
})
it('requires a fresh API key each time for a saved connection', () => {
  localStorage.setItem(
    'ov_console_connection_profiles',
    JSON.stringify({
      activeId: 'saved',
      profiles: [
        {
          id: 'saved',
          name: 'Saved',
          connection: {
            serviceSelection: 'opensource',
            baseUrl: 'https://saved.server.test/ov',
            apiKey: 'saved-user-key',
            adminApiKey: 'saved-admin-key',
            accountId: 'default',
            userId: 'default',
          },
        },
      ],
    }),
  )
  const first = render(<StudioSetup onComplete={vi.fn()} />)
  expect(screen.getByText('https://saved.server.test/ov')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  const key = screen.getByLabelText<HTMLInputElement>('keyLabel')
  expect(key.value).toBe('')
  expect(key.autocomplete).toBe('off')
  expect(
    screen.getByLabelText<HTMLInputElement>('settings:fields.rootApiKey').value,
  ).toBe('')
  fireEvent.change(key, { target: { value: 'entered-key' } })
  first.unmount()

  render(<StudioSetup onComplete={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  expect(screen.getByLabelText<HTMLInputElement>('keyLabel').value).toBe('')
})
it('reuses an existing profile only after the user reenters its API key', async () => {
  localStorage.setItem(
    'ov_console_connection_profiles',
    JSON.stringify({
      activeId: 'saved',
      profiles: [
        {
          id: 'saved',
          name: 'Saved',
          connection: {
            serviceSelection: 'opensource',
            baseUrl: 'https://saved.server.test/ov',
            apiKey: 'saved-user-key',
            adminApiKey: '',
            accountId: 'team',
            userId: 'alice',
          },
        },
      ],
    }),
  )
  mocks.verify.mockImplementation(async (draft) => draft)
  render(<StudioSetup onComplete={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  const key = screen.getByLabelText<HTMLInputElement>('keyLabel')
  expect(key.value).toBe('')
  fireEvent.change(key, { target: { value: 'saved-user-key' } })
  fireEvent.click(screen.getByRole('button', { name: 'verify' }))
  await screen.findByRole('status')
  fireEvent.click(screen.getByRole('button', { name: 'enter' }))
  expect(mocks.complete).toHaveBeenCalledWith(
    expect.objectContaining({ apiKey: 'saved-user-key' }),
    'studio:providers.opensource',
    'saved',
  )
})
it('ignores a saved profile of a service type that no longer exists', () => {
  localStorage.setItem(
    'ov_console_connection_profiles',
    JSON.stringify({
      activeId: 'removed',
      profiles: [
        {
          id: 'removed',
          name: 'Removed',
          connection: {
            serviceSelection: 'volcengine',
            baseUrl: 'https://saved.removed.test/ov',
            apiKey: 'saved-user-key',
            adminApiKey: '',
            accountId: 'default',
            userId: 'default',
          },
        },
      ],
    }),
  )
  render(<StudioSetup onComplete={vi.fn()} />)
  expect(screen.queryByText('https://saved.removed.test/ov')).toBeNull()
  expect(
    screen.getByLabelText<HTMLInputElement>('settings:fields.baseUrl').value,
  ).toBe('')
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'next' }).disabled,
  ).toBe(true)
})
it('requires a valid new open-source address before continuing', () => {
  render(<StudioSetup onComplete={vi.fn()} />)
  const next = screen.getByRole<HTMLButtonElement>('button', { name: 'next' })
  expect(next.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('settings:fields.baseUrl'), {
    target: { value: 'ftp://invalid.test' },
  })
  expect(next.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('settings:fields.baseUrl'), {
    target: { value: 'http://service.test' },
  })
  expect(next.disabled).toBe(false)
  fireEvent.click(next)
  expect(screen.getByText('http://service.test')).toBeTruthy()
  expect(screen.queryByLabelText('settings:fields.baseUrl')).toBeNull()
})
it('combines preferences, applies changes immediately and retains connection fields when returning', () => {
  render(<StudioSetup onComplete={vi.fn()} />)
  fireEvent.click(screen.getByLabelText('dark'))
  expect(mocks.theme).toHaveBeenCalledWith('dark')
  fireEvent.change(screen.getByLabelText('settings:fields.baseUrl'), {
    target: { value: 'http://service.test' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  fireEvent.change(screen.getByLabelText('keyLabel'), {
    target: { value: 'synthetic-key' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'back' }))
  expect(
    screen.getByLabelText<HTMLInputElement>('settings:fields.baseUrl').value,
  ).toBe('http://service.test')
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  expect(screen.getByLabelText<HTMLInputElement>('keyLabel').value).toBe(
    'synthetic-key',
  )
})
it('keeps advanced fields out of keyboard navigation while collapsed and preserves their values', () => {
  render(<StudioSetup onComplete={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('settings:fields.baseUrl'), {
    target: { value: 'http://service.test' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  const toggle = screen.getByRole('button', { name: 'advanced' })
  const fields = document.getElementById('setup-advanced-fields')
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(fields?.hasAttribute('inert')).toBe(true)
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(fields?.hasAttribute('inert')).toBe(false)
  fireEvent.change(screen.getByLabelText('settings:fields.account'), {
    target: { value: 'team' },
  })
  fireEvent.click(toggle)
  expect(fields?.hasAttribute('inert')).toBe(true)
  fireEvent.click(toggle)
  expect(
    screen.getByLabelText<HTMLInputElement>('settings:fields.account').value,
  ).toBe('team')
})
it('keeps manual account and user fields without a user-directory action', () => {
  render(<StudioSetup onComplete={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('settings:fields.baseUrl'), {
    target: { value: 'http://service.test' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  fireEvent.click(screen.getByRole('button', { name: 'advanced' }))
  fireEvent.change(screen.getByLabelText('settings:fields.account'), {
    target: { value: 'work-memory' },
  })
  fireEvent.change(screen.getByLabelText('settings:fields.user'), {
    target: { value: 'wangladi' },
  })
  expect(screen.queryByRole('button', { name: 'loadUsers' })).toBeNull()
  expect(screen.queryByRole('combobox', { name: 'chooseUser' })).toBeNull()
  expect(
    screen.getByLabelText<HTMLInputElement>('settings:fields.user').value,
  ).toBe('wangladi')
})
it('enters only after verification, invalidates verification when fields change, and persists on explicit entry', async () => {
  const done = vi.fn()
  mocks.verify.mockImplementation(async (draft) => draft)
  render(<StudioSetup onComplete={done} />)
  fireEvent.change(screen.getByLabelText('settings:fields.baseUrl'), {
    target: { value: 'http://service.test' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  fireEvent.click(screen.getByRole('button', { name: 'verify' }))
  await screen.findByRole('status')
  expect(done).not.toHaveBeenCalled()
  expect(mocks.complete).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('keyLabel'), {
    target: { value: 'changed' },
  })
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'verify' }))
  await screen.findByRole('status')
  fireEvent.click(screen.getByRole('button', { name: 'enter' }))
  expect(mocks.complete).toHaveBeenCalledOnce()
  await waitFor(() => expect(done).toHaveBeenCalledOnce())
})
it('keeps the user in setup on verification failure', async () => {
  mocks.verify.mockRejectedValueOnce(new Error('Forbidden'))
  const done = vi.fn()
  render(<StudioSetup onComplete={done} />)
  fireEvent.change(screen.getByLabelText('settings:fields.baseUrl'), {
    target: { value: 'http://service.test' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  fireEvent.click(screen.getByRole('button', { name: 'verify' }))
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toContain('Forbidden'),
  )
  expect(done).not.toHaveBeenCalled()
})
it('loads the logo from the deployment base path', () => {
  vi.stubEnv('BASE_URL', '/studio/')
  const { container } = render(<StudioSetup onComplete={vi.fn()} />)
  expect(container.querySelector('img')?.getAttribute('src')).toBe(
    '/studio/ov-logo.png',
  )
})

it('cancels an in-flight verification without replacing the saved workspace', async () => {
  const onCancel = vi.fn()
  const onComplete = vi.fn()
  localStorage.setItem('ov_studio_setup', 'complete')
  mocks.verify.mockImplementationOnce(() => new Promise(() => {}))
  render(<StudioSetup onComplete={onComplete} onCancel={onCancel} />)
  fireEvent.change(screen.getByLabelText('settings:fields.baseUrl'), {
    target: { value: 'https://other.test' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  fireEvent.click(screen.getByRole('button', { name: 'verify' }))
  await waitFor(() => expect(mocks.verify).toHaveBeenCalled())
  const signal = mocks.verify.mock.calls[0][1] as AbortSignal
  fireEvent.click(screen.getByRole('button', { name: 'cancel' }))
  expect(signal.aborted).toBe(true)
  expect(onCancel).toHaveBeenCalledOnce()
  expect(onComplete).not.toHaveBeenCalled()
  expect(mocks.complete).not.toHaveBeenCalled()
  expect(localStorage.getItem('ov_studio_setup')).toBe('complete')
})

it('offers no exit on first use', () => {
  render(<StudioSetup onComplete={vi.fn()} />)
  expect(screen.queryByRole('button', { name: 'cancel' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'exit' })).toBeNull()
})

it('opens the account/user picker only after Verify and rejects a mismatched user key', async () => {
  mocks.verify.mockImplementationOnce(async (draft) => draft)
  render(<StudioSetup onComplete={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('settings:fields.baseUrl'), {
    target: { value: 'https://service.test' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'next' }))
  fireEvent.change(screen.getByLabelText('settings:fields.rootApiKey'), {
    target: { value: 'root-secret' },
  })
  expect(screen.queryByText('choose-directory-user')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'verify' }))
  fireEvent.click(
    await screen.findByRole('button', { name: 'directoryOptions' }),
  )
  fireEvent.click(await screen.findByText('choose-directory-user'))
  expect(screen.getByLabelText<HTMLInputElement>('keyLabel').value).toBe('')
  expect(screen.queryByRole('button', { name: 'enter' })).toBeNull()
  mocks.verify.mockImplementationOnce(async (draft) => ({
    ...draft,
    accountId: 'other',
    userId: 'bob',
  }))
  fireEvent.change(screen.getByLabelText('keyLabel'), {
    target: { value: 'wrong-user-key' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'verify' }))
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toContain(
      'directoryIdentityMismatch',
    ),
  )
  expect(screen.queryByRole('button', { name: 'enter' })).toBeNull()
})

// Persistence is tested separately with real Web Crypto in credential-storage.test.ts.
vi.mock('#/features/connection/lib/credential-storage', () => ({
  readCredentialStorage: (key: string) => localStorage.getItem(key),
  writeCredentialStorage: (key: string, value: string) =>
    localStorage.setItem(key, value),
  flushCredentialStorage: async () => {},
}))

it('prefills the serving VibeKing origin for an embedded first launch', () => {
  window.history.replaceState(null, '', '/studio/onboarding')
  try {
    render(<StudioSetup onComplete={vi.fn()} />)
    expect(
      screen.getByLabelText<HTMLInputElement>('settings:fields.baseUrl').value,
    ).toBe(window.location.origin)
    expect(
      screen.getByRole('button', { name: 'next' }).hasAttribute('disabled'),
    ).toBe(false)
  } finally {
    window.history.replaceState(null, '', '/')
  }
})

// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import i18n from '#/i18n'
import { StudioSetupRequestError } from '#/features/connection/lib/onboarding'
import { OvClientError } from '#/shared/api/ov-client/errors'
import { ErrorMessage } from './error-message'

afterEach(() => {
  cleanup()
})

it('translates the main error and keeps redacted details collapsed', () => {
  const error = new StudioSetupRequestError(
    'data',
    new OvClientError({
      message: 'Invalid secret-user-key secret-root-key',
      statusCode: 401,
      code: 'UNAUTHENTICATED',
    }),
    {
      baseUrl: 'http://service.test',
      serviceSelection: 'opensource',
      accountId: 'default',
      userId: 'alice',
      apiKey: 'secret-user-key',
      adminApiKey: 'secret-root-key',
    },
  )
  // The request wrapper is responsible for credential redaction, independently of presentation.
  render(<ErrorMessage error={error} />)
  const alert = screen.getByRole('alert')
  expect(alert.querySelector('p')?.textContent).toBe(
    i18n.t('studio:errors.authenticationFailed'),
  )
  expect(alert.querySelector('details')?.open).toBe(false)
  expect(within(alert).getByText('Technical details')).toBeTruthy()
  expect(alert.textContent).not.toContain('secret-user-key')
  expect(alert.textContent).not.toContain('secret-root-key')
  expect(alert.textContent).toContain('[redacted]')
})

it('renders already translated validation messages directly', () => {
  render(<ErrorMessage error="Enter the service address" />)
  expect(screen.getByRole('alert').textContent).toBe(
    'Enter the service address',
  )
  expect(screen.queryByText('Technical details')).toBeNull()
})

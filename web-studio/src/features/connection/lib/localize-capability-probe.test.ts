import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'

import { localizeCapabilityDetail } from '#/features/connection/lib/localize-capability-probe'
import type { CapabilityDetailCode } from '#/shared/api/admin'

const translations: Record<string, string> = {
  'health.detail.accountAdminAvailable': 'Account admin access is available',
  'health.detail.adminModeRequired':
    'The admin API needs a supported server mode',
  'health.detail.controlKeyRequired': 'A management key is needed',
  'health.detail.dataKeyRequired': 'A user key is needed',
  'health.detail.rootAvailable': 'Root admin access is available',
  'health.detail.tenantDataAvailable': 'Tenant data access is available',
  'health.detail.trustedIdentityRequired': 'Account and user are needed',
  'health.detail.trustedKeyRequired':
    'A Root API key is needed; set server.root_api_key',
}

const t = ((key: string) => translations[key] ?? key) as TFunction<'settings'>

describe('localizeCapabilityDetail', () => {
  it('maps every structured capability detail code', () => {
    const codes = Object.keys(translations).map((key) =>
      key.replace('health.detail.', ''),
    ) as CapabilityDetailCode[]

    for (const code of codes) {
      expect(
        localizeCapabilityDetail({ detailCode: code, state: 'ok' }, t),
      ).toBe(translations[`health.detail.${code}`])
    }
  })

  it('preserves an unstructured server error', () => {
    expect(
      localizeCapabilityDetail({ detail: 'HTTP 503', state: 'error' }, t),
    ).toBe('HTTP 503')
  })
})

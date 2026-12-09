import i18next from 'i18next'
import { beforeAll, describe, expect, it } from 'vitest'

import en from '#/i18n/locales/en/gateway'

import { GatewayError } from '#/features/admin/gateway/lib/api'
import type { Translate } from '#/features/admin/gateway/lib/localize'
import {
  DEGRADATIONS,
  captureReasonLabel,
  degradationInfo,
  gatewayErrorMessage,
  healthReasonLabel,
  kindLabel,
  vibeKingReason,
  protocolLabel,
  recallReasonLabel,
  toolSkipReasonLabel,
  windowReminderLabel,
} from '#/features/admin/gateway/lib/localize'

let t: Translate

beforeAll(async () => {
  const instance = i18next.createInstance()
  await instance.init({
    resources: { en: { gateway: en } },
    lng: 'en',
    ns: ['gateway'],
    defaultNS: 'gateway',
    interpolation: { escapeValue: false },
  })
  t = instance.getFixedT('en', 'gateway')
})

describe('enum labels', () => {
  it('translates known values and passes unknown ones through', () => {
    expect(kindLabel(t, 'user')).toBe('New message')
    expect(kindLabel(t, 'capture')).toBe('Memory sync')
    expect(kindLabel(t, 'brand_new_kind')).toBe('brand_new_kind')
    expect(protocolLabel(t, 'chat')).toBe('Chat Completions')
    expect(toolSkipReasonLabel(t, 'tools_require_full_history')).toContain(
      'full conversation',
    )
    expect(toolSkipReasonLabel(t, 'tools_unavailable')).toContain('tool list')
    expect(windowReminderLabel(t, 'hard')).toBe(
      'Told the model to start a new window now',
    )
    expect(windowReminderLabel(t, 'soft')).toBe(
      'Reminded the model to start a new window soon',
    )
  })

  it('explains VibeKing reasons by pattern', () => {
    expect(vibeKingReason(t, 'vibeking_http_503')).toBe(
      'VibeKing returned HTTP 503',
    )
    expect(vibeKingReason(t, 'vibeking_http_401')).toContain('rejected')
    expect(vibeKingReason(t, 'vibeking_RATE_LIMITED')).toBe(
      'VibeKing reported error RATE_LIMITED',
    )
    expect(vibeKingReason(t, 'vibeking_unreachable')).toBe(
      "VibeKing is unreachable or didn't answer in time",
    )
    expect(vibeKingReason(t, 'history_changed')).toBeUndefined()
  })

  it('labels capture, recall and health reasons', () => {
    expect(captureReasonLabel(t, '')).toBe('')
    expect(captureReasonLabel(t, 'manual_reset')).toBe(
      'Resynced by an administrator',
    )
    expect(captureReasonLabel(t, 'vibeking_unavailable')).toContain(
      'unreachable',
    )
    expect(captureReasonLabel(t, 'vibeking_http_503')).toBe(
      'VibeKing returned HTTP 503',
    )
    expect(captureReasonLabel(t, 'save_timeout')).toBe(
      'Saving to VibeKing timed out',
    )
    expect(recallReasonLabel(t, 'empty')).toBe('Nothing relevant found')
    expect(recallReasonLabel(t, undefined)).toBe('')
    expect(healthReasonLabel(t, 'vibeking_version_mismatch')).toContain('older')
    expect(healthReasonLabel(t, 'something_else')).toBe('something_else')
  })

  it('names the provider and protocol in the unsupported-protocol message', () => {
    const values = { vendor: 'openai', protocol: 'anthropic' }
    expect(t('validation.protocolUnsupported', values)).toBe(
      'OpenAI does not offer Anthropic Messages. Pick another protocol, or set the provider to Generic.',
    )
  })

  it('explains every degradation', () => {
    for (const reason of DEGRADATIONS) {
      const info = degradationInfo(t, reason)
      expect(info.label).not.toContain('enums.')
      expect(info.explanation).toBeTruthy()
      expect(info.action).toBeTruthy()
    }
    expect(degradationInfo(t, 'new_reason')).toEqual({ label: 'new_reason' })
  })
})

describe('gatewayErrorMessage', () => {
  it('maps known server messages and VibeKing reasons', () => {
    expect(
      gatewayErrorMessage(
        t,
        new GatewayError(
          'Revoke or update dependent keys before deleting this object',
          409,
          undefined,
          'in_use',
          { key_count: 3 },
        ),
      ),
    ).toBe('3 keys still use this.')
    expect(
      gatewayErrorMessage(
        t,
        new GatewayError(
          'root_key_not_allowed',
          403,
          undefined,
          'root_key_not_allowed',
        ),
      ),
    ).toBe(
      "Root API keys aren't accepted. Use a user API key from this account.",
    )
    expect(
      gatewayErrorMessage(
        t,
        new GatewayError(
          'VibeKing key belongs to another account',
          403,
          undefined,
          'other_account',
        ),
      ),
    ).toBe('This VibeKing API key belongs to another account.')
  })

  it('summarizes by category and keeps unexplained messages', () => {
    expect(gatewayErrorMessage(t, new GatewayError('Not Found', 404))).toBe(
      'This item no longer exists. Refresh and try again.',
    )
    expect(
      gatewayErrorMessage(
        t,
        new GatewayError(
          'VibeKing Gateway is not enabled',
          503,
          undefined,
          'not_enabled',
        ),
      ),
    ).toBe('The gateway is not enabled on this VibeKing server.')
    expect(gatewayErrorMessage(t, new Error('socket hang up'))).toBe(
      'socket hang up',
    )
  })
})

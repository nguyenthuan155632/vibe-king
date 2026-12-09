// @vitest-environment jsdom
import {
  OvClientError,
  normalizeOvClientError,
} from '#/shared/api/ov-client/errors'
import { describe, expect, it } from 'vitest'
import { formatDateTime, formatNumber } from './format'
import i18n from './index'

describe('Studio language at runtime', () => {
  it('sets the document language to the UI language', () => {
    expect(i18n.language).toBe('en')
    expect(document.documentElement.lang).toBe('en')
  })

  it('formats dates and numbers with the UI language instead of the browser default', () => {
    const date = new Date('2026-10-19T08:30:00Z')
    const options = { month: 'short', day: 'numeric', timeZone: 'UTC' } as const
    expect(formatDateTime(date, options)).toBe(
      new Intl.DateTimeFormat('en', options).format(date),
    )
    expect(formatNumber(12345)).toBe(new Intl.NumberFormat('en').format(12345))
  })

  it('adds API-key guidance and keeps server diagnostics intact', () => {
    const error = new OvClientError({
      code: 'UNAUTHENTICATED',
      message: 'Missing API key',
      details: { trace: 'raw' },
    })
    expect(error.message).toBe(
      'Missing API key Please go to Settings and set X-API-Key.',
    )
    expect(error.details).toEqual({ trace: 'raw' })
    expect(normalizeOvClientError(error)).toBe(error)
  })
})

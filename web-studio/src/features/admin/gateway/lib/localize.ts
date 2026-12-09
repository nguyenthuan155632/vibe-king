import type { TFunction } from 'i18next'

import type { GatewayKey } from '#/features/admin/gateway/lib/api'
import { toGatewayError } from '#/features/admin/gateway/lib/api'

/** `t` from `useTranslation('gateway')`. */
export type Translate = TFunction<'gateway'>

/** Degradation reasons with a label, explanation and suggested action. */
export const DEGRADATIONS = [
  'memory_store_failure',
  'unsafe_json',
  'upstream_changed',
  'missing_injection_record',
  'plugin_present',
  'ark_cache_parameters_changed',
  'hidden_tool_loop_failed',
  'hidden_tool_history_unavailable',
  'hidden_reply_without_anchor',
  'capture_parse_failure',
  'compaction_failed',
  'revocation_check_unavailable',
] as const

function label(t: Translate, group: string, value: string): string {
  return t(`enums.${group}.${value}`, { defaultValue: value })
}

export const protocolLabel = (t: Translate, protocol: string) =>
  label(t, 'protocol', protocol)

export const vendorLabel = (t: Translate, vendor: string) =>
  label(t, 'vendor', vendor)

export const authModeLabel = (t: Translate, mode: string) =>
  label(t, 'authMode', mode)

/** VibeKing API keys used directly have no name of their own. */
export const keyName = (t: Translate, key: GatewayKey) =>
  key.source === 'vibeking' ? t('keys.vibeking.name') : key.name

/** Request type: new message, tool step, housekeeping, memory sync… */
export const kindLabel = (t: Translate, kind: string) => label(t, 'kind', kind)

export const captureStatusLabel = (t: Translate, status: string) =>
  label(t, 'captureStatus', status)

/** VibeKing connection state: connected, degraded, starting. */
export const healthLabel = (t: Translate, status: string) =>
  label(t, 'health', status)

export const toolSkipReasonLabel = (t: Translate, reason: string) =>
  label(t, 'toolSkipReason', reason)

export const toolStopReasonLabel = (t: Translate, reason: string) =>
  label(t, 'toolStopReason', reason)

/** Reminder the model got to start a new context window: soft or hard. */
export const windowReminderLabel = (t: Translate, reminder: string) =>
  label(t, 'windowReminder', reminder)

const VIBEKING_REASONS: Record<string, string> = {
  vibeking_unavailable: 'unavailable',
  vibeking_unreachable: 'unavailable',
  vibeking_timeout: 'timeout',
  vibeking_circuit_open: 'circuitOpen',
  vibeking_budget_exhausted: 'budgetExhausted',
  vibeking_http_401: 'unauthorized',
  vibeking_version_mismatch: 'versionMismatch',
  vibeking_identity_missing: 'identityMissing',
  root_key_not_allowed: 'rootKey',
}

/**
 * Explains a reason reported for an VibeKing call (`vibeking_unavailable`,
 * `vibeking_http_<status>`, `vibeking_<CODE>`, …); undefined otherwise.
 */
export function vibeKingReason(
  t: Translate,
  reason: string,
): string | undefined {
  if (reason in VIBEKING_REASONS) {
    return t(`enums.vibeking.${VIBEKING_REASONS[reason]}`)
  }
  const http = /^vibeking_http_(\d{3})$/.exec(reason)
  if (http) return t('enums.vibeking.httpStatus', { status: http[1] })
  const code = /^vibeking_(.+)$/.exec(reason)
  if (code) return t('enums.vibeking.errorCode', { code: code[1] })
  return undefined
}

/** Why saving a conversation is in its current state; '' for the normal case. */
export function captureReasonLabel(t: Translate, reason?: string): string {
  if (!reason) return ''
  return vibeKingReason(t, reason) ?? label(t, 'captureReason', reason)
}

/** Outcome of recalling memory for a new message. */
export function recallReasonLabel(t: Translate, reason?: string): string {
  if (!reason) return ''
  return vibeKingReason(t, reason) ?? label(t, 'recallReason', reason)
}

/** Why the gateway reports VibeKing as degraded. */
export function healthReasonLabel(t: Translate, reason?: string): string {
  if (!reason) return ''
  return vibeKingReason(t, reason) ?? reason
}

export type DegradationInfo = {
  label: string
  /** What happened, in one sentence; absent for unknown reasons. */
  explanation?: string
  /** What the admin can do about it; absent for unknown reasons. */
  action?: string
}

/** Label, explanation and suggested action for a degraded request. */
export function degradationInfo(t: Translate, reason: string): DegradationInfo {
  if (!(DEGRADATIONS as readonly string[]).includes(reason)) {
    return { label: reason }
  }
  const key = `enums.degradation.${reason}`
  return {
    label: t(`${key}.label`),
    explanation: t(`${key}.explanation`),
    action: t(`${key}.action`),
  }
}

/** Stable API reason codes drive copy; raw detail is a fallback for unknown errors. */
export function gatewayErrorMessage(t: Translate, error: unknown): string {
  const failure = toGatewayError(error)
  const { detail, reason } = failure
  if (reason === 'other_account') return t('enums.vibeking.otherAccount')
  const vibeKing = vibeKingReason(t, reason)
  if (vibeKing) return vibeKing
  if (reason === 'other') return detail || t('errors.reasons.other')
  return t(`errors.reasons.${reason}`, {
    count: failure.keyCount,
    defaultValue: detail || t('errors.reasons.other'),
  })
}

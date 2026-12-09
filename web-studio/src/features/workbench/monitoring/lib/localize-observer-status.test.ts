import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'

import { localizeObserverStatusBlocks } from '#/features/workbench/monitoring/lib/localize-observer-status'

const translations: Record<string, string> = {
  'detail.columns.contextType': 'Context kind',
  'detail.columns.metric': 'Measure',
  'detail.columns.queries': 'Query count',
  'detail.columns.value': 'Reading',
  'detail.metrics.totalOperations': 'All operations',
  'detail.statusText.mount': 'Mount point {{path}} [plugin {{plugin}}]',
  'detail.values.total': 'Sum',
  'detail.values.unknown': 'Not classified',
  'queue.totalRow': 'Sum',
}

const t = ((key: string, options?: Record<string, unknown>) => {
  let value = translations[key] ?? key
  for (const [name, replacement] of Object.entries(options ?? {})) {
    value = value.replace(`{{${name}}}`, String(replacement))
  }
  return value
}) as TFunction<'monitoringPage'>

describe('localizeObserverStatusBlocks', () => {
  it('localizes registered observer labels and preserves technical values', () => {
    expect(
      localizeObserverStatusBlocks(
        [
          {
            headers: ['Metric', 'Value'],
            kind: 'table',
            rows: [['Total Operations', '12']],
          },
          {
            headers: ['Context Type', 'Queries'],
            kind: 'table',
            rows: [
              ['unknown', '8'],
              ['resource', '4'],
            ],
          },
          {
            kind: 'text',
            value: 'Mount: /local (plugin: localfs)',
          },
        ],
        t,
      ),
    ).toEqual([
      {
        headers: ['Measure', 'Reading'],
        kind: 'table',
        rows: [['All operations', '12']],
      },
      {
        headers: ['Context kind', 'Query count'],
        kind: 'table',
        rows: [
          ['Not classified', '8'],
          ['resource', '4'],
        ],
      },
      {
        kind: 'text',
        value: 'Mount point /local [plugin localfs]',
      },
    ])
  })

  it('localizes total rows only in summary columns', () => {
    const [block] = localizeObserverStatusBlocks(
      [
        {
          headers: ['Queue', 'Collection', 'Provider', 'Model', 'Operation'],
          kind: 'table',
          rows: [['TOTAL', 'TOTAL', 'TOTAL', 'TOTAL', 'TOTAL']],
        },
      ],
      t,
    )

    expect(block).toMatchObject({
      rows: [['Sum', 'Sum', 'TOTAL', 'TOTAL', 'TOTAL']],
    })
  })
})

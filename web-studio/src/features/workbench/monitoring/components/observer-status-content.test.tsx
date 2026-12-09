// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ObserverStatusContent } from '#/features/workbench/monitoring/components/observer-status-content'

const translations: Record<string, string> = {
  'detail.columns.contextType': 'Context kind',
  'detail.columns.count': 'Times',
  'detail.columns.metric': 'Measure',
  'detail.columns.operation': 'Action',
  'detail.columns.queries': 'Query count',
  'detail.columns.value': 'Reading',
  'detail.metrics.totalOperations': 'All operations',
  'detail.values.unknown': 'Not classified',
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => translations[key] ?? key,
  }),
}))

afterEach(cleanup)

describe('ObserverStatusContent', () => {
  it('renders localized labels from adjacent observer tables', () => {
    render(
      <ObserverStatusContent
        status={`
+-----------+-------+
| Operation | Count |
+-----------+-------+
| read      | 12    |
+-----------+-------+
+------------------+-------+
| Metric           | Value |
+------------------+-------+
| Total Operations | 12    |
+------------------+-------+
+--------------+---------+
| Context Type | Queries |
+--------------+---------+
| unknown      | 8       |
+--------------+---------+
`}
      />,
    )

    expect(screen.getByRole('columnheader', { name: 'Measure' })).toBeTruthy()
    expect(screen.getByText('All operations')).toBeTruthy()
    expect(
      screen.getByRole('columnheader', { name: 'Context kind' }),
    ).toBeTruthy()
    expect(screen.getByText('Not classified')).toBeTruthy()
    expect(screen.queryByText('Metric')).toBeNull()
    expect(screen.queryByText('unknown')).toBeNull()
  })
})

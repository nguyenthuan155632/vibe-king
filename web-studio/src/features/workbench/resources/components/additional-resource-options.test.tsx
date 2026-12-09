// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import i18n from '#/i18n'
import { AdditionalResourceOptions } from './additional-resource-options'
import type { AdditionalResourceOptionsValue } from './additional-resource-options'

afterEach(() => {
  cleanup()
})

const defaults: AdditionalResourceOptionsValue = {
  parseMode: 'default',
  processingMode: 'semantic_and_vectors',
  tagMode: 'replace',
  sourceName: '',
  tags: '',
  timeout: '',
  wait: false,
}

it('shows translated closed select labels for every enum', () => {
  const props = {
    disabled: false,
    isRemote: true,
    onChange: vi.fn(),
    t: i18n.getFixedT('en', 'addResource'),
  }
  const view = render(<AdditionalResourceOptions {...props} value={defaults} />)
  const labels = () =>
    screen
      .getAllByRole('combobox')
      .map(
        (node) => node.querySelector('[data-slot="select-value"]')?.textContent,
      )
  expect(labels()).toEqual(
    [
      'parseMode.default',
      'processingMode.semantic',
      'preserveStructure.serverDefault',
      'tagMode.replace',
    ].map((key) => i18n.t(`addResource:${key}`)),
  )
  for (const [patch, keys] of [
    [
      {
        parseMode: 'no_split',
        processingMode: 'vectors_only',
        preserveStructure: true,
        tagMode: 'append',
      },
      [
        'parseMode.noSplit',
        'processingMode.vectorsOnly',
        'preserveStructure.preserve',
        'tagMode.append',
      ],
    ],
    [
      { preserveStructure: false, tagMode: 'clear' },
      [
        'parseMode.default',
        'processingMode.semantic',
        'preserveStructure.flatten',
        'tagMode.clear',
      ],
    ],
  ] as const) {
    view.rerender(
      <AdditionalResourceOptions
        {...props}
        value={{ ...defaults, ...patch }}
      />,
    )
    expect(labels()).toEqual(keys.map((key) => i18n.t(`addResource:${key}`)))
  }
})

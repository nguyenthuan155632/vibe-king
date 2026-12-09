// @vitest-environment jsdom
import '#/i18n'
import { CodeEditor } from '#/shared/components/code-editor'
import { undoDepth } from '@codemirror/commands'
import { gotoLine, openSearchPanel } from '@codemirror/search'
import { EditorView } from '@codemirror/view'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { useTranslation } from 'react-i18next'
import { afterEach, beforeEach, expect, it } from 'vitest'

// jsdom has no layout engine; CodeMirror still schedules range measurements.
beforeEach(() => {
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: () => [],
  })
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(),
  })
})

function LocalizedEditor() {
  const { t } = useTranslation('studio')
  return (
    <CodeEditor
      initialContent="alpha"
      filename="sample.txt"
      ariaLabel={t('codeEditor.find')}
      enableLanguageSupport={false}
    />
  )
}

afterEach(() => {
  cleanup()
})

it('translates the search panel without losing editor content, selection or undo history', async () => {
  const { container } = render(<LocalizedEditor />)
  await waitFor(() =>
    expect(container.querySelector('.cm-editor')).not.toBeNull(),
  )
  const view = EditorView.findFromDOM(
    container.querySelector<HTMLElement>('.cm-editor')!,
  )!
  act(() => {
    view.dispatch({
      changes: { from: 5, insert: ' beta' },
      selection: { anchor: 10 },
    })
    openSearchPanel(view)
  })
  expect(screen.getByPlaceholderText('Find')).toBeTruthy()
  const history = undoDepth(view.state)
  expect(
    EditorView.findFromDOM(container.querySelector<HTMLElement>('.cm-editor')!),
  ).toBe(view)
  expect(view.state.doc.toString()).toBe('alpha beta')
  expect(view.state.selection.main.anchor).toBe(10)
  expect(undoDepth(view.state)).toBe(history)
})

it('translates the goto dialog and navigates to the entered line', async () => {
  const { container } = render(
    <CodeEditor
      initialContent={'one\ntwo\nthree'}
      filename="sample.txt"
      enableLanguageSupport={false}
    />,
  )
  await waitFor(() =>
    expect(container.querySelector('.cm-editor')).not.toBeNull(),
  )
  const view = EditorView.findFromDOM(
    container.querySelector<HTMLElement>('.cm-editor')!,
  )!
  act(() => {
    gotoLine(view)
  })
  const input = screen.getByRole<HTMLInputElement>('textbox', {
    name: 'Go to line:',
  })
  fireEvent.change(input, { target: { value: '3' } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'go' }))
  })
  expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(3)
  expect(screen.queryByRole('textbox', { name: 'Go to line:' })).toBeNull()
})

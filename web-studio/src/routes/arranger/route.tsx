import { ArrangerRoute } from '#/features/workbench/arranger/page'
import { createFileRoute } from '@tanstack/react-router'

type ArrangerSearch = {
  selected?: string
  uri?: string
}

export const Route = createFileRoute('/arranger')({
  validateSearch: (search: Record<string, unknown>): ArrangerSearch => ({
    selected: typeof search.selected === 'string' ? search.selected : undefined,
    uri: typeof search.uri === 'string' ? search.uri : undefined,
  }),
  component: ArrangerRoute,
})

// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  SkillScopeTabs,
  getSkillsForScope,
} from '#/features/workbench/skills/components/skill-scope-tabs'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      if (key === 'tabs.user') return 'User skills'
      if (key === 'tabs.agent') return 'Shared skills'
      return key
    },
  }),
}))

afterEach(cleanup)

describe('SkillScopeTabs', () => {
  const skills = [
    { name: 'user-reviewer', scope: 'user' as const },
    { name: 'shared-planner', scope: 'agent' as const },
  ]

  it('filters skills by the selected scope', () => {
    expect(getSkillsForScope(skills, 'user')).toEqual([skills[0]])
    expect(getSkillsForScope(skills, 'agent')).toEqual([skills[1]])
  })

  it('shows counts and switches to the selected scope', () => {
    const onScopeChange = vi.fn()

    render(
      <SkillScopeTabs
        activeScope="user"
        skills={skills}
        onScopeChange={onScopeChange}
      />,
    )

    const userTab = screen.getByRole('tab', { name: /User skills1/ })
    const sharedTab = screen.getByRole('tab', { name: /Shared skills1/ })

    expect(userTab.getAttribute('aria-selected')).toBe('true')
    expect(sharedTab.getAttribute('aria-selected')).toBe('false')

    fireEvent.click(sharedTab)

    expect(onScopeChange).toHaveBeenCalledWith('agent')
  })
})

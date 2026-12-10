// @vitest-environment jsdom
import { StudioManagementNavigation } from '#/app/navigation/studio-management-navigation'
import '#/i18n'
import { SidebarProvider } from '#/shared/ui/sidebar'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('#/shared/hooks/use-mobile', () => ({ useIsMobile: () => false }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    ...props
  }: {
    to: string
    children?: React.ReactNode
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}))
afterEach(cleanup)
it.each([false, true])(
  'shows real management destinations with Root configuration access=%s',
  (isRoot) => {
    render(
      <SidebarProvider>
        <StudioManagementNavigation
          pathname="/admin/users/groups"
          isRoot={isRoot}
        />
      </SidebarProvider>,
    )
    const links = screen.getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/admin/users',
      '/admin/users/groups',
      '/admin/users/permissions',
      '/admin/users/memory-templates',
      '/admin/configuration',
      ...(isRoot ? ['/admin/configuration/server'] : []),
    ])
    expect(links[1].hasAttribute('data-active')).toBe(true)
    expect(links[0].hasAttribute('data-active')).toBe(false)
  },
)

it('highlights only server configuration in the service management group', () => {
  render(
    <SidebarProvider>
      <StudioManagementNavigation
        pathname="/admin/configuration/server"
        isRoot
      />
    </SidebarProvider>,
  )
  const server = screen.getByRole('link', { name: 'Server configuration' })
  const configuration = screen.getByRole('link', { name: 'Configuration' })
  expect(server.hasAttribute('data-active')).toBe(true)
  expect(configuration.hasAttribute('data-active')).toBe(false)
})

it('shows only server configuration in local development', () => {
  render(
    <SidebarProvider>
      <StudioManagementNavigation
        pathname="/admin/users"
        isRoot
        developmentMode
      />
    </SidebarProvider>,
  )
  expect(screen.getAllByRole('link')).toHaveLength(1)
  expect(
    screen.getByRole('link', { name: 'Server configuration' }),
  ).toBeTruthy()
})

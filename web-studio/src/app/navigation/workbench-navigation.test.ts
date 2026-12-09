import { NAV_ITEMS, NAV_SECTIONS } from '#/app/navigation/workbench-navigation'
import i18n from '#/i18n'
import {
  featureForPath,
  isStudioFeatureVisible,
} from '#/shared/lib/studio-service'
import { expect, it } from 'vitest'

it('lists the workspace destinations in order, including the arranger', () => {
  expect(
    NAV_ITEMS.filter((item) => item.section === 'workspace').map(
      (item) => item.to,
    ),
  ).toEqual([
    '/home',
    '/filesystem',
    '/retrieval',
    '/skills',
    '/compile',
    '/arranger',
  ])
})

it('gives every entry a unique id, a known section and a translated title', () => {
  const sections = NAV_SECTIONS.map((section) => section.id as string)
  expect(new Set(NAV_ITEMS.map((item) => item.id)).size).toBe(NAV_ITEMS.length)
  for (const item of NAV_ITEMS) {
    expect(sections).toContain(item.section)
    expect(i18n.exists(item.titleKey, { ns: 'appShell' })).toBe(true)
  }
  expect(i18n.t('navigation.arranger.title', { ns: 'appShell' })).toBe(
    'Arrange',
  )
})

it('shows the arranger under the same rule as the other extension pages', () => {
  const arranger = featureForPath('/arranger')!
  expect(arranger.domain).toBe(featureForPath('/compile')!.domain)
  expect(isStudioFeatureVisible('opensource', arranger)).toBe(true)
  expect(isStudioFeatureVisible('unknown', arranger)).toBe(false)
})

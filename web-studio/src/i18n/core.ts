import i18n from 'i18next'

import { defaultLanguage, resources } from './resources'

i18n.init({
  defaultNS: 'common',
  fallbackLng: defaultLanguage,
  lng: defaultLanguage,
  interpolation: {
    escapeValue: false,
  },
  ns: Object.keys(resources[defaultLanguage]),
  resources,
  returnNull: false,
  supportedLngs: [defaultLanguage],
})

export default i18n

if (typeof document !== 'undefined') {
  document.documentElement.lang = defaultLanguage
}

import activity from './en/activity'
import arranger from './en/arranger'
import compile from './en/compile'
import dataManagement from './en/data-management'
import memoryTemplates from './en/memory-templates'
import onboarding from './en/onboarding'
import resources from './en/resources'
import studio from './en/studio'
import memoryPolicy from './en/user-memory-policy'
import workspace from './en/workspace'

const en = {
  studio,
  onboarding,
  arranger,
  dataManagement,
  compile,
  ...workspace,
  ...resources,
  ...activity,
  settings: { ...workspace.settings, memoryPolicy, memoryTemplates },
} as const

export default en

import { ChevronDownIcon, ChevronUpIcon, SparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '#/shared/ui/button'

const SKILL_FOLDER = 'examples/skills/ov-experience-memory'

export function ExperienceSetupGuide() {
  const [expanded, setExpanded] = useState(false)
  const { t } = useTranslation('agentExperiencePage')

  return (
    <section
      aria-labelledby="experience-setup-title"
      className="rounded-lg border border-border/60 bg-muted/10 px-3 py-1.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <SparklesIcon className="size-4 shrink-0 text-muted-foreground" />
          <h2 id="experience-setup-title" className="text-sm font-medium">
            {t('setup.title')}
          </h2>
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={expanded}
          aria-controls="experience-setup-steps"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t('setup.collapse') : t('setup.expand')}
          {expanded ? <ChevronUpIcon /> : <ChevronDownIcon />}
        </Button>
      </div>
      <div id="experience-setup-steps" hidden={!expanded}>
        <ol className="mt-4 divide-y divide-border/60 text-sm">
          <li className="flex flex-wrap items-center gap-3 py-3">
            <StepNumber number={1} />
            <span>{t('setup.connect')}</span>
          </li>
          <li className="py-3">
            <div className="flex flex-wrap items-center gap-3">
              <StepNumber number={2} />
              <span>{t('setup.install')}</span>
            </div>
            <p className="mt-2 text-muted-foreground sm:ml-9">
              {t('setup.installHint')}{' '}
              <code className="rounded border bg-muted/50 px-1.5 py-0.5 text-xs break-all select-text">
                {SKILL_FOLDER}
              </code>
            </p>
          </li>
          <li className="py-3">
            <div className="flex flex-wrap items-center gap-3">
              <StepNumber number={3} />
              <span>{t('setup.enable')}</span>
            </div>
            <p className="mt-2 text-muted-foreground sm:ml-9">
              {t('setup.enableHint')}
            </p>
          </li>
        </ol>
      </div>
    </section>
  )
}

function StepNumber({ number }: { number: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-6 shrink-0 items-center justify-center rounded-full border border-dashed border-primary/50 text-xs font-medium text-primary"
    >
      {number}
    </span>
  )
}

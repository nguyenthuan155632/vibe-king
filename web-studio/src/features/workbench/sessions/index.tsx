import { getRouteApi, Link } from '@tanstack/react-router'
import { ArrowLeftIcon, CompassIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Thread } from '#/features/workbench/sessions/components/thread'
import { ThreadList } from '#/features/workbench/sessions/components/thread-list'
import { cn } from '#/shared/lib/utils'
import { Button } from '#/shared/ui/button'

const routeApi = getRouteApi('/sessions/')

export function SessionsPage() {
  const { t } = useTranslation('sessions')
  const { s: activeSessionId } = routeApi.useSearch()

  return (
    <div className="@container/sessions -mx-4 -my-6 flex h-[calc(100svh-3rem)] min-w-0 overflow-hidden md:-mx-6">
      <ThreadList
        activeSessionId={activeSessionId}
        className={
          activeSessionId
            ? 'hidden @min-[40rem]/sessions:flex'
            : 'w-full @min-[40rem]/sessions:w-72'
        }
      />
      <section
        className={cn(
          'min-w-0 flex-1 flex-col bg-background',
          activeSessionId ? 'flex' : 'hidden @min-[40rem]/sessions:flex',
        )}
      >
        {activeSessionId ? (
          <>
            <div className="shrink-0 border-b border-border/70 px-4 py-2 @min-[40rem]/sessions:hidden">
              <Button
                render={<Link to="/sessions" search={{ s: undefined }} />}
                nativeButton={false}
                variant="ghost"
                size="sm"
              >
                <ArrowLeftIcon />
                {t('threadList.backToList')}
              </Button>
            </div>
            <div className="min-h-0 flex-1">
              <Thread sessionId={activeSessionId} />
            </div>
          </>
        ) : (
          <SessionsEmpty />
        )}
      </section>
    </div>
  )
}

function SessionsEmpty() {
  const { t } = useTranslation('sessions')

  return (
    <div className="flex h-full flex-col items-center justify-center gap-6">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-muted">
        <CompassIcon className="size-7 text-muted-foreground" />
      </div>
      <div className="text-center">
        <h3 className="text-sm font-medium text-foreground">
          {t('empty.title')}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('empty.description')}
        </p>
      </div>
    </div>
  )
}

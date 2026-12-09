import { CompassIcon } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAppConnection } from '#/features/connection/hooks/use-app-connection'
import { useStudioService } from '#/features/connection/hooks/use-studio-service'
import { MemoryImpact } from '#/features/workbench/sessions/components/memory-impact'
import { MessageList } from '#/features/workbench/sessions/components/message-list'
import { useSessionTitles } from '#/features/workbench/sessions/lib/use-session-titles'
import {
  useSession,
  useSessionMessages,
} from '#/features/workbench/sessions/lib/use-sessions'

const PixelBlast = lazy(() => import('#/shared/ui/pixel-blast'))
const PRODUCT_NAME = 'VibeKing'

interface ThreadProps {
  sessionId: string
}

export function Thread(props: ThreadProps) {
  const { identityScopeKey } = useAppConnection()
  return (
    <SessionThread key={`${identityScopeKey}:${props.sessionId}`} {...props} />
  )
}

function SessionThread({ sessionId }: ThreadProps) {
  const { t } = useTranslation('sessions')
  const service = useStudioService()
  const { identityScopeKey } = useAppConnection()
  const { getTitle } = useSessionTitles(identityScopeKey)
  const title = getTitle(sessionId)

  const { data: session } = useSession(sessionId)
  const {
    data: historyMessages,
    isPending: historyLoading,
    error: historyError,
  } = useSessionMessages(sessionId)
  const messages = historyMessages ?? []

  const [showBackground, setShowBackground] = useState(false)

  useEffect(() => {
    const id =
      'requestIdleCallback' in window
        ? window.requestIdleCallback(() => setShowBackground(true))
        : globalThis.setTimeout(() => setShowBackground(true), 200)
    return () => {
      if ('requestIdleCallback' in window)
        window.cancelIdleCallback(id as number)
      else clearTimeout(id)
    }
  }, [])

  const isEmpty = messages.length === 0

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col">
      {/* PixelBlast background — deferred until idle */}
      {showBackground && isEmpty && (
        <div className="pointer-events-none absolute inset-0 z-0 opacity-40">
          <Suspense fallback={null}>
            <PixelBlast
              color="#008bad"
              pixelSize={1}
              edgeFade={0.2}
              speed={1.55}
              enableRipples={false}
            />
          </Suspense>
        </div>
      )}

      <div className="relative z-10 flex h-12 items-center justify-between gap-4 border-b border-border/50 bg-background/95 px-6">
        <h2 className="truncate text-sm font-medium text-foreground">
          {title || sessionId}
        </h2>
        {service.provider === 'opensource' ? (
          <MemoryImpact session={session} />
        ) : null}
      </div>

      <div className="relative z-10 flex flex-1 flex-col items-center overflow-y-auto px-4 pt-6 pb-6">
        {historyLoading ? (
          <div role="status" className="py-6 text-sm text-muted-foreground">
            {t('threadList.loading')}
          </div>
        ) : historyError ? (
          <div role="alert" className="py-6 text-sm text-destructive">
            {t('chat.historyLoadFailed', { error: historyError.message })}
          </div>
        ) : isEmpty ? (
          <ThreadEmpty />
        ) : (
          <MessageList messages={messages} />
        )}
      </div>
    </div>
  )
}

function ThreadEmpty() {
  const { t } = useTranslation('sessions')

  return (
    <div className="flex grow flex-col items-center justify-center gap-3">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/15 to-primary/5 ring-1 ring-primary/10">
        <CompassIcon className="size-7 text-primary/70" />
      </div>
      <div className="text-center">
        <h3 className="text-base font-medium text-foreground">
          {PRODUCT_NAME}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('chat.emptyReadDescription')}
        </p>
      </div>
    </div>
  )
}

import type { ModelConfig } from '#/features/admin/server-configuration/lib/config-file-api'
import {
  ROUTING_SORTS,
  endpointVariant,
  endpointsUrl,
  parseEndpoints,
  readRouting,
  writeRouting,
} from '#/features/admin/server-configuration/lib/openrouter-routing'
import type { Routing } from '#/features/admin/server-configuration/lib/openrouter-routing'
import { PLAIN_INPUT_PROPS } from '#/shared/lib/form-input'
import { Field, FieldLabel } from '#/shared/ui/field'
import { Input } from '#/shared/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '#/shared/ui/select'
import { Switch } from '#/shared/ui/switch'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

const REASONING = ['none', 'minimal', 'low', 'medium', 'high'] as const
const DEFAULT = '__default'
const PRICE_FIELDS = [
  {
    key: 'maxPrompt',
    id: 'openrouter-max-prompt',
    label: 'models.routing.maxPrompt',
  },
  {
    key: 'maxCompletion',
    id: 'openrouter-max-completion',
    label: 'models.routing.maxCompletion',
  },
] as const
const PIN = 'pin:'

function usd(value: number) {
  return `$${value < 0.1 ? value.toFixed(3) : value.toFixed(2)}`
}

export function OpenRouterRouting({
  value,
  model,
  onChange,
  readOnly,
}: {
  value: ModelConfig
  model: string
  onChange: (next: ModelConfig) => void
  readOnly: boolean
}) {
  const { t } = useTranslation('settings')
  const routing = readRouting(value)
  // A public listing: only the model ID leaves this machine.
  const endpoints = useQuery({
    queryKey: ['openrouter-endpoints', model],
    enabled: Boolean(model),
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(endpointsUrl(model), { signal })
      if (!response.ok) throw new Error(String(response.status))
      return parseEndpoints(await response.json())
    },
  })
  const list = endpoints.data ?? []
  const update = (patch: Partial<Routing>) =>
    onChange(writeRouting(value, { ...routing, ...patch }))
  const selected =
    routing.mode === 'pin' ? `${PIN}${routing.pinned}` : routing.mode
  const automatic = [
    { value: 'default', label: t('models.routing.default') },
    ...ROUTING_SORTS.map((sort) => ({
      value: sort,
      label: t(`models.routing.sort.${sort}`),
    })),
  ]
  const pins = list.map((endpoint) => {
    const variant = endpointVariant(endpoint)
    return {
      value: `${PIN}${endpoint.tag}`,
      label: t('models.routing.pinOption', {
        provider: variant
          ? `${endpoint.providerName} · ${variant}`
          : endpoint.providerName,
        prompt: usd(endpoint.prompt),
        completion: usd(endpoint.completion),
      }),
    }
  })
  // Keep a pin that the live listing no longer shows selectable.
  if (routing.mode === 'pin' && !list.some((e) => e.tag === routing.pinned))
    pins.push({ value: selected, label: routing.pinned })
  const items = [...automatic, ...pins]
  const reasoning =
    typeof value.reasoning_effort === 'string' && value.reasoning_effort
      ? value.reasoning_effort
      : DEFAULT
  const priceInput = (
    key: 'maxPrompt' | 'maxCompletion',
    id: string,
    label: string,
  ) => (
    <Field key={key} className="gap-2">
      <FieldLabel htmlFor={id} className="text-xs">
        {label}
      </FieldLabel>
      <Input
        {...PLAIN_INPUT_PROPS}
        id={id}
        type="number"
        min={0}
        step="any"
        className="h-10"
        readOnly={readOnly}
        placeholder={t('models.routing.noCap')}
        value={routing[key] ?? ''}
        onChange={(event) =>
          update({
            [key]:
              event.target.value === '' ? null : Number(event.target.value),
          })
        }
      />
    </Field>
  )
  return (
    <fieldset className="grid gap-4 border-t pt-4">
      <legend className="text-sm">{t('models.routing.title')}</legend>
      <Field className="gap-2">
        <FieldLabel htmlFor="openrouter-provider" className="text-xs">
          {t('models.routing.provider')}
        </FieldLabel>
        <Select
          value={selected}
          disabled={readOnly}
          items={items}
          onValueChange={(next) => {
            const choice = String(next ?? 'default')
            if (choice.startsWith(PIN))
              update({ mode: 'pin', pinned: choice.slice(PIN.length) })
            else
              update({
                mode: choice as Routing['mode'],
                pinned: '',
                fallback: false,
              })
          }}
        >
          <SelectTrigger id="openrouter-provider" className="h-10 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start" className="max-h-80 bg-popover">
            <SelectGroup>
              <SelectLabel>{t('models.routing.automatic')}</SelectLabel>
              {automatic.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
            {pins.length > 0 && (
              <SelectGroup>
                <SelectLabel>{t('models.routing.pinned')}</SelectLabel>
                {pins.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground" role="status">
          {endpoints.isPending && model
            ? t('models.routing.loading')
            : endpoints.isError
              ? t('models.routing.loadFailed')
              : t('models.routing.hint')}
        </p>
      </Field>
      {routing.mode === 'pin' && (
        <Field orientation="horizontal" className="items-center gap-3">
          <Switch
            id="openrouter-fallback"
            checked={routing.fallback}
            disabled={readOnly}
            onCheckedChange={(checked) => update({ fallback: checked })}
          />
          <FieldLabel htmlFor="openrouter-fallback" className="text-xs">
            {t('models.routing.fallback')}
          </FieldLabel>
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        {PRICE_FIELDS.map((field) =>
          priceInput(field.key, field.id, t(field.label)),
        )}
      </div>
      <Field className="gap-2">
        <FieldLabel htmlFor="openrouter-reasoning" className="text-xs">
          {t('models.routing.reasoning')}
        </FieldLabel>
        <Select
          value={reasoning}
          disabled={readOnly}
          items={[
            { value: DEFAULT, label: t('models.routing.reasoningDefault') },
            ...REASONING.map((level) => ({ value: level, label: level })),
          ]}
          onValueChange={(next) =>
            onChange({
              ...value,
              reasoning_effort: next === DEFAULT || !next ? null : next,
            })
          }
        >
          <SelectTrigger id="openrouter-reasoning" className="h-10 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start" className="bg-popover">
            <SelectItem value={DEFAULT}>
              {t('models.routing.reasoningDefault')}
            </SelectItem>
            {REASONING.map((level) => (
              <SelectItem key={level} value={level}>
                {level}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {t('models.routing.reasoningHint')}
        </p>
      </Field>
    </fieldset>
  )
}

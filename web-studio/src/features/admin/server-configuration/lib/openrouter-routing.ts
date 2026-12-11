import type { ModelConfig } from '#/features/admin/server-configuration/lib/config-file-api'

// OpenRouter provider routing, kept in a VLM entry's `extra_request_body.provider`.
// See https://openrouter.ai/docs/features/provider-routing

export const ROUTING_SORTS = ['price', 'throughput', 'latency'] as const
export type RoutingSort = (typeof ROUTING_SORTS)[number]

export type Routing = {
  /** `default`, a sort order, or `pin` for one fixed provider. */
  mode: 'default' | RoutingSort | 'pin'
  /** Endpoint tag such as `relace/fp4`; set when mode is `pin`. */
  pinned: string
  /** With a pinned provider: let OpenRouter move to others when it fails. */
  fallback: boolean
  /** USD per million tokens; null leaves that side uncapped. */
  maxPrompt: number | null
  maxCompletion: number | null
}

export type OpenRouterEndpoint = {
  tag: string
  providerName: string
  quantization: string
  /** USD per million tokens. */
  prompt: number
  completion: number
  uptime: number | null
}

const MANAGED = ['sort', 'only', 'order', 'allow_fallbacks', 'max_price']
const PER_MILLION = 1_000_000

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function price(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function isOpenRouter(config: ModelConfig): boolean {
  return /(^|\/\/|\.)openrouter\.ai(\/|$)/i.test(String(config.api_base || ''))
}

export function readRouting(config: ModelConfig): Routing {
  const provider = record(record(config.extra_request_body).provider)
  const only = Array.isArray(provider.only) ? provider.only : []
  const order = Array.isArray(provider.order) ? provider.order : []
  const maxPrice = record(provider.max_price)
  const pinned = String(only[0] ?? order[0] ?? '')
  const sort = ROUTING_SORTS.find((item) => item === provider.sort)
  return {
    mode: pinned ? 'pin' : (sort ?? 'default'),
    pinned,
    fallback: pinned
      ? !only.length && provider.allow_fallbacks !== false
      : false,
    maxPrompt: price(maxPrice.prompt),
    maxCompletion: price(maxPrice.completion),
  }
}

/** Returns the entry with its routing replaced; other request extras are kept. */
export function writeRouting(
  config: ModelConfig,
  routing: Routing,
): ModelConfig {
  const body = { ...record(config.extra_request_body) }
  const provider = Object.fromEntries(
    Object.entries(record(body.provider)).filter(
      ([key]) => !MANAGED.includes(key),
    ),
  )
  if (routing.mode === 'pin' && routing.pinned) {
    if (routing.fallback) {
      provider.order = [routing.pinned]
      provider.allow_fallbacks = true
    } else {
      provider.only = [routing.pinned]
      provider.allow_fallbacks = false
    }
  } else if (routing.mode !== 'default' && routing.mode !== 'pin') {
    provider.sort = routing.mode
  }
  const maxPrice = {
    ...(routing.maxPrompt !== null ? { prompt: routing.maxPrompt } : {}),
    ...(routing.maxCompletion !== null
      ? { completion: routing.maxCompletion }
      : {}),
  }
  if (Object.keys(maxPrice).length) provider.max_price = maxPrice
  if (Object.keys(provider).length) body.provider = provider
  else delete body.provider
  return {
    ...config,
    extra_request_body: Object.keys(body).length ? body : null,
  }
}

/** Parses OpenRouter's public `/models/{id}/endpoints` answer, cheapest first. */
export function parseEndpoints(payload: unknown): OpenRouterEndpoint[] {
  const endpoints = record(record(payload).data).endpoints
  if (!Array.isArray(endpoints)) return []
  return endpoints
    .map(record)
    .filter((item) => typeof item.tag === 'string' && item.tag)
    .map((item) => {
      const pricing = record(item.pricing)
      return {
        tag: String(item.tag),
        providerName: String(item.provider_name || item.tag),
        quantization: String(item.quantization || ''),
        prompt: Number(pricing.prompt || 0) * PER_MILLION,
        completion: Number(pricing.completion || 0) * PER_MILLION,
        uptime: price(item.uptime_last_30m),
      }
    })
    .sort((a, b) => a.prompt + a.completion - (b.prompt + b.completion))
}

/** Short name that tells endpoints of one provider apart, e.g. `fp4` or `us`. */
export function endpointVariant(endpoint: OpenRouterEndpoint): string {
  const slash = endpoint.tag.indexOf('/')
  if (slash >= 0) return endpoint.tag.slice(slash + 1)
  return endpoint.quantization && endpoint.quantization !== 'unknown'
    ? endpoint.quantization
    : ''
}

export function endpointsUrl(model: string): string {
  return `https://openrouter.ai/api/v1/models/${model
    .split('/')
    .map(encodeURIComponent)
    .join('/')}/endpoints`
}

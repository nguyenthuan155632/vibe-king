import {
  endpointVariant,
  endpointsUrl,
  isOpenRouter,
  parseEndpoints,
  readRouting,
  writeRouting,
} from '#/features/admin/server-configuration/lib/openrouter-routing'
import { describe, expect, it } from 'vitest'

const base = {
  model: 'z-ai/glm-5.3-flash',
  api_base: 'https://openrouter.ai/api/v1',
}
const none = {
  maxPrompt: null,
  maxCompletion: null,
  fallback: false,
  pinned: '',
}

describe('OpenRouter routing', () => {
  it('detects OpenRouter by its API URL only', () => {
    expect(isOpenRouter(base)).toBe(true)
    expect(isOpenRouter({ api_base: 'http://localhost:11434/v1' })).toBe(false)
    expect(isOpenRouter({ api_base: 'https://notopenrouter.ai/v1' })).toBe(
      false,
    )
  })

  it('pins one provider without fallback, keeping other request extras', () => {
    const next = writeRouting(
      {
        ...base,
        extra_request_body: {
          top_k: 5,
          provider: { sort: 'price', quantizations: ['fp8'] },
        },
      },
      { ...none, mode: 'pin', pinned: 'relace/fp4', maxPrompt: 0.05 },
    )
    expect(next.extra_request_body).toEqual({
      top_k: 5,
      provider: {
        quantizations: ['fp8'],
        only: ['relace/fp4'],
        allow_fallbacks: false,
        max_price: { prompt: 0.05 },
      },
    })
    expect(readRouting(next)).toEqual({
      mode: 'pin',
      pinned: 'relace/fp4',
      fallback: false,
      maxPrompt: 0.05,
      maxCompletion: null,
    })
  })

  it('prefers a provider with fallback through order', () => {
    const next = writeRouting(base, {
      ...none,
      mode: 'pin',
      pinned: 'relace',
      fallback: true,
    })
    expect(next.extra_request_body).toEqual({
      provider: { order: ['relace'], allow_fallbacks: true },
    })
    expect(readRouting(next).fallback).toBe(true)
  })

  it('round-trips sort orders and clears routing back to nothing', () => {
    const sorted = writeRouting(base, { ...none, mode: 'price' })
    expect(sorted.extra_request_body).toEqual({ provider: { sort: 'price' } })
    expect(readRouting(sorted).mode).toBe('price')
    expect(
      writeRouting(sorted, { ...none, mode: 'default' }).extra_request_body,
    ).toBeNull()
  })

  it('lists endpoints cheapest first with prices per million tokens', () => {
    const endpoints = parseEndpoints({
      data: {
        endpoints: [
          {
            tag: 'z-ai/fp8',
            provider_name: 'Z.AI',
            quantization: 'fp8',
            pricing: { prompt: '0.00000015', completion: '0.0000005' },
            uptime_last_30m: 100,
          },
          {
            tag: 'relace/fp4',
            provider_name: 'Relace',
            quantization: 'fp4',
            pricing: { prompt: '0.0000000356', completion: '0.0000000784' },
          },
          { provider_name: 'no tag' },
        ],
      },
    })
    expect(endpoints.map((e) => e.tag)).toEqual(['relace/fp4', 'z-ai/fp8'])
    expect(endpoints[0].prompt).toBeCloseTo(0.0356)
    expect(endpoints[1].completion).toBeCloseTo(0.5)
    expect(parseEndpoints({})).toEqual([])
  })

  it('builds the public endpoints URL', () => {
    expect(endpointsUrl('z-ai/glm-5.3-flash')).toBe(
      'https://openrouter.ai/api/v1/models/z-ai/glm-5.3-flash/endpoints',
    )
  })

  it('names endpoint variants so one provider’s endpoints differ', () => {
    const endpoint = {
      providerName: 'Sail Research',
      quantization: 'fp4',
      prompt: 0,
      completion: 0,
      uptime: null,
    }
    expect(endpointVariant({ ...endpoint, tag: 'sail-research/us' })).toBe('us')
    expect(endpointVariant({ ...endpoint, tag: 'fireworks/spot/flex' })).toBe(
      'spot/flex',
    )
    expect(endpointVariant({ ...endpoint, tag: 'together' })).toBe('fp4')
    expect(
      endpointVariant({ ...endpoint, tag: 'venice', quantization: 'unknown' }),
    ).toBe('')
  })
})

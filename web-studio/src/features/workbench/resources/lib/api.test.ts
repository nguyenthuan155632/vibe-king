import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  deleteSharedResource,
  fetchDirectorySidecarContent,
  fetchFsList,
  transferSharedResource,
} from '#/features/workbench/resources/lib/api'
import type * as OvClientModule from '#/shared/api/ov-client/index'

const {
  deleteResourcesMock,
  getContentReadMock,
  getFsLsMock,
  postResourcesCpMock,
  postResourcesMvMock,
} = vi.hoisted(() => ({
  deleteResourcesMock: vi.fn(),
  getContentReadMock: vi.fn(),
  getFsLsMock: vi.fn(),
  postResourcesCpMock: vi.fn(),
  postResourcesMvMock: vi.fn(),
}))

vi.mock('#/shared/api/ov-client/index', async (importOriginal) => {
  const original = await importOriginal<typeof OvClientModule>()
  return {
    ...original,
    deleteResources: deleteResourcesMock,
    getContentRead: getContentReadMock,
    getFsLs: getFsLsMock,
    postResourcesCp: postResourcesCpMock,
    postResourcesMv: postResourcesMvMock,
  }
})

beforeEach(() => {
  deleteResourcesMock.mockReset()
  deleteResourcesMock.mockResolvedValue({
    data: { status: 'ok', result: { semantic_status: 'complete' } },
    headers: {},
    status: 200,
  })
  postResourcesCpMock.mockReset()
  postResourcesCpMock.mockResolvedValue({
    data: { status: 'ok', result: { semantic_status: 'queued' } },
    headers: {},
    status: 200,
  })
  postResourcesMvMock.mockReset()
  postResourcesMvMock.mockResolvedValue({
    data: { status: 'ok', result: {} },
    headers: {},
    status: 200,
  })
  getContentReadMock.mockReset()
  getFsLsMock.mockReset()
  getFsLsMock.mockResolvedValue({
    data: { status: 'ok', result: [] },
    headers: {},
    status: 200,
  })
})

describe('fetchDirectorySidecarContent', () => {
  it.each(['abstract', 'overview'] as const)(
    'does not read a %s sidecar for the virtual root',
    async (level) => {
      await expect(
        fetchDirectorySidecarContent('vibe://', level),
      ).resolves.toBe('')
      expect(getContentReadMock).not.toHaveBeenCalled()
    },
  )

  it('reads raw L0/L1 sidecars instead of the body-only semantic accessors', async () => {
    getContentReadMock.mockResolvedValue({
      data: {
        status: 'ok',
        result: '---\ndirectory: vibe://resources/demo/\n---',
      },
      headers: {},
      status: 200,
    })

    await expect(
      fetchDirectorySidecarContent('vibe://resources/demo/', 'abstract'),
    ).resolves.toContain('directory: vibe://resources/demo/')
    expect(getContentReadMock).toHaveBeenCalledWith({
      query: {
        uri: 'vibe://resources/demo/.abstract.md',
        offset: 0,
        limit: -1,
        raw: true,
      },
    })
  })
})

describe('deleteSharedResource', () => {
  it('uses the restricted endpoint and waits for index cleanup', async () => {
    await deleteSharedResource('vibe://resources/project', true)

    expect(deleteResourcesMock).toHaveBeenCalledWith({
      query: { uri: 'vibe://resources/project', recursive: true, wait: true },
    })
  })

  it('rejects non-shared URIs before sending a request', async () => {
    await expect(
      deleteSharedResource('vibe://user/alice/resources/private', true),
    ).rejects.toThrow()
    expect(deleteResourcesMock).not.toHaveBeenCalled()
  })
})

describe('transferSharedResource', () => {
  it('copies directories recursively through the restricted endpoint', async () => {
    await expect(
      transferSharedResource(
        'copy',
        'vibe://resources/source/',
        'vibe://resources/copy/',
        true,
      ),
    ).resolves.toEqual({ semanticStatus: 'queued' })
    expect(postResourcesCpMock).toHaveBeenCalledWith({
      body: {
        from_uri: 'vibe://resources/source',
        to_uri: 'vibe://resources/copy',
        recursive: true,
      },
    })
  })

  it('moves through the restricted endpoint', async () => {
    await transferSharedResource(
      'move',
      'vibe://resources/old.md',
      'vibe://resources/new.md',
      false,
    )
    expect(postResourcesMvMock).toHaveBeenCalledWith({
      body: {
        from_uri: 'vibe://resources/old.md',
        to_uri: 'vibe://resources/new.md',
      },
    })
  })

  it('rejects a non-shared target before sending a request', async () => {
    await expect(
      transferSharedResource(
        'copy',
        'vibe://resources/source',
        'vibe://user/alice/resources/copy',
        true,
      ),
    ).rejects.toThrow()
    expect(postResourcesCpMock).not.toHaveBeenCalled()
  })
})

describe('fetchFsList', () => {
  it('requests newest entries before the server applies node_limit', async () => {
    await fetchFsList('vibe://~/sessions', { nodeLimit: 200 })

    expect(getFsLsMock).toHaveBeenCalledWith({
      query: expect.objectContaining({
        node_limit: 200,
        sort_by: 'mtime',
        sort_order: 'desc',
      }),
    })
  })
})

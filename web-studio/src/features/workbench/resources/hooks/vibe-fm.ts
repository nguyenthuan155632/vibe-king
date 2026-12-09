import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import {
  fetchFileContent,
  fetchFsList,
  fetchFsStat,
  fetchFsTree,
} from '#/features/workbench/resources/lib/api'
import {
  detectFileType,
  normalizeDirUri,
  shouldAutoRead,
} from '#/shared/lib/vibe-fs'
import type {
  VibeFsEntry,
  VibeListQueryOptions,
  VibePreviewPolicy,
  VibePreviewResult,
  VibeReadQueryOptions,
  VibeTreeQueryOptions,
} from '#/shared/types/vibe-fs'

const DEFAULT_QUERY_OPTS = { staleTime: 30_000 }

export function useVibeFsList(
  uri: string,
  options: VibeListQueryOptions = {},
  enabled = true,
) {
  return useQuery({
    queryKey: ['vibe-fs-ls', normalizeDirUri(uri), options],
    queryFn: () => fetchFsList(normalizeDirUri(uri), options),
    enabled,
    ...DEFAULT_QUERY_OPTS,
  })
}

export function useVibeFsTree(
  rootUri: string,
  options: VibeTreeQueryOptions = {},
  enabled = true,
) {
  return useQuery({
    queryKey: ['vibe-fs-tree', normalizeDirUri(rootUri), options],
    queryFn: () => fetchFsTree(normalizeDirUri(rootUri), options),
    enabled,
    ...DEFAULT_QUERY_OPTS,
  })
}

export function useVibeFilePreview(
  entry: VibeFsEntry | null,
  policy: VibePreviewPolicy = {},
  readOptions: VibeReadQueryOptions = {},
) {
  const maxAutoReadBytes = policy.maxAutoReadBytes ?? 2 * 1024 * 1024
  const defaultReadLimit = policy.defaultReadLimit ?? 500
  const requireKnownSize = policy.requireKnownSize ?? false
  const effectiveReadOptions = useMemo(
    () => ({
      offset: readOptions.offset ?? 0,
      limit: readOptions.limit ?? defaultReadLimit,
      raw: readOptions.raw,
    }),
    [readOptions.offset, readOptions.limit, readOptions.raw, defaultReadLimit],
  )

  const autoRead = useMemo(
    () =>
      entry
        ? shouldAutoRead(entry, maxAutoReadBytes, requireKnownSize)
        : { shouldRead: false as const },
    [entry, maxAutoReadBytes, requireKnownSize],
  )

  const readQuery = useQuery({
    enabled: Boolean(entry) && autoRead.shouldRead,
    queryKey: [
      'vibe-file-read',
      entry?.uri,
      entry?.modTime || '',
      effectiveReadOptions,
    ],
    queryFn: () => fetchFileContent(entry!.uri, effectiveReadOptions),
  })

  const preview = useMemo<VibePreviewResult | null>(() => {
    if (!entry) {
      return null
    }

    const fileType = detectFileType(entry.uri)

    if (!autoRead.shouldRead) {
      return {
        entry,
        fileType,
        shouldAutoRead: false,
        reason: autoRead.reason,
        content: readQuery.data?.content || '',
        offset: readQuery.data?.offset ?? effectiveReadOptions.offset,
        limit: readQuery.data?.limit ?? effectiveReadOptions.limit,
        truncated: readQuery.data?.truncated ?? true,
      }
    }

    return {
      entry,
      fileType,
      shouldAutoRead: true,
      content: readQuery.data?.content || '',
      offset: readQuery.data?.offset ?? effectiveReadOptions.offset,
      limit: readQuery.data?.limit ?? effectiveReadOptions.limit,
      truncated: readQuery.data?.truncated ?? true,
    }
  }, [entry, autoRead, readQuery.data, effectiveReadOptions])

  return {
    ...readQuery,
    preview,
    isContentLoaded: readQuery.data !== undefined,
    canLoadContent:
      Boolean(entry) && !autoRead.shouldRead && autoRead.reason !== 'binary',
  }
}

export function useInvalidateVibeFs() {
  const queryClient = useQueryClient()
  const invalidateAll = useCallback(
    () =>
      queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          queryKey[0] === 'vibe-fs-ls' ||
          queryKey[0] === 'vibe-fs-tree' ||
          queryKey[0] === 'vibe-fs-stat',
      }),
    [queryClient],
  )
  const invalidatePreview = useCallback(
    (uri?: string) =>
      queryClient.invalidateQueries({
        queryKey: uri ? ['vibe-file-read', uri] : ['vibe-file-read'],
      }),
    [queryClient],
  )

  return {
    invalidateAll,
    invalidateList: (uri?: string) =>
      queryClient.invalidateQueries({
        queryKey: uri
          ? ['vibe-fs-ls', normalizeDirUri(uri)]
          : ['vibe-fs-ls'],
      }),
    invalidateTree: (uri?: string) =>
      queryClient.invalidateQueries({
        queryKey: uri
          ? ['vibe-fs-tree', normalizeDirUri(uri)]
          : ['vibe-fs-tree'],
      }),
    invalidatePreview,
  }
}

export function useVibeFsStat(uri: string | undefined) {
  return useQuery<VibeFsEntry>({
    queryKey: ['vibe-fs-stat', uri],
    queryFn: () => fetchFsStat(uri!),
    enabled: Boolean(uri),
    staleTime: 60_000,
  })
}

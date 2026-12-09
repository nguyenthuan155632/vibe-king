export type VibeFileType =
  | 'directory'
  | 'image'
  | 'markdown'
  | 'jsonl'
  | 'code'
  | 'text'
  | 'binary'

export interface VibeFsEntry {
  uri: string
  name: string
  isDir: boolean
  size: string
  sizeBytes: number | null
  modTime: string
  modTimestamp: number | null
  abstract: string
  overview?: string
}

export interface VibeListQueryOptions {
  output?: 'agent' | 'original'
  showAllHidden?: boolean
  nodeLimit?: number
  limit?: number | null
  absLimit?: number
  recursive?: boolean
  simple?: boolean
  sortBy?: 'name' | 'mtime'
  sortOrder?: 'asc' | 'desc'
}

export interface VibeTreeQueryOptions {
  output?: 'agent' | 'original'
  showAllHidden?: boolean
  nodeLimit?: number
  limit?: number | null
  absLimit?: number
  levelLimit?: number
}

export interface VibeReadQueryOptions {
  offset?: number
  limit?: number
  raw?: boolean
}

export interface VibeListResult {
  uri: string
  entries: Array<VibeFsEntry>
}

export interface VibeTreeResult {
  rootUri: string
  nodes: Array<VibeFsEntry>
}

export interface VibeReadResult {
  uri: string
  content: string
  offset: number
  limit: number
  truncated: boolean
}

export interface VibePreviewPolicy {
  maxAutoReadBytes?: number
  defaultReadLimit?: number
  requireKnownSize?: boolean
}

export interface VibePreviewResult {
  entry: VibeFsEntry
  fileType: VibeFileType
  shouldAutoRead: boolean
  reason?: 'binary' | 'too-large' | 'unknown-size'
  content: string
  offset: number
  limit: number
  truncated: boolean
}

export interface VibeApiError {
  code: string
  message: string
  statusCode?: number
  details?: unknown
}

// --- Find / Search types ---

export type {
  FindContextType,
  FindQueryPlan,
  FindQueryPlanItem,
  FindResultItem,
  GroupedFindResult,
} from '#/shared/api/retrieval'

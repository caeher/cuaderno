export const DEFAULT_PAGE_SIZE = 12
export const MAX_PAGE_SIZE = 50
export const MAX_INDEX_READS_PER_PAGE = 200

export interface PageRequest {
  cursor?: string | null
  pageSize?: number
}

export interface PageResult<T> {
  items: T[]
  continueCursor: string | null
  isDone: boolean
  pageSize: number
  documentsRead: number
}

export interface OrderedRecord {
  id: string
  sortKey: string
}

interface OrderCursor {
  k: string
  id: string
}

export function resolvePageSize(requested: number | undefined, fallback = DEFAULT_PAGE_SIZE): number {
  if (requested === undefined || !Number.isFinite(requested)) return fallback
  const size = Math.trunc(requested)
  if (size < 1) return 1
  if (size > MAX_PAGE_SIZE) return MAX_PAGE_SIZE
  return size
}

export function encodeOrderCursor(sortKey: string, id: string): string {
  return `o1.${encodeURIComponent(JSON.stringify({ k: sortKey, id }))}`
}

export function decodeOrderCursor(cursor: string | null | undefined): OrderCursor | null {
  if (cursor === undefined || cursor === null || cursor === "") return null
  if (!cursor.startsWith("o1.")) {
    throw new Error("Cursor de paginación inválido.")
  }
  try {
    const parsed = JSON.parse(decodeURIComponent(cursor.slice(3))) as { k?: unknown; id?: unknown }
    if (typeof parsed.k !== "string" || typeof parsed.id !== "string") {
      throw new Error("Cursor de paginación inválido.")
    }
    return { k: parsed.k, id: parsed.id }
  } catch (error) {
    if (error instanceof Error && error.message === "Cursor de paginación inválido.") throw error
    throw new Error("Cursor de paginación inválido.")
  }
}

/** Orden total: sortKey descendente y, si empatan, id descendente. */
export function compareOrderDesc(left: OrderedRecord, right: OrderedRecord): number {
  if (left.sortKey !== right.sortKey) return left.sortKey < right.sortKey ? 1 : -1
  if (left.id !== right.id) return left.id < right.id ? 1 : -1
  return 0
}

export function isStrictlyAfterDesc(record: OrderedRecord, cursor: OrderCursor | null): boolean {
  if (!cursor) return true
  if (record.sortKey < cursor.k) return true
  if (record.sortKey > cursor.k) return false
  return record.id < cursor.id
}

function firstIndexAfter(records: readonly OrderedRecord[], cursor: OrderCursor | null): number {
  if (!cursor) return 0
  let low = 0
  let high = records.length
  while (low < high) {
    const mid = (low + high) >> 1
    const record = records[mid]
    if (!record || !isStrictlyAfterDesc(record, cursor)) low = mid + 1
    else high = mid
  }
  return low
}

/**
 * Página sobre un índice ya ordenado. El cursor busca la posición y solo
 * lee los documentos que examina; los empates de sortKey no se saltan.
 */
export function paginatePresorted<T extends OrderedRecord>(
  recordsDesc: readonly T[],
  request: PageRequest,
  predicate: (record: T) => boolean = () => true,
  maxReads = MAX_INDEX_READS_PER_PAGE
): PageResult<T> {
  const pageSize = resolvePageSize(request.pageSize)
  const cursor = decodeOrderCursor(request.cursor)
  let index = firstIndexAfter(recordsDesc, cursor)
  const items: T[] = []
  let documentsRead = 0
  let lastExamined: T | null = null

  while (index < recordsDesc.length && items.length < pageSize && documentsRead < maxReads) {
    const record = recordsDesc[index]
    if (!record) break
    index += 1
    documentsRead += 1
    lastExamined = record
    if (predicate(record)) items.push(record)
  }

  const isDone = index >= recordsDesc.length
  return {
    items,
    continueCursor: !isDone && lastExamined ? encodeOrderCursor(lastExamined.sortKey, lastExamined.id) : null,
    isDone,
    pageSize,
    documentsRead,
  }
}

export async function collectSegmentedPages<T>(
  load: (cursor: string | null) => Promise<PageResult<T>>,
  maxPages = 10_000
): Promise<T[]> {
  const items: T[] = []
  let cursor: string | null = null
  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    const page = await load(cursor)
    items.push(...page.items)
    if (page.isDone) return items
    if (!page.continueCursor || page.continueCursor === cursor) {
      throw new Error("La paginación no puede avanzar sin omitir registros.")
    }
    cursor = page.continueCursor
  }
  throw new Error("La paginación superó el máximo de páginas sin cubrir el conjunto.")
}

interface StreamState {
  cursor: string | null
  done: boolean
  end: boolean
  headId: string | null
  headSort: string | null
}

export interface MergeStream<T> {
  fetchNext(cursor: string | null): Promise<{ item: T | null; continueCursor: string | null; isDone: boolean }>
  sortKey(item: T): string
  id(item: T): string
  load(id: string): Promise<T | null>
}

function emptyStreamState(): StreamState {
  return { cursor: null, done: false, end: false, headId: null, headSort: null }
}

function encodeMergeCursor(states: StreamState[]): string {
  return `m1.${encodeURIComponent(JSON.stringify(states))}`
}

function decodeMergeCursor(cursor: string | null | undefined, streamCount: number): StreamState[] {
  if (cursor === undefined || cursor === null || cursor === "") {
    return Array.from({ length: streamCount }, () => emptyStreamState())
  }
  if (!cursor.startsWith("m1.")) throw new Error("Cursor de paginación inválido.")
  try {
    const parsed = JSON.parse(decodeURIComponent(cursor.slice(3))) as StreamState[]
    if (!Array.isArray(parsed) || parsed.length !== streamCount) {
      throw new Error("Cursor de paginación inválido.")
    }
    return parsed.map((state) => ({
      cursor: typeof state.cursor === "string" ? state.cursor : null,
      done: Boolean(state.done),
      end: Boolean(state.end),
      headId: typeof state.headId === "string" ? state.headId : null,
      headSort: typeof state.headSort === "string" ? state.headSort : null,
    }))
  } catch (error) {
    if (error instanceof Error && error.message === "Cursor de paginación inválido.") throw error
    throw new Error("Cursor de paginación inválido.")
  }
}

function compareHeads(left: { sort: string; id: string }, right: { sort: string; id: string }): number {
  if (left.sort !== right.sort) return left.sort > right.sort ? -1 : 1
  if (left.id !== right.id) return left.id > right.id ? -1 : 1
  return 0
}

/**
 * Mezcla índices ya ordenados por la misma clave. Cada página avanza todas
 * las ramas, deduplica por id y no relee un empate ya emitido.
 */
export async function paginateMergedStreams<T>(
  streams: readonly MergeStream<T>[],
  request: PageRequest,
  predicate: (item: T) => boolean | Promise<boolean> = () => true,
  maxReads = MAX_INDEX_READS_PER_PAGE,
  direction: "asc" | "desc" = "desc"
): Promise<PageResult<T>> {
  const pageSize = resolvePageSize(request.pageSize)
  const states = decodeMergeCursor(request.cursor, streams.length)
  const cache = new Map<string, T>()
  let documentsRead = 0

  async function ensureHead(index: number): Promise<void> {
    const state = states[index]
    const stream = streams[index]
    if (!state || !stream || state.done || state.headId) return
    const next = await stream.fetchNext(state.cursor)
    documentsRead += 1
    state.cursor = next.continueCursor
    state.end = next.isDone
    if (!next.item) {
      state.done = next.isDone
      state.headId = null
      state.headSort = null
      return
    }
    const id = stream.id(next.item)
    state.headId = id
    state.headSort = stream.sortKey(next.item)
    cache.set(id, next.item)
  }

  function consumeHead(index: number): void {
    const state = states[index]
    if (!state) return
    state.headId = null
    state.headSort = null
    if (state.end) state.done = true
  }

  const items: T[] = []
  const emitted = new Set<string>()

  while (items.length < pageSize && documentsRead < maxReads) {
    await Promise.all(states.map((_state, index) => ensureHead(index)))
    let winner = -1
    for (let index = 0; index < states.length; index += 1) {
      const state = states[index]
      if (!state?.headId || state.headSort === null) continue
      if (winner === -1) {
        winner = index
        continue
      }
      const best = states[winner]
      if (!best?.headId || best.headSort === null) {
        winner = index
        continue
      }
      const candidate = { sort: state.headSort, id: state.headId }
      const bestHead = { sort: best.headSort, id: best.headId }
      const preferred = direction === "desc" ? compareHeads(candidate, bestHead) : compareHeads(bestHead, candidate)
      if (preferred < 0) winner = index
    }
    if (winner === -1) break

    const winnerState = states[winner]
    const winnerStream = streams[winner]
    if (!winnerState?.headId || !winnerStream) break
    const winnerId = winnerState.headId
    let item: T | null = cache.get(winnerId) ?? null
    if (!item) {
      item = (await winnerStream.load(winnerId)) ?? null
      documentsRead += 1
    }
    consumeHead(winner)
    for (let index = 0; index < states.length; index += 1) {
      if (index !== winner && states[index]?.headId === winnerId) consumeHead(index)
    }
    if (!item || emitted.has(winnerId)) continue
    emitted.add(winnerId)
    if (await predicate(item)) items.push(item)
  }

  const isDone = states.every((state) => state.done && !state.headId)
  return {
    items,
    continueCursor: isDone ? null : encodeMergeCursor(states),
    isDone,
    pageSize,
    documentsRead,
  }
}

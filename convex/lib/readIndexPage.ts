import { MAX_INDEX_READS_PER_PAGE, resolvePageSize } from "../../lib/domain/pagination"

export interface IndexPage<T> {
  page: T[]
  isDone: boolean
  continueCursor: string
  documentsRead: number
}

interface Paginable<T> {
  paginate(opts: { numItems: number; cursor: string | null }): Promise<{
    page: T[]
    isDone: boolean
    continueCursor: string
  }>
  order?: (direction: "asc" | "desc") => Paginable<T>
}

export async function readIndexPage<T>(
  source: Paginable<T>,
  direction: "asc" | "desc",
  opts: { numItems: number; cursor: string | null },
  predicate?: (item: T) => boolean | Promise<boolean>
): Promise<IndexPage<T>> {
  const pageSize = resolvePageSize(opts.numItems)
  const ordered = source.order ? source.order(direction) : source
  if (!predicate) {
    const result = await ordered.paginate({ numItems: pageSize, cursor: opts.cursor })
    return {
      page: result.page,
      isDone: result.isDone,
      continueCursor: result.continueCursor,
      documentsRead: result.page.length,
    }
  }

  const items: T[] = []
  let cursor = opts.cursor
  let documentsRead = 0
  let isDone = false
  while (items.length < pageSize && documentsRead < MAX_INDEX_READS_PER_PAGE && !isDone) {
    const batch = await ordered.paginate({ numItems: 1, cursor })
    documentsRead += batch.page.length
    const item = batch.page[0]
    if (!item) {
      isDone = true
      break
    }
    if (await predicate(item)) items.push(item)
    cursor = batch.continueCursor
    if (batch.isDone) isDone = true
  }
  if (items.length === pageSize && !isDone) {
    return { page: items, isDone: false, continueCursor: cursor ?? "", documentsRead }
  }
  return {
    page: items,
    isDone,
    continueCursor: isDone ? "" : cursor ?? "",
    documentsRead,
  }
}

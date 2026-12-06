import {
  collectSegmentedPages,
  MAX_PAGE_SIZE,
  resolvePageSize,
  type PageRequest,
  type PageResult,
} from "@/lib/domain/pagination"

export interface ConvexPage<T> {
  page: T[]
  isDone: boolean
  continueCursor: string
}

export function paginationOpts(request?: PageRequest, fallback = MAX_PAGE_SIZE) {
  return {
    numItems: resolvePageSize(request?.pageSize, fallback),
    cursor: request?.cursor ?? null,
  }
}

export function toPageResult<T, R>(
  result: ConvexPage<T>,
  pageSize: number,
  map: (item: T) => R
): PageResult<R> {
  return {
    items: result.page.map(map),
    isDone: result.isDone,
    continueCursor: result.isDone || result.continueCursor === "" ? null : result.continueCursor,
    pageSize,
    documentsRead: result.page.length,
  }
}

export async function collectConvexPages<T, R>(
  load: (cursor: string | null) => Promise<ConvexPage<T>>,
  map: (item: T) => R
): Promise<R[]> {
  return collectSegmentedPages(async (cursor) => {
    const page = await load(cursor)
    return toPageResult(page, MAX_PAGE_SIZE, map)
  })
}

export function pageResult<T>(items: readonly T[], opts: { numItems: number; cursor: string | null }) {
  const parsed = opts.cursor ? Number.parseInt(opts.cursor, 10) : 0
  const offset = Number.isFinite(parsed) && parsed > 0 ? parsed : 0
  const page = items.slice(offset, offset + opts.numItems)
  const next = offset + page.length
  const isDone = next >= items.length
  return { page, isDone, continueCursor: isDone ? "" : String(next) }
}

export function asPageable<T>(load: () => readonly T[]) {
  const api = {
    collect: async () => load(),
    first: async () => load()[0] ?? null,
    take: async (limit: number) => load().slice(0, limit),
    order(_direction?: "asc" | "desc") {
      return api
    },
    paginate: async (opts: { numItems: number; cursor: string | null }) => pageResult(load(), opts),
  }
  return api
}

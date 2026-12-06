import Link from "next/link"

function hrefFor(pathname: string, searchParams: Record<string, string | undefined>, cursor?: string) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(searchParams)) {
    if (!value || key === "cursor") continue
    params.set(key, value)
  }
  if (cursor) params.set("cursor", cursor)
  const query = params.toString()
  return query ? `${pathname}?${query}` : pathname
}

export function ListingCursorPager({
  pathname,
  searchParams,
  cursor,
  continueCursor,
}: {
  pathname: string
  searchParams: Record<string, string | undefined>
  cursor?: string
  continueCursor: string | null
}) {
  if (!cursor && !continueCursor) return null

  return (
    <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Paginación">
      {cursor ? (
        <Link
          href={hrefFor(pathname, searchParams)}
          className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-muted"
        >
          Primera página
        </Link>
      ) : null}
      {continueCursor ? (
        <Link
          href={hrefFor(pathname, searchParams, continueCursor)}
          className="rounded-md bg-foreground px-3 py-1.5 text-sm text-background hover:opacity-90"
        >
          Página siguiente
        </Link>
      ) : null}
    </nav>
  )
}

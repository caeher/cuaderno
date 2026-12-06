/**
 * Paginación de listados (issue #36).
 *
 * Recorre un conjunto sintético grande: empates de orden, filtros combinados,
 * aislamiento por tenant y cobertura del sitemap. No llama a proveedores de IA
 * ni de audio.
 *
 * Usage:
 *   pnpm test:listing-pagination
 */
import { performance } from "node:perf_hooks"
import {
  collectSegmentedPages,
  paginateMergedStreams,
  paginatePresorted,
  type MergeStream,
  type PageResult,
} from "../lib/domain/pagination"

let passed = 0
let failed = 0

function assert(condition: boolean, name: string, detail?: string) {
  if (condition) {
    console.log(`  PASS: ${name}`)
    passed += 1
    return
  }
  console.error(`  FAIL: ${name}${detail ? ` (${detail})` : ""}`)
  failed += 1
}

interface Row {
  id: string
  sortKey: string
  tenantId: string
  status: "draft" | "published"
  tag: string
  category: string
  title: string
}

const TENANTS = ["tenant-a", "tenant-b"]
const ROWS: Row[] = []
for (let index = 0; index < 240; index += 1) {
  const tenantId = TENANTS[index % 2] ?? "tenant-a"
  const sortKey = `2026-01-${String((index % 28) + 1).padStart(2, "0")}`
  ROWS.push({
    id: `post-${String(index).padStart(4, "0")}`,
    sortKey,
    tenantId,
    status: index % 11 === 0 ? "draft" : "published",
    tag: index % 5 === 0 ? "notas" : "diario",
    category: index % 3 === 0 ? "ensayo" : "bitacora",
    title: index % 7 === 0 ? "Busqueda solar" : `Nota ${index}`,
  })
}

const published = ROWS.filter((row) => row.status === "published").sort((left, right) => {
  if (left.sortKey !== right.sortKey) return left.sortKey < right.sortKey ? 1 : -1
  return left.id < right.id ? 1 : -1
})

function matches(row: Row, filter: { tenantId?: string; tag?: string; category?: string; query?: string }) {
  if (filter.tenantId && row.tenantId !== filter.tenantId) return false
  if (filter.tag && row.tag !== filter.tag) return false
  if (filter.category && row.category !== filter.category) return false
  if (filter.query && !row.title.toLowerCase().includes(filter.query.toLowerCase())) return false
  return true
}

async function walk(filter: { tenantId?: string; tag?: string; category?: string; query?: string }, pageSize: number) {
  const started = performance.now()
  let documentsRead = 0
  const items = await collectSegmentedPages((cursor) => {
    const page = paginatePresorted(published, { cursor, pageSize }, (row) => matches(row, filter))
    documentsRead += page.documentsRead
    return Promise.resolve(page)
  })
  return { items, documentsRead, elapsedMs: performance.now() - started }
}

function stream(rows: Row[]): MergeStream<Row> {
  return {
    async fetchNext(cursor) {
      const page = paginatePresorted(rows, { cursor, pageSize: 1 })
      return {
        item: page.items[0] ?? null,
        continueCursor: page.continueCursor,
        isDone: page.isDone,
      }
    },
    sortKey: (row) => row.sortKey,
    id: (row) => row.id,
    load: async (id) => rows.find((row) => row.id === id) ?? null,
  }
}

async function run() {
  console.log("SUITE: Paginación de listados")
  const unfiltered = await walk({}, 12)
  const expected = published.map((row) => row.id)
  assert(unfiltered.items.map((row) => row.id).join(",") === expected.join(","), "recorrer las páginas no omite ni duplica")
  const first = paginatePresorted(published, { pageSize: 12 })
  assert(first.documentsRead === 12 && first.items.length === 12, "una página sin filtro lee solo su tamaño")

  const ties = published.filter((row) => row.sortKey === published[0]?.sortKey).map((row) => row.id)
  const seenTies = unfiltered.items.filter((row) => row.sortKey === published[0]?.sortKey).map((row) => row.id)
  assert(seenTies.join(",") === ties.join(","), "los empates de orden se conservan")

  const combined = await walk({ tenantId: "tenant-a", tag: "notas", category: "ensayo", query: "solar" }, 8)
  const combinedExpected = published.filter((row) => matches(row, {
    tenantId: "tenant-a",
    tag: "notas",
    category: "ensayo",
    query: "solar",
  }))
  assert(
    combined.items.length === combinedExpected.length &&
      combined.items.every((row) => row.tenantId === "tenant-a"),
    "los filtros combinados cubren el conjunto elegible y respetan el tenant"
  )
  const otherTenant = combined.items.some((row) => row.tenantId === "tenant-b")
  assert(!otherTenant, "el listado de tenant A no incluye posts de tenant B")

  const tenantA = published.filter((row) => row.tenantId === "tenant-a")
  const tenantB = published.filter((row) => row.tenantId === "tenant-b")
  let cursor: string | null = null
  const merged: string[] = []
  let mergeReads = 0
  for (;;) {
    const page: PageResult<Row> = await paginateMergedStreams([stream(tenantA), stream(tenantB)], {
      cursor,
      pageSize: 10,
    })
    mergeReads += page.documentsRead
    merged.push(...page.items.map((row) => row.id))
    if (page.isDone) break
    cursor = page.continueCursor
  }
  assert(merged.length === published.length && new Set(merged).size === merged.length, "la mezcla de tenants no duplica ni omite")

  let stalled = false
  try {
    await collectSegmentedPages(async () => ({
      items: [published[0]!],
      continueCursor: "o1.stuck",
      isDone: false,
      pageSize: 1,
      documentsRead: 1,
    }))
  } catch {
    stalled = true
  }
  assert(stalled, "el sitemap aborta si el cursor no avanza")

  console.log(
    `  medida: ${published.length} publicados, primera página ${first.documentsRead} lecturas, ` +
      `recorrido completo ${unfiltered.documentsRead} lecturas en ${unfiltered.elapsedMs.toFixed(1)} ms, ` +
      `mezcla ${mergeReads} lecturas`
  )
  console.log(failed === 0 ? `OK ${passed}` : `FALLÓ ${failed} de ${passed + failed}`)
  if (failed > 0) process.exit(1)
}

void run()

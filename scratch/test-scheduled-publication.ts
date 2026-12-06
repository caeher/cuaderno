/**
 * Publicación programada con reloj controlado (issue #37).
 *
 * Cubre vencimiento, zona horaria, reprogramación, cancelación, repetición,
 * lotes y la lectura pública. Las queries no consultan el reloj.
 *
 * Usage:
 *   pnpm test:scheduled-publication
 */

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { MutationCtx, QueryCtx } from "../convex/_generated/server"
import { publishDueScheduledPostsHandler } from "../convex/lib/scheduledPublication"
import { listPublishedHandler } from "../convex/posts"
import {
  canonicalizeUtcInstant,
  decideScheduledPublication,
  formatScheduledPublication,
  resolveScheduleForStatus,
  utcInstantToZonedLocal,
  zonedLocalToUtcInstant,
} from "../lib/domain/scheduled-publication"
import { generateArticleJsonLd } from "../lib/seo/json-ld"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const NOW = "2031-04-15T12:00:00.000Z"
const BEFORE = "2031-04-15T11:59:59.999Z"
const AFTER = "2031-04-15T12:00:00.001Z"

let totalPassed = 0
let totalFailed = 0
const failures: string[] = []

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  PASS: ${testName}`)
    totalPassed++
  } else {
    console.error(`  FAIL: ${testName}${detail ? ` (${detail})` : ""}`)
    totalFailed++
    failures.push(testName)
  }
}

type ScheduleSnapshot = {
  status: "draft" | "published" | "scheduled"
  scheduledFor?: string | null
  publishedAt?: string | null
}

type Row = Record<string, unknown> & { _id: string; status: ScheduleSnapshot["status"] }

function snapshot(overrides: Partial<ScheduleSnapshot> = {}): ScheduleSnapshot {
  return {
    status: "scheduled",
    scheduledFor: BEFORE,
    ...overrides,
  }
}

function post(id: string, overrides: Record<string, unknown> = {}): Row {
  return {
    _id: id,
    authorId: "user_ana",
    title: id,
    slug: id,
    excerpt: "Un extracto",
    content: "Cuerpo del artículo",
    tags: ["notas"],
    status: "scheduled",
    updatedAt: "2031-04-01",
    scheduledFor: BEFORE,
    readingTimeMinutes: 2,
    views: 3,
    likes: 1,
    comments: 0,
    featured: false,
    ...overrides,
  }
}

function createMemory(posts: Row[]) {
  const tables: Record<string, Row[]> = { posts, users: [] }
  const db = {
    normalizeId() {
      return null
    },
    async get(id: string) {
      for (const rows of Object.values(tables)) {
        const found = rows.find((row) => row._id === id)
        if (found) return found
      }
      return null
    },
    async patch(id: string, patch: Record<string, unknown>) {
      const found = tables.posts?.find((row) => row._id === id)
      if (!found) throw new Error(`No existe ${id}`)
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) delete found[key]
        else found[key] = value
      }
    },
    query(table: string) {
      return {
        withIndex(_name: string, build: (q: { eq: (field: string, value: string) => unknown }) => unknown) {
          const bounds: Array<{ op: "eq" | "lte"; field: string; value: string }> = []
          const builder = {
            eq(field: string, value: string) {
              bounds.push({ op: "eq", field, value })
              return builder
            },
            lte(field: string, value: string) {
              bounds.push({ op: "lte", field, value })
              return builder
            },
          }
          build(builder)
          const matches = () =>
            (tables[table] ?? [])
              .filter((row) =>
                bounds.every((bound) => {
                  const value = row[bound.field]
                  if (typeof value !== "string") return false
                  return bound.op === "eq" ? value === bound.value : value <= bound.value
                })
              )
              .sort((left, right) => String(left.scheduledFor ?? "").localeCompare(String(right.scheduledFor ?? "")))
          return {
            collect: async () => matches(),
            take: async (limit: number) => matches().slice(0, limit),
            first: async () => matches()[0] ?? null,
            order() {
              return this
            },
            paginate: async (opts: { numItems: number; cursor: string | null }) => {
              const parsed = opts.cursor ? Number.parseInt(opts.cursor, 10) : 0
              const offset = Number.isFinite(parsed) && parsed > 0 ? parsed : 0
              const page = matches().slice(offset, offset + opts.numItems)
              const next = offset + page.length
              const isDone = next >= matches().length
              return { page, isDone, continueCursor: isDone ? "" : String(next) }
            },
          }
        },
      }
    },
  }
  return { db: db as unknown as MutationCtx["db"] & QueryCtx["db"], posts }
}

async function runTests() {
  console.log("===================================================================")
  console.log("SUITE: Publicación programada con reloj controlado")
  console.log("===================================================================\n")

  const salvador = zonedLocalToUtcInstant("2026-12-06T15:30", "America/El_Salvador")
  assert(salvador.ok && salvador.utcInstant === "2026-12-06T21:30:00.000Z", "El Salvador UTC-6 convierte la hora de pared a UTC")
  const madrid = zonedLocalToUtcInstant("2026-12-06T15:30", "Europe/Madrid")
  assert(madrid.ok && madrid.utcInstant === "2026-12-06T14:30:00.000Z", "La misma hora de pared en Madrid es otro instante UTC")
  assert(
    salvador.ok && utcInstantToZonedLocal(salvador.utcInstant, "America/El_Salvador") === "2026-12-06T15:30",
    "El editor recupera la hora de pared en la zona guardada"
  )
  const summary = salvador.ok ? formatScheduledPublication(salvador.utcInstant, "America/El_Salvador") : null
  assert(
    Boolean(summary?.includes("America/El_Salvador") && summary.includes("2026-12-06T21:30:00.000Z")),
    "El resumen muestra la zona y el instante UTC"
  )
  assert(zonedLocalToUtcInstant("2026-03-08T02:30", "America/New_York").ok === false, "Rechaza la hora que no existe al entrar el horario de verano")
  assert(
    zonedLocalToUtcInstant("2026-11-01T01:30", "America/New_York").ok === false,
    "Rechaza la hora ambigua al salir el horario de verano"
  )
  assert(zonedLocalToUtcInstant("2026-12-06T15:30", "Mars/Base").ok === false, "Rechaza una zona IANA inexistente")
  assert(zonedLocalToUtcInstant("", "UTC").ok === false, "Rechaza programar sin fecha")
  assert(canonicalizeUtcInstant("2026-10-01") === null, "Una fecha heredada sin hora no es un instante UTC")
  assert(
    canonicalizeUtcInstant("2026-12-06T15:30:00-06:00") === "2026-12-06T21:30:00.000Z",
    "Un offset explícito se canónica a UTC"
  )
  assert(canonicalizeUtcInstant("2026-02-31T00:00:00.000Z") === null, "Rechaza un día inexistente")

  const missing = resolveScheduleForStatus("scheduled", undefined, "UTC")
  assert(!missing.ok && missing.error === "missing_instant", "Programar sin instante falla antes de guardar")
  const invalid = resolveScheduleForStatus("scheduled", "mañana", "UTC")
  assert(!invalid.ok && invalid.error === "invalid_instant", "Programar con una fecha inválida falla")
  const cleared = resolveScheduleForStatus("draft", BEFORE, "America/El_Salvador")
  assert(cleared.ok && cleared.action === "clear", "Cancelar a borrador limpia la programación")
  const publishedNow = resolveScheduleForStatus("published", BEFORE, "UTC")
  assert(publishedNow.ok && publishedNow.action === "clear", "Publicar ahora no deja una programación activa")

  assert(decideScheduledPublication(snapshot({ scheduledFor: AFTER }), NOW).action === "skip", "Un post futuro no se publica")
  const due = decideScheduledPublication(snapshot(), NOW)
  assert(due.action === "publish" && due.publishedAt === "2031-04-15" && due.updatedAt === NOW, "En el instante de vencimiento se publica con la fecha editorial UTC")
  const exact = decideScheduledPublication(snapshot({ scheduledFor: NOW }), NOW)
  assert(exact.action === "publish", "El vencimiento exacto cuenta como vencido")
  const kept = decideScheduledPublication(snapshot({ publishedAt: "2024-01-02" }), NOW)
  assert(kept.action === "publish" && kept.publishedAt === "2024-01-02", "Si ya había publishedAt, la primera publicación lo conserva")
  assert(decideScheduledPublication(snapshot({ scheduledFor: "2026-10-01" }), NOW).action === "skip", "El legado sin hora no se publica")
  assert(decideScheduledPublication(snapshot({ scheduledFor: "" }), NOW).action === "skip", "Sin fecha no se publica")
  assert(decideScheduledPublication(snapshot({ status: "draft" }), NOW).action === "skip", "Un borrador cancelado no se publica")
  assert(
    decideScheduledPublication(snapshot({ status: "published", publishedAt: "2022-02-02" }), NOW).action === "skip",
    "Un publicado no vuelve a entrar al cron"
  )
  assert(decideScheduledPublication(null, NOW).action === "skip", "Un post eliminado no se publica")
  assert(decideScheduledPublication(snapshot({ scheduledFor: AFTER }), NOW).action === "skip", "Una reprogramación futura gana a una ejecución vieja")

  const batchRows = [
    post("posts:a", { scheduledFor: "2031-04-15T08:00:00.000Z", slug: "a" }),
    post("posts:b", { scheduledFor: "2031-04-15T09:00:00.000Z", slug: "b" }),
    post("posts:c", { scheduledFor: "2031-04-15T10:00:00.000Z", slug: "c" }),
    post("posts:later", { scheduledFor: AFTER, slug: "later" }),
    post("posts:legacy", { scheduledFor: "2020-01-01", slug: "legacy" }),
  ]
  const memory = createMemory(batchRows)
  const ctx = { db: memory.db } as MutationCtx
  const first = await publishDueScheduledPostsHandler(ctx, { now: NOW, batchSize: 2, scanLimit: 10 })
  assert(first.published === 2 && first.skippedInvalid === 1 && first.hasMore, "El lote publica dos vencidos, salta el legado y deja pendientes")
  assert(memory.posts.find((row) => row._id === "posts:c")?.status === "scheduled", "El tercer vencido espera al siguiente ciclo")
  assert(memory.posts.find((row) => row._id === "posts:later")?.status === "scheduled", "El post futuro sigue programado")
  assert(memory.posts.find((row) => row._id === "posts:legacy")?.status === "scheduled", "El legado inválido no cambia de estado")
  const firstPublishedAt = memory.posts.find((row) => row._id === "posts:a")?.publishedAt
  const second = await publishDueScheduledPostsHandler(ctx, { now: NOW, batchSize: 2, scanLimit: 10 })
  assert(second.published === 1, "El ciclo siguiente recupera el pendiente del lote anterior")
  const third = await publishDueScheduledPostsHandler(ctx, { now: NOW, batchSize: 2, scanLimit: 10 })
  assert(third.published === 0, "Repetir el cron no vuelve a publicar")
  assert(memory.posts.find((row) => row._id === "posts:a")?.publishedAt === firstPublishedAt, "Repetir el cron conserva publishedAt")
  assert(memory.posts.find((row) => row._id === "posts:a")?.views === 3, "Publicar no duplica contadores")

  const hiddenPage = await listPublishedHandler({ db: memory.db } as unknown as QueryCtx)
  const hidden = hiddenPage.page
  assert(hidden.some((item) => item.slug === "a") && hidden.every((item) => item.status === "published"), "El feed público solo ve el artículo ya publicado")
  assert(!hidden.some((item) => item.slug === "later" || item.slug === "legacy"), "Futuro y legado no aparecen en el feed")
  const visible = hidden.find((item) => item.slug === "a")
  const jsonLd = visible ? generateArticleJsonLd(visible, visible.author) : null
  assert(jsonLd?.datePublished === "2031-04-15", "El JSON-LD usa la fecha editorial y no el reloj de la query")

  const cancelled = createMemory([post("posts:cancel", { slug: "cancel" })])
  const cancelRow = cancelled.posts[0]
  if (cancelRow) cancelRow.status = "draft"
  const cancelRun = await publishDueScheduledPostsHandler({ db: cancelled.db } as MutationCtx, { now: NOW, batchSize: 5, scanLimit: 10 })
  assert(cancelRun.published === 0 && cancelRow?.status === "draft", "Cancelar antes del cron impide la publicación")

  const rescheduled = createMemory([post("posts:move", { slug: "move", scheduledFor: AFTER })])
  const moveRun = await publishDueScheduledPostsHandler({ db: rescheduled.db } as MutationCtx, { now: NOW, batchSize: 5, scanLimit: 10 })
  assert(moveRun.published === 0 && rescheduled.posts[0]?.status === "scheduled", "Reprogramar al futuro impide la publicación")

  let patched = false
  const stale = {
    db: {
      query() {
        return {
          withIndex(_name: string, build: (q: { eq: () => { lte: () => unknown } }) => unknown) {
            build({
              eq: () => ({ lte: () => undefined }),
            })
            return {
              take: async () => [post("posts:stale", { status: "scheduled", scheduledFor: BEFORE })],
            }
          },
        }
      },
      async get() {
        return post("posts:stale", { status: "draft", scheduledFor: BEFORE })
      },
      async patch() {
        patched = true
      },
    },
  } as unknown as MutationCtx
  const staleRun = await publishDueScheduledPostsHandler(stale, { now: NOW, batchSize: 5, scanLimit: 10 })
  assert(staleRun.published === 0 && !patched, "Una lectura obsoleta no publica si el estado actual ya no es scheduled")

  const removed = {
    db: {
      query() {
        return {
          withIndex(_name: string, build: (q: { eq: () => { lte: () => unknown } }) => unknown) {
            build({ eq: () => ({ lte: () => undefined }) })
            return { take: async () => [post("posts:gone")] }
          },
        }
      },
      async get() {
        return null
      },
      async patch() {
        throw new Error("No debe escribir un post eliminado")
      },
    },
  } as unknown as MutationCtx
  const removedRun = await publishDueScheduledPostsHandler(removed, { now: NOW, batchSize: 5, scanLimit: 10 })
  assert(removedRun.published === 0, "Un post eliminado entre la lectura y la escritura no se publica")

  const postsSource = readFileSync(join(root, "convex/posts.ts"), "utf8")
  const listBody = functionBody(postsSource, "listPublishedHandler")
  assert(!listBody.includes("Date.now") && !listBody.includes("new Date("), "listPublished no usa el reloj")
  const byIdBody = functionBody(postsSource, "getPublishedByIdHandler")
  assert(!byIdBody.includes("Date.now") && !byIdBody.includes("new Date("), "getById público no usa el reloj")
  assert(postsSource.includes("export const publishDueScheduledPosts = internalMutation"), "La publicación del cron es internalMutation")
  assert(!postsSource.includes("export const publishDueScheduledPosts = mutation"), "La publicación del cron no es una mutación pública")

  const cronSource = readFileSync(join(root, "convex/crons.ts"), "utf8")
  assert(cronSource.includes("internal.posts.publishDueScheduledPosts"), "El cron llama a la mutación interna")
  assert(!cronSource.includes("api.posts"), "El cron no apunta a la API pública")

  const composer = readFileSync(join(root, "convex/composer.ts"), "utf8")
  const handoffStart = composer.indexOf("export const createDraftFromSession")
  const handoff = composer.slice(handoffStart, composer.indexOf("export const purgeExpiredSessions"))
  const insertStart = handoff.indexOf('ctx.db.insert("posts"')
  const insert = handoff.slice(insertStart, handoff.indexOf("if (authorDoc)", insertStart))
  assert(insert.includes('status: "draft"'), "Composer sigue creando el post en draft")
  assert(!insert.includes("scheduledFor") && !insert.includes("scheduled"), "Composer no programa ni fija una fecha de publicación")

  console.log("\n===================================================================")
  console.log(`Resultado: ${totalPassed} pass, ${totalFailed} fail`)
  console.log("===================================================================\n")

  if (totalFailed > 0) {
    console.error("Fallos:", failures.join(", "))
    process.exit(1)
  }
}

function functionBody(source: string, name: string): string {
  const start = source.indexOf(`export async function ${name}`)
  const next = source.indexOf("\nexport async function ", start + 1)
  return source.slice(start, next === -1 ? source.length : next)
}

runTests().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})

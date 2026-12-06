import type { Doc, Id } from "../_generated/dataModel"
import type { QueryCtx } from "../_generated/server"
import { findDocById } from "./helpers"
import { readIndexPage } from "./readIndexPage"
import {
  paginateMergedStreams,
  resolvePageSize,
  type MergeStream,
  type PageRequest,
  type PageResult,
} from "../../lib/domain/pagination"
import { postMatchesText } from "../../lib/domain/post-search"

type PostDoc = Doc<"posts">
type PostStatus = PostDoc["status"]
type PaginationOpts = { numItems: number; cursor: string | null }

interface PhaseCursor {
  phase: "primary" | "legacy"
  cursor: string | null
}

function encodePhase(state: PhaseCursor): string {
  return `p1.${encodeURIComponent(JSON.stringify(state))}`
}

function decodePhase(cursor: string | null): PhaseCursor {
  if (!cursor) return { phase: "primary", cursor: null }
  if (!cursor.startsWith("p1.")) return { phase: "primary", cursor }
  try {
    const parsed = JSON.parse(decodeURIComponent(cursor.slice(3))) as PhaseCursor
    if (parsed.phase !== "primary" && parsed.phase !== "legacy") {
      throw new Error("Cursor de paginación inválido.")
    }
    return { phase: parsed.phase, cursor: parsed.cursor ?? null }
  } catch (error) {
    if (error instanceof Error && error.message === "Cursor de paginación inválido.") throw error
    throw new Error("Cursor de paginación inválido.")
  }
}

function toResult(page: PageResult<PostDoc>, phase: PhaseCursor["phase"], legacyPending: boolean): PageResult<PostDoc> {
  if (!page.isDone) {
    return { ...page, continueCursor: encodePhase({ phase, cursor: page.continueCursor }) }
  }
  if (phase === "primary" && legacyPending) {
    return {
      ...page,
      isDone: false,
      continueCursor: encodePhase({ phase: "legacy", cursor: null }),
    }
  }
  return { ...page, continueCursor: null, isDone: true }
}

async function runTwoPhase(
  request: PageRequest,
  primary: (request: PageRequest) => Promise<PageResult<PostDoc>>,
  legacy: ((request: PageRequest) => Promise<PageResult<PostDoc>>) | null
): Promise<PageResult<PostDoc>> {
  const pageSize = resolvePageSize(request.pageSize)
  const phase = decodePhase(request.cursor ?? null)
  if (phase.phase === "legacy") {
    if (!legacy) return emptyPage(pageSize)
    const page = await legacy({ cursor: phase.cursor, pageSize })
    return toResult(page, "legacy", false)
  }

  const primaryPage = await primary({ cursor: phase.cursor, pageSize })
  if (!primaryPage.isDone || !legacy) return toResult(primaryPage, "primary", Boolean(legacy))
  if (primaryPage.items.length >= pageSize) return toResult(primaryPage, "primary", true)

  const legacyPage = await legacy({ cursor: null, pageSize: pageSize - primaryPage.items.length })
  const items = [...primaryPage.items, ...legacyPage.items]
  return {
    items,
    pageSize,
    documentsRead: primaryPage.documentsRead + legacyPage.documentsRead,
    isDone: legacyPage.isDone,
    continueCursor: legacyPage.isDone ? null : encodePhase({ phase: "legacy", cursor: legacyPage.continueCursor }),
  }
}

function emptyPage(pageSize: number): PageResult<PostDoc> {
  return { items: [], continueCursor: null, isDone: true, pageSize, documentsRead: 0 }
}

function postStream(
  ctx: QueryCtx,
  run: (cursor: string | null, numItems: number) => Promise<{ page: PostDoc[]; isDone: boolean; continueCursor: string }>,
  sortKey: (post: PostDoc) => string
): MergeStream<PostDoc> {
  return {
    async fetchNext(cursor) {
      const batch = await run(cursor, 1)
      return { item: batch.page[0] ?? null, continueCursor: batch.continueCursor || null, isDone: batch.isDone }
    },
    sortKey,
    id: (post) => post._id,
    load: async (id) => ctx.db.get(id as Id<"posts">),
  }
}

async function paginateStreams(
  ctx: QueryCtx,
  streams: MergeStream<PostDoc>[],
  request: PageRequest,
  predicate: (post: PostDoc) => boolean | Promise<boolean>,
  direction: "asc" | "desc"
): Promise<PageResult<PostDoc>> {
  if (streams.length === 0) return emptyPage(resolvePageSize(request.pageSize))
  if (streams.length === 1) {
    const only = streams[0]
    if (!only) return emptyPage(resolvePageSize(request.pageSize))
    const pageSize = resolvePageSize(request.pageSize)
    let documentsRead = 0
    const items: PostDoc[] = []
    let cursor = request.cursor ?? null
    let isDone = false
    while (items.length < pageSize && !isDone) {
      const next = await only.fetchNext(cursor)
      documentsRead += 1
      cursor = next.continueCursor
      if (!next.item) {
        isDone = next.isDone
        break
      }
      if (await predicate(next.item)) items.push(next.item)
      if (next.isDone) isDone = true
    }
    return {
      items,
      pageSize,
      documentsRead,
      isDone,
      continueCursor: isDone ? null : cursor,
    }
  }
  return paginateMergedStreams(streams, request, predicate, undefined, direction)
}

function publishedAtKey(post: PostDoc): string {
  return post.publishedAt ?? ""
}

function updatedAtKey(post: PostDoc): string {
  return post.updatedAt
}

async function categoryMatchIds(ctx: QueryCtx, categoryIdOrSlug: string): Promise<Set<string>> {
  const direct = await findDocById(ctx.db, "categories", categoryIdOrSlug)
  const bySlug = direct
    ? null
    : await ctx.db.query("categories").withIndex("by_slug", (q) => q.eq("slug", categoryIdOrSlug)).first()
  const category = direct ?? bySlug
  const ids = new Set<string>([categoryIdOrSlug])
  if (!category) return ids
  ids.add(category._id)
  if (category.legacyId) ids.add(category.legacyId)
  return ids
}

function matchesCategory(post: PostDoc, ids: Set<string>): boolean {
  if (post.categoryId && ids.has(post.categoryId)) return true
  return Boolean(post.categoryDocId && ids.has(post.categoryDocId as string))
}

export async function paginateGlobalPublishedPosts(
  ctx: QueryCtx,
  args: { paginationOpts: PaginationOpts; tag?: string; category?: string; query?: string }
): Promise<PageResult<PostDoc>> {
  const pageSize = resolvePageSize(args.paginationOpts.numItems)
  const request: PageRequest = { cursor: args.paginationOpts.cursor, pageSize }
  const tag = args.tag?.trim() ?? ""
  const category = args.category?.trim() ?? ""
  const text = args.query?.trim() ?? ""
  const categoryIds = category ? await categoryMatchIds(ctx, category) : null
  const needsPredicate = Boolean(tag || category || text)
  const predicate = (post: PostDoc) => {
    if (post.status !== "published") return false
    if (tag && !post.tags.includes(tag)) return false
    if (categoryIds && !matchesCategory(post, categoryIds)) return false
    return postMatchesText(post, text)
  }

  const indexed = await readIndexPage(
    ctx.db.query("posts").withIndex("by_status_and_publishedAt", (q) => q.eq("status", "published")),
    "desc",
    { numItems: pageSize, cursor: args.paginationOpts.cursor },
    needsPredicate ? predicate : undefined
  )
  return {
    items: indexed.page,
    isDone: indexed.isDone,
    continueCursor: indexed.isDone ? null : indexed.continueCursor,
    pageSize,
    documentsRead: indexed.documentsRead,
  }
}

function tenantStatusStream(ctx: QueryCtx, tenantId: string, sortKey: (post: PostDoc) => string): MergeStream<PostDoc> {
  return postStream(
    ctx,
    (cursor, numItems) =>
      readIndexPage(
        ctx.db
          .query("posts")
          .withIndex("by_tenant_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "published")),
        "desc",
        { numItems, cursor }
      ),
    sortKey
  )
}

export async function paginateTenantPublishedPosts(
  ctx: QueryCtx,
  args: {
    paginationOpts: PaginationOpts
    tenantKeys: string[]
    includePost: (post: PostDoc) => Promise<boolean>
  }
): Promise<PageResult<PostDoc>> {
  const pageSize = resolvePageSize(args.paginationOpts.numItems)
  const keys = [...new Set(args.tenantKeys)]
  const primaryStreams = keys.map((key) => tenantStatusStream(ctx, key, publishedAtKey))
  const legacyStreams = keys.map((key) =>
    postStream(
      ctx,
      (cursor, numItems) =>
        readIndexPage(
          ctx.db
            .query("posts")
            .withIndex("by_org_and_status", (q) => q.eq("organizationId", key).eq("status", "published")),
          "desc",
          { numItems, cursor }
        ),
      updatedAtKey
    )
  )
  const keySet = new Set(keys)
  return runTwoPhase(
    { cursor: args.paginationOpts.cursor, pageSize },
    (request) => paginateStreams(ctx, primaryStreams, request, args.includePost, "desc"),
    legacyStreams.length
      ? (request) =>
          paginateStreams(
            ctx,
            legacyStreams,
            request,
            async (post) => {
              if (post.tenantId && keySet.has(post.tenantId)) return false
              return args.includePost(post)
            },
            "desc"
          )
      : null
  )
}

export async function paginateAuthorPublishedPosts(
  ctx: QueryCtx,
  args: { paginationOpts: PaginationOpts; authorKeys: string[]; authorDocId?: Id<"users"> | null }
): Promise<PageResult<PostDoc>> {
  const pageSize = resolvePageSize(args.paginationOpts.numItems)
  const keys = [...new Set(args.authorKeys)]
  const keySet = new Set(keys)
  const primaryStreams = keys.map((key) =>
    postStream(
      ctx,
      (cursor, numItems) =>
        readIndexPage(
          ctx.db
            .query("posts")
            .withIndex("by_author_and_status", (q) => q.eq("authorId", key).eq("status", "published")),
          "desc",
          { numItems, cursor }
        ),
      updatedAtKey
    )
  )
  const legacy = args.authorDocId
    ? [
        postStream(
          ctx,
          (cursor, numItems) =>
            readIndexPage(
              ctx.db.query("posts").withIndex("by_author_doc", (q) => q.eq("authorDocId", args.authorDocId!)),
              "desc",
              { numItems, cursor },
              (post) => post.status === "published" && !keySet.has(post.authorId)
            ),
          updatedAtKey
        ),
      ]
    : []
  return runTwoPhase(
    { cursor: args.paginationOpts.cursor, pageSize },
    (request) => paginateStreams(ctx, primaryStreams, request, () => true, "desc"),
    legacy.length ? (request) => paginateStreams(ctx, legacy, request, () => true, "desc") : null
  )
}

const ALL_STATUSES: PostStatus[] = ["published", "draft", "scheduled"]

export async function paginateEditorialPosts(
  ctx: QueryCtx,
  args: {
    paginationOpts: PaginationOpts
    mode: "author" | "organization"
    keys: string[]
    authorDocId?: Id<"users"> | null
    status?: PostStatus
    text?: string
    categoryId?: string
    tag?: string
    direction: "asc" | "desc"
    canRead: (post: PostDoc) => Promise<boolean>
  }
): Promise<PageResult<PostDoc>> {
  const pageSize = resolvePageSize(args.paginationOpts.numItems)
  const statuses = args.status ? [args.status] : ALL_STATUSES
  const keys = [...new Set(args.keys)]
  const text = args.text?.trim() ?? ""
  const tag = args.tag?.trim() ?? ""
  const category = args.categoryId?.trim() ?? ""
  const categoryIds = category && category !== "uncategorized" ? await categoryMatchIds(ctx, category) : null
  const direction = args.direction

  const matchesFilters = (post: PostDoc) => {
    if (args.status && post.status !== args.status) return false
    if (tag && !post.tags.includes(tag)) return false
    if (category === "uncategorized" && post.categoryId) return false
    if (categoryIds && !matchesCategory(post, categoryIds)) return false
    return postMatchesText(post, text)
  }

  const primaryStreams: MergeStream<PostDoc>[] = []
  for (const key of keys) {
    for (const status of statuses) {
      primaryStreams.push(
        postStream(
          ctx,
          (cursor, numItems) => {
            const indexed =
              args.mode === "author"
                ? ctx.db
                    .query("posts")
                    .withIndex("by_author_and_status", (q) => q.eq("authorId", key).eq("status", status))
                : ctx.db
                    .query("posts")
                    .withIndex("by_org_and_status", (q) => q.eq("organizationId", key).eq("status", status))
            return readIndexPage(indexed, direction, { numItems, cursor })
          },
          updatedAtKey
        )
      )
    }
  }

  const keySet = new Set(keys)
  const legacyStreams: MergeStream<PostDoc>[] = []
  if (args.mode === "author" && args.authorDocId) {
    legacyStreams.push(
      postStream(
        ctx,
        (cursor, numItems) =>
          readIndexPage(
            ctx.db.query("posts").withIndex("by_author_doc", (q) => q.eq("authorDocId", args.authorDocId!)),
            direction,
            { numItems, cursor },
            (post) => !keySet.has(post.authorId) && (!args.status || post.status === args.status)
          ),
        updatedAtKey
      )
    )
  }
  if (args.mode === "organization") {
    for (const key of keys) {
      for (const status of statuses) {
        legacyStreams.push(
          postStream(
            ctx,
            (cursor, numItems) =>
              readIndexPage(
                ctx.db
                  .query("posts")
                  .withIndex("by_tenant_and_status", (q) => q.eq("tenantId", key).eq("status", status)),
                direction,
                { numItems, cursor },
                (post) => post.organizationId !== key
              ),
            publishedAtKey
          )
        )
      }
    }
  }

  const readable = async (post: PostDoc) => (await args.canRead(post)) && matchesFilters(post)
  return runTwoPhase(
    { cursor: args.paginationOpts.cursor, pageSize },
    (request) => paginateStreams(ctx, primaryStreams, request, readable, direction),
    legacyStreams.length
      ? (request) => paginateStreams(ctx, legacyStreams, request, readable, direction)
      : null
  )
}

export async function paginateFeaturedPosts(
  ctx: QueryCtx,
  limit: number
): Promise<PostDoc[]> {
  const pageSize = resolvePageSize(limit, 3)
  const indexed = await readIndexPage(
    ctx.db
      .query("posts")
      .withIndex("by_status_and_featured", (q) => q.eq("status", "published").eq("featured", true)),
    "desc",
    { numItems: pageSize, cursor: null }
  )
  return indexed.page
}

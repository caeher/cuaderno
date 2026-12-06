import { paginationOptsValidator } from "convex/server"
import { v } from "convex/values"
import { mutation, query } from "./_generated/server"
import { assertCanManageResource, requireTenantAuth } from "./lib/auth"
import { findDocById } from "./lib/helpers"
import { readIndexPage } from "./lib/readIndexPage"
import { resolvePageSize } from "../lib/domain/pagination"

const POST_STATUSES = ["draft", "published", "scheduled"] as const

export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const pageSize = resolvePageSize(args.paginationOpts.numItems, 50)
    return await readIndexPage(ctx.db.query("tags"), "asc", {
      numItems: pageSize,
      cursor: args.paginationOpts.cursor,
    })
  },
})

export const getById = query({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    return await findDocById(ctx.db, "tags", args.id)
  },
})

export const getBySlug = query({
  args: {
    slug: v.string(),
    organizationId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.organizationId) {
      const match = await ctx.db
        .query("tags")
        .withIndex("by_slug_and_org", (q) =>
          q.eq("slug", args.slug).eq("organizationId", args.organizationId)
        )
        .first()
      if (match) return match
    }

    return await ctx.db
      .query("tags")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .first()
  },
})

export const getByOrganization = query({
  args: { organizationId: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const pageSize = resolvePageSize(args.paginationOpts.numItems, 50)
    const opts = { numItems: pageSize, cursor: args.paginationOpts.cursor }
    const byOrg = await ctx.db
      .query("tags")
      .withIndex("by_org", (q) => q.eq("organizationId", args.organizationId))
      .first()
    if (byOrg) {
      return await readIndexPage(
        ctx.db.query("tags").withIndex("by_org", (q) => q.eq("organizationId", args.organizationId)),
        "asc",
        opts
      )
    }
    const byAuthor = await ctx.db
      .query("tags")
      .withIndex("by_author", (q) => q.eq("authorId", args.organizationId))
      .first()
    if (byAuthor) {
      return await readIndexPage(
        ctx.db.query("tags").withIndex("by_author", (q) => q.eq("authorId", args.organizationId)),
        "asc",
        opts
      )
    }
    return await readIndexPage(
      ctx.db.query("tags").withIndex("by_tenant", (q) => q.eq("tenantId", args.organizationId)),
      "asc",
      opts
    )
  },
})

export const create = mutation({
  args: {
    id: v.optional(v.string()),
    organizationId: v.optional(v.string()),
    authorId: v.optional(v.string()),
    tenantId: v.optional(v.string()),
    name: v.string(),
    slug: v.string(),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await requireTenantAuth(ctx)
    assertCanManageResource(identity, {
      authorId: args.authorId || identity.userId,
      organizationId: args.organizationId,
      tenantId: args.tenantId || identity.tenantId,
    })

    const effectiveTenantId = identity.tenantId
    const effectiveAuthorId = args.authorId || identity.userId
    const effectiveOrgId =
      identity.tenantType === "organization"
        ? identity.orgId ?? undefined
        : args.organizationId === identity.tenantId
          ? args.organizationId
          : undefined

    const existing = await ctx.db
      .query("tags")
      .withIndex("by_slug_and_tenant", (q) =>
        q.eq("slug", args.slug).eq("tenantId", effectiveTenantId)
      )
      .first()
    if (existing) {
      throw new Error(`Ya existe una etiqueta con el slug "${args.slug}".`)
    }

    const docId = await ctx.db.insert("tags", {
      legacyId: args.id,
      tenantId: effectiveTenantId,
      organizationId: effectiveOrgId,
      authorId: effectiveAuthorId,
      name: args.name,
      slug: args.slug,
      color: args.color || "#64748b",
      postCount: 0,
    })

    return await ctx.db.get(docId)
  },
})

export const update = mutation({
  args: {
    id: v.string(),
    name: v.optional(v.string()),
    slug: v.optional(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const tag = await findDocById(ctx.db, "tags", args.id)
    if (!tag) return null

    const identity = await requireTenantAuth(ctx)
    assertCanManageResource(identity, tag)

    const updates: Partial<typeof tag> = {}
    if (args.name !== undefined) updates.name = args.name
    if (args.slug !== undefined) updates.slug = args.slug
    if (args.color !== undefined) updates.color = args.color

    await ctx.db.patch(tag._id, updates)
    return await ctx.db.get(tag._id)
  },
})

export const remove = mutation({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const tag = await findDocById(ctx.db, "tags", args.id)
    if (!tag) return true

    const identity = await requireTenantAuth(ctx)
    assertCanManageResource(identity, tag)

    const tenantKey = tag.tenantId || tag.organizationId || tag.authorId
    const tagKeys = new Set(
      [tag.slug, tag._id as string, tag.legacyId].filter((value): value is string => Boolean(value))
    )

    if (tenantKey) {
      for (const status of POST_STATUSES) {
        const posts = await ctx.db
          .query("posts")
          .withIndex("by_tenant_and_status", (q) =>
            q.eq("tenantId", tenantKey).eq("status", status)
          )
          .collect()
        for (const post of posts) {
          if (post.tags.some((value) => tagKeys.has(value))) {
            await ctx.db.patch(post._id, {
              tags: post.tags.filter((value) => !tagKeys.has(value)),
            })
          }
        }
      }
    }

    await ctx.db.delete(tag._id)
    return true
  },
})

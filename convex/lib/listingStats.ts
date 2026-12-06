import type { Doc } from "../_generated/dataModel"
import type { MutationCtx, QueryCtx } from "../_generated/server"
import {
  addListingStats,
  EMPTY_LISTING_STATS,
  isZeroListingStats,
  listingStatsFromPost,
  subtractListingStats,
  type ListingStats,
} from "../../lib/domain/listing-stats"

function scopeKeys(post: Doc<"posts"> | null): string[] {
  if (!post) return []
  const keys = ["global"]
  if (post.tenantId) keys.push(`tenant:${post.tenantId}`)
  if (post.organizationId && post.organizationId !== post.tenantId) keys.push(`org:${post.organizationId}`)
  if (post.authorId) keys.push(`author:${post.authorId}`)
  return keys
}

async function listingTableAvailable(ctx: QueryCtx | MutationCtx): Promise<boolean> {
  try {
    await ctx.db.query("listingStats").take(1)
    return true
  } catch {
    return false
  }
}

export async function readListingStats(ctx: QueryCtx, scopeKey: string): Promise<ListingStats | null> {
  if (!(await listingTableAvailable(ctx))) return null
  const row = await ctx.db
    .query("listingStats")
    .withIndex("by_scope", (q) => q.eq("scopeKey", scopeKey))
    .first()
  if (!row?.complete) return null
  return {
    publishedCount: row.publishedCount,
    draftCount: row.draftCount,
    scheduledCount: row.scheduledCount,
    totalViews: row.totalViews,
    totalLikes: row.totalLikes,
    totalComments: row.totalComments,
    totalReadingTime: row.totalReadingTime,
  }
}

export async function applyListingStatDelta(
  ctx: MutationCtx,
  before: Doc<"posts"> | null,
  after: Doc<"posts"> | null
): Promise<void> {
  if (!(await listingTableAvailable(ctx))) return
  const keys = [...new Set([...scopeKeys(before), ...scopeKeys(after)])]
  for (const scopeKey of keys) {
    const delta = subtractListingStats(
      after ? listingStatsFromPost(after) : EMPTY_LISTING_STATS,
      before ? listingStatsFromPost(before) : EMPTY_LISTING_STATS
    )
    if (isZeroListingStats(delta)) continue
    const existing = await ctx.db
      .query("listingStats")
      .withIndex("by_scope", (q) => q.eq("scopeKey", scopeKey))
      .first()
    const base: ListingStats = existing
      ? {
          publishedCount: existing.publishedCount,
          draftCount: existing.draftCount,
          scheduledCount: existing.scheduledCount,
          totalViews: existing.totalViews,
          totalLikes: existing.totalLikes,
          totalComments: existing.totalComments,
          totalReadingTime: existing.totalReadingTime,
        }
      : EMPTY_LISTING_STATS
    const next = addListingStats(base, delta)
    if (existing) {
      await ctx.db.patch(existing._id, next)
    } else {
      await ctx.db.insert("listingStats", { scopeKey, complete: false, ...next })
    }
  }
}

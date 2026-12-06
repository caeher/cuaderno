import type { MutationCtx } from "../_generated/server"
import {
  SCHEDULED_PUBLICATION_LIMITS,
  decideScheduledPublication,
  canonicalizeUtcInstant,
} from "../../lib/domain/scheduled-publication"
import { applyListingStatDelta } from "./listingStats"

export type ScheduledPublishBatchResult = {
  scanned: number
  published: number
  skippedInvalid: number
  hasMore: boolean
}

/**
 * Publica como máximo un lote de artículos `scheduled` cuyo instante UTC ya venció.
 * Relee cada documento dentro de la transacción: un borrador, una reprogramación,
 * un publicado o un eliminado no se tocan. Si la mutación falla, Convex revierte
 * el lote y el siguiente cron lo retoma.
 */
export async function publishDueScheduledPostsHandler(
  ctx: MutationCtx,
  args: { now: string; batchSize?: number; scanLimit?: number }
): Promise<ScheduledPublishBatchResult> {
  const now = canonicalizeUtcInstant(args.now)
  if (!now) {
    throw new Error("El reloj de publicación programada no es un instante UTC válido.")
  }

  const batchSize = args.batchSize ?? SCHEDULED_PUBLICATION_LIMITS.batchSize
  const scanLimit = args.scanLimit ?? SCHEDULED_PUBLICATION_LIMITS.scanLimit
  if (!Number.isInteger(batchSize) || batchSize < 1 || !Number.isInteger(scanLimit) || scanLimit < 1) {
    throw new Error("El tamaño de lote de publicación programada no es válido.")
  }

  const due = await ctx.db
    .query("posts")
    .withIndex("by_status_and_scheduledFor", (q) => q.eq("status", "scheduled").lte("scheduledFor", now))
    .take(scanLimit)

  let published = 0
  let skippedInvalid = 0
  let index = 0

  while (index < due.length && published < batchSize) {
    const candidate = due[index]
    index += 1
    if (!candidate) continue

    const fresh = await ctx.db.get(candidate._id)
    const decision = decideScheduledPublication(
      fresh
        ? {
            status: fresh.status,
            scheduledFor: fresh.scheduledFor,
            publishedAt: fresh.publishedAt,
          }
        : null,
      now
    )

    switch (decision.action) {
      case "skip":
        if (decision.reason === "invalid_schedule" || decision.reason === "missing_schedule") {
          skippedInvalid += 1
        }
        break
      case "publish":
        if (!fresh) break
        await ctx.db.patch(fresh._id, {
          status: "published",
          publishedAt: decision.publishedAt,
          updatedAt: decision.updatedAt,
        })
        const publishedPost = await ctx.db.get(fresh._id)
        await applyListingStatDelta(ctx, fresh, publishedPost)
        published += 1
        break
      default: {
        const exhaustive: never = decision
        throw new Error(exhaustive)
      }
    }
  }

  return {
    scanned: due.length,
    published,
    skippedInvalid,
    hasMore: index < due.length || due.length === scanLimit,
  }
}

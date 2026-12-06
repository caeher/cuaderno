import type { Post, PostStatus } from "@/lib/domain/entities"
import { addListingStats, EMPTY_LISTING_STATS, listingStatsFromPost, type ListingStats } from "@/lib/domain/listing-stats"
import type { PageResult } from "@/lib/domain/pagination"
import type { EditorialPageQuery } from "@/lib/domain/repositories"
import { commentRepository, postRepository, userRepository } from "@/lib/infrastructure/repositories"

export interface PanelTenantScope {
  tenantId: string
  authorId: string
  tenantType: "organization" | "user"
}

export interface PanelPostListing {
  status?: PostStatus
  text?: string
  categoryId?: string
  tag?: string
  cursor?: string | null
}

async function summarizeEditorial(scope: PanelTenantScope): Promise<ListingStats> {
  let stats = EMPTY_LISTING_STATS
  let cursor: string | null = null
  for (;;) {
    const page = await postRepository.findEditorialPage(scope, { cursor, pageSize: 50 })
    for (const post of page.items) stats = addListingStats(stats, listingStatsFromPost(post))
    if (page.isDone) return stats
    if (!page.continueCursor) throw new Error("La paginación editorial no puede avanzar.")
    cursor = page.continueCursor
  }
}

export async function getDashboardData(scope: PanelTenantScope, listing: PanelPostListing = {}) {
  const query: EditorialPageQuery = {
    status: listing.status,
    text: listing.text,
    categoryId: listing.categoryId,
    tag: listing.tag,
    cursor: listing.cursor,
    pageSize: 20,
    direction: "desc",
  }
  const [user, postPage, storedStats, recentComments] = await Promise.all([
    userRepository.findById(scope.authorId),
    postRepository.findEditorialPage(scope, query),
    postRepository.findPanelListingStats(),
    commentRepository.findEditorialPage({ pageSize: 5, direction: "desc" }),
  ])

  if (!user) throw new Error("Usuario no encontrado")

  const commentPosts = await Promise.all(
    recentComments.items.map((comment) => postRepository.findEditorialById(comment.postId))
  )
  const postMap = new Map(postPage.items.map((post) => [post.id, post]))
  for (const post of commentPosts) {
    if (post) postMap.set(post.id, post)
  }

  const statsSource = storedStats ?? (await summarizeEditorial(scope))
  const publishedCount = statsSource.publishedCount
  const avgReadingTime = publishedCount > 0 ? Math.round(statsSource.totalReadingTime / publishedCount) : 0
  const engagementRate =
    statsSource.totalViews > 0
      ? Number((((statsSource.totalLikes + statsSource.totalComments) / statsSource.totalViews) * 100).toFixed(1))
      : 0

  return {
    user,
    posts: postPage.items,
    postPage,
    recentComments: recentComments.items,
    totalCommentsCount: statsSource.totalComments,
    postMap,
    stats: {
      totalViews: statsSource.totalViews,
      totalLikes: statsSource.totalLikes,
      totalComments: statsSource.totalComments,
      publishedCount,
      draftCount: statsSource.draftCount,
      scheduledCount: statsSource.scheduledCount,
      totalPostsCount: publishedCount + statsSource.draftCount + statsSource.scheduledCount,
      avgReadingTime,
      engagementRate,
    },
  }
}

export type DashboardPostPage = PageResult<Post>

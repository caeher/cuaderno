export interface ListingStats {
  publishedCount: number
  draftCount: number
  scheduledCount: number
  totalViews: number
  totalLikes: number
  totalComments: number
  totalReadingTime: number
}

export const EMPTY_LISTING_STATS: ListingStats = {
  publishedCount: 0,
  draftCount: 0,
  scheduledCount: 0,
  totalViews: 0,
  totalLikes: 0,
  totalComments: 0,
  totalReadingTime: 0,
}

export function listingStatsFromPost(post: {
  status: "draft" | "published" | "scheduled"
  views: number
  likes: number
  comments: number
  readingTimeMinutes: number
}): ListingStats {
  const published = post.status === "published"
  return {
    publishedCount: post.status === "published" ? 1 : 0,
    draftCount: post.status === "draft" ? 1 : 0,
    scheduledCount: post.status === "scheduled" ? 1 : 0,
    totalViews: published ? post.views : 0,
    totalLikes: published ? post.likes : 0,
    totalComments: published ? post.comments : 0,
    totalReadingTime: published ? post.readingTimeMinutes : 0,
  }
}

export function addListingStats(left: ListingStats, right: ListingStats): ListingStats {
  return {
    publishedCount: left.publishedCount + right.publishedCount,
    draftCount: left.draftCount + right.draftCount,
    scheduledCount: left.scheduledCount + right.scheduledCount,
    totalViews: left.totalViews + right.totalViews,
    totalLikes: left.totalLikes + right.totalLikes,
    totalComments: left.totalComments + right.totalComments,
    totalReadingTime: left.totalReadingTime + right.totalReadingTime,
  }
}

export function subtractListingStats(next: ListingStats, previous: ListingStats): ListingStats {
  return {
    publishedCount: next.publishedCount - previous.publishedCount,
    draftCount: next.draftCount - previous.draftCount,
    scheduledCount: next.scheduledCount - previous.scheduledCount,
    totalViews: next.totalViews - previous.totalViews,
    totalLikes: next.totalLikes - previous.totalLikes,
    totalComments: next.totalComments - previous.totalComments,
    totalReadingTime: next.totalReadingTime - previous.totalReadingTime,
  }
}

export function isZeroListingStats(stats: ListingStats): boolean {
  return (
    stats.publishedCount === 0 &&
    stats.draftCount === 0 &&
    stats.scheduledCount === 0 &&
    stats.totalViews === 0 &&
    stats.totalLikes === 0 &&
    stats.totalComments === 0 &&
    stats.totalReadingTime === 0
  )
}

import type { AuthorWithStats, PublishedPost, UpdateUserInput, User } from "@/lib/domain/entities"
import type { PageResult } from "@/lib/domain/pagination"
import { categoryRepository, postRepository, userRepository } from "@/lib/infrastructure/repositories"

async function publishedTotals(username: string) {
  let cursor: string | null = null
  let totalViews = 0
  let totalLikes = 0
  for (;;) {
    const page = await postRepository.findPublishedByAuthorUsernamePage(username, { cursor, pageSize: 50 })
    for (const post of page.items) {
      totalViews += post.views
      totalLikes += post.likes
    }
    if (page.isDone) return { totalViews, totalLikes }
    if (!page.continueCursor) throw new Error("La paginación del autor no puede avanzar.")
    cursor = page.continueCursor
  }
}

export async function getAllAuthorsWithStats(): Promise<AuthorWithStats[]> {
  const authors = await userRepository.findPublicPage({ pageSize: 12 })
  return Promise.all(
    authors.items.map(async (author) => ({
      ...author,
      ...(await publishedTotals(author.username)),
    }))
  )
}

/**
 * Returns the authenticated user from Clerk session, synced with Convex.
 * Returns null only when there is no active Clerk session.
 */
export async function getCurrentUser(): Promise<User | null> {
  const { auth, currentUser } = await import("@clerk/nextjs/server")
  const session = await auth()
  if (!session?.userId) {
    return null
  }

  const existing = await userRepository.findCurrent()
  if (existing) {
    return existing
  }

  const clerkUser = await currentUser()
  if (!clerkUser) {
    return null
  }

  const primaryEmail =
    clerkUser.emailAddresses[0]?.emailAddress || `${session.userId}@clerk.user`
  const displayName =
    clerkUser.fullName || clerkUser.username || clerkUser.firstName || "Usuario"
  const username =
    clerkUser.username ||
    primaryEmail.split("@")[0].toLowerCase().replace(/[^a-z0-9_-]/g, "") ||
    `user_${session.userId.slice(-6)}`

  return await userRepository.syncFromClerk({
    clerkUserId: session.userId,
    name: displayName,
    email: primaryEmail,
    username,
    avatarUrl: clerkUser.imageUrl || "/placeholder.svg?height=200&width=200",
  })
}

export async function requireCurrentUser(): Promise<User> {
  const user = await getCurrentUser()
  if (!user) {
    throw new Error("No autenticado")
  }
  return user
}

/** Clerk user id for personal tenant scope (org id when in org context). */
export async function resolveClerkTenantId(): Promise<string | null> {
  const { auth } = await import("@clerk/nextjs/server")
  const session = await auth()
  if (!session?.userId) {
    return null
  }
  return session.orgId ?? session.userId
}

export async function getAuthorProfile(username: string, cursor?: string | null): Promise<{
  author: AuthorWithStats
  posts: PublishedPost[]
  postPage: PageResult<PublishedPost>
} | null> {
  const author = await userRepository.findPublicByUsername(username)
  if (!author) return null

  const [postPage, totals] = await Promise.all([
    postRepository.findPublishedByAuthorUsernamePage(username, { cursor, pageSize: 12 }),
    publishedTotals(username),
  ])
  const categories = await Promise.all(
    [...new Set(postPage.items.map((post) => post.categoryId).filter((id): id is string => Boolean(id)))].map((id) =>
      categoryRepository.findById(id)
    )
  )
  const catMap = new Map(categories.filter((category) => category !== null).map((category) => [category.id, category]))

  return {
    author: { ...author, ...totals },
    posts: postPage.items.map((post) => ({
      ...post,
      category: post.categoryId ? catMap.get(post.categoryId) ?? null : null,
    })),
    postPage,
  }
}

export async function updateUserProfile(id: string, input: UpdateUserInput): Promise<User | null> {
  return userRepository.update(id, input)
}

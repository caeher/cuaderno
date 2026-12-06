import type {
  AuthorWithStats,
  PublishedPost,
  PublicAuthor,
  PublicLegalSettings,
  PublicTenantSeoSettings,
} from "@/lib/domain/entities"
import type { PageResult } from "@/lib/domain/pagination"
import {
  categoryRepository,
  postRepository,
  userRepository,
} from "@/lib/infrastructure/repositories"

async function tenantTotals(tenantSlug: string) {
  let cursor: string | null = null
  let totalViews = 0
  let totalLikes = 0
  for (;;) {
    const page = await postRepository.findPublishedByTenantSlugPage(tenantSlug, { cursor, pageSize: 50 })
    for (const post of page.items) {
      totalViews += post.views
      totalLikes += post.likes
    }
    if (page.isDone) return { totalViews, totalLikes }
    if (!page.continueCursor) throw new Error("La paginación del tenant no puede avanzar.")
    cursor = page.continueCursor
  }
}

async function withPageCategories(posts: PublishedPost[]) {
  const categories = await Promise.all(
    [...new Set(posts.map((post) => post.categoryId).filter((id): id is string => Boolean(id)))].map((id) =>
      categoryRepository.findById(id)
    )
  )
  const categoryById = new Map(
    categories.filter((category) => category !== null).map((category) => [category.id, category])
  )
  return posts.map((post) => ({
    ...post,
    category: post.categoryId ? categoryById.get(post.categoryId) ?? null : null,
  }))
}

export async function getTenantProfile(tenantSlug: string, cursor?: string | null): Promise<{
  author: AuthorWithStats
  posts: PublishedPost[]
  postPage: PageResult<PublishedPost>
} | null> {
  const author = await getTenantBySlug(tenantSlug)
  if (!author) return null

  const [postPage, totals] = await Promise.all([
    postRepository.findPublishedByTenantSlugPage(tenantSlug, { cursor, pageSize: 12 }),
    tenantTotals(tenantSlug),
  ])

  return {
    author: { ...author, ...totals },
    posts: await withPageCategories(postPage.items),
    postPage,
  }
}

export async function getTenantBySlug(tenantSlug: string): Promise<PublicAuthor | null> {
  return userRepository.findPublicByUsername(tenantSlug)
}

export async function getPublicTenantLegalSettings(tenantSlug: string): Promise<PublicLegalSettings | null> {
  return userRepository.findPublicLegalSettings(tenantSlug)
}

export async function getPublicTenantSeoSettings(
  tenantSlug: string
): Promise<PublicTenantSeoSettings | null> {
  return userRepository.findPublicSeoSettings(tenantSlug)
}

export async function getTenantAuthorProfile(
  tenantSlug: string,
  authorUsername: string,
  cursor?: string | null
): Promise<{
  tenant: PublicAuthor
  author: AuthorWithStats
  posts: PublishedPost[]
  postPage: PageResult<PublishedPost>
} | null> {
  const [tenant, author] = await Promise.all([
    getTenantBySlug(tenantSlug),
    userRepository.findPublicByUsername(authorUsername),
  ])
  if (!tenant || !author) return null

  const [postPage, totals] = await Promise.all([
    postRepository.findPublishedByTenantSlugPage(tenantSlug, { cursor, pageSize: 12, authorUsername }),
    tenantAuthorTotals(tenantSlug, authorUsername),
  ])

  return {
    tenant,
    author: { ...author, ...totals },
    posts: await withPageCategories(postPage.items),
    postPage,
  }
}

async function tenantAuthorTotals(tenantSlug: string, authorUsername: string) {
  let cursor: string | null = null
  let totalViews = 0
  let totalLikes = 0
  for (;;) {
    const page = await postRepository.findPublishedByTenantSlugPage(tenantSlug, {
      cursor,
      pageSize: 50,
      authorUsername,
    })
    for (const post of page.items) {
      totalViews += post.views
      totalLikes += post.likes
    }
    if (page.isDone) return { totalViews, totalLikes }
    if (!page.continueCursor) throw new Error("La paginación del autor en el tenant no puede avanzar.")
    cursor = page.continueCursor
  }
}

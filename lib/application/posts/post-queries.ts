import type { Category, Post, PublishedPost } from "@/lib/domain/entities"
import type { PageResult } from "@/lib/domain/pagination"
import {
  categoryRepository,
  commentRepository,
  narrationRepository,
  postRepository,
  userRepository,
} from "@/lib/infrastructure/repositories"
import { isNarrationPlaybackEnabled } from "@/lib/server/audio-config"

async function categoriesByIds(ids: Array<string | null | undefined>) {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))]
  const found = await Promise.all(unique.map((id) => categoryRepository.findById(id)))
  const map = new Map<string, Category>()
  for (const category of found) {
    if (category) map.set(category.id, category)
  }
  return map
}

function withCategories(posts: PublishedPost[], categories: Map<string, Category>): PublishedPost[] {
  return posts.map((post) => ({
    ...post,
    category: post.categoryId ? categories.get(post.categoryId) ?? null : null,
  }))
}

export async function getFeaturedPosts(limit = 3): Promise<PublishedPost[]> {
  const featured = await postRepository.findFeaturedPublished(limit)
  const categories = await categoriesByIds(featured.map((post) => post.categoryId))
  return withCategories(featured.slice(0, limit), categories)
}

export async function getPublishedFeed(options?: {
  tag?: string
  category?: string
  query?: string
  cursor?: string | null
  pageSize?: number
}): Promise<PageResult<PublishedPost>> {
  let category = options?.category
  if (category) {
    const resolved = await categoryRepository.findBySlug(category)
    if (resolved) category = resolved.id
  }
  const page = await postRepository.findPublishedPage({
    tag: options?.tag,
    category,
    query: options?.query,
    cursor: options?.cursor,
    pageSize: options?.pageSize ?? 12,
  })
  const categories = await categoriesByIds(page.items.map((post) => post.categoryId))
  return { ...page, items: withCategories(page.items, categories) }
}

async function relatedFromPage(current: PublishedPost, candidates: PublishedPost[]) {
  const related = candidates
    .filter(
      (post) =>
        post.id !== current.id &&
        (post.tags.some((tag) => current.tags.includes(tag)) ||
          (current.categoryId && post.categoryId === current.categoryId))
    )
    .slice(0, 3)
  const categories = await categoriesByIds(related.map((post) => post.categoryId))
  return withCategories(related, categories)
}

export async function getPostForReading(slug: string) {
  const post = await postRepository.findPublishedBySlug(slug)
  if (!post) return null

  const author = post.author
  const relatedPage = post.categoryId
    ? await postRepository.findPublishedPage({ category: post.categoryId, pageSize: 8 })
    : post.tags[0]
      ? await postRepository.findPublishedPage({ tag: post.tags[0], pageSize: 8 })
      : await postRepository.findPublishedPage({ pageSize: 8 })

  const [comments, postCategory, narration, relatedPosts] = await Promise.all([
    commentRepository.findPageByPostId(post.id, { pageSize: 20 }),
    post.categoryId ? categoryRepository.findById(post.categoryId) : Promise.resolve(null),
    narrationRepository.findByPostId(post.id),
    relatedFromPage(post, relatedPage.items),
  ])

  post.category = postCategory
  post.narration = isNarrationPlaybackEnabled() ? narration : null

  return { post, author, comments: comments.items, commentPage: comments, relatedPosts }
}

export async function getPostForReadingByTenant(tenantSlug: string, postSlug: string) {
  const tenant = await userRepository.findPublicByUsername(tenantSlug)
  if (!tenant) return null

  const post = await postRepository.findPublishedBySlugAndTenantSlug(postSlug, tenantSlug)
  if (!post) return null
  const postTenant = post.tenant ?? tenant
  const author = post.author
  const tenantPage = await postRepository.findPublishedByTenantSlugPage(tenantSlug, { pageSize: 12 })

  const [comments, postCategory, narration, relatedPosts] = await Promise.all([
    commentRepository.findPageByPostId(post.id, { pageSize: 20 }),
    post.categoryId ? categoryRepository.findById(post.categoryId) : Promise.resolve(null),
    narrationRepository.findByPostId(post.id),
    relatedFromPage(post, tenantPage.items),
  ])

  post.category = postCategory
  post.narration = isNarrationPlaybackEnabled() ? narration : null

  return { post, author, tenant: postTenant, comments: comments.items, commentPage: comments, relatedPosts }
}

export async function getPostForEditing(postId: string): Promise<Post | null> {
  return postRepository.findEditorialById(postId)
}

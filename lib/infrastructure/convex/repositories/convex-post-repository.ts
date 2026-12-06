import { api } from "@/convex/_generated/api"
import type { CreatePostInput, Post, PostStatus, PublishedPost, UpdatePostInput } from "@/lib/domain/entities"
import type { ListingStats } from "@/lib/domain/listing-stats"
import type { PageRequest, PageResult } from "@/lib/domain/pagination"
import type { EditorialPageQuery, PostRepository, PublishedPageQuery } from "@/lib/domain/repositories"
import { convexMutation, convexQuery } from "../client"
import { convexDocToPost, convexPublishedPostToDomain } from "../mappers"
import { collectConvexPages, paginationOpts, toPageResult, type ConvexPage } from "../page"

/**
 * Solo envía a Convex los campos que el caso de uso realmente cambió.
 * Coercer `undefined` a `null` (p. ej. categoryId) borraba la categoría
 * al publicar, destacar o duplicar un artículo.
 */
export function toConvexPostUpdateArgs(id: string, input: UpdatePostInput) {
  const args: {
    id: string
    organizationId?: string
    categoryId?: string | null
    title?: string
    slug?: string
    excerpt?: string
    content?: string
    coverUrl?: string | null
    tags?: string[]
    status?: PostStatus
    scheduledFor?: string
    scheduledTimeZone?: string
    readingTimeMinutes?: number
    featured?: boolean
    views?: number
    likes?: number
    comments?: number
    designData?: string | null
    editorMode?: "notion" | "elementor"
  } = { id }

  if (input.organizationId !== undefined) args.organizationId = input.organizationId
  if (input.categoryId !== undefined) args.categoryId = input.categoryId
  if (input.title !== undefined) args.title = input.title
  if (input.slug !== undefined) args.slug = input.slug
  if (input.excerpt !== undefined) args.excerpt = input.excerpt
  if (input.content !== undefined) args.content = input.content
  if (input.coverUrl !== undefined) args.coverUrl = input.coverUrl
  if (input.tags !== undefined) args.tags = input.tags
  if (input.status !== undefined) args.status = input.status
  if (input.scheduledFor !== undefined && input.scheduledFor !== null) args.scheduledFor = input.scheduledFor
  if (input.scheduledTimeZone !== undefined && input.scheduledTimeZone !== null) {
    args.scheduledTimeZone = input.scheduledTimeZone
  }
  if (input.readingTimeMinutes !== undefined) args.readingTimeMinutes = input.readingTimeMinutes
  if (input.featured !== undefined) args.featured = input.featured
  if (input.views !== undefined) args.views = input.views
  if (input.likes !== undefined) args.likes = input.likes
  if (input.comments !== undefined) args.comments = input.comments
  if (input.designData !== undefined) args.designData = input.designData
  if (input.editorMode !== undefined) args.editorMode = input.editorMode

  return args
}

export class ConvexPostRepository implements PostRepository {
  async findPublishedById(id: string, tenantId?: string): Promise<PublishedPost | null> {
    const doc = await convexQuery(api.posts.getById, { id, tenantId })
    return doc ? convexPublishedPostToDomain(doc) : null
  }

  async findPublishedBySlug(slug: string, tenantId?: string): Promise<PublishedPost | null> {
    const doc = await convexQuery(api.posts.getBySlug, { slug, tenantId })
    return doc ? convexPublishedPostToDomain(doc) : null
  }

  async findPublishedByAuthorId(authorId: string): Promise<PublishedPost[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.posts.getByAuthorId, {
          authorId,
          paginationOpts: paginationOpts({ cursor }),
        }) as Promise<ConvexPage<unknown>>,
      convexPublishedPostToDomain
    )
  }

  async findPublishedByAuthorUsernamePage(
    username: string,
    request?: PageRequest
  ): Promise<PageResult<PublishedPost>> {
    const opts = paginationOpts(request)
    const result = (await convexQuery(api.posts.getByAuthorUsername, {
      username,
      paginationOpts: opts,
    })) as ConvexPage<unknown>
    return toPageResult(result, opts.numItems, convexPublishedPostToDomain)
  }

  async findPublishedByAuthorUsername(username: string): Promise<PublishedPost[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.posts.getByAuthorUsername, {
          username,
          paginationOpts: paginationOpts({ cursor }),
        }) as Promise<ConvexPage<unknown>>,
      convexPublishedPostToDomain
    )
  }

  async findPublishedByTenant(tenantId: string): Promise<PublishedPost[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.posts.getPublishedByTenant, {
          tenantId,
          paginationOpts: paginationOpts({ cursor }),
        }) as Promise<ConvexPage<unknown>>,
      convexPublishedPostToDomain
    )
  }

  async findPublishedByTenantSlugPage(
    tenantSlug: string,
    request?: PageRequest & { authorUsername?: string }
  ): Promise<PageResult<PublishedPost>> {
    const opts = paginationOpts(request)
    const result = (await convexQuery(api.posts.getPublishedByTenantSlug, {
      username: tenantSlug,
      paginationOpts: opts,
      authorUsername: request?.authorUsername,
    })) as ConvexPage<unknown>
    return toPageResult(result, opts.numItems, convexPublishedPostToDomain)
  }

  async findPublishedByTenantSlug(tenantSlug: string): Promise<PublishedPost[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.posts.getPublishedByTenantSlug, {
          username: tenantSlug,
          paginationOpts: paginationOpts({ cursor }),
        }) as Promise<ConvexPage<unknown>>,
      convexPublishedPostToDomain
    )
  }

  async findPublishedBySlugAndTenantSlug(slug: string, tenantSlug: string): Promise<PublishedPost | null> {
    const doc = await convexQuery(api.posts.getBySlugAndTenantSlug, { slug, username: tenantSlug })
    return doc ? convexPublishedPostToDomain(doc) : null
  }

  async findEditorialById(id: string): Promise<Post | null> {
    const doc = await convexQuery(api.posts.getEditorialById, { id })
    return doc ? convexDocToPost(doc) : null
  }

  async findEditorialPage(
    scope: { tenantId: string; authorId: string; tenantType: "organization" | "user" },
    query?: EditorialPageQuery
  ): Promise<PageResult<Post>> {
    const opts = paginationOpts(query, 20)
    const shared = {
      paginationOpts: opts,
      status: query?.status,
      text: query?.text,
      categoryId: query?.categoryId,
      tag: query?.tag,
      direction: query?.direction,
    }
    const result = (scope.tenantType === "organization"
      ? await convexQuery(api.posts.getEditorialByOrganization, {
          organizationId: scope.tenantId,
          ...shared,
        })
      : await convexQuery(api.posts.getEditorialByAuthorId, {
          authorId: scope.authorId,
          ...shared,
        })) as ConvexPage<unknown>
    return toPageResult(result, opts.numItems, convexDocToPost)
  }

  async findEditorialByAuthorId(authorId: string, status?: PostStatus): Promise<Post[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.posts.getEditorialByAuthorId, {
          authorId,
          status,
          paginationOpts: paginationOpts({ cursor }),
        }) as Promise<ConvexPage<unknown>>,
      convexDocToPost
    )
  }

  async findEditorialByOrganization(organizationId: string, status?: PostStatus): Promise<Post[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.posts.getEditorialByOrganization, {
          organizationId,
          status,
          paginationOpts: paginationOpts({ cursor }),
        }) as Promise<ConvexPage<unknown>>,
      convexDocToPost
    )
  }

  async findPublishedPage(query?: PublishedPageQuery): Promise<PageResult<PublishedPost>> {
    const opts = paginationOpts(query)
    const result = (await convexQuery(api.posts.getPublished, {
      paginationOpts: opts,
      tag: query?.tag,
      category: query?.category,
      query: query?.query,
    })) as ConvexPage<unknown>
    return toPageResult(result, opts.numItems, convexPublishedPostToDomain)
  }

  async findPublished(): Promise<PublishedPost[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.posts.getPublished, {
          paginationOpts: paginationOpts({ cursor }),
        }) as Promise<ConvexPage<unknown>>,
      convexPublishedPostToDomain
    )
  }

  async findFeaturedPublished(limit = 12): Promise<PublishedPost[]> {
    const docs = await convexQuery(api.posts.getFeatured, { limit })
    return (docs || []).map(convexPublishedPostToDomain)
  }

  async findPublishedByTag(tagSlug: string): Promise<PublishedPost[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.posts.getByTag, {
          tagSlug,
          paginationOpts: paginationOpts({ cursor }),
        }) as Promise<ConvexPage<unknown>>,
      convexPublishedPostToDomain
    )
  }

  async findPublishedByCategory(categoryIdOrSlug: string): Promise<PublishedPost[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.posts.getByCategory, {
          categoryIdOrSlug,
          paginationOpts: paginationOpts({ cursor }),
        }) as Promise<ConvexPage<unknown>>,
      convexPublishedPostToDomain
    )
  }

  async findPanelListingStats(): Promise<ListingStats | null> {
    const stats = await convexQuery(api.posts.getPanelListingStats, {})
    return stats ?? null
  }

  async create(input: CreatePostInput): Promise<Post> {
    const doc = await convexMutation(api.posts.create, {
      authorId: input.authorId,
      organizationId: input.organizationId,
      categoryId: input.categoryId ?? null,
      title: input.title,
      slug: input.slug,
      excerpt: input.excerpt,
      content: input.content,
      coverUrl: input.coverUrl ?? null,
      tags: input.tags,
      status: input.status,
      scheduledFor: input.scheduledFor ?? undefined,
      scheduledTimeZone: input.scheduledTimeZone ?? undefined,
      readingTimeMinutes: input.readingTimeMinutes,
      featured: input.featured,
      designData: input.designData ?? null,
      editorMode: input.editorMode
    })
    return convexDocToPost(doc)
  }

  async update(id: string, input: UpdatePostInput): Promise<Post | null> {
    const doc = await convexMutation(api.posts.update, toConvexPostUpdateArgs(id, input))
    return doc ? convexDocToPost(doc) : null
  }

  async delete(id: string): Promise<boolean> {
    const success = await convexMutation(api.posts.remove, { id })
    return Boolean(success)
  }
}

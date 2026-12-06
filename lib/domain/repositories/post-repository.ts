import type { CreatePostInput, Post, PostStatus, PublishedPost, UpdatePostInput } from "../entities"
import type { ListingStats } from "../listing-stats"
import type { PageRequest, PageResult } from "../pagination"

export interface PublishedPageQuery extends PageRequest {
  tag?: string
  category?: string
  query?: string
}

export interface EditorialPageQuery extends PageRequest {
  status?: PostStatus
  text?: string
  categoryId?: string
  tag?: string
  direction?: "asc" | "desc"
}

export interface PostRepository {
  findPublishedById(id: string, tenantId?: string): Promise<PublishedPost | null>
  findPublishedBySlug(slug: string, tenantId?: string): Promise<PublishedPost | null>
  findPublishedByTenantSlug(tenantSlug: string): Promise<PublishedPost[]>
  findPublishedByTenantSlugPage(
    tenantSlug: string,
    request?: PageRequest & { authorUsername?: string }
  ): Promise<PageResult<PublishedPost>>
  findPublishedBySlugAndTenantSlug(slug: string, tenantSlug: string): Promise<PublishedPost | null>
  findPublishedByAuthorUsername(username: string): Promise<PublishedPost[]>
  findPublishedByAuthorUsernamePage(username: string, request?: PageRequest): Promise<PageResult<PublishedPost>>
  findPublishedByTenant(tenantId: string): Promise<PublishedPost[]>
  findPublished(): Promise<PublishedPost[]>
  findPublishedPage(query?: PublishedPageQuery): Promise<PageResult<PublishedPost>>
  findFeaturedPublished(limit?: number): Promise<PublishedPost[]>
  findPublishedByTag(tagSlug: string): Promise<PublishedPost[]>
  findPublishedByCategory(categoryIdOrSlug: string): Promise<PublishedPost[]>
  findEditorialById(id: string): Promise<Post | null>
  findEditorialByAuthorId(authorId: string, status?: PostStatus): Promise<Post[]>
  findEditorialByOrganization(organizationId: string, status?: PostStatus): Promise<Post[]>
  findEditorialPage(scope: {
    tenantId: string
    authorId: string
    tenantType: "organization" | "user"
  }, query?: EditorialPageQuery): Promise<PageResult<Post>>
  findPanelListingStats(): Promise<ListingStats | null>
  create(input: CreatePostInput): Promise<Post>
  update(id: string, input: UpdatePostInput): Promise<Post | null>
  delete(id: string): Promise<boolean>
}

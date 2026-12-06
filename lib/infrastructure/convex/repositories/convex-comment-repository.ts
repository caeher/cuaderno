import { api } from "@/convex/_generated/api"
import type { Comment, CreateCommentInput, EditorialComment } from "@/lib/domain/entities"
import type { PageRequest, PageResult } from "@/lib/domain/pagination"
import type { CommentPageQuery, CommentRepository } from "@/lib/domain/repositories"
import { convexMutation, convexQuery } from "../client"
import { convexDocToComment, convexDocToEditorialComment } from "../mappers"
import { collectConvexPages, paginationOpts, toPageResult, type ConvexPage } from "../page"

export class ConvexCommentRepository implements CommentRepository {
  async findPageByPostId(postId: string, request?: PageRequest): Promise<PageResult<Comment>> {
    const opts = paginationOpts(request, 20)
    const result = (await convexQuery(api.comments.getByPostId, {
      postId,
      paginationOpts: opts,
    })) as ConvexPage<unknown>
    return toPageResult(result, opts.numItems, convexDocToComment)
  }

  async findByPostId(postId: string): Promise<Comment[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.comments.getByPostId, {
          postId,
          paginationOpts: paginationOpts({ cursor }, 20),
        }) as Promise<ConvexPage<unknown>>,
      convexDocToComment
    )
  }

  async findEditorialPage(query?: CommentPageQuery): Promise<PageResult<EditorialComment>> {
    const opts = paginationOpts(query, 20)
    const result = (await convexQuery(api.comments.listByTenant, {
      paginationOpts: opts,
      postId: query?.postId,
      text: query?.text,
      direction: query?.direction,
    })) as ConvexPage<unknown>
    return toPageResult(result, opts.numItems, convexDocToEditorialComment)
  }

  async findEditorialByPostId(postId: string): Promise<EditorialComment[]> {
    return collectConvexPages(
      (cursor) =>
        convexQuery(api.comments.getEditorialByPostId, {
          postId,
          paginationOpts: paginationOpts({ cursor }, 20),
        }) as Promise<ConvexPage<unknown>>,
      convexDocToEditorialComment
    )
  }

  async create(input: CreateCommentInput): Promise<Comment> {
    const doc = await convexMutation(api.comments.create, {
      postId: input.postId,
      authorName: input.authorName,
      authorAvatarUrl: input.authorAvatarUrl,
      content: input.content,
    })
    return convexDocToComment(doc)
  }

  async delete(id: string): Promise<boolean> {
    const success = await convexMutation(api.comments.remove, { id })
    return Boolean(success)
  }
}

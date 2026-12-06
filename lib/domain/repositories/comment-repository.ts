import type { Comment, CreateCommentInput, EditorialComment } from "../entities"
import type { PageRequest, PageResult } from "../pagination"

export interface CommentPageQuery extends PageRequest {
  postId?: string
  text?: string
  direction?: "asc" | "desc"
}

export interface CommentRepository {
  findByPostId(postId: string): Promise<Comment[]>
  findPageByPostId(postId: string, request?: PageRequest): Promise<PageResult<Comment>>
  findEditorialByPostId(postId: string): Promise<EditorialComment[]>
  findEditorialPage(query?: CommentPageQuery): Promise<PageResult<EditorialComment>>
  create(input: CreateCommentInput): Promise<Comment>
  delete(id: string): Promise<boolean>
}

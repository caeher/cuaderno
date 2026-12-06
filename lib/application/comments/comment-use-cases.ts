import type { CreateCommentInput, EditorialComment, Post } from "@/lib/domain/entities"
import type { PageResult } from "@/lib/domain/pagination"
import { commentRepository, postRepository } from "@/lib/infrastructure/repositories"

export async function addComment(input: CreateCommentInput) {
  return commentRepository.create(input)
}

export async function deleteComment(id: string) {
  return commentRepository.delete(id)
}

export async function getAllCommentsForAdmin(scope: {
  tenantId: string
  authorId: string
  tenantType: "organization" | "user"
}, query?: {
  postId?: string
  text?: string
  cursor?: string | null
  direction?: "asc" | "desc"
}): Promise<{
  comments: EditorialComment[]
  commentPage: PageResult<EditorialComment>
  postMap: Map<string, Post>
  posts: Post[]
}> {
  void scope
  const commentPage = await commentRepository.findEditorialPage({
    postId: query?.postId,
    text: query?.text,
    cursor: query?.cursor,
    direction: query?.direction ?? "desc",
    pageSize: 20,
  })
  const posts = (
    await Promise.all([...new Set(commentPage.items.map((comment) => comment.postId))].map((id) => postRepository.findEditorialById(id)))
  ).filter((post): post is Post => Boolean(post))
  const postMap = new Map(posts.map((post) => [post.id, post]))

  return { comments: commentPage.items, commentPage, postMap, posts }
}

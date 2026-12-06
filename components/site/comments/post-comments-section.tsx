"use client"

import * as React from "react"
import { Send, MessageSquarePlus } from "lucide-react"
import { toast } from "sonner"
import { usePaginatedQuery } from "convex/react"
import { api } from "@/convex/_generated/api"
import type { Comment } from "@/lib/domain/entities"
import { convexDocToComment } from "@/lib/infrastructure/convex/mappers"
import { CommentItem } from "@/components/site/comments/comment-item"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { addCommentAction } from "@/app/actions/blog-actions"

export interface PostCommentsSectionProps extends React.HTMLAttributes<HTMLDivElement> {
  comments: Comment[]
  postId?: string
  postSlug?: string
  commentCount?: number
}

export function PostCommentsSection({
  comments: initialComments,
  postId,
  postSlug,
  commentCount,
  className,
  ...props
}: PostCommentsSectionProps) {
  // Suscripción reactiva en tiempo real vía WebSocket a Convex
  const liveComments = usePaginatedQuery(
    api.comments.getByPostId,
    postId ? { postId } : "skip",
    { initialNumItems: 20 }
  )

  const [optimisticComments, setOptimisticComments] = React.useState<Comment[]>([])

  const comments = React.useMemo<Comment[]>(() => {
    const live = liveComments.results.map(convexDocToComment)
    if (live.length > 0) return [...optimisticComments, ...live.filter((comment) => !optimisticComments.some((item) => item.createdAt === comment.createdAt && item.content === comment.content))]
    if (optimisticComments.length > 0) return [...optimisticComments, ...initialComments]
    return initialComments
  }, [liveComments.results, initialComments, optimisticComments])

  const [authorName, setAuthorName] = React.useState("")
  const [content, setContent] = React.useState("")
  const [isSubmitting, setIsSubmitting] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!postId || !authorName.trim() || !content.trim()) {
      toast.error("Escribe tu nombre o alias y un comentario")
      return
    }

    try {
      setIsSubmitting(true)
      const res = await addCommentAction({
        postId,
        authorName: authorName.trim(),
        content: content.trim(),
        postSlug,
      })

      if (res.success && res.comment) {
        setOptimisticComments((prev) => [res.comment!, ...prev])
        setContent("")
        toast.success("¡Comentario publicado con éxito!")
      } else {
        toast.error(res.error ?? "No se pudo publicar el comentario")
      }
    } catch {
      toast.error("Ocurrió un error inesperado al comentar")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className={cn("mt-10", className)} {...props}>
      <h2 className="font-serif text-xl font-medium tracking-tight flex items-center gap-2">
        <span>Comentarios</span>
        <span className="text-sm font-normal text-muted-foreground">({commentCount ?? comments.length})</span>
      </h2>

      {/* Add Comment Form */}
      {postId && (
        <form onSubmit={handleSubmit} className="mt-5 rounded-lg border border-border/80 bg-card p-4 shadow-xs">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
            <MessageSquarePlus className="size-3.5 text-primary" />
            Deja una respuesta
          </h4>
          <div className="flex flex-col gap-3">
            <Input
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Tu nombre o alias"
              maxLength={80}
              required
              className="text-sm"
            />
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Escribe tu opinión o reflexión..."
              rows={3}
              maxLength={5000}
              required
              className="text-sm"
            />
            <div className="flex justify-end">
              <Button size="sm" type="submit" disabled={isSubmitting} className="cursor-pointer gap-1.5">
                <Send className="size-3.5" />
                {isSubmitting ? "Publicando..." : "Comentar"}
              </Button>
            </div>
          </div>
        </form>
      )}

      {comments.length > 0 ? (
        <div className="mt-6 flex flex-col gap-6">
          {comments.map((comment, index) => (
            <CommentItem key={`${comment.createdAt}-${comment.authorName}-${index}`} comment={comment} />
          ))}
          {liveComments.status === "CanLoadMore" ? (
            <Button type="button" variant="outline" size="sm" onClick={() => liveComments.loadMore(20)}>
              Más comentarios
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="mt-4 text-xs text-muted-foreground italic">Sé el primero en dejar un comentario.</p>
      )}
    </section>
  )
}

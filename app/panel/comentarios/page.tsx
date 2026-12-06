import { getPanelCommentsData } from "@/lib/application/tenant"
import { PanelPageLayout } from "@/components/admin/layout/panel-page-layout"
import { AdminCommentsList } from "@/components/admin/comments"
import { ListingCursorPager } from "@/components/listing/listing-cursor-pager"

interface AdminCommentsPageProps {
  searchParams: Promise<{ q?: string; post?: string; sort?: string; cursor?: string }>
}

export default async function AdminCommentsPage({ searchParams }: AdminCommentsPageProps) {
  const params = await searchParams
  const direction = params.sort === "oldest" ? "asc" : "desc"
  const { comments, commentPage, postMap, posts } = await getPanelCommentsData({
    text: params.q,
    postId: params.post,
    cursor: params.cursor,
    direction,
  })

  return (
    <PanelPageLayout title="Moderación de Comentarios">
      <AdminCommentsList
        comments={comments}
        postMap={postMap}
        posts={posts}
        serverListing={{ query: params.q, postId: params.post, sort: direction === "asc" ? "oldest" : "newest" }}
      />
      <ListingCursorPager
        pathname="/panel/comentarios"
        searchParams={{ q: params.q, post: params.post, sort: params.sort }}
        cursor={params.cursor}
        continueCursor={commentPage.continueCursor}
      />
    </PanelPageLayout>
  )
}

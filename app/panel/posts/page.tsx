import { getPanelScopedData } from "@/lib/application/tenant"
import { PanelPageLayout } from "@/components/admin/layout/panel-page-layout"
import { NewPostButton } from "@/components/admin/dashboard"
import { PostsDataTable } from "@/components/admin/posts"
import { ListingCursorPager } from "@/components/listing/listing-cursor-pager"
import type { PostStatus } from "@/lib/domain/entities"

interface AdminPostsPageProps {
  searchParams: Promise<{ status?: string; q?: string; category?: string; tag?: string; cursor?: string }>
}

function asStatus(value: string | undefined): PostStatus | undefined {
  if (value === "draft" || value === "published" || value === "scheduled") return value
  return undefined
}

export default async function AdminPostsPage({ searchParams }: AdminPostsPageProps) {
  const params = await searchParams
  const status = asStatus(params.status)
  const { dashboard, categories, tags } = await getPanelScopedData({
    status,
    text: params.q,
    categoryId: params.category,
    tag: params.tag,
    cursor: params.cursor,
  })
  const { posts, stats, postPage } = dashboard

  return (
    <PanelPageLayout title="Gestión de Posts" action={<NewPostButton />}>
      <PostsDataTable
        initialPosts={posts}
        allTags={tags}
        allCategories={categories}
        serverListing={{
          status: status ?? "all",
          query: params.q,
          category: params.category,
          tag: params.tag,
          counts: {
            all: stats.totalPostsCount,
            published: stats.publishedCount,
            draft: stats.draftCount,
            scheduled: stats.scheduledCount,
          },
        }}
      />
      <ListingCursorPager
        pathname="/panel/posts"
        searchParams={{ status: params.status, q: params.q, category: params.category, tag: params.tag }}
        cursor={params.cursor}
        continueCursor={postPage.continueCursor}
      />
    </PanelPageLayout>
  )
}


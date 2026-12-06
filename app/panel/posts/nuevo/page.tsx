import { PostEditor } from "@/components/admin/post-editor"
import { getCategoriesByOrganization, getCurrentUser, getTagsByOrganization } from "@/lib/application/blog-use-cases"
import { resolvePanelTenantScope } from "@/lib/application/tenant"

export default async function NewPostPage() {
  const scope = await resolvePanelTenantScope()
  const [tags, categories, currentUser] = await Promise.all([
    getTagsByOrganization(scope.tenantId),
    getCategoriesByOrganization(scope.tenantId),
    getCurrentUser(),
  ])

  return (
    <PostEditor
      mode="create"
      allTags={tags}
      allCategories={categories}
      defaultTimeZone={currentUser?.timezone}
    />
  )
}

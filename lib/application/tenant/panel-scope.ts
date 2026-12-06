import { getCurrentUser } from "@/lib/application/users"
import {
  getCategoriesByOrganization,
  getDashboardData,
  getTagsByOrganization,
} from "@/lib/application/blog-use-cases"
import { getAllCommentsForAdmin } from "@/lib/application/comments"
import type { PanelTenantScope } from "@/lib/application/dashboard/dashboard-use-cases"
import { resolveActiveTenantContext } from "./tenant-auth"

export async function resolvePanelTenantScope(): Promise<PanelTenantScope> {
  const [user, tenant] = await Promise.all([getCurrentUser(), resolveActiveTenantContext()])

  if (!user || !tenant.authorized) {
    throw new Error("No autenticado")
  }

  const authorId = user.clerkUserId ?? user.legacyId ?? user.id

  return {
    tenantId: tenant.tenantId,
    authorId,
    tenantType: tenant.tenantType,
  }
}

export async function getPanelScopedData(listing?: {
  status?: "draft" | "published" | "scheduled"
  text?: string
  categoryId?: string
  tag?: string
  cursor?: string | null
}) {
  const scope = await resolvePanelTenantScope()
  const [dashboard, categories, tags] = await Promise.all([
    getDashboardData(scope, listing),
    getCategoriesByOrganization(scope.tenantId),
    getTagsByOrganization(scope.tenantId),
  ])

  return { scope, dashboard, categories, tags }
}

export async function getPanelCommentsData(query?: {
  postId?: string
  text?: string
  cursor?: string | null
  direction?: "asc" | "desc"
}) {
  const scope = await resolvePanelTenantScope()
  const commentsData = await getAllCommentsForAdmin(scope, query)
  return { scope, ...commentsData }
}

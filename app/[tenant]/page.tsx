import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { headers } from "next/headers"
import {
  getTenantProfile,
  getPublishedTemplateForTenantSlug,
  getPublicTenantSeoSettings,
  getAllCategories,
} from "@/lib/application/blog-use-cases"
import { PageContainer } from "@/components/layout"
import { JsonLdScript } from "@/components/seo/json-ld-script"
import { generateAuthorJsonLd } from "@/lib/seo/json-ld"
import { constructSiteMetadata } from "@/lib/seo/metadata"
import { buildTenantUrl } from "@/lib/tenant-utils"
import { AuthorHeroCover, AuthorProfileHeader } from "@/components/site/authors"
import { AuthorTimeline } from "@/components/site/posts"
import { ListingCursorPager } from "@/components/listing/listing-cursor-pager"
import { TenantSlotRenderer } from "@/components/site/tenant-slot-renderer"
import type { HomeSlotContext } from "@/lib/domain/template-schema"

interface TenantHomePageProps {
  params: Promise<{ tenant: string }>
  searchParams: Promise<{ cursor?: string }>
}

export async function generateMetadata({ params }: TenantHomePageProps): Promise<Metadata> {
  const { tenant } = await params
  const [data, seo] = await Promise.all([
    getTenantProfile(tenant),
    getPublicTenantSeoSettings(tenant),
  ])
  if (!data) return { title: "Blog no encontrado" }

  const { author } = data
  const tenantUrl = buildTenantUrl({
    tenantSlug: tenant,
    subdomainEnabled: author.subdomainEnabled ?? true,
    customDomain: author.customDomain,
    absolute: true,
  })

  return constructSiteMetadata({
    title: seo?.metaTitle || `${author.name} — Blog`,
    description: seo?.metaDescription || author.bio || author.tagline || `Blog personal de ${author.name}`,
    image: seo?.socialSharingImage || author.coverUrl || author.avatarUrl,
    canonicalPath: tenantUrl,
    type: "profile",
    location: author.location,
  })
}

export default async function TenantHomePage({ params, searchParams }: TenantHomePageProps) {
  const { tenant } = await params
  const { cursor } = await searchParams
  const data = await getTenantProfile(tenant, cursor)

  if (!data) {
    notFound()
  }

  const reqHeaders = await headers()
  const isTenantHost = reqHeaders.get("x-is-subdomain") === "true"
  const { author, posts, postPage } = data

  const [publishedTemplate, categories] = await Promise.all([
    getPublishedTemplateForTenantSlug(tenant),
    getAllCategories(),
  ])

  const tenantBaseUrl = buildTenantUrl({
    tenantSlug: tenant,
    subdomainEnabled: author.subdomainEnabled ?? true,
    customDomain: author.customDomain,
    absolute: true,
  })
  const authorJsonLd = generateAuthorJsonLd(author, tenantBaseUrl, true)

  const homeContext: HomeSlotContext = {
    tenant: author,
    homeUrl: isTenantHost ? "/" : `/${tenant}`,
    isSubdomain: isTenantHost,
    siteTitle: `${author.name} — Blog`,
    siteDescription: author.bio || author.tagline,
    posts,
    featuredPost: posts.find((p) => p.featured) || posts[0] || null,
    categories,
    totalPosts: author.postCount,
  }

  const classicFallback = (
    <div className="w-full">
      <AuthorHeroCover coverUrl={author.coverUrl} />
      <PageContainer size="md">
        <div id="autor">
          <AuthorProfileHeader author={author} postsCount={author.postCount} />
        </div>
        <div className="mt-8">
          <AuthorTimeline
            posts={posts}
            authorName={author.name}
            tenantSlug={isTenantHost ? undefined : tenant}
            tenantHost={isTenantHost}
          />
          <ListingCursorPager
            pathname={isTenantHost ? "/" : `/${tenant}`}
            searchParams={{}}
            cursor={cursor}
            continueCursor={postPage.continueCursor}
          />
        </div>
      </PageContainer>
    </div>
  )

  return (
    <>
      <JsonLdScript data={authorJsonLd} />

      <TenantSlotRenderer
        slotType="home"
        template={publishedTemplate}
        context={homeContext}
        fallback={classicFallback}
      />
    </>
  )
}

export function normalizeSearchText(value: string): string {
  return value.trim().toLowerCase()
}

export function postMatchesText(
  post: { title: string; excerpt: string; tags: readonly string[] },
  query: string
): boolean {
  const needle = normalizeSearchText(query)
  if (!needle) return true
  if (post.title.toLowerCase().includes(needle)) return true
  if (post.excerpt.toLowerCase().includes(needle)) return true
  return post.tags.some((tag) => tag.toLowerCase().includes(needle))
}

export function buildPostSearchText(post: { title: string; excerpt: string; tags: readonly string[] }): string {
  return [post.title, post.excerpt, ...post.tags].join("\n").toLowerCase()
}

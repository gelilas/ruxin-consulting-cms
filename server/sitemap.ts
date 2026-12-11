/**
 * Builds the XML sitemap for the public website.
 *
 * Kept free of database and framework imports so it can be tested on its own.
 * `lastmod` is deliberately omitted: every CMS edit touches the same content
 * document, so any single date would be wrong for most URLs, and Google
 * discounts lastmod values it learns it cannot trust.
 */

type WithId = { id?: unknown }

export type SitemapContent = {
  events?: { items?: WithId[] }
  careers?: { jobs?: WithId[] }
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function ids(list: WithId[] | undefined): string[] {
  if (!Array.isArray(list)) return []
  return list
    .map((entry) => (typeof entry?.id === 'string' ? entry.id.trim() : ''))
    .filter(Boolean)
}

export function buildSitemap(siteUrl: string, content: SitemapContent): string {
  const base = siteUrl.replace(/\/$/, '')

  const paths = [
    '/',
    '/events',
    '/careers',
    ...ids(content.events?.items).map((id) => `/events/${encodeURIComponent(id)}`),
    ...ids(content.careers?.jobs).map((id) => `/careers/${encodeURIComponent(id)}`),
  ]

  const entries = [...new Set(paths)]
    .map((path) => `  <url>\n    <loc>${escapeXml(`${base}${path}`)}</loc>\n  </url>`)
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`
}

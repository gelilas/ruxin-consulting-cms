import { Hono } from 'hono'
import { fillSiteContent } from '../content-defaults'
import { localizedContent } from '../content-localization'
import { prisma } from '../db'
import { buildSitemap, type SitemapContent } from '../sitemap'

/**
 * Served at the site root (/sitemap.xml). The website's nginx proxies this one
 * path to the API, so new events and job openings added in the CMS reach Google
 * without anyone editing a file.
 */
export const sitemapRoutes = new Hono()

sitemapRoutes.get('/sitemap.xml', async (c) => {
  const doc = await prisma.siteDocument.findUnique({ where: { id: 'main' } })
  const content = doc ? (fillSiteContent(localizedContent(doc.content, 'en')) as SitemapContent) : {}
  const siteUrl = process.env.SITE_URL || 'https://ruxinconsulting.com'

  return c.body(buildSitemap(siteUrl, content), 200, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  })
})

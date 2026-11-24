import { Hono } from 'hono'
import { mailerConfigured } from '../mailer'
import { requireAdmin, requireAuth, type AppVariables } from '../middleware'
import {
  getRecruitmentSettings,
  recruitmentSettingsSchema,
  saveRecruitmentSettings,
} from '../settings'

/**
 * Admin-only. These values are never exposed through /api/content — the CEO
 * and HR addresses would be scraped off the public site within days.
 */
export const settingsRoutes = new Hono<{ Variables: AppVariables }>()

settingsRoutes.get('/recruitment', requireAuth, requireAdmin, async (c) => {
  const settings = await getRecruitmentSettings()
  return c.json({
    settings,
    // Lets the CMS warn that addresses are saved but nothing will be delivered.
    smtpConfigured: mailerConfigured(),
  })
})

settingsRoutes.put('/recruitment', requireAuth, requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = recruitmentSettingsSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Check the settings and try again.' }, 400)
  }

  const user = c.get('user')
  const settings = await saveRecruitmentSettings(parsed.data, user.id)
  return c.json({ ok: true, settings, smtpConfigured: mailerConfigured() })
})

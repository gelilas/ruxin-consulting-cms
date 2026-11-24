import { z } from 'zod'
import { prisma } from './db'

/**
 * Operational settings, stored in the Setting table rather than the site
 * content document. /api/content is public, so anything here — recruitment
 * inbox addresses in particular — must never end up in that payload.
 */

export const RECRUITMENT_KEY = 'recruitment'

export const recruitmentSettingsSchema = z.object({
  /** Primary recipient for every new job application. */
  ceoEmail: z.string().trim().email().or(z.literal('')).default(''),
  /** Additional recipients, e.g. an HR shared mailbox. */
  ccEmails: z.array(z.string().trim().email()).default([]),
  /** Turn notifications off without clearing the addresses. */
  notifyOnApplication: z.boolean().default(true),
  /** Attach the applicant's CV to the notification. */
  attachResume: z.boolean().default(true),
})

export type RecruitmentSettings = z.infer<typeof recruitmentSettingsSchema>

export const defaultRecruitmentSettings: RecruitmentSettings = {
  ceoEmail: '',
  ccEmails: [],
  notifyOnApplication: true,
  attachResume: true,
}

export async function getRecruitmentSettings(): Promise<RecruitmentSettings> {
  const row = await prisma.setting.findUnique({ where: { key: RECRUITMENT_KEY } })
  if (!row) return { ...defaultRecruitmentSettings }

  try {
    const parsed = recruitmentSettingsSchema.safeParse(JSON.parse(row.value))
    return parsed.success ? parsed.data : { ...defaultRecruitmentSettings }
  } catch {
    return { ...defaultRecruitmentSettings }
  }
}

export async function saveRecruitmentSettings(
  settings: RecruitmentSettings,
  updatedBy: string | null,
): Promise<RecruitmentSettings> {
  const value = JSON.stringify(settings)
  await prisma.setting.upsert({
    where: { key: RECRUITMENT_KEY },
    create: { key: RECRUITMENT_KEY, value, updatedBy },
    update: { value, updatedBy },
  })
  return settings
}

/** Everyone who should receive a new-application notification. */
export function notificationRecipients(settings: RecruitmentSettings): string[] {
  if (!settings.notifyOnApplication) return []
  return [settings.ceoEmail, ...settings.ccEmails].map((value) => value.trim()).filter(Boolean)
}

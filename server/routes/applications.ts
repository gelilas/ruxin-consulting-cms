import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Hono } from 'hono'
import { z } from 'zod'
import { prisma } from '../db'
import { sendMail } from '../mailer'
import { requireAuth, requireRoles, type AppVariables } from '../middleware'
import { getRecruitmentSettings, notificationRecipients } from '../settings'
import { looksLikeSqlInjection } from '../validation'
import { storeUpload } from './uploads'

const uploadsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/uploads')

const APPLICATION_STATUSES = ['NEW', 'REVIEWING', 'SHORTLISTED', 'REJECTED', 'HIRED'] as const
type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

/** Rejects SQL-ish junk in short free-text fields, mirroring validation.ts. */
const clean = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} is too long.`)
    .refine((value) => !looksLikeSqlInjection(value), `${label} contains disallowed characters.`)

const submissionSchema = z.object({
  jobId: clean('Job', 128),
  jobTitle: clean('Job title', 200),
  fullName: clean('Full name', 120),
  email: z.string().trim().email('Enter a valid email address.').max(200),
  phone: clean('Phone', 40),
  coverLetter: z.string().trim().min(1, 'Tell us why you are a fit.').max(8000),
  linkedin: z.string().trim().max(300).optional().default(''),
  portfolio: z.string().trim().max(300).optional().default(''),
})

/**
 * Applications are submitted by the public, so this is the one write path with
 * no session behind it. Defences: strict field validation, a size-limited CV
 * whitelisted to document types, and a per-email+job duplicate guard.
 */
export const applicationRoutes = new Hono<{ Variables: AppVariables }>()

applicationRoutes.post('/', async (c) => {
  const body = await c.req.parseBody().catch(() => null)
  if (!body) return c.json({ error: 'Invalid submission.' }, 400)

  const parsed = submissionSchema.safeParse({
    jobId: body.jobId,
    jobTitle: body.jobTitle,
    fullName: body.fullName,
    email: body.email,
    phone: body.phone,
    coverLetter: body.coverLetter,
    linkedin: body.linkedin ?? '',
    portfolio: body.portfolio ?? '',
  })
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Check the form and try again.' }, 400)
  }
  const data = parsed.data

  // Same person, same role, twice within a day is almost always a double-submit.
  const recent = await prisma.jobApplication.findFirst({
    where: {
      jobId: data.jobId,
      email: data.email,
      createdAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
  })
  if (recent) {
    return c.json({ error: 'You have already applied for this role. We have your application.' }, 409)
  }

  let resumeUrl: string | null = null
  let resumeName: string | null = null
  const resume = body.resume
  if (resume instanceof File && resume.size > 0) {
    const stored = await storeUpload(resume, ['document'])
    if (!stored.ok) return c.json({ error: stored.error }, 400)
    resumeUrl = stored.media.url
    resumeName = resume.name.slice(0, 180)
  }

  const application = await prisma.jobApplication.create({
    data: {
      jobId: data.jobId,
      jobTitle: data.jobTitle,
      fullName: data.fullName,
      email: data.email,
      phone: data.phone,
      coverLetter: data.coverLetter,
      linkedin: data.linkedin || null,
      portfolio: data.portfolio || null,
      resumeUrl,
      resumeName,
    },
  })

  // Notify, but never fail the submission on a mail error — the row is saved
  // and the CMS inbox is the source of truth.
  const settings = await getRecruitmentSettings()
  const recipients = notificationRecipients(settings)
  let notified = false
  if (recipients.length > 0) {
    const lines = [
      `New application for: ${data.jobTitle}`,
      '',
      `Name:      ${data.fullName}`,
      `Email:     ${data.email}`,
      `Phone:     ${data.phone}`,
      data.linkedin ? `LinkedIn:  ${data.linkedin}` : null,
      data.portfolio ? `Portfolio: ${data.portfolio}` : null,
      `CV:        ${resumeName || 'not attached'}`,
      '',
      'Cover letter',
      '------------',
      data.coverLetter,
      '',
      `Received ${application.createdAt.toISOString()}`,
    ].filter((line): line is string => line !== null)

    const result = await sendMail({
      to: recipients,
      subject: `Job application — ${data.jobTitle} — ${data.fullName}`,
      text: lines.join('\n'),
      replyTo: data.email,
      attachments:
        settings.attachResume && resumeUrl && resumeName
          ? [{ filename: resumeName, path: path.join(uploadsDir, path.basename(resumeUrl)) }]
          : undefined,
    })
    notified = result.sent
    if (result.sent) {
      await prisma.jobApplication.update({
        where: { id: application.id },
        data: { notifiedAt: new Date() },
      })
    } else {
      console.error('Application notification not sent:', result.error || result.skipped)
    }
  }

  return c.json({ ok: true, id: application.id, notified }, 201)
})

const listQuerySchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  jobId: z.string().trim().max(128).optional(),
  take: z.coerce.number().int().min(1).max(200).default(100),
  skip: z.coerce.number().int().min(0).default(0),
})

applicationRoutes.get('/', requireAuth, requireRoles('HR'), async (c) => {
  const parsed = listQuerySchema.safeParse({
    status: c.req.query('status') || undefined,
    jobId: c.req.query('jobId') || undefined,
    take: c.req.query('take') ?? undefined,
    skip: c.req.query('skip') ?? undefined,
  })
  if (!parsed.success) return c.json({ error: 'Invalid filter.' }, 400)
  const { status, jobId, take, skip } = parsed.data

  const where = { ...(status ? { status } : {}), ...(jobId ? { jobId } : {}) }
  const [applications, total, counts] = await Promise.all([
    prisma.jobApplication.findMany({ where, orderBy: { createdAt: 'desc' }, take, skip }),
    prisma.jobApplication.count({ where }),
    prisma.jobApplication.groupBy({ by: ['status'], _count: { _all: true } }),
  ])

  return c.json({
    applications,
    total,
    counts: Object.fromEntries(counts.map((row) => [row.status, row._count._all])),
  })
})

const updateSchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  notes: z.string().trim().max(4000).optional(),
})

applicationRoutes.patch('/:id', requireAuth, requireRoles('HR'), async (c) => {
  const id = c.req.param('id')
  if (!/^[a-z0-9]{1,64}$/i.test(id)) return c.json({ error: 'Invalid id.' }, 400)

  const body = await c.req.json().catch(() => null)
  const parsed = updateSchema.safeParse(body)
  if (!parsed.success || (parsed.data.status === undefined && parsed.data.notes === undefined)) {
    return c.json({ error: 'Nothing to update.' }, 400)
  }

  const existing = await prisma.jobApplication.findUnique({ where: { id } })
  if (!existing) return c.json({ error: 'Application not found.' }, 404)

  const application = await prisma.jobApplication.update({
    where: { id },
    data: {
      ...(parsed.data.status ? { status: parsed.data.status as ApplicationStatus } : {}),
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
    },
  })
  return c.json({ ok: true, application })
})

applicationRoutes.delete('/:id', requireAuth, requireRoles('HR'), async (c) => {
  const id = c.req.param('id')
  if (!/^[a-z0-9]{1,64}$/i.test(id)) return c.json({ error: 'Invalid id.' }, 400)

  const existing = await prisma.jobApplication.findUnique({ where: { id } })
  if (!existing) return c.json({ error: 'Application not found.' }, 404)

  await prisma.jobApplication.delete({ where: { id } })
  return c.json({ ok: true })
})

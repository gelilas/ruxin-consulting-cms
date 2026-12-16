import { Hono } from 'hono'
import { z } from 'zod'
import { prisma } from '../db'
import { sendMail } from '../mailer'
import { requireAuth, requireRoles, type AppVariables } from '../middleware'
import { getRecruitmentSettings, notificationRecipients } from '../settings'
import { looksLikeSqlInjection } from '../validation'

const CONTACT_STATUSES = ['NEW', 'READ', 'REPLIED', 'ARCHIVED'] as const
type ContactStatus = (typeof CONTACT_STATUSES)[number]

const text = (label: string, max: number, required = true) =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long.`)
    .refine((value) => !required || value.length > 0, `${label} is required.`)
    .refine((value) => !looksLikeSqlInjection(value), `${label} contains disallowed characters.`)

const submissionSchema = z.object({
  name: text('Name', 120),
  email: z.string().trim().email('Enter a valid email address.').max(200),
  phone: text('Phone', 40, false).optional().default(''),
  company: text('Company', 160, false).optional().default(''),
  service: text('Service', 160, false).optional().default(''),
  message: z.string().trim().min(1, 'Message is required.').max(5000, 'Message is too long.'),
  // Honeypot: real visitors never fill this in.
  website: z.string().optional().default(''),
})

// Public endpoint, so throttle per IP: 5 messages / 10 minutes.
const hits = new Map<string, number[]>()
function allowed(ip: string) {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60 * 1000)
  if (recent.length >= 5) return false
  hits.set(ip, [...recent, now])
  return true
}

export const contactRoutes = new Hono<{ Variables: AppVariables }>()

contactRoutes.post('/', async (c) => {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || 'local'
  if (!allowed(ip)) return c.json({ error: 'Too many messages. Please try again later.' }, 429)

  const body = await c.req.json().catch(() => null)
  const parsed = submissionSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Check the form and try again.' }, 400)
  }
  const data = parsed.data
  // Pretend success to bots without storing anything.
  if (data.website) return c.json({ ok: true }, 201)

  const message = await prisma.contactMessage.create({
    data: {
      name: data.name,
      email: data.email,
      phone: data.phone || null,
      company: data.company || null,
      service: data.service || null,
      message: data.message,
    },
  })

  // The saved row is the source of truth; a mail failure must not fail the request.
  // Same recipients as job applications (CEO + CC in Recruitment settings);
  // CONTACT_NOTIFY_EMAIL stays as an optional extra.
  const settings = await getRecruitmentSettings()
  const recipients = [...notificationRecipients(settings), ...(process.env.CONTACT_NOTIFY_EMAIL || '').split(',')]
    .map((value) => value.trim())
    .filter((value, index, all) => value && all.indexOf(value) === index)
  let notified = false
  if (recipients.length > 0) {
    const result = await sendMail({
      to: recipients,
      subject: `Website enquiry — ${data.name}`,
      replyTo: data.email,
      text: [
        `Name:    ${data.name}`,
        `Email:   ${data.email}`,
        data.phone ? `Phone:   ${data.phone}` : null,
        data.company ? `Company: ${data.company}` : null,
        data.service ? `Service: ${data.service}` : null,
        '',
        data.message,
      ]
        .filter((line): line is string => line !== null)
        .join('\n'),
    })
    notified = result.sent
    if (result.sent) {
      await prisma.contactMessage.update({ where: { id: message.id }, data: { notifiedAt: new Date() } })
    } else {
      console.error('Contact notification not sent:', result.error || result.skipped)
    }
  }

  return c.json({ ok: true, id: message.id, notified }, 201)
})

const listSchema = z.object({
  status: z.enum(CONTACT_STATUSES).optional(),
  take: z.coerce.number().int().min(1).max(200).default(100),
  skip: z.coerce.number().int().min(0).default(0),
})

contactRoutes.get('/', requireAuth, requireRoles('ADMIN', 'EDITOR'), async (c) => {
  const parsed = listSchema.safeParse({
    status: c.req.query('status') || undefined,
    take: c.req.query('take') ?? undefined,
    skip: c.req.query('skip') ?? undefined,
  })
  if (!parsed.success) return c.json({ error: 'Invalid filter.' }, 400)
  const { status, take, skip } = parsed.data
  const where = status ? { status } : {}

  const [messages, total, counts] = await Promise.all([
    prisma.contactMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
      skip,
      include: { replies: { orderBy: { createdAt: 'asc' } } },
    }),
    prisma.contactMessage.count({ where }),
    prisma.contactMessage.groupBy({ by: ['status'], _count: { _all: true } }),
  ])
  return c.json({ messages, total, counts: Object.fromEntries(counts.map((r) => [r.status, r._count._all])) })
})

const updateSchema = z.object({
  status: z.enum(CONTACT_STATUSES).optional(),
  notes: z.string().trim().max(4000).optional(),
})

contactRoutes.patch('/:id', requireAuth, requireRoles('ADMIN', 'EDITOR'), async (c) => {
  const id = c.req.param('id')
  if (!/^[a-z0-9]{1,64}$/i.test(id)) return c.json({ error: 'Invalid id.' }, 400)
  const parsed = updateSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success || (parsed.data.status === undefined && parsed.data.notes === undefined)) {
    return c.json({ error: 'Nothing to update.' }, 400)
  }
  const existing = await prisma.contactMessage.findUnique({ where: { id } })
  if (!existing) return c.json({ error: 'Message not found.' }, 404)

  const message = await prisma.contactMessage.update({
    where: { id },
    include: { replies: { orderBy: { createdAt: 'asc' } } },
    data: {
      ...(parsed.data.status ? { status: parsed.data.status as ContactStatus } : {}),
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
    },
  })
  return c.json({ ok: true, message })
})

const replySchema = z.object({
  subject: z.string().trim().min(1, 'Add a subject.').max(200, 'Subject is too long.'),
  body: z.string().trim().min(2, 'Write a reply first.').max(8000, 'Reply is too long.'),
})

/**
 * Reply to a visitor from inside the CMS. Sent through the server's SMTP
 * mailbox; Reply-To is the company address so the visitor's answer lands in a
 * real inbox. The reply is recorded (and status set to REPLIED) only after the
 * mail was accepted, so "Replied" never lies.
 */
contactRoutes.post('/:id/reply', requireAuth, requireRoles('ADMIN', 'EDITOR'), async (c) => {
  const id = c.req.param('id')
  if (!/^[a-z0-9]{1,64}$/i.test(id)) return c.json({ error: 'Invalid id.' }, 400)
  const parsed = replySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message || 'Check the reply.' }, 400)

  const existing = await prisma.contactMessage.findUnique({ where: { id } })
  if (!existing) return c.json({ error: 'Message not found.' }, 404)

  const user = c.get('user')
  const settings = await getRecruitmentSettings()
  const quoted = existing.message
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')

  const result = await sendMail({
    to: [existing.email],
    subject: parsed.data.subject,
    replyTo: settings.ceoEmail || undefined,
    text: [
      parsed.data.body,
      '',
      '--',
      'Ruxin Consulting',
      '',
      `On ${existing.createdAt.toISOString().slice(0, 10)}, ${existing.name} wrote:`,
      quoted,
    ].join('\n'),
  })
  if (!result.sent) {
    console.error('Contact reply not sent:', result.error || result.skipped)
    return c.json({ error: `The reply could not be sent: ${result.error || result.skipped || 'unknown error'}` }, 502)
  }

  const [, message] = await prisma.$transaction([
    prisma.contactReply.create({
      data: { messageId: id, subject: parsed.data.subject, body: parsed.data.body, sentBy: user.email },
    }),
    prisma.contactMessage.update({
      where: { id },
      data: { status: 'REPLIED' },
      include: { replies: { orderBy: { createdAt: 'asc' } } },
    }),
  ])
  return c.json({ ok: true, message })
})

contactRoutes.delete('/:id', requireAuth, requireRoles('ADMIN', 'EDITOR'), async (c) => {
  const id = c.req.param('id')
  if (!/^[a-z0-9]{1,64}$/i.test(id)) return c.json({ error: 'Invalid id.' }, 400)
  const existing = await prisma.contactMessage.findUnique({ where: { id } })
  if (!existing) return c.json({ error: 'Message not found.' }, 404)
  await prisma.contactMessage.delete({ where: { id } })
  return c.json({ ok: true })
})

import { Hono } from 'hono'
import { z } from 'zod'
import { prisma } from '../db'
import { sendMail } from '../mailer'
import { requireAuth, requireRoles, type AppVariables } from '../middleware'
import { getRecruitmentSettings, notificationRecipients } from '../settings'
import { looksLikeSqlInjection } from '../validation'

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long.`)
    .refine((value) => !looksLikeSqlInjection(value), `${label} contains disallowed characters.`)

const submissionSchema = z.object({
  name: text('Name', 120).min(2, 'Please enter your name.'),
  email: z.string().trim().email('Please enter a valid email address.').max(200),
  phone: text('Phone', 40).optional().default(''),
  company: text('Company', 160).optional().default(''),
  service: text('Service', 160).optional().default(''),
  message: z.string().trim().min(10, 'Please tell us a little more (10+ characters).').max(5000),
})

// Public endpoint, so keep a small per-IP brake on top of the validation.
// Only messages that pass validation count, so typos never lock anyone out.
const WINDOW_MS = 10 * 60 * 1000
const MAX_PER_WINDOW = 10
const attempts = new Map<string, number[]>()
const recentFor = (ip: string) => (attempts.get(ip) ?? []).filter((t) => Date.now() - t < WINDOW_MS)
const isLimited = (ip: string) => recentFor(ip).length >= MAX_PER_WINDOW
function record(ip: string) {
  attempts.set(ip, [...recentFor(ip), Date.now()])
  if (attempts.size > 5000) attempts.clear()
}

export const contactRoutes = new Hono<{ Variables: AppVariables }>()

contactRoutes.post('/', async (c) => {
  const ip =
    c.req.header('cf-connecting-ip')?.trim() || c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  if (isLimited(ip)) return c.json({ error: 'Too many messages. Please try again in a few minutes.' }, 429)

  const body = await c.req.json().catch(() => null)
  if (!body || typeof body !== 'object') return c.json({ error: 'Invalid submission.' }, 400)

  // Honeypot: real visitors never see or fill this field. Pretend success to bots.
  if (typeof (body as Record<string, unknown>).website === 'string' && (body as Record<string, string>).website.trim()) {
    return c.json({ ok: true }, 201)
  }

  const parsed = submissionSchema.safeParse(body)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return c.json({ error: issue?.message || 'Check the form and try again.', field: issue?.path[0] }, 400)
  }
  const data = parsed.data
  record(ip)

  // Same person sending the same text again within minutes is a double click.
  const duplicate = await prisma.contactMessage.findFirst({
    where: {
      email: data.email,
      message: data.message,
      createdAt: { gt: new Date(Date.now() - 10 * 60 * 1000) },
    },
  })
  if (duplicate) return c.json({ ok: true, id: duplicate.id }, 201)

  const saved = await prisma.contactMessage.create({
    data: {
      name: data.name,
      email: data.email,
      phone: data.phone || null,
      company: data.company || null,
      service: data.service || null,
      message: data.message,
    },
  })

  // Reuses the recruitment recipients (CEO + CC) so there is one place to manage them.
  const settings = await getRecruitmentSettings()
  const recipients = notificationRecipients(settings)
  let notified = false
  if (recipients.length > 0) {
    const lines = [
      'New message from the website contact form',
      '',
      `Name:      ${data.name}`,
      `Email:     ${data.email}`,
      data.phone ? `Phone:     ${data.phone}` : null,
      data.company ? `Company:   ${data.company}` : null,
      data.service ? `Service:   ${data.service}` : null,
      '',
      'Message',
      '-------',
      data.message,
      '',
      `Received ${saved.createdAt.toISOString()}`,
    ].filter((line): line is string => line !== null)

    const result = await sendMail({
      to: recipients,
      subject: `Website enquiry — ${data.name}${data.service ? ` — ${data.service}` : ''}`,
      text: lines.join('\n'),
      replyTo: data.email,
    })
    notified = result.sent
    if (result.sent) {
      await prisma.contactMessage.update({ where: { id: saved.id }, data: { notifiedAt: new Date() } })
    } else {
      console.error('Contact notification not sent:', result.error || result.skipped)
    }
  }

  return c.json({ ok: true, id: saved.id, notified }, 201)
})

contactRoutes.get('/', requireAuth, requireRoles('EDITOR'), async (c) => {
  const messages = await prisma.contactMessage.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })
  const unread = await prisma.contactMessage.count({ where: { read: false } })
  return c.json({ messages, unread })
})

contactRoutes.patch('/:id', requireAuth, requireRoles('EDITOR'), async (c) => {
  const id = c.req.param('id')
  if (!/^[a-z0-9]{1,64}$/i.test(id)) return c.json({ error: 'Invalid id.' }, 400)
  const body = await c.req.json().catch(() => null)
  const read = typeof body?.read === 'boolean' ? body.read : true
  const existing = await prisma.contactMessage.findUnique({ where: { id } })
  if (!existing) return c.json({ error: 'Message not found.' }, 404)
  const message = await prisma.contactMessage.update({ where: { id }, data: { read } })
  return c.json({ ok: true, message })
})

contactRoutes.delete('/:id', requireAuth, requireRoles('EDITOR'), async (c) => {
  const id = c.req.param('id')
  if (!/^[a-z0-9]{1,64}$/i.test(id)) return c.json({ error: 'Invalid id.' }, 400)
  const existing = await prisma.contactMessage.findUnique({ where: { id } })
  if (!existing) return c.json({ error: 'Message not found.' }, 404)
  await prisma.contactMessage.delete({ where: { id } })
  return c.json({ ok: true })
})

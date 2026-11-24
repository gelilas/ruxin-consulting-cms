import nodemailer, { type Transporter } from 'nodemailer'

/**
 * SMTP is optional. When it isn't configured the app still works — job
 * applications are stored and visible in the CMS, and the notification is
 * reported as skipped rather than throwing. Losing an application because a
 * mail server was misconfigured would be far worse than a missing email.
 */

let cached: Transporter | null | undefined

function buildTransport(): Transporter | null {
  const host = process.env.SMTP_HOST?.trim()
  if (!host) return null

  const port = Number(process.env.SMTP_PORT || 587)
  const user = process.env.SMTP_USER?.trim()
  const pass = process.env.SMTP_PASS

  return nodemailer.createTransport({
    host,
    port,
    // 465 is implicit TLS; 587 upgrades with STARTTLS.
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    auth: user ? { user, pass: pass || '' } : undefined,
  })
}

export function getTransport(): Transporter | null {
  if (cached === undefined) cached = buildTransport()
  return cached
}

export function mailerConfigured() {
  return getTransport() !== null
}

/** Reset between tests or after settings change. */
export function resetTransport() {
  cached = undefined
}

export type MailAttachment = { filename: string; path: string }

export type SendResult = { sent: boolean; skipped?: string; error?: string }

export async function sendMail(message: {
  to: string[]
  subject: string
  text: string
  replyTo?: string
  attachments?: MailAttachment[]
}): Promise<SendResult> {
  const recipients = message.to.map((value) => value.trim()).filter(Boolean)
  if (recipients.length === 0) return { sent: false, skipped: 'No recipient configured.' }

  const transport = getTransport()
  if (!transport) return { sent: false, skipped: 'SMTP is not configured (set SMTP_HOST).' }

  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim()
  if (!from) return { sent: false, skipped: 'No from address (set SMTP_FROM or SMTP_USER).' }

  try {
    await transport.sendMail({
      from,
      to: recipients.join(', '),
      subject: message.subject,
      text: message.text,
      replyTo: message.replyTo,
      attachments: message.attachments,
    })
    return { sent: true }
  } catch (error) {
    // Caller decides what to do; the application row is already saved.
    return { sent: false, error: error instanceof Error ? error.message : 'Unknown mail error.' }
  }
}

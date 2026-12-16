import { Mail, Phone, RefreshCw, Send, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from './api'
import { useToast } from './toast'
import { CONTACT_STATUSES, type ContactMessage, type ContactStatus } from './types'

const statusLabel: Record<ContactStatus, string> = {
  NEW: 'New',
  READ: 'Read',
  REPLIED: 'Replied',
  ARCHIVED: 'Archived',
}

const statusStyle: Record<ContactStatus, string> = {
  NEW: 'bg-ruxin text-white',
  READ: 'bg-ink/10 text-ink',
  REPLIED: 'bg-ruxin/15 text-ruxin',
  ARCHIVED: 'bg-ink/5 text-mute',
}

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

export function MessagesInbox({ onAuthLost }: { onAuthLost: () => void }) {
  const toast = useToast()
  const [messages, setMessages] = useState<ContactMessage[]>([])
  const [counts, setCounts] = useState<Partial<Record<ContactStatus, number>>>({})
  const [filter, setFilter] = useState<ContactStatus | 'ALL'>('ALL')
  const [openId, setOpenId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await api.contactMessages(filter === 'ALL' ? undefined : filter)
      setMessages(data.messages)
      setCounts(data.counts)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onAuthLost()
      setError(err instanceof Error ? err.message : 'Could not load messages.')
    } finally {
      setLoading(false)
    }
  }, [filter, onAuthLost])

  useEffect(() => {
    void load()
  }, [load])

  const update = async (id: string, patch: { status?: ContactStatus; notes?: string }) => {
    try {
      const { message } = await api.updateContactMessage(id, patch)
      setMessages((list) => list.map((item) => (item.id === id ? message : item)))
      if (patch.status) void load()
      else toast.success('Message updated.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update message.')
    }
  }

  const reply = async (id: string, subject: string, body: string) => {
    try {
      const { message } = await api.replyContactMessage(id, { subject, body })
      setMessages((list) => list.map((item) => (item.id === id ? message : item)))
      toast.success('Reply sent.')
      void load()
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send the reply.')
      return false
    }
  }

  const open = (message: ContactMessage) => {
    const closing = openId === message.id
    setOpenId(closing ? null : message.id)
    if (!closing && message.status === 'NEW') void update(message.id, { status: 'READ' })
  }

  const remove = async (id: string) => {
    if (!window.confirm('Delete this message permanently? This cannot be undone.')) return
    try {
      await api.deleteContactMessage(id)
      setMessages((list) => list.filter((item) => item.id !== id))
      setOpenId(null)
      void load()
      toast.success('Message deleted.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete message.')
    }
  }

  const total = Object.values(counts).reduce((sum, value) => sum + (value ?? 0), 0)

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Contact messages</h2>
          <p className="mt-1 text-sm text-mute">
            {total} total{counts.NEW ? ` · ${counts.NEW} new` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-full border border-ink/15 px-4 py-2 text-sm transition-colors hover:border-ruxin hover:text-ruxin"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Refresh
        </button>
      </header>

      <div className="flex flex-wrap gap-2">
        {(['ALL', ...CONTACT_STATUSES] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
              filter === value ? 'border-ruxin bg-ruxin text-white' : 'border-ink/15 text-mute hover:text-ink'
            }`}
          >
            {value === 'ALL' ? 'All' : statusLabel[value]}
            {value !== 'ALL' && counts[value] ? ` (${counts[value]})` : ''}
          </button>
        ))}
      </div>

      {error ? <p className="rounded-md bg-ruxin/10 px-4 py-3 text-sm text-ruxin">{error}</p> : null}

      {loading ? (
        <p className="py-10 text-center font-mono text-[11px] uppercase tracking-[0.22em] text-mute">Loading</p>
      ) : messages.length === 0 ? (
        <p className="border border-dashed border-ink/15 px-5 py-12 text-center text-sm text-mute">
          No messages{filter === 'ALL' ? ' yet' : ` with status “${statusLabel[filter]}”`}.
        </p>
      ) : (
        <ul className="grid gap-2">
          {messages.map((message) => (
            <li key={message.id}>
              <article className="border border-ink/10 bg-cream">
                <button
                  type="button"
                  onClick={() => open(message)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left"
                  aria-expanded={openId === message.id}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">{message.name}</span>
                      <span className={`rounded-full px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] ${statusStyle[message.status]}`}>
                        {statusLabel[message.status]}
                      </span>
                    </span>
                    <span className="mt-1 block truncate text-xs text-mute">
                      {message.service ? `${message.service} · ` : ''}
                      {formatDate(message.createdAt)}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-mute">
                    {openId === message.id ? 'Hide' : 'Open'}
                  </span>
                </button>

                {openId === message.id ? (
                  <MessageDetail
                    message={message}
                    onUpdate={(patch) => void update(message.id, patch)}
                    onReply={(subject, body) => reply(message.id, subject, body)}
                    onDelete={() => void remove(message.id)}
                  />
                ) : null}
              </article>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function MessageDetail({
  message,
  onUpdate,
  onReply,
  onDelete,
}: {
  message: ContactMessage
  onUpdate: (patch: { status?: ContactStatus; notes?: string }) => void
  onReply: (subject: string, body: string) => Promise<boolean>
  onDelete: () => void
}) {
  const [notes, setNotes] = useState(message.notes ?? '')
  useEffect(() => setNotes(message.notes ?? ''), [message.id, message.notes])

  return (
    <div className="grid gap-5 border-t border-ink/10 px-5 py-5">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2 text-sm">
          <a href={`mailto:${message.email}`} className="flex items-center gap-2 text-ruxin hover:underline">
            <Mail className="size-3.5" aria-hidden="true" />
            {message.email}
          </a>
          {message.phone ? (
            <a href={`tel:${message.phone}`} className="flex items-center gap-2 text-ink">
              <Phone className="size-3.5" aria-hidden="true" />
              {message.phone}
            </a>
          ) : null}
          {message.company ? <p className="text-ink/70">{message.company}</p> : null}
        </div>
        <label className="block text-sm">
          <span className="font-medium">Status</span>
          <select
            value={message.status}
            onChange={(event) => onUpdate({ status: event.target.value as ContactStatus })}
            className="mt-1.5 w-full rounded-md border border-ink/10 bg-white px-3 py-2 text-sm outline-none focus:border-ruxin"
          >
            {CONTACT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabel[status]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-mute">Message</p>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink/80">{message.message}</p>
      </div>

      {message.replies?.length ? (
        <div className="grid gap-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-mute">Replies sent</p>
          {message.replies.map((item) => (
            <div key={item.id} className="border-l-2 border-ruxin/40 bg-white px-4 py-3 text-sm">
              <p className="font-medium">{item.subject}</p>
              <p className="mt-0.5 text-xs text-mute">
                {formatDate(item.createdAt)} · {item.sentBy}
              </p>
              <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink/80">{item.body}</p>
            </div>
          ))}
        </div>
      ) : null}

      <ReplyBox message={message} onReply={onReply} />

      <label className="block text-sm">
        <span className="font-medium">Internal notes</span>
        <textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={3}
          className="mt-1.5 w-full rounded-md border border-ink/10 bg-white px-3 py-2 text-sm outline-none focus:border-ruxin"
        />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={notes === (message.notes ?? '')}
          onClick={() => onUpdate({ notes })}
          className="rounded-full bg-ruxin px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Save notes
        </button>
        <button type="button" onClick={onDelete} className="inline-flex items-center gap-2 text-sm text-mute hover:text-ruxin">
          <Trash2 className="size-4" aria-hidden="true" />
          Delete
        </button>
      </div>
    </div>
  )
}

function ReplyBox({
  message,
  onReply,
}: {
  message: ContactMessage
  onReply: (subject: string, body: string) => Promise<boolean>
}) {
  const [subject, setSubject] = useState('Re: your enquiry to Ruxin Consulting')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)

  const send = async () => {
    setSending(true)
    const ok = await onReply(subject.trim(), body.trim())
    setSending(false)
    if (ok) setBody('')
  }

  return (
    <div className="grid gap-3 border border-ink/10 bg-white p-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-mute">Reply to {message.name}</p>
      <p className="text-xs text-mute">
        Sent to {message.email} from the Ruxin mailbox. Their answer goes to your company inbox.
      </p>
      <input
        value={subject}
        onChange={(event) => setSubject(event.target.value)}
        maxLength={200}
        aria-label="Subject"
        className="w-full rounded-md border border-ink/10 bg-white px-3 py-2 text-sm outline-none focus:border-ruxin"
      />
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        rows={6}
        placeholder={`Hello ${message.name.split(' ')[0]},`}
        aria-label="Reply"
        className="w-full rounded-md border border-ink/10 bg-white px-3 py-2 text-sm outline-none focus:border-ruxin"
      />
      <div className="flex justify-end">
        <button
          type="button"
          disabled={sending || subject.trim().length === 0 || body.trim().length < 2}
          onClick={() => void send()}
          className="inline-flex items-center gap-2 rounded-full bg-ruxin px-5 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          <Send className="size-4" aria-hidden="true" />
          {sending ? 'Sending…' : 'Send reply'}
        </button>
      </div>
    </div>
  )
}

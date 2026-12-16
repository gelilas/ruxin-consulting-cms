import { Mail, Phone, RefreshCw, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from './api'
import { useToast } from './toast'
import type { ContactMessage } from './types'

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

export function MessagesInbox({ onAuthLost }: { onAuthLost: () => void }) {
  const toast = useToast()
  const [messages, setMessages] = useState<ContactMessage[]>([])
  const [unread, setUnread] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await api.contactMessages()
      setMessages(data.messages)
      setUnread(data.unread)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onAuthLost()
      setError(err instanceof Error ? err.message : 'Could not load messages.')
    } finally {
      setLoading(false)
    }
  }, [onAuthLost])

  useEffect(() => {
    void load()
  }, [load])

  const open = async (item: ContactMessage) => {
    const next = openId === item.id ? null : item.id
    setOpenId(next)
    if (next && !item.read) {
      try {
        await api.markContactMessage(item.id, true)
        setMessages((list) => list.map((m) => (m.id === item.id ? { ...m, read: true } : m)))
        setUnread((n) => Math.max(0, n - 1))
      } catch {
        /* opening still works if marking fails */
      }
    }
  }

  const remove = async (item: ContactMessage) => {
    if (!confirm(`Delete the message from ${item.name}? This cannot be undone.`)) return
    try {
      await api.deleteContactMessage(item.id)
      toast.success('Message deleted.')
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the message.')
    }
  }

  return (
    <div>
      <div className="mb-5 flex items-center justify-between gap-4">
        <p className="text-sm text-mute">
          {messages.length} message{messages.length === 1 ? '' : 's'}
          {unread > 0 ? ` · ${unread} unread` : ''}. Sent from the website contact form.
        </p>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-ink/15 px-3 text-[13px] text-ink/70 hover:bg-white"
        >
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && <p className="mb-4 text-sm text-ruxin">{error}</p>}
      {!loading && !error && messages.length === 0 && (
        <p className="rounded-md border border-dashed border-ink/15 p-8 text-center text-sm text-mute">
          No messages yet.
        </p>
      )}

      <ul className="space-y-3">
        {messages.map((item) => {
          const isOpen = openId === item.id
          return (
            <li key={item.id} className="rounded-md border border-ink/10 bg-white">
              <button
                type="button"
                onClick={() => void open(item)}
                className="flex w-full items-start justify-between gap-4 px-4 py-3 text-left"
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    {!item.read && <span className="size-2 shrink-0 rounded-full bg-ruxin" aria-label="Unread" />}
                    <span className={`truncate text-sm ${item.read ? 'text-ink/80' : 'font-semibold text-ink'}`}>{item.name}</span>
                    {item.service && (
                      <span className="shrink-0 rounded-full bg-ink/5 px-2 py-0.5 text-[11px] text-ink/60">{item.service}</span>
                    )}
                  </span>
                  <span className="mt-1 block truncate text-[13px] text-mute">{item.message}</span>
                </span>
                <span className="shrink-0 text-[12px] text-mute">{formatDate(item.createdAt)}</span>
              </button>
              {isOpen && (
                <div className="border-t border-ink/10 px-4 py-4 text-sm">
                  <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink/70">
                    <a href={`mailto:${item.email}`} className="inline-flex items-center gap-1.5 hover:text-ruxin">
                      <Mail className="size-3.5" />
                      {item.email}
                    </a>
                    {item.phone && (
                      <a href={`tel:${item.phone}`} className="inline-flex items-center gap-1.5 hover:text-ruxin">
                        <Phone className="size-3.5" />
                        {item.phone}
                      </a>
                    )}
                    {item.company && <span>{item.company}</span>}
                    <span>{item.notifiedAt ? 'Emailed to team' : 'Not emailed'}</span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed text-ink">{item.message}</p>
                  <div className="mt-4 flex gap-3">
                    <a
                      href={`mailto:${item.email}?subject=${encodeURIComponent('Re: your enquiry to Ruxin Consulting')}`}
                      className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-[13px] text-white"
                    >
                      Reply
                    </a>
                    <button
                      type="button"
                      onClick={() => void remove(item)}
                      className="inline-flex h-9 items-center gap-2 rounded-full border border-ink/15 px-4 text-[13px] text-ink/70 hover:bg-cream"
                    >
                      <Trash2 className="size-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

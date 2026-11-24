import { AlertTriangle, Download, Mail, Phone, RefreshCw, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from './api'
import { useToast } from './toast'
import { Field } from './ui'
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type JobApplication,
  type RecruitmentSettings,
} from './types'

const statusLabel: Record<ApplicationStatus, string> = {
  NEW: 'New',
  REVIEWING: 'Reviewing',
  SHORTLISTED: 'Shortlisted',
  REJECTED: 'Rejected',
  HIRED: 'Hired',
}

const statusStyle: Record<ApplicationStatus, string> = {
  NEW: 'bg-ruxin text-white',
  REVIEWING: 'bg-ink/10 text-ink',
  SHORTLISTED: 'bg-ink text-white',
  REJECTED: 'bg-ink/5 text-mute',
  HIRED: 'bg-ruxin/15 text-ruxin',
}

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

export function ApplicationsInbox({ onAuthLost }: { onAuthLost: () => void }) {
  const toast = useToast()
  const [applications, setApplications] = useState<JobApplication[]>([])
  const [counts, setCounts] = useState<Partial<Record<ApplicationStatus, number>>>({})
  const [filter, setFilter] = useState<ApplicationStatus | 'ALL'>('ALL')
  const [selected, setSelected] = useState<JobApplication | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await api.applications(filter === 'ALL' ? {} : { status: filter })
      setApplications(data.applications)
      setCounts(data.counts)
      setSelected((current) =>
        current ? data.applications.find((item) => item.id === current.id) ?? null : null,
      )
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onAuthLost()
      setError(err instanceof Error ? err.message : 'Could not load applications.')
    } finally {
      setLoading(false)
    }
  }, [filter, onAuthLost])

  useEffect(() => {
    void load()
  }, [load])

  const update = async (id: string, patch: { status?: ApplicationStatus; notes?: string }) => {
    try {
      const { application } = await api.updateApplication(id, patch)
      setApplications((list) => list.map((item) => (item.id === id ? application : item)))
      setSelected((current) => (current?.id === id ? application : current))
      toast.success('Application updated.')
      if (patch.status) void load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update application.')
    }
  }

  const remove = async (id: string) => {
    if (!window.confirm('Delete this application permanently? This cannot be undone.')) return
    try {
      await api.deleteApplication(id)
      setApplications((list) => list.filter((item) => item.id !== id))
      setSelected((current) => (current?.id === id ? null : current))
      toast.success('Application deleted.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete application.')
    }
  }

  const total = Object.values(counts).reduce((sum, value) => sum + (value ?? 0), 0)

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Job applications</h2>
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
        {(['ALL', ...APPLICATION_STATUSES] as const).map((value) => (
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
      ) : applications.length === 0 ? (
        <p className="border border-dashed border-ink/15 px-5 py-12 text-center text-sm text-mute">
          No applications{filter === 'ALL' ? ' yet' : ` with status “${statusLabel[filter as ApplicationStatus]}”`}.
        </p>
      ) : (
        <ul className="grid gap-2">
          {applications.map((application) => (
            <li key={application.id}>
              <article className="border border-ink/10 bg-cream">
                <button
                  type="button"
                  onClick={() => setSelected((current) => (current?.id === application.id ? null : application))}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left"
                  aria-expanded={selected?.id === application.id}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">{application.fullName}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] ${statusStyle[application.status]}`}
                      >
                        {statusLabel[application.status]}
                      </span>
                    </span>
                    <span className="mt-1 block truncate text-xs text-mute">
                      {application.jobTitle} · {formatDate(application.createdAt)}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-mute">
                    {selected?.id === application.id ? 'Hide' : 'Open'}
                  </span>
                </button>

                {selected?.id === application.id ? (
                  <ApplicationDetail
                    application={application}
                    onUpdate={(patch) => void update(application.id, patch)}
                    onDelete={() => void remove(application.id)}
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

function ApplicationDetail({
  application,
  onUpdate,
  onDelete,
}: {
  application: JobApplication
  onUpdate: (patch: { status?: ApplicationStatus; notes?: string }) => void
  onDelete: () => void
}) {
  const [notes, setNotes] = useState(application.notes ?? '')

  useEffect(() => setNotes(application.notes ?? ''), [application.id, application.notes])

  return (
    <div className="grid gap-5 border-t border-ink/10 px-5 py-5">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2 text-sm">
          <a href={`mailto:${application.email}`} className="flex items-center gap-2 text-ruxin hover:underline">
            <Mail className="size-3.5" aria-hidden="true" />
            {application.email}
          </a>
          <a href={`tel:${application.phone}`} className="flex items-center gap-2 text-ink">
            <Phone className="size-3.5" aria-hidden="true" />
            {application.phone}
          </a>
          {application.linkedin ? (
            <a href={application.linkedin} target="_blank" rel="noreferrer" className="truncate text-ink/70 hover:underline">
              {application.linkedin}
            </a>
          ) : null}
          {application.portfolio ? (
            <a href={application.portfolio} target="_blank" rel="noreferrer" className="truncate text-ink/70 hover:underline">
              {application.portfolio}
            </a>
          ) : null}
        </div>

        <div className="grid gap-3">
          <label className="block text-sm">
            <span className="font-medium">Status</span>
            <select
              value={application.status}
              onChange={(event) => onUpdate({ status: event.target.value as ApplicationStatus })}
              className="mt-1.5 w-full rounded-md border border-ink/10 bg-white px-3 py-2 text-sm outline-none focus:border-ruxin"
            >
              {APPLICATION_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {statusLabel[status]}
                </option>
              ))}
            </select>
          </label>
          {application.resumeUrl ? (
            <a
              href={application.resumeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-ruxin px-4 py-2 text-sm font-medium text-ruxin transition-colors hover:bg-ruxin hover:text-white"
            >
              <Download className="size-4" aria-hidden="true" />
              {application.resumeName || 'Download CV'}
            </a>
          ) : (
            <p className="text-xs text-mute">No CV attached.</p>
          )}
          {application.notifiedAt ? (
            <p className="text-xs text-mute">Emailed {formatDate(application.notifiedAt)}</p>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-mute">
              <AlertTriangle className="size-3.5" aria-hidden="true" />
              Not emailed — check recruitment settings.
            </p>
          )}
        </div>
      </div>

      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-mute">Cover letter</p>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink/80">{application.coverLetter}</p>
      </div>

      <div className="grid gap-2">
        <Field label="Internal notes" value={notes} onChange={setNotes} multiline hint="Only visible in the CMS." />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdate({ notes })}
            disabled={notes === (application.notes ?? '')}
            className="rounded-full bg-ruxin px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-ruxin/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save notes
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-2 rounded-full border border-ink/15 px-4 py-2 text-sm text-mute transition-colors hover:border-wine hover:text-wine"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------- recruitment settings ---- */

export function RecruitmentSettingsEditor({ onAuthLost }: { onAuthLost: () => void }) {
  const toast = useToast()
  const [settings, setSettings] = useState<RecruitmentSettings | null>(null)
  const [smtpConfigured, setSmtpConfigured] = useState(true)
  const [ccText, setCcText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .recruitmentSettings()
      .then((data) => {
        setSettings(data.settings)
        setCcText(data.settings.ccEmails.join(', '))
        setSmtpConfigured(data.smtpConfigured)
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) onAuthLost()
        setError(err instanceof Error ? err.message : 'Could not load settings.')
      })
  }, [onAuthLost])

  if (error) return <p className="rounded-md bg-ruxin/10 px-4 py-3 text-sm text-ruxin">{error}</p>
  if (!settings) {
    return <p className="py-10 text-center font-mono text-[11px] uppercase tracking-[0.22em] text-mute">Loading</p>
  }

  const save = async () => {
    const ccEmails = ccText
      .split(/[,\n]/)
      .map((value) => value.trim())
      .filter(Boolean)

    setSaving(true)
    try {
      const data = await api.saveRecruitmentSettings({ ...settings, ccEmails })
      setSettings(data.settings)
      setCcText(data.settings.ccEmails.join(', '))
      setSmtpConfigured(data.smtpConfigured)
      toast.success('Recruitment settings saved.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid max-w-2xl gap-5">
      <header>
        <h2 className="text-lg font-semibold">Recruitment settings</h2>
        <p className="mt-1 text-sm text-mute">
          Where new job applications are sent. These addresses are never shown on the public website.
        </p>
      </header>

      {!smtpConfigured ? (
        <p className="flex items-start gap-2 rounded-md bg-ruxin/10 px-4 py-3 text-sm text-ruxin">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Email is not configured on the server, so nothing will be delivered. Applications are still saved and
            visible here. Set <code className="font-mono text-xs">SMTP_HOST</code> and related variables in the
            server environment.
          </span>
        </p>
      ) : null}

      <Field
        label="CEO email"
        value={settings.ceoEmail}
        onChange={(ceoEmail) => setSettings({ ...settings, ceoEmail })}
        hint="Primary recipient for every new application."
      />
      <Field
        label="Also notify"
        value={ccText}
        onChange={setCcText}
        multiline
        hint="Extra addresses, separated by commas or new lines. For example an HR shared mailbox."
      />

      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={settings.notifyOnApplication}
          onChange={(event) => setSettings({ ...settings, notifyOnApplication: event.target.checked })}
          className="mt-0.5 size-4 accent-[var(--ruxin)]"
        />
        <span>
          <span className="font-medium">Send an email for each new application</span>
          <span className="mt-0.5 block text-xs text-mute">
            Turn this off to pause notifications without clearing the addresses.
          </span>
        </span>
      </label>

      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={settings.attachResume}
          onChange={(event) => setSettings({ ...settings, attachResume: event.target.checked })}
          className="mt-0.5 size-4 accent-[var(--ruxin)]"
        />
        <span>
          <span className="font-medium">Attach the applicant's CV</span>
          <span className="mt-0.5 block text-xs text-mute">
            Uncheck if your mail server rejects attachments; the CV stays downloadable here.
          </span>
        </span>
      </label>

      <div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-full bg-ruxin px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-ruxin/90 disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save settings'}
        </button>
      </div>
    </div>
  )
}

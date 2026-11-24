import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, open, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { Hono } from 'hono'
import { requireAuth, type AppVariables } from '../middleware'

const uploadsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/uploads')

type MediaKind = 'image' | 'video' | 'document'

type MediaSpec = {
  extension: string
  contentType: string
  kind: MediaKind
}

/** Upload MIME -> stored extension. Anything absent here is rejected. */
const byMimeType: Record<string, MediaSpec> = {
  'image/jpeg': { extension: 'jpg', contentType: 'image/jpeg', kind: 'image' },
  'image/png': { extension: 'png', contentType: 'image/png', kind: 'image' },
  'image/webp': { extension: 'webp', contentType: 'image/webp', kind: 'image' },
  'image/gif': { extension: 'gif', contentType: 'image/gif', kind: 'image' },
  'video/mp4': { extension: 'mp4', contentType: 'video/mp4', kind: 'video' },
  'video/webm': { extension: 'webm', contentType: 'video/webm', kind: 'video' },
  'video/quicktime': { extension: 'mp4', contentType: 'video/mp4', kind: 'video' },
  'application/pdf': { extension: 'pdf', contentType: 'application/pdf', kind: 'document' },
  'application/msword': { extension: 'doc', contentType: 'application/msword', kind: 'document' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    extension: 'docx',
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    kind: 'document',
  },
}

/** Stored extension -> how to serve it back. */
const byExtension: Record<string, MediaSpec> = Object.fromEntries(
  Object.values(byMimeType).map((spec) => [spec.extension, spec]),
)

const maxBytes: Record<MediaKind, number> = {
  image: 5 * 1024 * 1024,
  video: 100 * 1024 * 1024,
  document: 10 * 1024 * 1024,
}

const limitLabel: Record<MediaKind, string> = {
  image: 'Image must be 5 MB or smaller.',
  video: 'Video must be 100 MB or smaller.',
  document: 'Document must be 10 MB or smaller.',
}

const storedNamePattern = /^[0-9a-f-]{36}\.([a-z0-9]+)$/

export type StoredMedia = { url: string; kind: MediaKind; contentType: string }

/**
 * Validates and writes an uploaded File. Shared with the public job-application
 * route, which accepts a CV without an authenticated session.
 */
export async function storeUpload(
  file: File,
  allowed: readonly MediaKind[],
): Promise<{ ok: true; media: StoredMedia } | { ok: false; error: string }> {
  const spec = byMimeType[file.type]
  if (!spec || !allowed.includes(spec.kind)) {
    const names: Record<MediaKind, string> = {
      image: 'JPG, PNG, WEBP or GIF',
      video: 'MP4 or WEBM',
      document: 'PDF, DOC or DOCX',
    }
    return { ok: false, error: `Use a ${allowed.map((kind) => names[kind]).join(' or ')} file.` }
  }
  if (file.size > maxBytes[spec.kind]) {
    return { ok: false, error: limitLabel[spec.kind] }
  }

  await mkdir(uploadsDir, { recursive: true })
  const name = `${randomUUID()}.${spec.extension}`
  await writeFile(path.join(uploadsDir, name), Buffer.from(await file.arrayBuffer()))
  return { ok: true, media: { url: `/uploads/${name}`, kind: spec.kind, contentType: spec.contentType } }
}

export const uploadRoutes = new Hono<{ Variables: AppVariables }>()

uploadRoutes.post('/api/uploads', requireAuth, async (c) => {
  const body = await c.req.parseBody()
  const file = body.file
  if (!(file instanceof File)) {
    return c.json({ error: 'Choose a file to upload.' }, 400)
  }

  const result = await storeUpload(file, ['image', 'video'])
  if (!result.ok) return c.json({ error: result.error }, 400)
  return c.json(result.media)
})

uploadRoutes.get('/uploads/:name', async (c) => {
  const name = c.req.param('name')
  const match = storedNamePattern.exec(name)
  const spec = match ? byExtension[match[1]] : undefined
  if (!spec) return c.json({ error: 'File not found.' }, 404)

  const filePath = path.join(uploadsDir, name)
  let size: number
  try {
    size = (await stat(filePath)).size
  } catch {
    return c.json({ error: 'File not found.' }, 404)
  }

  const headers: Record<string, string> = {
    'Content-Type': spec.contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Accept-Ranges': 'bytes',
  }

  // Video seeking needs byte ranges: without a 206 the browser must download the
  // whole file before it can play, and the scrubber does nothing.
  const range = c.req.header('range')
  if (range) {
    const parsed = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
    if (!parsed || (parsed[1] === '' && parsed[2] === '')) {
      return c.body(null, 416, { 'Content-Range': `bytes */${size}` })
    }

    let start: number
    let end: number
    if (parsed[1] === '') {
      // Suffix form: "bytes=-500" means the final 500 bytes.
      const suffix = Number(parsed[2])
      start = Math.max(0, size - suffix)
      end = size - 1
    } else {
      start = Number(parsed[1])
      end = parsed[2] === '' ? size - 1 : Math.min(Number(parsed[2]), size - 1)
    }

    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
      return c.body(null, 416, { 'Content-Range': `bytes */${size}` })
    }

    const handle = await open(filePath, 'r')
    const stream = handle.createReadStream({ start, end })
    stream.on('close', () => void handle.close())
    return c.body(Readable.toWeb(stream) as ReadableStream, 206, {
      ...headers,
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
    })
  }

  return c.body(Readable.toWeb(createReadStream(filePath)) as ReadableStream, 200, {
    ...headers,
    'Content-Length': String(size),
  })
})

import { parseDocumentContent } from './document-parsers.mjs'

const ALLOWED_EXTENSIONS = new Set(["docx", "docm"])
const MAX_INPUT_BYTES = 8 * 1024 * 1024

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

async function readLimitedBytes(stream) {
  if (!stream) return new Uint8Array()
  const reader = stream.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_INPUT_BYTES) {
        await reader.cancel().catch(() => {})
        throw new Error('document-too-large')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

export default {
  async fetch(request) {
    const url = new URL(request.url)
    if (url.pathname !== '/parse') return new Response('Not found.', { status: 404 })
    if (request.method !== 'POST') return new Response('Method not allowed.', { status: 405, headers: { Allow: 'POST' } })

    const extension = (request.headers.get('X-Dock-Document-Type') || '').toLowerCase()
    if (!ALLOWED_EXTENSIONS.has(extension)) return json({ error: 'unsupported-document-file' }, 400)
    if ((request.headers.get('Content-Type') || '').toLowerCase().split(';', 1)[0].trim() !== 'application/octet-stream') {
      return json({ error: 'invalid-content-type' }, 415)
    }
    const announcedLength = Number(request.headers.get('Content-Length'))
    if (Number.isFinite(announcedLength) && announcedLength > MAX_INPUT_BYTES) return json({ error: 'document-too-large' }, 413)

    let bytes
    try {
      bytes = await readLimitedBytes(request.body)
    } catch (error) {
      if (error?.message === 'document-too-large') return json({ error: 'document-too-large' }, 413)
      return json({ error: 'document-parse-failed' }, 400)
    }

    try {
      return json(await parseDocumentContent(extension, bytes))
    } catch (error) {
      const message = error?.message === 'document-expansion-too-large' ? 'document-expansion-too-large'
        : error?.message === 'document-too-large' ? 'document-too-large' : 'document-parse-failed'
      return json({ error: message }, message === 'document-expansion-too-large' || message === 'document-too-large' ? 413 : 422)
    }
  },
}

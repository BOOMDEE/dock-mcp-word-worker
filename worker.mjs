import { parseShardPayload } from './range-shards.mjs'
import { verifyShardRequest } from './shard-auth.mjs'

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

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== '/shard') return new Response('Not found.', { status: 404 })
    if (request.method !== 'POST') return new Response('Method not allowed.', { status: 405, headers: { Allow: 'POST' } })

    const payload = await verifyShardRequest(request, env?.SHARD_HMAC_SECRET)
    if (!payload) return json({ error: 'unauthorized' }, 401)

    try {
      return json(await parseShardPayload(payload))
    } catch (error) {
      const message = error?.message === 'document-source-changed' ? 'document-source-changed'
        : error?.message === 'document-expansion-too-large' ? 'document-expansion-too-large'
          : error?.message === 'document-range-limit' ? 'document-range-limit' : 'document-parse-failed'
      const status = message === 'document-source-changed' ? 409
        : message === 'document-expansion-too-large' || message === 'document-range-limit' ? 413 : 422
      return json({ error: message }, status)
    }
  },
}

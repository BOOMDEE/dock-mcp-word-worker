import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker.mjs'

const extension = 'docx'

function request(path, method = 'POST', fileType = extension, body = new Uint8Array([1, 2])) {
  return new Request(`https://parser.internal${path}`, {
    method,
    headers: { 'Content-Type': 'application/octet-stream', 'X-Dock-Document-Type': fileType },
    body: method === 'GET' || method === 'HEAD' ? undefined : body,
  })
}

test('Word parser only accepts its assigned file types', async () => {
  const response = await worker.fetch(request('/parse', 'POST', 'pdf'))
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error, 'unsupported-document-file')
})

test('Word parser exposes no general-purpose route', async () => {
  assert.equal((await worker.fetch(request('/'))).status, 404)
  assert.equal((await worker.fetch(request('/parse', 'GET'))).status, 405)
})

test('Word parser returns a structured parse error for malformed bytes', async () => {
  const response = await worker.fetch(request('/parse'))
  assert.equal(response.status, 422)
  assert.equal((await response.json()).error, 'document-parse-failed')
})

test('Word parser rejects inputs larger than 8 MiB', async () => {
  const body = new Uint8Array(8 * 1024 * 1024 + 1)
  const response = await worker.fetch(request('/parse', 'POST', extension, body))
  assert.equal(response.status, 413)
  assert.equal((await response.json()).error, 'document-too-large')
})

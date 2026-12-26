import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker.mjs'
import { signShardPayload } from '../shard-auth.mjs'

const secret = 'dock-shard-test-secret-with-more-than-32-bytes'
const etag = '"parser-test-etag"'

function makePdf(text) {
  const encoder = new TextEncoder()
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [4 0 R] /Count 1 >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>',`<< /Length ${encoder.encode(`BT /F1 12 Tf 72 720 Td (${text}) Tj ET`).length} >>\nstream\nBT /F1 12 Tf 72 720 Td (${text}) Tj ET\nendstream`]
  let source = '%PDF-1.4\n'; const offsets = [0]
  for (let index = 0; index < objects.length; index += 1) { offsets.push(encoder.encode(source).length); source += `${index + 1} 0 obj\n${objects[index]}\nendobj\n` }
  const xrefOffset = encoder.encode(source).length
  source += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let index = 1; index < offsets.length; index += 1) source += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`
  source += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  return encoder.encode(source)
}

function makeZipEntry(name, text) {
  const encoder = new TextEncoder(), nameBytes = encoder.encode(name), data = encoder.encode(text)
  const local = new Uint8Array(30 + nameBytes.length + data.length), localView = new DataView(local.buffer)
  localView.setUint32(0, 0x04034b50, true); localView.setUint16(4, 20, true); localView.setUint16(26, nameBytes.length, true); localView.setUint32(18, data.length, true); localView.setUint32(22, data.length, true)
  local.set(nameBytes, 30); local.set(data, 30 + nameBytes.length)
  const central = new Uint8Array(46 + nameBytes.length), centralView = new DataView(central.buffer)
  centralView.setUint32(0, 0x02014b50, true); centralView.setUint16(4, 20, true); centralView.setUint16(6, 20, true); centralView.setUint16(28, nameBytes.length, true); centralView.setUint32(20, data.length, true); centralView.setUint32(24, data.length, true); central.set(nameBytes, 46); centralView.setUint32(42, 0, true)
  const end = new Uint8Array(22), endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true); endView.setUint16(8, 1, true); endView.setUint16(10, 1, true); endView.setUint32(12, central.length, true); endView.setUint32(16, local.length, true)
  const bytes = new Uint8Array(local.length + central.length + end.length); bytes.set(local); bytes.set(central, local.length); bytes.set(end, local.length + central.length)
  return { bytes, entry: { name, flags: 0, method: 0, compressedSize: data.length, uncompressedSize: data.length, localOffset: 0, order: 0, label: 'Document' } }
}

async function withRangeFetch(bytes, callback) {
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => { assert.match(String(url), /\/api\/raw\//); assert.equal(init.headers['If-Match'], etag); const [, a, b] = init.headers.Range.match(/^bytes=(\d+)-(\d+)$/); const start = +a, end = +b + 1; return new Response(bytes.slice(start, end), { status: 206, headers: { 'Content-Range': `bytes ${start}-${end - 1}/${bytes.length}`, 'Content-Length': String(end - start), ETag: etag } }) }
  try { await callback() } finally { globalThis.fetch = original }
}

async function signedRequest(payload) {
  const signed = await signShardPayload(payload, secret)
  return new Request('https://dock-mcp-word-worker.boomdee.workers.dev/shard', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Dock-Shard-Signature': signed.signature }, body: signed.body })
}

test('only the HMAC-protected shard route accepts parsing requests', async () => {
  assert.equal((await worker.fetch(new Request('https://worker.test/'))).status, 404)
  assert.equal((await worker.fetch(new Request('https://worker.test/shard', { method: 'GET' }))).status, 405)
  const response = await worker.fetch(new Request('https://worker.test/shard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), { SHARD_HMAC_SECRET: secret })
  assert.equal(response.status, 401)
})

test('the Word Worker can parse a signed PDF shard from Range-backed source bytes', async () => {
  const bytes = makePdf('shared-file-page')
  await withRangeFetch(bytes, async () => { const request = await signedRequest({ type: 'pdf-pages', path: 'same/source.pdf', sourceSize: bytes.length, etag, pageStart: 1, pageEnd: 1, maxOutputBytes: 4096 }); const response = await worker.fetch(request, { SHARD_HMAC_SECRET: secret }); assert.equal(response.status, 200); const result = await response.json(); assert.equal(result.pageCount, 1); assert.match(result.content, /shared-file-page/) })
})

test('the Word Worker can parse a signed complete ZIP entry shard from Range-backed bytes', async () => {
  const { bytes, entry } = makeZipEntry('word/document.xml', '<w:document><w:body><w:p><w:r><w:t>shared-docx-entry</w:t></w:r></w:p></w:body></w:document>')
  await withRangeFetch(bytes, async () => { const request = await signedRequest({ type: 'zip-entries', path: 'same/source.docx', sourceSize: bytes.length, etag, entries: [entry], maxOutputBytes: 4096 }); const response = await worker.fetch(request, { SHARD_HMAC_SECRET: secret }); assert.equal(response.status, 200); const result = await response.json(); assert.match(result.results[0].content, /shared-docx-entry/); assert.equal(result.results[0].path, 'word/document.xml') })
})

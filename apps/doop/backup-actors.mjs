// Run from /app via stdin so imports resolve against the released Doop image.
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3'
import pg from 'pg'
import { actors } from './generated/actors/index.js'

const env = process.env
const s3 = new S3Client({
  region: env.REGION, endpoint: env.ENDPOINT, forcePathStyle: true,
  credentials: { accessKeyId: env.ACCESS_KEY_ID, secretAccessKey: env.SECRET_ACCESS_KEY },
})

// A single large frame can approach the runtime response limit.
async function collect(entries, read) {
  const rows = []
  for (const entry of entries) {
    const part = await read(entry)
    assert.equal(part.length, 1)
    rows.push(part[0])
  }
  return rows
}

async function backup(id) {
  const actor = actors.CanvasActor.get(id)
  const { revision, frames } = await actor.index()
  const content = await actor.content()
  assert.equal(content.revision, revision)
  const seed = {
    frames: await collect(frames, ({ id }) => actor.frames([id])),
    components: await collect(content.components, ({ id }) => actor.componentsOf([id])),
    revisions: await collect(content.revisions, ({ componentId, rev }) => actor.revisionsOf([{ componentId, rev }])),
    tokens: content.tokens,
    settings: content.settings,
  }
  // Reject a mixed revision if edits landed during the export.
  assert.equal((await actor.index()).revision, revision)
  const at = new Date().toISOString()
  const object = { Bucket: 'cnpg-backups', Key: `doop-actors/${at.slice(0, 10)}/${encodeURIComponent(id)}.json.gz` }
  const bytes = gzipSync(JSON.stringify({ at, id, revision, seed }))
  await s3.send(new PutObjectCommand({ ...object, Body: bytes }))
  const result = await s3.send(new GetObjectCommand(object))
  assert(bytes.equals(await result.Body.transformToByteArray()))
  return object
}

async function main() {
  const db = new pg.Client({ connectionString: env.DATABASE_URL })
  await db.connect()
  const { rows } = await db.query("SELECT id FROM canvases WHERE frame_store = 'actor'").finally(() => db.end())
  let failures = 0
  for (const { id } of rows) {
    try { await backup(id) }
    catch (error) {
      console.error('Canvas export failed', id, error.name)
      failures++
    }
  }
  console.log('Verified actor exports:', rows.length - failures, 'of', rows.length)
  if (failures) process.exitCode = 1
}

main().catch(error => {
  console.error('Actor backup failed', error.name)
  process.exitCode = 1
})

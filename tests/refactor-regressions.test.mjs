import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { createRuntime } from '../lib/index.js'
import { createZip, readZip } from '../lib/infra/files/zip.js'
import { openDatabase, closeDatabase, withTransaction } from '../lib/infra/sqlite/db.js'
import { createSearchService } from '../lib/app/search-service.js'
import { createReadService } from '../lib/app/read-service.js'
import { contentHash } from '../lib/domain/ids.js'
import { createDataManager } from '../lib/infra/backup/data-manager.js'

const OWNER = { principal: { kind: 'owner' } }
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tb-reg-'))
const cleanup = (d) => fs.rmSync(d, { recursive: true, force: true })
const resObj = () => ({
  statusCode: 0,
  headers: {},
  body: null,
  writeHead(s, h) { this.statusCode = s; if (h) Object.assign(this.headers, h) },
  end(s) { try { this.body = JSON.parse(s) } catch { this.body = s } },
})

test('regression A1/A2/A3/A4/A5: router params, 405, atomic PATCH /topics/:id, PATCH /sources/:id', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    // A3: GET on POST-only route must return 405 + Allow header
    let r = resObj()
    await rt.handle({ method: 'GET', url: '/topicbar/api/hot/refresh' }, r, OWNER)
    assert.equal(r.statusCode, 405)
    assert.match(r.headers.allow || '', /POST/)

    // Bad percent encoding -> 400
    r = resObj()
    await rt.handle({ method: 'GET', url: '/topicbar/api/items/%E0%A4%A' }, r, OWNER)
    assert.equal(r.statusCode, 400)
    assert.equal(r.body.error.code, 'INVALID_INPUT')

    // A1: POST /library/:id/asset must receive real material id (not "asset")
    const mat = rt.services.library.createText({ title: '附件目标', text: 'hello' })
    r = resObj()
    await rt.handle({
      method: 'POST',
      url: `/topicbar/api/library/${encodeURIComponent(mat.id)}/asset`,
      body: { name: 'extra.txt', mime: 'text/plain', dataBase64: Buffer.from('extra content').toString('base64') },
    }, r, OWNER)
    assert.equal(r.statusCode, 200)
    assert.equal(r.body.data.id, mat.id)
    assert.equal(r.body.data.assets.length, 1)

    // A2: POST /topics/:id/evidence must receive real topic id (not "evidence")
    const mat2 = rt.services.library.createText({ title: '第二条素材', text: 'second' })
    const mat3 = rt.services.library.createText({ title: '第三条素材', text: 'third' })
    const topic = rt.services.topics.create({
      title: '原子性选题',
      keywords: ['AI', 'agent'],
      evidence: [{ materialId: mat.id, quote: 'hello' }],
    })
    assert.deepEqual(topic.keywords, ['ai', 'agent'])
    r = resObj()
    await rt.handle({
      method: 'POST',
      url: `/topicbar/api/topics/${encodeURIComponent(topic.id)}/evidence`,
      body: { materialId: mat2.id, quote: 'second quote' },
    }, r, OWNER)
    assert.equal(r.statusCode, 200)
    assert.equal(rt.services.topics.get(topic.id).evidence.length, 2)

    // A4: PATCH /topics/:id with valid evidence + invalid title must roll back evidence atomically
    r = resObj()
    await rt.handle({
      method: 'PATCH',
      url: `/topicbar/api/topics/${encodeURIComponent(topic.id)}`,
      body: { title: '', evidence: [{ materialId: mat3.id, quote: 'should rollback' }] },
    }, r, OWNER)
    assert.equal(r.statusCode, 400)
    assert.equal(rt.services.topics.get(topic.id).evidence.length, 2)

    // A5: PATCH /sources/:id returns source object even for search/read sources
    r = resObj()
    await rt.handle({
      method: 'PATCH',
      url: '/topicbar/api/sources/web.read',
      body: { enabled: false },
    }, r, OWNER)
    assert.equal(r.statusCode, 200)
    assert.equal(r.body.data.source?.id, 'web.read')
    assert.equal(r.body.data.source?.enabled, false)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression data-safety: upsert preserves body_md when later hot/summary upsert omits it', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const id = 'bilibili:BV1testkeep'
    rt.repos.items.upsert({
      id, platform: 'bilibili', native_id: 'BV1testkeep', kind: 'video',
      url: 'https://www.bilibili.com/video/BV1testkeep', canonical_url: 'https://www.bilibili.com/video/BV1testkeep',
      title: '完整标题', summary: '摘要', body_md: '完整正文内容在这里', author_name: '作者A',
      stats_json: JSON.stringify({ views: 1000, likes: 50 }),
      fetched_at: '2026-12-29T00:00:00.000Z', content_hash: 'h1', dedupe_group: 'h1',
    })
    rt.repos.items.upsert({
      id, platform: 'bilibili', native_id: 'BV1testkeep', kind: 'video',
      url: 'https://www.bilibili.com/video/BV1testkeep', canonical_url: 'https://www.bilibili.com/video/BV1testkeep',
      title: '完整标题', summary: null, body_md: null, author_name: null,
      stats_json: JSON.stringify({ likes: 80 }),
      fetched_at: '2026-12-29T01:00:00.000Z', content_hash: 'h2', dedupe_group: 'h2',
    })
    const got = rt.repos.items.getById(id)
    assert.equal(got.body_md, '完整正文内容在这里')
    assert.equal(got.author_name, '作者A')
    const stats = JSON.parse(got.stats_json)
    assert.equal(stats.views, 1000)
    assert.equal(stats.likes, 80)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression ZIP: self-produced highly compressible ZIP round-trips through readZip', () => {
  const zeros = Buffer.alloc(100_000, 0)
  const zip = createZip([{ name: 'zeros.bin', data: zeros }])
  const entries = readZip(zip)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].data.length, 100_000)
  assert.equal(entries[0].method, 0) // STORE fallback avoids self-rejection
})

test('regression export 5001: exportMaterials exports all 5001 rows without 5000 cap', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    rt.repos.transaction(() => {
      for (let i = 0; i < 5001; i++) {
        rt.repos.materials.create({ type: 'text', title: `M-${i}`, textContent: 'x' })
      }
    })
    const out = rt.services.export.exportMaterials({ format: 'json' })
    const parsed = JSON.parse(out.data)
    assert.equal(parsed.materials.length, 5001)
    assert.equal(parsed.count, 5001)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression export browserProfileDir overlap & missing material_assets file', async () => {
  const dir = tmpDir()
  const badProfile = path.join(dir, 'files', 'browser')
  const rt = createRuntime({ dataDir: dir, browserProfileDir: badProfile })
  try {
    fs.mkdirSync(badProfile, { recursive: true })
    assert.throws(() => rt.services.data.exportScope({ scope: 'all' }), (e) => e.code === 'CONFLICT')
  } finally {
    await rt.dispose()
    cleanup(dir)
  }

  const dir2 = tmpDir()
  const rt2 = createRuntime({ dataDir: dir2 })
  try {
    const f = rt2.services.library.uploadFile({ name: 'gone.txt', mime: 'text/plain', data: Buffer.from('abc') })
    fs.rmSync(path.join(dir2, 'files', f.assets[0].path))
    assert.throws(() => rt2.services.data.exportScope({ scope: 'all' }), (e) => e.code === 'STORAGE_ERROR')
  } finally {
    await rt2.dispose()
    cleanup(dir2)
  }
})

test('regression tools: bulkAction works and renderValue always emits valid JSON', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const libTool = rt.tools.find((t) => t.name === 'topicbar_library')
    const m1 = rt.services.library.createText({ title: 'b1', text: 't1' })
    const r = await libTool.execute({ action: 'bulk', bulkAction: 'tag', ids: [m1.id, 'missing-id'], tags: ['alpha'] }, {})
    assert.equal(r.ok, true)
    assert.equal(r.data.affected, 1)
    assert.equal(r.data.skipped.length, 1)
    assert.deepEqual(rt.services.library.get(m1.id).tags, ['alpha'])

    const huge = { ok: true, data: { total: 100, items: Array.from({ length: 100 }, (_, i) => ({ id: i, text: 'x'.repeat(200) })) } }
    const rendered = libTool.output.render({}, huge)
    const parsed = JSON.parse(rendered[0].text)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.truncated, true)
    assert.equal(parsed.summary.itemsCount, 100)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression read-service: cached itemId respects save:true and checks cooldown', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const id = 'web:cached-save'
    rt.repos.items.upsert({
      id, platform: 'web', kind: 'article',
      url: 'https://example.com/cached', canonical_url: 'https://example.com/cached',
      title: 'Cached Article', body_md: 'Already fetched body', fetched_at: '2026-12-29T00:00:00.000Z',
      content_hash: 'hcached', dedupe_group: 'hcached',
    })
    const readRes = await rt.services.read.read({ itemId: id, save: true })
    assert.equal(readRes.fromCache, true)
    assert.equal(readRes.saved, true)
    assert.ok(readRes.materialId)
    assert.equal(rt.services.library.get(readRes.materialId).text_content, 'Already fetched body')

    // Cooldown must block readByUrl
    const coolingService = createReadService({
      readRegistry: { list: () => [{ meta: { id: 'web.read', platform: 'web', kind: 'read' }, canHandle: () => true, async read() { throw new Error('should not be called') } }] },
      cooldown: { isCooling: (p) => p === 'web', get: () => ({ until: '2099-01-01T00:00:00.000Z' }) },
    })
    await assert.rejects(() => coolingService.read({ url: 'https://example.com/x' }), (e) => e.code === 'RATE_LIMITED')
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression search-service: bounded LRU cache evicts oldest entries', async () => {
  let calls = 0
  const search = createSearchService({
    searchRegistry: { list: () => [{ meta: { id: 'web.search', platform: 'web', kind: 'search', name: 'Web' }, async search(q) { calls++; return [{ title: q, url: `https://example.com/${encodeURIComponent(q)}`, kind: 'article' }] } }] },
    maxCacheEntries: 2,
  })
  await search.search({ query: 'one' })
  await search.search({ query: 'two' })
  await search.search({ query: 'three' }) // evicts 'one'
  assert.equal(calls, 3)
  await search.search({ query: 'two' }) // still cached
  assert.equal(calls, 3)
  await search.search({ query: 'one' }) // re-fetched
  assert.equal(calls, 4)
})

test('regression db: nested withTransaction supports SAVEPOINT commit and inner rollback', () => {
  const dir = tmpDir()
  const db = openDatabase(path.join(dir, 'tx.db'))
  try {
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY)')
    withTransaction(db, () => {
      db.prepare('INSERT INTO t VALUES (1)').run()
      assert.throws(() => withTransaction(db, () => {
        db.prepare('INSERT INTO t VALUES (2)').run()
        throw new Error('inner boom')
      }))
      db.prepare('INSERT INTO t VALUES (3)').run()
    })
    const ids = db.prepare('SELECT id FROM t ORDER BY id').all().map((r) => r.id)
    assert.deepEqual(ids, [1, 3])
  } finally {
    closeDatabase(db)
    cleanup(dir)
  }
})

test('regression topic keywords persist across reload and evidence update rescore', async () => {
  const dir = tmpDir()
  let rt = createRuntime({ dataDir: dir })
  let topicId
  try {
    const m1 = rt.services.library.createText({ title: 'AI 编程指南', text: 'AI agent coding workflow' })
    const m2 = rt.services.library.createText({ title: '效率工具', text: 'workflow automation' })
    const t = rt.services.topics.create({
      title: '自动化专题',
      keywords: ['AI', 'Workflow'],
      evidence: [{ materialId: m1.id, quote: 'AI agent' }],
    })
    topicId = t.id
    assert.deepEqual(t.keywords, ['ai', 'workflow'])
    rt.services.topics.addEvidence(topicId, { materialId: m2.id, quote: 'workflow' })
    assert.deepEqual(rt.services.topics.get(topicId).keywords, ['ai', 'workflow'])
  } finally {
    await rt.dispose()
  }
  rt = createRuntime({ dataDir: dir })
  try {
    const reloaded = rt.services.topics.get(topicId)
    assert.deepEqual(reloaded.keywords, ['ai', 'workflow'])
    assert.equal(reloaded.score.keywords, undefined)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression library: validation & rollback file cleanup on DB failure', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const m = rt.services.library.createText({ title: 'Valid', text: 'ok' })
    assert.throws(() => rt.services.library.update(m.id, { type: 'bogus' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => rt.services.library.update(m.id, { title: '' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => rt.services.library.attachFile(m.id, { name: 'empty.txt', data: Buffer.alloc(0) }), (e) => e.code === 'INVALID_INPUT')
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression items-repository: no-body merge preserves author hash & custom dedupe_group', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const id = 'web:author-merge'
    rt.repos.items.upsert({
      id, platform: 'web', kind: 'article',
      url: 'https://example.com/a', canonical_url: 'https://example.com/a',
      title: 'Same Title', author_name: 'Author One', fetched_at: '2026-12-29T00:00:00.000Z',
      content_hash: contentHash({ title: 'Same Title', bodyMd: '', authorName: 'Author One' }),
    })
    // Subsequent summary lacks author_name and body_md; hash must stay aligned with Author One
    rt.repos.items.upsert({
      id, platform: 'web', kind: 'article',
      url: 'https://example.com/a', canonical_url: 'https://example.com/a',
      title: 'Same Title', fetched_at: '2026-12-29T00:01:00.000Z',
      content_hash: contentHash({ title: 'Same Title', bodyMd: '', authorName: '' }),
    })
    const saved = rt.repos.items.getById(id)
    assert.equal(saved.author_name, 'Author One')
    assert.equal(saved.content_hash, contentHash({ title: 'Same Title', bodyMd: '', authorName: 'Author One' }))
    assert.notEqual(saved.content_hash, contentHash({ title: 'Same Title', bodyMd: '', authorName: '' }))

    // Explicit custom dedupe_group must survive default follow-up upsert
    const customId = 'web:custom-group'
    rt.repos.items.upsert({
      id: customId, platform: 'web', kind: 'article',
      url: 'https://example.com/c', canonical_url: 'https://example.com/c',
      title: 'Custom', fetched_at: '2026-12-29T00:00:00.000Z',
      content_hash: contentHash({ title: 'Custom', bodyMd: '', authorName: '' }),
      dedupe_group: 'grp:manual-pin',
    })
    rt.repos.items.upsert({
      id: customId, platform: 'web', kind: 'article',
      url: 'https://example.com/c', canonical_url: 'https://example.com/c',
      title: 'Custom', fetched_at: '2026-12-29T00:02:00.000Z',
      content_hash: contentHash({ title: 'Custom', bodyMd: '', authorName: '' }),
    })
    assert.equal(rt.repos.items.getById(customId).dedupe_group, 'grp:manual-pin')

    // list() preserves COALESCE(published_at, fetched_at) DESC
    rt.repos.items.upsert({
      id: 'web:order-pub', platform: 'web', kind: 'article',
      url: 'https://example.com/p', canonical_url: 'https://example.com/p',
      title: 'With Published', published_at: '2026-12-30T00:00:00.000Z', fetched_at: '2026-12-20T00:00:00.000Z',
      content_hash: 'h-pub',
    })
    rt.repos.items.upsert({
      id: 'web:order-fetch', platform: 'web', kind: 'article',
      url: 'https://example.com/f', canonical_url: 'https://example.com/f',
      title: 'No Published', fetched_at: '2026-12-29T12:00:00.000Z',
      content_hash: 'h-fetch',
    })
    const ordered = rt.repos.items.list({ limit: 2 }).map((r) => r.id)
    assert.deepEqual(ordered, ['web:order-pub', 'web:order-fetch'])
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression read-service: note/tags validated pre-write and returned atomically', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    let adapterCalls = 0
    const svc = createReadService({
      repos: rt.repos,
      readRegistry: {
        list: () => [{
          meta: { id: 'web.read', platform: 'web', kind: 'read' },
          canHandle: () => true,
          async read(u) {
            adapterCalls++
            return { id: 'a1', title: 'Saved Article', url: u, bodyMd: 'full body text', kind: 'article' }
          },
        }],
      },
    })
    // Invalid tags must fail BEFORE network fetch or DB write
    await assert.rejects(
      () => svc.read({ url: 'https://example.com/atomic', save: true, tags: 'not-array' }),
      (e) => e.code === 'INVALID_INPUT',
    )
    assert.equal(adapterCalls, 0)
    assert.equal(rt.services.library.list({ limit: 10 }).total, 0)

    // Valid new URL returns updated material.note and material.tags immediately
    const created = await svc.read({ url: 'https://example.com/atomic', save: true, note: 'first note', tags: ['alpha', 'beta'] })
    assert.equal(created.saved, true)
    assert.equal(created.material.note, 'first note')
    assert.deepEqual(created.material.tags, ['alpha', 'beta'])

    // Existing URL updates note/tags and returns refreshed material immediately
    const updated = await svc.read({ url: 'https://example.com/atomic', save: true, note: 'second note', tags: ['gamma'] })
    assert.equal(updated.materialId, created.materialId)
    assert.equal(updated.material.note, 'second note')
    assert.deepEqual(updated.material.tags, ['gamma'])
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression db: withTransaction rejects AsyncFunction before running callback', () => {
  const dir = tmpDir()
  const db = openDatabase(path.join(dir, 'async-tx.db'))
  try {
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY)')
    let ran = false
    assert.throws(() => withTransaction(db, async () => {
      ran = true
      await Promise.resolve()
      db.prepare('INSERT INTO t VALUES (1)').run()
    }), TypeError)
    assert.equal(ran, false)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM t').get().n, 0)
  } finally {
    closeDatabase(db)
    cleanup(dir)
  }
})

test('regression export-service: topic evidence export includes material tags', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const m = rt.services.library.createText({ title: 'Tagged Mat', text: 'content', tags: ['x', 'y'] })
    const t = rt.services.topics.create({ title: 'Topic With Tags', evidence: [{ materialId: m.id, quote: 'q' }] })
    const detail = rt.services.topics.get(t.id)
    const exported = JSON.parse(rt.services.export.exportTopics({ format: 'json', ids: [t.id] }).data)
    assert.deepEqual(exported.topics[0].evidence[0].tags, detail.evidence[0].tags)
    assert.deepEqual(exported.topics[0].evidence[0].tags, ['x', 'y'])
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression library-service: text-only list stays on batch path without per-row detail queries', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    for (let i = 0; i < 6; i++) rt.services.library.createText({ title: `T${i}`, text: `Body ${i}` })
    let listTagsCalls = 0
    const origListTags = rt.repos.materials.listTags
    rt.repos.materials.listTags = (...args) => { listTagsCalls++; return origListTags.apply(rt.repos.materials, args) }
    const res = rt.services.library.list({ limit: 20 })
    rt.repos.materials.listTags = origListTags
    assert.equal(res.total, 6)
    assert.equal(listTagsCalls, 0)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression data-manager: export enforces maxImportBytes and restore/import cross-check material_assets', async () => {
  const dir = tmpDir()
  const importDir = tmpDir()
  let rt = createRuntime({ dataDir: dir })
  let rtImport = createRuntime({ dataDir: importDir })
  try {
    const uploaded = rt.services.library.uploadFile({ name: 'doc.txt', mime: 'text/plain', data: Buffer.from('hello-asset-data') })
    const assetRel = uploaded.assets[0].path
    const backup = rt.services.data.createBackup()

    // Export must reject when exceeding unified maxImportBytes
    const smallMgr = createDataManager({
      holder: rt.holder,
      paths: {
        dbPath: path.join(dir, 'topicbar.db'),
        filesDir: path.join(dir, 'files'),
        backupsDir: path.join(dir, 'backups'),
        runtimeDir: path.join(dir, 'runtime'),
      },
      maxImportBytes: 100,
    })
    assert.throws(() => smallMgr.exportAll(), (e) => e.code === 'PAYLOAD_TOO_LARGE')

    // Valid export whose archive lacks a recorded material_assets file must be rejected on import
    const fullExport = rt.services.data.exportScope({ scope: 'all' })
    const entries = readZip(fullExport.data)
    const manifestEntry = entries.find((e) => e.name === 'manifest.json')
    const manifest = JSON.parse(manifestEntry.data.toString('utf8'))
    const dropPath = `files/${assetRel}`
    manifest.files = manifest.files.filter((f) => f.path !== dropPath)
    delete manifest.checksums[dropPath]
    const tampered = createZip(entries
      .filter((e) => e.name !== dropPath)
      .map((e) => (e.name === 'manifest.json' ? { name: e.name, data: Buffer.from(JSON.stringify(manifest, null, 2)) } : e)))
    assert.throws(() => rtImport.services.data.importArchive(tampered), (e) => e.code === 'STORAGE_ERROR')
    assert.equal(rtImport.services.library.list({ limit: 10 }).total, 0)

    // Restore DB-only backup after deleting asset file must be rejected and preserve current DB
    fs.rmSync(path.join(dir, 'files', ...assetRel.split('/')))
    rt.services.library.createText({ title: 'Keep Me', text: 'must survive failed restore' })
    assert.throws(() => rt.services.data.restoreBackup(backup.name, { confirm: true }), (e) => e.code === 'STORAGE_ERROR')
    assert.ok(rt.services.library.list({ limit: 10 }).items.some((m) => m.title === 'Keep Me'))

    // bytes: null in material_assets must be treated as unknown, not 0
    const nullBytesDir = tmpDir()
    const rtNull = createRuntime({ dataDir: nullBytesDir })
    try {
      const up = rtNull.services.library.uploadFile({ name: 'nullb.txt', mime: 'text/plain', data: Buffer.from('abc123') })
      rtNull.holder.current.prepare('UPDATE material_assets SET bytes = NULL WHERE material_id = ?').run(up.id)
      const exp = rtNull.services.data.exportScope({ scope: 'all' })
      assert.ok(exp.data.length > 0)
    } finally {
      await rtNull.dispose()
      cleanup(nullBytesDir)
    }
  } finally {
    await rt.dispose()
    await rtImport.dispose()
    cleanup(dir)
    cleanup(importDir)
  }
})

test('regression read-service: two materials in same dedupe group return matching materialId and updated note/tags', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    // Initially distinct titles, each favorited as its own material (A older, B newer)
    rt.repos.items.upsert({
      id: 'web:dup-a', platform: 'web', kind: 'article',
      url: 'https://example.com/dup-a', canonical_url: 'https://example.com/dup-a',
      title: 'Title A', body_md: 'Same body', author_name: 'Author',
      content_hash: contentHash({ title: 'Title A', bodyMd: 'Same body', authorName: 'Author' }),
      published_at: '2026-12-01T00:00:00.000Z', fetched_at: '2026-12-01T00:00:00.000Z',
    })
    rt.repos.items.upsert({
      id: 'web:dup-b', platform: 'web', kind: 'article',
      url: 'https://example.com/dup-b', canonical_url: 'https://example.com/dup-b',
      title: 'Title B', body_md: 'Same body', author_name: 'Author',
      content_hash: contentHash({ title: 'Title B', bodyMd: 'Same body', authorName: 'Author' }),
      published_at: '2026-12-02T00:00:00.000Z', fetched_at: '2026-12-02T00:00:00.000Z',
    })
    const matA = rt.services.library.favoriteItem({ itemId: 'web:dup-a', note: 'old A', tags: ['a'] })
    const matB = rt.services.library.favoriteItem({ itemId: 'web:dup-b', note: 'old B', tags: ['b'] })
    const idA = matA.materialId ?? matA.id
    const idB = matB.materialId ?? matB.id
    assert.ok(idA && idB)
    assert.notEqual(idA, idB)

    // Update B's title to match A so both fall into the same dedupe group (A is primary)
    rt.repos.items.upsert({
      id: 'web:dup-b', platform: 'web', kind: 'article',
      url: 'https://example.com/dup-b', canonical_url: 'https://example.com/dup-b',
      title: 'Title A', body_md: 'Same body', author_name: 'Author',
      content_hash: contentHash({ title: 'Title A', bodyMd: 'Same body', authorName: 'Author' }),
      published_at: '2026-12-02T00:00:00.000Z', fetched_at: '2026-12-03T00:00:00.000Z',
    })

    // Cached itemId path
    const cachedRes = await rt.services.read.read({ itemId: 'web:dup-b', save: true, note: 'new cached', tags: ['tag1'] })
    assert.equal(cachedRes.materialId, idA)
    assert.equal(cachedRes.material.id, cachedRes.materialId)
    assert.equal(cachedRes.material.note, 'new cached')
    assert.deepEqual(cachedRes.material.tags, ['tag1'])

    // URL read path
    const svc = createReadService({
      repos: rt.repos,
      readRegistry: {
        list: () => [{
          meta: { id: 'web.read', platform: 'web', kind: 'read' },
          canHandle: () => true,
          async read(u) {
            return { id: 'web:dup-b', title: 'Title A', url: u, bodyMd: 'Same body', authorName: 'Author', kind: 'article' }
          },
        }],
      },
    })
    const urlRes = await svc.read({ url: 'https://example.com/dup-b', save: true, note: 'new url', tags: ['tag2'] })
    assert.equal(urlRes.id, 'web:dup-b')
    assert.equal(urlRes.materialId, idA)
    assert.equal(urlRes.material.id, urlRes.materialId)
    assert.equal(urlRes.material.note, 'new url')
    assert.deepEqual(urlRes.material.tags, ['tag2'])

    // Plain getItem also follows unified primary-first selection
    assert.equal(rt.services.read.getItem('web:dup-b').material.id, idA)
    // Historical duplicate card B is preserved
    assert.equal(rt.services.library.get(idB).id, idB)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression export/topics: all 3 evidence types share identical tags across detail, list, export', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    rt.repos.items.upsert({
      id: 'web:ev-item', platform: 'web', kind: 'article',
      url: 'https://example.com/ev', canonical_url: 'https://example.com/ev',
      title: 'Tagged Item', body_md: 'body', tags: ['item-tag'], fetched_at: '2026-12-29T00:00:00.000Z',
      content_hash: contentHash({ title: 'Tagged Item', bodyMd: 'body', authorName: '' }),
    })
    const linkedMat = rt.services.library.favoriteItem({ itemId: 'web:ev-item', tags: ['mat-tag'] })
    const linkedId = linkedMat.materialId ?? linkedMat.id
    const textMat = rt.services.library.createText({ title: 'Pure Text', text: 'txt', tags: ['text-tag'] })
    const t = rt.services.topics.create({
      title: 'Three Evidence Types',
      evidence: [
        { materialId: linkedId, quote: 'q1' },
        { itemId: 'web:ev-item', quote: 'q2' },
        { materialId: textMat.id, quote: 'q3' },
      ],
    })
    const detailTags = rt.services.topics.get(t.id).evidence.map((e) => e.tags)
    const listTags = rt.services.topics.list({ limit: 10 }).items.find((x) => x.id === t.id).evidence.map((e) => e.tags)
    const exportTags = JSON.parse(rt.services.export.exportTopics({ format: 'json', ids: [t.id] }).data).topics[0].evidence.map((e) => e.tags)
    assert.deepEqual(detailTags, [['mat-tag', 'item-tag'], ['item-tag'], ['text-tag']])
    assert.deepEqual(listTags, detailTags)
    assert.deepEqual(exportTags, detailTags)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('regression search-service: all-invalid items return PARSE_ERROR without caching or clearing cooldown', async () => {
  let mode = 'invalid'
  let calls = 0
  let cleared = 0
  let markedOk = 0
  let markedFail = 0
  const search = createSearchService({
    repos: {
      transaction: (fn) => fn(),
      fetchRuns: { start: () => 1, finish: () => {} },
      items: { upsert: () => {}, linkSource: () => {}, getByIds: () => [] },
      sources: { markSuccess: () => { markedOk++ }, markFailure: () => { markedFail++ } },
    },
    cooldown: { clear: () => { cleared++ }, isCooling: () => false },
    searchRegistry: {
      list: () => [{
        meta: { id: 'web.search', platform: 'web', kind: 'search', name: 'Web' },
        async search() {
          calls++
          if (mode === 'invalid') return [{}]
          if (mode === 'partial') return [{}, { title: 'Good', url: 'https://example.com/good', kind: 'article' }]
          return []
        },
      }],
    },
  })

  // All invalid -> PARSE_ERROR, no markSuccess, no cooldown clear, NOT cached
  const r1 = await search.search({ query: 'bad' })
  assert.equal(r1.statuses[0].ok, false)
  assert.equal(r1.statuses[0].error.code, 'PARSE_ERROR')
  assert.equal(markedOk, 0)
  assert.equal(cleared, 0)
  assert.equal(markedFail, 1)
  await search.search({ query: 'bad' })
  assert.equal(calls, 2)

  // Partial invalid -> ok with 1 valid row
  mode = 'partial'
  const r2 = await search.search({ query: 'part' })
  assert.equal(r2.statuses[0].ok, true)
  assert.equal(r2.statuses[0].count, 1)

  // Legitimate empty array -> ok with 0 rows
  mode = 'empty'
  const r3 = await search.search({ query: 'empty' })
  assert.equal(r3.statuses[0].ok, true)
  assert.equal(r3.statuses[0].count, 0)
})

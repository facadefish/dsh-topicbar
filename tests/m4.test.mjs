import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { createRuntime } from '../lib/index.js'
import { createFileStore } from '../lib/infra/files/store.js'
import { createZip, readZip, assertZipLimits, ZIP_LIMITS } from '../lib/infra/files/zip.js'
import { extractText } from '../lib/infra/files/text-extract.js'

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m4-')) }
function resObj() { return { statusCode: 0, body: null, writeHead(s) { this.statusCode = s }, end(s) { this.body = JSON.parse(s) } } }
const OWNER = { principal: { kind: 'owner' } }

test('M4 文件库与 ZIP：内容寻址去重、文本提取、zip 读写与限额', async () => {
  const dir = tmpDir()
  const st = createFileStore({ root: dir })
  const a = st.put('same')
  const b = st.put('same')
  assert.equal(a.path, b.path); assert.equal(b.deduped, true); assert.equal(st.get(a.path).toString(), 'same')
  assert.equal(extractText('<html><script>x</script><p>Hello <b>world</b></p></html>', 'x.html').includes('Hello'), true)
  const z = createZip([{ name: 'a.txt', data: 'hello'.repeat(100) }, { name: '中文/二.txt', data: Buffer.from('OK') }])
  const entries = readZip(z)
  assert.equal(entries.length, 2); assert.equal(entries[0].name, 'a.txt'); assert.equal(entries[0].data.length, 500)
  assert.throws(() => assertZipLimits([{ name: '../evil', size: 1, compressedSize: 1 }]), /traversal/)
  assert.throws(() => assertZipLimits([{ name: 'a', size: 100000, compressedSize: 1 }]), /ratio|large/i)
  assert.equal(ZIP_LIMITS.maxFileSize > 0, true)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 LibraryService：纯文本素材、标签、备注、搜索与更新', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const m = rt.services.library.createText({ title: 'AI 选题素材一', text: '这是 AI 相关的纯文本素材关键词', tags: ['AI', '测试'], note: '备注一' })
  assert.ok(m.id); assert.equal(m.type, 'text'); assert.deepEqual(m.tags.sort(), ['AI', '测试'])
  assert.equal(rt.services.library.list({ q: '关键词' }).items.length, 1)
  const up = rt.services.library.update(m.id, { note: '改后备注', tags: ['更新'] })
  assert.equal(up.note, '改后备注'); assert.deepEqual(up.tags, ['更新'])
  assert.equal(rt.services.library.list({ tag: '更新' }).total, 1)
  assert.equal(rt.services.library.stats().total, 1)
  rt.services.library.remove(m.id)
  assert.equal(rt.services.library.list().total, 0)
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 LibraryService：文件上传提取文本入 FTS，共享 hash 文件删除保护', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const m = rt.services.library.uploadFile({ name: 'note.txt', mime: 'text/plain', data: Buffer.from('文件里的独特词 量子计算'), tags: ['文件'] })
  assert.equal(m.type, 'file'); assert.equal(m.text_content.includes('量子计算'), true)
  assert.equal(rt.services.library.list({ q: '量子计算' }).total, 1)
  const path = m.assets[0].path
  assert.equal(rt.repos.materials.countAssetRefs(path), 1)
  const other = rt.services.library.createText({ title: '另一个', text: '普通' })
  rt.repos.materials.addAsset(other.id, { path, sha256: m.assets[0].sha256, bytes: m.assets[0].bytes, mime: 'text/plain', kind: 'attachment' })
  const del = rt.services.library.remove(m.id)
  assert.equal(del.protectedFiles.includes(path), true)
  assert.equal(rt.services.library.get(other.id).assets.length, 1)
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 ExportService：md/json/zip 导出完整且 zip 可解', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const m1 = rt.services.library.createText({ title: '导出素材甲', text: '正文甲', tags: ['A'] })
  const outJson = rt.services.export.exportMaterials({ format: 'json' })
  assert.equal(outJson.format, 'json'); assert.ok(JSON.parse(outJson.data).materials.length >= 1)
  const outMd = rt.services.export.exportMaterials({ format: 'md' })
  assert.ok(outMd.data.includes('导出素材甲'))
  const outZip = rt.services.export.exportMaterials({ format: 'zip', ids: [m1.id] })
  assert.ok(Buffer.isBuffer(outZip.data)); const names = readZip(outZip.data).map((e) => e.name)
  assert.ok(names.includes('manifest.json')); assert.ok(names.includes('materials.json')); assert.ok(names.some((n) => n.startsWith('materials/')))
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 TopicService：素材生成 ≥3 卡、每卡 ≥1 证据、评分与状态', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const ids = ['选题甲', '选题乙', '选题丙'].map((t) => rt.services.library.createText({ title: t, text: `${t} 的正文 AI 选题` }).id)
  const g = rt.services.topics.generate({ materialIds: ids, count: 3, keywords: ['AI'] })
  assert.equal(g.generated, 3); assert.equal(g.topics.length, 3)
  for (const t of g.topics) {
    assert.ok(t.evidence.length >= 1); assert.equal(t.evidence[0].material_id.length > 0, true); assert.equal(t.evidence[0].item_id, null)
    assert.equal(typeof t.score.total, 'number'); assert.equal(t.score.relevance >= 0, true)
  }
  const id = g.topics[0].id
  assert.equal(rt.services.topics.setStatus(id, 'ready').status, 'ready')
  assert.throws(() => rt.services.topics.setStatus(id, 'bogus'), /invalid topic status/)
  assert.equal(rt.services.topics.stats().total, 3)
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 API 与工具：library/topics 路由、owner 校验和 7 个工具', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  assert.deepEqual(rt.tools.map((t) => t.name).slice(-3, -1), ['topicbar_library', 'topicbar_topics'])
  let res = resObj()
  await rt.handle({ method: 'POST', url: '/topicbar/api/library', body: { type: 'text', title: '路由素材', text: '路由正文' } }, res, OWNER)
  assert.equal(res.statusCode, 200); assert.ok(res.body.data.id)
  res = resObj(); await rt.handle({ method: 'GET', url: '/topicbar/api/library?q=路由' }, res, OWNER); assert.equal(res.body.data.items.length, 1)
  res = resObj(); await rt.handle({ method: 'GET', url: '/topicbar/api/library' }, res, { principal: { kind: 'guest' } }); assert.equal(res.statusCode, 403)
  res = resObj(); await rt.handle({ method: 'GET', url: '/topicbar/api/topics/stats' }, res, OWNER); assert.equal(res.statusCode, 200)
  const lib = rt.tools.find((t) => t.name === 'topicbar_library'); const o = await lib.execute({ action: 'list' }, {}); assert.equal(o.ok, true)
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 复核：选题创建必须带证据、四维评分、标签筛选与素材覆盖率', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const a = rt.services.library.createText({ title: 'AI 选题素材甲', text: 'AI 人工智能 大模型 选题正文', tags: ['AI'] })
  const b = rt.services.library.createText({ title: '消费选题素材乙', text: '消费 品牌 营销 选题正文', tags: ['消费'] })
  assert.throws(() => rt.services.topics.create({ title: '没有证据的选题' }), /at least one evidence/)
  const topic = rt.services.topics.create({
    title: 'AI 产品观察', keywords: ['AI'], angle: '从产品视角', audience: '产品经理', rationale: '素材充分',
    evidence: [{ materialId: a.id, quote: 'AI 人工智能 大模型' }],
  })
  assert.equal(topic.evidence.length, 1)
  assert.equal(typeof topic.score.total, 'number')
  for (const k of ['relevance', 'freshness', 'heat', 'competition']) assert.equal(typeof topic.score[k], 'number', k)
  assert.equal(rt.services.topics.list({ tag: 'AI' }).total, 1)
  assert.equal(rt.services.topics.list({ tag: '消费' }).total, 0)
  const stats = rt.services.topics.stats({ tag: 'AI' })
  assert.equal(stats.materialsTotal, 1)
  assert.equal(stats.materialsReferenced, 1)
  assert.equal(stats.coverage, 100)
  const updated = rt.services.topics.update(topic.id, { title: 'AI 产品观察（修订）', audience: '投资经理' })
  assert.equal(updated.title, 'AI 产品观察（修订）')
  assert.equal(updated.audience, '投资经理')
  assert.ok(updated.score.total >= 0)
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 复核：批量改类型、默认保留文件、显式级联删除与 ZIP 解压前限额', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const m = rt.services.library.createText({ title: '批量类型素材', text: '类型测试' })
  const bulk = rt.services.library.bulk({ action: 'setType', ids: [m.id], type: 'link' })
  assert.equal(bulk.affected, 1)
  assert.equal(rt.services.library.get(m.id).type, 'link')
  const f = rt.services.library.uploadFile({ name: 'delete-me.txt', mime: 'text/plain', data: Buffer.from('文件删除测试') })
  const p = f.assets[0].path
  const f2 = rt.services.library.uploadFile({ name: 'delete-me-2.txt', mime: 'text/plain', data: Buffer.from('文件删除测试') })
  assert.equal(f2.assets[0].path, p)
  const sharedDelete = rt.services.library.remove(f.id, { cascade: true })
  assert.equal(sharedDelete.removedFiles.includes(p), false)
  assert.equal(sharedDelete.protectedFiles.includes(p), true)
  const finalDelete = rt.services.library.remove(f2.id, { cascade: true })
  assert.equal(finalDelete.removedFiles.includes(p), true)
  const bomb = createZip([{ name: 'bomb.txt', data: Buffer.alloc(200000, 0) }])
  // 自产 ZIP 对高压缩比已改用 STORE 避免自拒；此处用严格压缩比上限验证 readZip 仍会拒收超限包。
  assert.throws(() => readZip(bomb, { limits: { maxFiles: 20000, maxFileSize: 100000, maxTotalSize: 100000, maxCompressionRatio: 100 } }), /ratio|large/i)
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 复核：topics 导出 markdown 与截图前提 API', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const m = rt.services.library.createText({ title: '导出选题素材', text: '导出正文' })
  rt.services.topics.create({ title: '导出选题', evidence: [{ materialId: m.id, quote: '导出正文' }] })
  const raw = { statusCode: 0, headers: null, raw: null, writeHead(s, h) { this.statusCode = s; this.headers = h }, end(s) { this.raw = s } }
  await rt.handle({ method: 'GET', url: '/topicbar/api/topics/export?format=md' }, raw, OWNER)
  assert.equal(raw.statusCode, 200)
  assert.match(raw.headers['content-type'], /text\/markdown/)
  assert.match(String(raw.raw), /导出选题/)
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 复核二：素材搜索覆盖内容原文，证据引用阻止删除且可更新/删除', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  rt.repos.items.upsert({
    id: 'review:1', platform: 'bilibili', kind: 'video', url: 'https://example.com/review-1',
    title: '外部内容标题', summary: '摘要', body_md: '外部正文里的独特检索词', fetched_at: '2026-01-01T00:00:00.000Z',
    content_hash: 'review-hash',
  })
  const material = rt.services.library.favoriteItem({ itemId: 'review:1' })
  assert.equal(rt.services.library.list({ q: '独特检索词' }).total, 1)
  const topic = rt.services.topics.create({
    title: '引用素材的选题',
    evidence: [{ materialId: material.materialId, quote: '原始引用' }],
  })
  const secondMaterial = rt.services.library.createText({ title: '第二证据素材', text: '第二段证据正文' })
  rt.services.topics.addEvidence(topic.id, { materialId: secondMaterial.id, quote: '第二证据' })
  assert.throws(() => rt.repos.materials.remove(material.materialId), /FOREIGN KEY/i)
  assert.throws(() => rt.services.library.remove(material.materialId), /referenced|topic evidence/i)
  const skipped = rt.services.library.bulk({ action: 'delete', ids: [material.materialId] })
  assert.equal(skipped.affected, 0)
  assert.equal(skipped.skipped[0].code, 'CONFLICT')
  const evidenceId = rt.services.topics.get(topic.id).evidence.find((e) => e.material_id === material.materialId).id
  const updated = rt.services.topics.updateEvidence(topic.id, evidenceId, { quote: '更新后的引用' })
  assert.equal(updated.evidence.find((e) => e.id === evidenceId).quote, '更新后的引用')
  const removed = rt.services.topics.removeEvidence(topic.id, evidenceId)
  assert.equal(removed.deleted, true)
  assert.equal(rt.services.topics.get(topic.id).evidence.length, 1)
  assert.throws(() => rt.services.topics.removeEvidence(topic.id, rt.services.topics.get(topic.id).evidence[0].id), /at least one/i)
  assert.equal(rt.services.library.remove(material.materialId).deleted, true)
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 复核二：对象 body 也受 1MB 限制，证据移除工具动作存在', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const res = resObj()
  await rt.handle({
    method: 'POST', url: '/topicbar/api/library',
    body: { type: 'text', title: 'oversize', text: 'x'.repeat(1024 * 1024 + 8) },
  }, res, OWNER)
  assert.equal(res.statusCode, 413)
  const topics = rt.tools.find((t) => t.name === 'topicbar_topics')
  assert.ok(topics.parameters.properties.action.enum.includes('evidence-delete'))
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

test('M4 复核三：最后一条证据在服务、HTTP、工具三层都拒绝删除（CONFLICT）', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const m = rt.services.library.createText({ title: '唯一证据素材', text: '唯一证据正文' })
  const topic = rt.services.topics.create({ title: '唯一证据选题', evidence: [{ materialId: m.id, quote: '唯一证据' }] })
  const evidenceId = topic.evidence[0].id
  assert.throws(() => rt.services.topics.removeEvidence(topic.id, evidenceId), (e) => e.code === 'CONFLICT')
  const res = resObj()
  await rt.handle({ method: 'DELETE', url: `/topicbar/api/topics/${topic.id}/evidence/${evidenceId}` }, res, OWNER)
  assert.equal(res.statusCode, 409)
  assert.equal(res.body.error.code, 'CONFLICT')
  const tool = rt.tools.find((t) => t.name === 'topicbar_topics')
  const out = await tool.execute({ action: 'evidence-delete', id: topic.id, evidenceId }, {})
  assert.equal(out.ok, false)
  assert.equal(out.error.code, 'CONFLICT')
  const m2 = rt.services.library.createText({ title: '第二证据素材', text: '第二证据正文' })
  rt.services.topics.addEvidence(topic.id, { materialId: m2.id, quote: '第二证据' })
  assert.equal(rt.services.topics.removeEvidence(topic.id, evidenceId).deleted, true)
  await rt.dispose(); fs.rmSync(dir, { recursive: true, force: true })
})

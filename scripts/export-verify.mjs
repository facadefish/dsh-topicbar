#!/usr/bin/env node
// M6.2 CLI：备份/恢复/全量导出/导入，以及无网络的默认回环自检。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import assert from 'node:assert/strict'
import { createRuntime } from '../lib/index.js'
import { readZip, createZip, crc32 } from '../lib/infra/files/zip.js'

function buildDeflatedBombZip(name, raw) {
  const nameBuf = Buffer.from(name, 'utf8')
  const crc = crc32(raw)
  const payload = zlib.deflateRawSync(raw, { level: 9 })
  const lh = Buffer.alloc(30)
  lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6)
  lh.writeUInt16LE(8, 8)
  lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(payload.length, 18); lh.writeUInt32LE(raw.length, 22)
  lh.writeUInt16LE(nameBuf.length, 26)
  const ch = Buffer.alloc(46)
  ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8)
  ch.writeUInt16LE(8, 10)
  ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(payload.length, 20); ch.writeUInt32LE(raw.length, 24)
  ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(0, 42)
  const cd = Buffer.concat([ch, nameBuf])
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10)
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(lh.length + nameBuf.length + payload.length, 16)
  return Buffer.concat([lh, nameBuf, payload, cd, eocd])
}

function argValue(argv, name) {
  const i = argv.indexOf(name)
  if (i < 0) return undefined
  return argv[i + 1]
}

function hasFlag(argv, name) {
  return argv.includes(name)
}

function printJson(value) {
  console.log(JSON.stringify(value, null, 2))
}

async function withRuntime(dataDir, fn) {
  const rt = createRuntime({ dataDir })
  try { return await fn(rt) } finally { await rt.dispose() }
}

function requireArg(value, label) {
  if (!value) throw new Error(`missing required option: ${label}`)
  return value
}

async function selfTest() {
  const a = fs.mkdtempSync(path.join(os.tmpdir(), 'topicbar-verify-a-'))
  const b = fs.mkdtempSync(path.join(os.tmpdir(), 'topicbar-verify-b-'))
  try {
    const ra = createRuntime({ dataDir: a })
    const material = ra.services.library.createText({ title: '导出验证素材', text: '可回环的正文' })
    const fileMat = ra.services.library.uploadFile({ name: 'verify.txt', mime: 'text/plain', data: Buffer.from('verify-file') })
    const topic = ra.services.topics.create({ title: '导出验证选题', evidence: [{ materialId: material.id, quote: '可回环的正文' }] })
    ra.services.settings.set({ uiPrefs: { theme: 'dark' } })
    const exported = ra.services.data.exportScope({ scope: 'all' })
    const entries = readZip(exported.data).map((e) => e.name)
    assert.ok(entries.includes('manifest.json'))
    assert.ok(entries.includes('db/topicbar.db'))
    assert.ok(entries.some((n) => n.startsWith('data/') && n.endsWith('.jsonl')))
    assert.ok(entries.some((n) => n.startsWith('files/')))
    await ra.dispose()

    const rb = createRuntime({ dataDir: b })
    const imported = rb.services.data.importArchive(exported.data)
    assert.equal(imported.ok, true)
    assert.equal(rb.services.library.get(material.id).title, '导出验证素材')
    assert.equal(rb.services.topics.get(topic.id).title, '导出验证选题')
    assert.equal(rb.services.settings.get().uiPrefs.theme, 'dark')
    const assets = rb.services.library.get(fileMat.id).assets
    assert.ok(assets.length >= 1)
    await rb.dispose()

    // 原子替换失败回滚：让重命名新库失败，校验备份恢复后旧库数据仍在。
    const c = fs.mkdtempSync(path.join(os.tmpdir(), 'topicbar-verify-c-'))
    try {
      const rc = createRuntime({ dataDir: c })
      const keep = rc.services.library.createText({ title: '原数据', text: 'must-survive' })
      const backup = rc.services.data.createBackup()
      const keep2 = rc.services.library.createText({ title: '备份后数据', text: 'after-backup' })
      await rc.dispose()
      let renameCalls = 0
      const failingRename = (from, to) => {
        renameCalls++
        // restore 时第 2 次 rename 是 staging 库 → 运行库。
        if (renameCalls === 2) throw new Error('injected rename failure')
        return fs.renameSync(from, to)
      }
      const rc2 = createRuntime({ dataDir: c }, { dataManagerOptions: { rename: failingRename } })
      assert.throws(() => rc2.services.data.restoreBackup(backup.name, { confirm: true }), (e) => e.code === 'STORAGE_ERROR')
      assert.equal(rc2.services.library.get(keep.id).title, '原数据')
      assert.equal(rc2.services.library.get(keep2.id).title, '备份后数据')
      await rc2.dispose()
      const rc3 = createRuntime({ dataDir: c })
      assert.equal(rc3.services.library.get(keep.id).title, '原数据')
      assert.equal(rc3.services.library.get(keep2.id).title, '备份后数据')
      assert.equal(rc3.services.data.listBackups().total >= 1, true)
      await rc3.dispose()
      // restore 回滚场景由 m6-2 单测覆盖；此处验证备份可用。
      assert.ok(backup.name)
    } finally {
      fs.rmSync(c, { recursive: true, force: true })
    }

    // 自产高压缩比内容应自动回退 STORE 并可回读；外部 deflated ZIP 炸弹必须被拒绝。
    const zeros = Buffer.alloc(200000, 0)
    const selfZip = createZip([{ name: 'zeros.bin', data: zeros }])
    assert.deepEqual(readZip(selfZip)[0].data, zeros)
    assert.throws(() => readZip(buildDeflatedBombZip('bomb.txt', zeros)), /ratio|large/i)
    console.log('export-verify self-test OK')
    console.log(`  export entries: ${entries.length}, size: ${exported.data.length} bytes`)
    console.log(`  import: tables=${Object.keys(imported.tables).length}, files=${imported.files}`)
  } finally {
    for (const d of [a, b]) { try { fs.rmSync(d, { recursive: true, force: true }) } catch { /* ignore */ } }
  }
}

async function main() {
  const argv = process.argv.slice(2)
  const command = argv[0] ?? 'self-test'
  if (command === 'self-test' || command === '--self-test') { await selfTest(); return }
  const dataDir = requireArg(argValue(argv, '--data-dir'), '--data-dir')
  if (command === 'backups') {
    await withRuntime(dataDir, (rt) => printJson(rt.services.data.listBackups()))
    return
  }
  if (command === 'backup') {
    await withRuntime(dataDir, (rt) => printJson(rt.services.data.createBackup()))
    return
  }
  if (command === 'restore') {
    const name = requireArg(argValue(argv, '--name'), '--name')
    if (!hasFlag(argv, '--confirm')) throw new Error('restore requires --confirm')
    await withRuntime(dataDir, (rt) => printJson(rt.services.data.restoreBackup(name, { confirm: true })))
    return
  }
  if (command === 'export') {
    const output = requireArg(argValue(argv, '--output'), '--output')
    await withRuntime(dataDir, (rt) => {
      const out = rt.services.data.exportScope({ scope: 'all', format: 'zip' })
      fs.mkdirSync(path.dirname(output), { recursive: true })
      fs.writeFileSync(output, out.data)
      printJson({ output, bytes: out.data.length, schemaVersion: out.manifest.schemaVersion, tables: out.manifest.tables, files: out.manifest.files.length })
    })
    return
  }
  if (command === 'import') {
    const input = requireArg(argValue(argv, '--input'), '--input')
    const buf = fs.readFileSync(input)
    await withRuntime(dataDir, (rt) => printJson(rt.services.data.importArchive(buf)))
    return
  }
  throw new Error(`unknown command: ${command} (self-test|backups|backup|restore|export|import)`)
}

main().catch((e) => { console.error(e?.message ?? e); process.exitCode = 1 })

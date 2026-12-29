#!/usr/bin/env node
// 生成固定分布的 10 万内容 + 1 万素材基准库，并测量冷启动、热榜首屏、FTS P95、
// 单条详情与（--live）57 路热榜全量刷新。默认基准机：Windows 11 / 16GB RAM / NVMe SSD / Node 24。
// 用法：node scripts/seed-perf.mjs [--content 100000] [--materials 10000]
//        [--out .tmp/m6-4-perf.json] [--keep] [--live] [--detail-url URL]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { searchContent, searchMaterials, probeFts } from '../lib/infra/sqlite/fts.js'
import { hotAdapters } from '../lib/adapters/sources/index.js'
import { createRuntime } from '../lib/index.js'
import { evaluateLiveRefresh, LIVE_MIN_OK, PERF_NETWORK_OPTIONS } from './perf-criteria.mjs'

const args = process.argv.slice(2)
function arg(name, fallback) { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1] : fallback }
const CONTENT = Number(arg('content', 100000))
const MATERIALS = Number(arg('materials', 10000))
const OUT = arg('out', '.tmp/m6-4-perf.json')
const KEEP = args.includes('--keep')
const LIVE = args.includes('--live')
const DETAIL_URL = arg('detail-url', 'https://github.com/facebook/react')
const LIMITS = { coldStartMs: 1500, hotFirstScreenMs: 3000, ftsP95Ms: 200, detailMs: 20000, liveRefreshMs: 90000, dbBytes: 2 * 1024 ** 3 }
const TOPICS = ['人工智能', '大模型', '新能源汽车', '短视频', '机器人', '半导体', '跨境电商', '消费趋势']
const CONTENT_QUERIES = TOPICS.flatMap((topic) => [`${topic} 观察`, `${topic} 的摘要`, `${topic} 深度`])
const MATERIAL_QUERIES = TOPICS.flatMap((topic) => [`${topic} 素材`, `${topic} 素材正文`])
const HOT_ITEMS_PER_SOURCE = 20

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topicbar-perf-'))
const dbPath = path.join(dir, 'topicbar.db')
const db = openDatabase(dbPath)
migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })

function seedContent() {
  const stmt = db.prepare(`INSERT INTO content_items
    (id, platform, native_id, kind, url, canonical_url, title, summary, body_md, author_name, published_at, fetched_at, content_hash)
    VALUES (?, 'bilibili', ?, 'video', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  db.exec('BEGIN')
  try {
    for (let i = 0; i < CONTENT; i++) {
      const topic = TOPICS[i % TOPICS.length]
      const id = `perf:item:${i}`
      const title = `${topic} 观察第 ${i} 期`
      const summary = `${topic} 的摘要 ${i}`
      const body = `${topic} 深度内容 ${i}；这是一个固定基准语料，用于测量 FTS5 trigram 的检索延迟。`
      const now = new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString()
      stmt.run(id, String(i), `https://example.com/perf/${i}`, `https://example.com/perf/${i}`, title, summary, body, 'perf', now, now, `perf-hash-${i}`)
    }
    db.exec('COMMIT')
  } catch (error) { db.exec('ROLLBACK'); throw error }
}

function seedMaterials() {
  const stmt = db.prepare(`INSERT INTO materials (id, type, title, text_content, note, source_url, created_at, updated_at)
    VALUES (?, 'text', ?, ?, ?, ?, ?, ?)`)
  db.exec('BEGIN')
  try {
    for (let i = 0; i < MATERIALS; i++) {
      const topic = TOPICS[i % TOPICS.length]
      const now = new Date(Date.UTC(2026, 1, 1) + i * 1000).toISOString()
      stmt.run(`perf:material:${i}`, `${topic} 素材 ${i}`, `${topic} 素材正文 ${i}，用于素材库 FTS 基准测试。`, `备注 ${i}`, `https://example.com/material/${i}`, now, now)
    }
    db.exec('COMMIT')
  } catch (error) { db.exec('ROLLBACK'); throw error }
}

function seedHotCatalog() {
  // 来源元数据与运行时注册一致；每个热榜源固定挂 20 条缓存条目，模拟真实热榜首屏数据。
  const insertSource = db.prepare(`INSERT INTO sources (id, platform, kind, category, name, auth, rate_profile, enabled)
    VALUES (?, ?, 'hot', ?, ?, ?, ?, 1) ON CONFLICT(id) DO NOTHING`)
  const link = db.prepare(`INSERT OR IGNORE INTO content_item_sources (item_id, source_id, first_seen_at, last_seen_at, rank)
    VALUES (?, ?, ?, ?, ?)`)
  const seenAt = '2026-02-01T00:00:00.000Z'
  db.exec('BEGIN')
  try {
    for (const adapter of hotAdapters) {
      const meta = adapter.meta
      insertSource.run(meta.id, meta.platform, meta.category ?? null, meta.name ?? meta.id, meta.auth ?? 'none', meta.rateProfile ?? meta.id)
      for (let rank = 1; rank <= HOT_ITEMS_PER_SOURCE; rank++) {
        const index = (hotAdapters.indexOf(adapter) * HOT_ITEMS_PER_SOURCE + rank - 1) % CONTENT
        link.run(`perf:item:${index}`, meta.id, seenAt, seenAt, rank)
      }
    }
    db.exec('COMMIT')
  } catch (error) { db.exec('ROLLBACK'); throw error }
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)]
}

function measureFts() {
  const buildStart = performance.now()
  db.exec("INSERT INTO content_fts(content_fts) VALUES('rebuild')")
  db.exec("INSERT INTO material_fts(material_fts) VALUES('rebuild')")
  const ftsIndexBuildMs = performance.now() - buildStart
  const probeStart = performance.now()
  const fts = probeFts(db)
  const ftsProbeMs = performance.now() - probeStart

  let t = performance.now()
  const firstContentHits = searchContent(db, CONTENT_QUERIES[0], 20).length
  const firstContentMs = performance.now() - t
  t = performance.now()
  const firstMaterialHits = searchMaterials(db, MATERIAL_QUERIES[0], 20).length
  const firstMaterialMs = performance.now() - t

  const contentMs = []
  const materialMs = []
  let contentMinHits = Infinity
  let materialMinHits = Infinity
  for (const q of CONTENT_QUERIES) {
    t = performance.now()
    contentMinHits = Math.min(contentMinHits, searchContent(db, q, 20).length)
    contentMs.push(performance.now() - t)
  }
  for (const q of MATERIAL_QUERIES) {
    t = performance.now()
    materialMinHits = Math.min(materialMinHits, searchMaterials(db, q, 20).length)
    materialMs.push(performance.now() - t)
  }
  return {
    fts,
    ftsIndexBuildMs,
    ftsProbeMs,
    firstContent: { query: CONTENT_QUERIES[0], hits: firstContentHits, ms: firstContentMs },
    firstMaterial: { query: MATERIAL_QUERIES[0], hits: firstMaterialHits, ms: firstMaterialMs },
    content: { count: contentMs.length, minHits: contentMinHits, p50Ms: percentile(contentMs, 0.5), p95Ms: percentile(contentMs, 0.95) },
    materials: { count: materialMs.length, minHits: materialMinHits, p50Ms: percentile(materialMs, 0.5), p95Ms: percentile(materialMs, 0.95) },
  }
}

function dbSize() {
  const sizes = {}
  for (const [key, file] of [['db', dbPath], ['wal', `${dbPath}-wal`], ['shm', `${dbPath}-shm`]]) {
    try { sizes[key] = fs.statSync(file).size } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      sizes[key] = 0
    }
  }
  sizes.totalBytes = sizes.db + sizes.wal + sizes.shm
  return sizes
}

function errorInfo(error) {
  return { code: error?.code ?? 'ERROR', message: String(error?.message ?? error).slice(0, 300) }
}

async function main() {
  const started = Date.now()
  seedContent()
  seedMaterials()
  seedHotCatalog()
  const seedMs = Date.now() - started
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  const latency = measureFts()
  const fts = latency.fts
  const seededDb = dbSize()
  closeDatabase(db)

  const runtimeStart = performance.now()
  let runtime = null
  let startupError = null
  try {
    runtime = createRuntime({ dataDir: dir, refreshIntervalMin: 0, maxConcurrency: 4, retentionDays: 0 }, {
      ...PERF_NETWORK_OPTIONS,
      schedulerInitialDelayMs: 60 * 60 * 1000,
      backupInitialDelayMs: 60 * 60 * 1000,
      retentionInitialDelayMs: 60 * 60 * 1000,
      autoSyncInitialDelayMs: 60 * 60 * 1000,
    })
  } catch (error) {
    startupError = errorInfo(error)
  }
  const startupMs = performance.now() - runtimeStart

  let firstScreenMs = null
  let hotFirst = { items: 0, sources: 0, total: 0 }
  let hotP95Ms = null
  let coldStartMs = null
  let detail = { url: DETAIL_URL, ok: false, ms: null, error: null, title: null, contentLength: 0 }
  let live = { enabled: LIVE, results: 0, ok: 0, failed: [], ms: null, error: null }
  let finalDb = seededDb
  const runtimeErrors = []
  if (runtime) {
    try {
      const first0 = performance.now()
      const screen = runtime.services.hot.list({ pageSize: 20, sort: 'rank' })
      firstScreenMs = performance.now() - first0
      coldStartMs = startupMs + firstScreenMs
      hotFirst = { items: screen.items.length, sources: screen.sources.length, total: screen.total }
      const samples = []
      for (let i = 0; i < 20; i++) {
        const t = performance.now()
        runtime.services.hot.list({ pageSize: 20, sort: i % 3 === 0 ? 'rank' : (i % 3 === 1 ? 'latest' : 'heat') })
        samples.push(performance.now() - t)
      }
      hotP95Ms = percentile(samples, 0.95)
    } catch (error) { runtimeErrors.push({ stage: 'hot', ...errorInfo(error) }) }

    try {
      const t = performance.now()
      const item = await runtime.services.read.read({ url: DETAIL_URL, save: false })
      detail.ms = performance.now() - t
      detail.ok = true
      detail.title = item.title ?? null
      detail.contentLength = typeof item.content === 'string' ? item.content.length : 0
    } catch (error) {
      detail.ms = detail.ms ?? null
      detail.error = errorInfo(error)
    }

    if (LIVE) {
      try {
        const t = performance.now()
        const result = await runtime.services.hot.refresh({ force: true })
        live.ms = performance.now() - t
        live.results = result.results.length
        live.ok = result.results.filter((r) => r.ok && !r.skipped).length
        live.failed = result.results.filter((r) => !r.ok || r.skipped).map((r) => ({
          sourceId: r.sourceId, skipped: Boolean(r.skipped), code: r.error?.code ?? null, message: r.error?.message?.slice(0, 120) ?? null,
        }))
      } catch (error) { live.error = errorInfo(error) }
    }

    try { await runtime.dispose() } catch (error) { runtimeErrors.push({ stage: 'dispose', ...errorInfo(error) }) }
    finalDb = dbSize()
  }

  const thresholds = LIMITS
  const liveCheck = LIVE ? evaluateLiveRefresh({
    live, expectedResults: hotAdapters.length, maxMs: LIMITS.liveRefreshMs, minOk: LIVE_MIN_OK,
  }) : null
  const checks = {
    fts: fts.available && latency.content.minHits > 0 && latency.materials.minHits > 0
      && latency.content.p95Ms <= LIMITS.ftsP95Ms && latency.materials.p95Ms <= LIMITS.ftsP95Ms,
    dbSize: seededDb.totalBytes <= LIMITS.dbBytes && finalDb.totalBytes <= LIMITS.dbBytes,
    coldStart: startupError === null && coldStartMs !== null && coldStartMs <= LIMITS.coldStartMs,
    hotFirstScreen: hotFirst.items === 20 && hotP95Ms !== null && hotP95Ms <= LIMITS.hotFirstScreenMs,
    detail: detail.ok && detail.ms !== null && detail.ms <= LIMITS.detailMs,
    cleanup: runtimeErrors.length === 0,
    // live 必须尝试全部源且成功 ≥40（PRD）；失败源原因仍完整记录。
    liveRefresh: LIVE ? liveCheck.passed : null,
  }
  const pass = checks.fts && checks.dbSize && checks.coldStart && checks.hotFirstScreen && checks.detail
    && checks.cleanup && (checks.liveRefresh !== false)
  const result = {
    generatedAt: new Date().toISOString(),
    environment: {
      platform: process.platform, release: os.release(), arch: process.arch, cpu: os.cpus()[0]?.model ?? null,
      cpuCount: os.cpus().length, totalMemBytes: os.totalmem(), node: process.version,
    },
    dbPath,
    contentItems: CONTENT,
    materials: MATERIALS,
    hotLinks: hotAdapters.length * HOT_ITEMS_PER_SOURCE,
    seedMs,
    fts,
    latency,
    seededDb,
    finalDb,
    startupMs,
    firstScreenMs,
    coldStartMs,
    hotFirst,
    hotP95Ms,
    detail,
    live,
    runtimeErrors,
    policy: { ...PERF_NETWORK_OPTIONS, liveMinOk: LIVE_MIN_OK },
    liveCheck,
    checks,
    thresholds,
    pass,
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result, null, 2))
  if (!KEEP) fs.rmSync(dir, { recursive: true, force: true })
  process.exit(pass ? 0 : 1)
}

main().catch((error) => {
  try { closeDatabase(db) } catch { /* ignore */ }
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
  console.error(error)
  process.exit(1)
})

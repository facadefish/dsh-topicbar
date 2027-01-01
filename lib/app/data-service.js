// 数据备份/导出/导入的应用服务（M6.2）：只做输入校验、scope 路由与事件记录，
// 真正的文件/数据库操作在 infra/backup/data-manager.js。
import { assertInput } from '../domain/errors.js'

function isConfirmed(input, name) {
  const c = input?.confirm
  return c === true || c === 1 || c === 'true' || c === name
}

export function createDataService({ transfer, repos, exportService, retention = 7, logger = null, retentionDays = 0, now = () => new Date(), onDataChanged = null } = {}) {
  assertInput(transfer && typeof transfer.importArchive === 'function', 'transfer is required')
  assertInput(repos?.events, 'repos.events is required')
  const notifyChanged = () => { try { onDataChanged?.() } catch { /* ignore cache clear failure */ } }

  function listBackups() {
    const items = transfer.listBackups()
    return { items, total: items.length, retention }
  }

  function createBackup() {
    const backup = transfer.createBackup()
    repos.events.add('backup.create', 'backup', backup.name, {
      kind: backup.kind, sizeBytes: backup.sizeBytes, sha256: backup.sha256,
    })
    return backup
  }

  function restoreBackup(name, input = {}) {
    assertInput(typeof name === 'string' && name.length > 0, 'backup name is required')
    assertInput(isConfirmed(input, name), 'restore requires confirm=true')
    const result = transfer.restoreBackup(name)
    notifyChanged()
    repos.events.add('backup.restore', 'backup', name, {
      schemaVersion: result.schemaVersion, sourceSchemaVersion: result.sourceSchemaVersion,
    })
    return result
  }

  function exportScope(input = {}) {
    const scope = String(input.scope ?? 'all').toLowerCase()
    if (scope === 'materials') return exportService.exportMaterials({ ...input, format: input.format ?? 'json' })
    if (scope === 'topics') return exportService.exportTopics({ ...input, format: input.format ?? 'json' })
    if (scope !== 'all') throw Object.assign(new Error(`unsupported export scope: ${scope}`), { code: 'INVALID_INPUT' })
    const format = String(input.format ?? 'zip').toLowerCase()
    if (format !== 'zip') throw Object.assign(new Error('full export only supports zip format'), { code: 'INVALID_INPUT' })
    return transfer.exportAll()
  }

  function importArchive(buffer) {
    const result = transfer.importArchive(buffer)
    notifyChanged()
    repos.events.add('import', 'data', null, {
      schemaVersion: result.schemaVersion, tables: result.tables, files: result.files,
    })
    return result
  }

  function autoBackup() {
    const result = transfer.createDailyBackup()
    if (result.created) {
      repos.events.add('backup.daily', 'backup', result.name, {
        sizeBytes: result.sizeBytes, sha256: result.sha256,
      })
    }
    return result
  }

  // 手动清理缓存/日志：必须确认；缓存只删可弃的抓取条目，不动素材/选题/账号。
  function cleanup(input = {}) {
    const scope = String(input.scope ?? '').toLowerCase()
    if (scope !== 'cache' && scope !== 'logs') {
      throw Object.assign(new Error(`unsupported cleanup scope: ${scope || '(empty)'}`), { code: 'INVALID_INPUT' })
    }
    assertInput(isConfirmed(input, scope), 'cleanup requires confirm=true')
    let result
    if (scope === 'cache') {
      result = { scope, ...transfer.cleanupCache({ before: now().toISOString() }) }
      notifyChanged()
    } else {
      const removed = logger?.cleanup?.({ all: true }) ?? { files: 0, bytes: 0 }
      result = { scope, files: removed.files ?? 0, bytes: removed.bytes ?? 0, at: now().toISOString() }
    }
    repos.events.add('data.cleanup', 'data', scope, { scope, ...result })
    return result
  }

  // 每日保留任务：retentionDays>0 时清理过期抓取缓存；日志按 30 天保留；不触碰素材/选题/账号。
  function cleanupRetention(input = {}) {
    const days = Number.isInteger(input.retentionDays) ? input.retentionDays : retentionDays
    const at = now()
    const logs = logger?.cleanup?.({ keepDays: 30, all: false }) ?? { files: 0, bytes: 0 }
    if (!(days > 0)) return { retentionDays: days, skipped: true, cache: null, logs, at: at.toISOString() }
    const before = new Date(at.getTime() - days * 24 * 60 * 60 * 1000).toISOString()
    const cache = transfer.cleanupCache({ before })
    if (cache.deleted > 0) notifyChanged()
    const result = { retentionDays: days, skipped: false, cache: { deleted: cache.deleted, before }, logs, at: at.toISOString() }
    repos.events.add('cache.cleanup', 'data', 'cache', result)
    return result
  }

  function storageStats() {
    if (typeof transfer.storageStats !== 'function') {
      return {
        cache: { status: 'unavailable', rows: null, bytes: null, bytesUnknown: true, cleanable: true },
        logs: { status: 'unavailable', files: null, bytes: null, cleanable: true },
        backups: { status: 'unavailable', files: null, bytes: null, cleanable: false },
        browserProfile: { status: 'unavailable', files: null, bytes: null, cleanable: false },
        protectedCategories: ['materials', 'topics', 'evidence', 'history', 'accounts', 'snapshots', 'domain_hits'],
        at: now().toISOString(),
      }
    }
    return transfer.storageStats({ before: now().toISOString() })
  }

  return { listBackups, createBackup, restoreBackup, exportScope, importArchive, autoBackup, cleanup, cleanupRetention, storageStats }
}

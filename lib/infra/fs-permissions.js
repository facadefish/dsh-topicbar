// 数据目录权限：Windows 用 icacls 收紧到当前用户；POSIX 用 0700/0600。
// 仅使用 Node 内置模块，便于在插件运行前完成本地加固。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { TopicBarError } from '../domain/errors.js'

export class FsPermissionError extends TopicBarError {
  constructor(message, cause) {
    super('PERMISSION', message, undefined, { cause })
    this.name = 'FsPermissionError'
    this.cause = cause
  }
}

/** 当前登录用户名；Windows icacls 可用本地用户名解析。 */
export function currentUserName() {
  return os.userInfo().username
}

function whoamiPath() {
  const root = process.env.SystemRoot || process.env.windir || 'C:\\Windows'
  return path.join(root, 'System32', 'whoami.exe')
}

/** 解析 `whoami /user /fo csv /nh` 输出的完整主体与 SID。 */
function parseWhoamiUser(stdout) {
  const line = String(stdout || '').split(/\r?\n/).map((s) => s.trim()).find(Boolean)
  if (!line) return null
  const cells = line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, '').replace(/""/g, '"'))
  if (cells.length < 2) return null
  return { name: cells[0], sid: cells[1] }
}

function currentIdentity(options = {}) {
  if (options.identity && options.identity.name) {
    return { name: String(options.identity.name), sid: options.identity.sid ? String(options.identity.sid) : null }
  }
  const result = spawnSync(whoamiPath(), ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true })
  if (!result?.error && result?.status === 0) {
    const parsed = parseWhoamiUser(result.stdout)
    if (parsed) {
      const raw = options.user
      if (raw && !String(raw).includes('\\') && !String(raw).includes('@')) {
        const domain = parsed.name.includes('\\') ? parsed.name.split('\\')[0] : ''
        return { name: domain ? `${domain}\\${raw}` : String(raw), sid: parsed.sid }
      }
      if (raw) return { name: String(raw), sid: parsed.sid }
      return parsed
    }
  }
  return { name: options.user ? String(options.user) : currentUserName(), sid: null }
}

function normalizePathForMatch(value) {
  return String(value).replaceAll('/', '\\').toLowerCase()
}

function stripDirectoryPrefix(line, dir) {
  const trimmed = line.trim()
  const prefix = normalizePathForMatch(dir)
  const normalized = normalizePathForMatch(trimmed)
  if (normalized.startsWith(prefix)) return trimmed.slice(dir.length).trim()
  const index = normalized.indexOf(prefix)
  if (index === 0) return trimmed.slice(dir.length).trim()
  return trimmed
}

/**
 * 解析 icacls 输出的 ACE。不能简单跳过所有 S-1-*：外部用户 SID 也是 S-1-*，
 * 必须与当前用户完整 SID 比较；名称也必须比较完整 `DOMAIN\\user`，不能只看用户名。
 */
function parseIcaclsAces(stdout, dir) {
  const aces = []
  const lines = String(stdout || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  for (const line of lines) {
    if (/successfully processed|failed processing|已成功处理/i.test(line)) continue
    const rest = stripDirectoryPrefix(line, dir)
    const match = rest.match(/^(.+?):((?:\([^)]*\))+)$/)
    if (!match) continue
    const principal = match[1].trim()
    if (!principal) continue
    // Mandatory Label（完整性级别）不是访问主体，跳过；其他 SID 一律参与比对。
    if (/^(mandatory label|强制标签)/i.test(principal) || /^\*?S-1-16-/i.test(principal)) continue
    const permissions = [...match[2].matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim().toUpperCase()).filter(Boolean)
    aces.push({ principal, permissions })
  }
  return aces
}

function aceMatchesIdentity(ace, identity) {
  const principal = ace.principal.replace(/^\*/, '')
  if (/^S-\d-/i.test(principal)) {
    return Boolean(identity.sid) && principal.toLowerCase() === String(identity.sid).toLowerCase()
  }
  return principal.toLowerCase() === String(identity.name).toLowerCase()
}

/**
 * 收紧目录权限。Windows：清除根目录显式 ACE 后移除继承并只授予当前用户完全控制；
 * 任何一步失败都会尝试恢复为仅当前用户，避免失败路径把目录留成更宽松的继承 ACL。
 * POSIX：递归 0700/0600（只有属主可读写/进入）。
 * @param {string} dir
 * @param {{platform?: NodeJS.Platform, user?: string, spawn?: Function}} [options]
 */
export function secureDirectory(dir, options = {}) {
  const platform = options.platform ?? process.platform
  const user = options.user ?? currentUserName()
  const spawn = options.spawn ?? spawnSync
  if (!fs.existsSync(dir)) throw new FsPermissionError(`数据目录不存在：${dir}`)
  if (platform === 'win32') {
    const run = (args) => {
      const result = spawn('icacls', args, { encoding: 'utf8', windowsHide: true })
      if (result?.error || result?.status !== 0) {
        const detail = String(result?.stderr || result?.stdout || result?.error?.message || '').trim()
        throw new FsPermissionError(`设置 Windows 数据目录 ACL 失败：${detail || 'icacls 执行失败'}`)
      }
    }
    let entries = []
    try {
      entries = fs.readdirSync(dir)
    } catch {}
    try {
      // 先 /reset 清除根目录上的显式 ACE（/inheritance:r 只移除继承 ACE），
      // 再移除继承并只授予当前用户；最后让已有子项 /reset 继承根目录的新 ACL。
      // 直接对根目录 /T 授予以文件为目标的 ACE 会把已存在文件的 ACE 清空。
      run([dir, '/reset', '/Q'])
      run([dir, '/inheritance:r', '/grant:r', `${user}:(OI)(CI)F`, '/C', '/Q'])
      if (entries.length > 0) run([path.join(dir, '*'), '/reset', '/T', '/C', '/Q'])
    } catch (error) {
      // /reset 会把根目录短暂恢复为继承 ACL；若后续命令失败，立即重新收紧根目录。
      try {
        // 若是第一条 /reset 本身失败，重试一次可清掉残留显式 ACE；失败也无妨，继续收紧。
        try { run([dir, '/reset', '/Q']) } catch {}
        run([dir, '/inheritance:r', '/Q'])
        run([dir, '/grant:r', `${user}:(OI)(CI)F`, '/Q'])
        let currentEntries = entries
        try { currentEntries = fs.readdirSync(dir) } catch {}
        if (currentEntries.length > 0) run([path.join(dir, '*'), '/reset', '/T', '/C', '/Q'])
      } catch (recoveryError) {
        error.message = `${error.message}；恢复收紧失败：${String(recoveryError?.message ?? recoveryError)}`
        error.recoveryError = recoveryError
      }
      throw error
    }
  } else {
    const walk = (target) => {
      const stat = fs.lstatSync(target)
      if (stat.isSymbolicLink()) return
      if (stat.isDirectory()) {
        fs.chmodSync(target, 0o700)
        for (const entry of fs.readdirSync(target)) walk(path.join(target, entry))
      } else {
        fs.chmodSync(target, 0o600)
      }
    }
    walk(dir)
  }
  return { platform, dir, user }
}

/**
 * 校验目录是否仅当前用户可访问（用于 M6.5 验收与自检）。
 * Windows：完整主体/SID 比较 + ACE 类型与实际读写权限校验；POSIX：递归检查属主与 0700/0600。
 */
export function checkDirectoryPermissions(dir, options = {}) {
  const platform = options.platform ?? process.platform
  if (!fs.existsSync(dir)) return { ok: false, reason: '数据目录不存在' }
  if (platform !== 'win32') {
    const uid = typeof options.uid === 'number' ? options.uid : (typeof process.getuid === 'function' ? process.getuid() : null)
    const issues = []
    const walk = (target) => {
      const stat = fs.lstatSync(target)
      if (stat.isSymbolicLink()) {
        issues.push({ path: target, reason: '符号链接不纳入权限校验' })
        return
      }
      if (uid !== null && stat.uid !== uid) issues.push({ path: target, reason: `属主 ${stat.uid} 不是当前用户 ${uid}` })
      const mode = stat.mode & 0o777
      if (stat.isDirectory()) {
        if (mode !== 0o700) issues.push({ path: target, reason: `目录权限 0o${mode.toString(8)} 不是 0o700` })
        for (const entry of fs.readdirSync(target)) walk(path.join(target, entry))
      } else if (stat.isFile()) {
        if (mode !== 0o600) issues.push({ path: target, reason: `文件权限 0o${mode.toString(8)} 不是 0o600` })
      } else {
        issues.push({ path: target, reason: '非常规文件' })
      }
    }
    try {
      walk(dir)
      const mode = fs.statSync(dir).mode & 0o777
      return { ok: issues.length === 0, mode: `0o${mode.toString(8)}`, uid, issues: issues.slice(0, 20) }
    } catch (error) {
      return { ok: false, reason: String(error?.message ?? error) }
    }
  }
  const identity = currentIdentity(options)
  const spawn = options.spawn ?? spawnSync
  const result = spawn('icacls', [dir], { encoding: 'utf8', windowsHide: true })
  if (result?.error || result?.status !== 0) {
    return { ok: false, reason: String(result?.stderr || result?.error?.message || 'icacls 执行失败').trim() }
  }
  const rawAces = parseIcaclsAces(result.stdout, dir)
  const aces = rawAces.map((ace) => {
    const current = aceMatchesIdentity(ace, identity)
    const deny = ace.permissions.includes('DENY')
    const hasWrite = ace.permissions.includes('F') || ace.permissions.includes('M')
      || (ace.permissions.includes('W') && (ace.permissions.includes('R') || ace.permissions.includes('RX')))
    return { ...ace, current, deny, hasWrite }
  })
  const foreign = aces.filter((ace) => !ace.current)
  const invalid = aces.filter((ace) => ace.current && (ace.deny || !ace.hasWrite))
  const currentAllowed = aces.filter((ace) => ace.current && !ace.deny && ace.hasWrite)
  return {
    ok: aces.length > 0 && foreign.length === 0 && invalid.length === 0 && currentAllowed.length > 0,
    user: identity.name,
    sid: identity.sid,
    aces: aces.map((ace) => ace.principal),
    foreign: foreign.map((ace) => `${ace.principal}:${ace.permissions.join(',')}`),
    invalid: invalid.map((ace) => `${ace.principal}:${ace.permissions.join(',')}`),
  }
}

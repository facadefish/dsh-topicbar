import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { ensureDataDirs, getDataPaths } from '../lib/config.js'
import { checkDirectoryPermissions, secureDirectory, FsPermissionError } from '../lib/infra/fs-permissions.js'
import { FORBIDDEN_CDP_METHODS, checkCdpMethod, checkExpression } from '../lib/browser/forbidden.js'
import { sanitizeLogText, redactLogMeta } from '../lib/domain/redact.js'
import { createLogger } from '../lib/infra/logger.js'
import { assertPublicUrl } from '../lib/infra/http/client.js'
import { createApiRouter } from '../lib/api/router.js'
import { checkLayers } from '../scripts/check-layers.mjs'
import { createBrowserRuntime } from '../lib/browser/runtime.js'
import { TopicBarError } from '../lib/domain/errors.js'

function makeRes() {
  let raw = ''
  return {
    statusCode: 0,
    headers: null,
    writeHead(status, headers) { this.statusCode = status; this.headers = headers },
    end(chunk) { raw += chunk == null ? '' : String(chunk) },
    get body() { return raw ? JSON.parse(raw) : null },
  }
}

test('M6.5: 数据目录仅当前用户可读写', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m65-acl-'))
  try {
    const paths = ensureDataDirs(dir)
    const check = checkDirectoryPermissions(paths.dataDir)
    assert.equal(check.ok, true, JSON.stringify(check))
    for (const key of ['filesDir', 'exportsDir', 'backupsDir', 'logsDir', 'runtimeDir', 'browserDir']) {
      assert.ok(fs.existsSync(paths[key]), `${key} 已创建`)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('M6.5: 重复 ensureDataDirs 不破坏已有文件和嵌套目录权限', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m65-acl-reentry-'))
  try {
    const paths = ensureDataDirs(dir)
    const nested = path.join(paths.filesDir, 'nested')
    fs.mkdirSync(nested, { recursive: true })
    fs.writeFileSync(path.join(nested, 'note.txt'), 'x')
    let db = new DatabaseSync(path.join(paths.dataDir, 'topicbar.db'))
    db.exec('create table if not exists t(a)')
    db.close()

    ensureDataDirs(dir)

    db = new DatabaseSync(path.join(paths.dataDir, 'topicbar.db'))
    db.close()
    assert.equal(fs.readFileSync(path.join(nested, 'note.txt'), 'utf8'), 'x')
    for (const target of [paths.dataDir, paths.filesDir, nested]) {
      const check = checkDirectoryPermissions(target)
      assert.equal(check.ok, true, `${target}: ${JSON.stringify(check)}`)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('M6.5: 已有显式 ACE 的数据目录收紧后仅剩当前用户', { skip: process.platform !== 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m65-acl-explicit-'))
  try {
    const grant = spawnSync('icacls', [dir, '/grant', '*S-1-1-0:(OI)(CI)F'], { encoding: 'utf8' })
    assert.equal(grant.status, 0, grant.stderr || grant.stdout)
    assert.match(spawnSync('icacls', [dir], { encoding: 'utf8' }).stdout, /S-1-1-0|Everyone/i)
    assert.equal(checkDirectoryPermissions(dir).ok, false, '显式 Everyone ACE 必须被判为不安全')

    ensureDataDirs(dir)

    const check = checkDirectoryPermissions(dir)
    assert.equal(check.ok, true, JSON.stringify(check))
    const acl = spawnSync('icacls', [dir], { encoding: 'utf8' }).stdout
    assert.equal(/S-1-1-0|Everyone/i.test(acl), false, acl)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('M6.5: ACL 失败路径仍保持仅当前用户', { skip: process.platform !== 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m65-acl-fail-'))
  try {
    let calls = 0
    const spawn = (cmd, args, opts) => {
      calls += 1
      if (calls === 2) return { status: 1, stderr: 'injected failure', stdout: '' }
      return spawnSync(cmd, args, opts)
    }
    assert.throws(
      () => secureDirectory(dir, { spawn }),
      (error) => error instanceof FsPermissionError && error instanceof TopicBarError && error.code === 'PERMISSION' && /injected failure/.test(error.message),
    )
    assert.ok(calls >= 4, '失败后应执行恢复命令')
    const check = checkDirectoryPermissions(dir)
    assert.equal(check.ok, true, JSON.stringify(check))
    const acl = spawnSync('icacls', [dir], { encoding: 'utf8' }).stdout
    assert.equal(/S-1-1-0|Everyone/i.test(acl), false, acl)
  } finally {
    spawnSync('icacls', [dir, '/reset', '/Q'])
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('M6.5: ACL 第二步失败时恢复仍重置已有子项', { skip: process.platform !== 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m65-acl-fail-child-'))
  const child = path.join(dir, 'child')
  try {
    fs.mkdirSync(child)
    fs.writeFileSync(path.join(child, 'note.txt'), 'x')
    const grant = spawnSync('icacls', [child, '/grant', '*S-1-1-0:(OI)(CI)F'], { encoding: 'utf8' })
    assert.equal(grant.status, 0, grant.stderr || grant.stdout)
    assert.match(spawnSync('icacls', [child], { encoding: 'utf8' }).stdout, /S-1-1-0|Everyone/i)
    let calls = 0
    const recorded = []
    const spawn = (cmd, args, opts) => {
      calls += 1
      recorded.push(args)
      if (calls === 2) return { status: 1, stderr: 'injected failure', stdout: '' }
      return spawnSync(cmd, args, opts)
    }
    assert.throws(() => secureDirectory(dir, { spawn }), /injected failure/)
    assert.ok(
      recorded.some((args) => args.includes(path.join(dir, '*')) && args.includes('/reset') && args.includes('/T')),
      '恢复阶段必须重置已有子项',
    )
    assert.equal(checkDirectoryPermissions(dir).ok, true)
    assert.equal(checkDirectoryPermissions(child).ok, true)
    assert.equal(/S-1-1-0|Everyone/i.test(spawnSync('icacls', [child], { encoding: 'utf8' }).stdout), false)
  } finally {
    spawnSync('icacls', [dir, '/reset', '/Q'])
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('M6.5: 权限校验拒绝外部 SID、DENY 与同名其他域主体', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m65-acl-fake-'))
  try {
    const identity = { name: 'DXXSH\\alice', sid: 'S-1-5-21-1-2-3-1001' }
    const fakeSpawn = (line) => () => ({
      status: 0,
      stdout: `${dir} ${line}\n\nSuccessfully processed 1 files; Failed processing 0 files\n`,
    })
    const check = (line) => checkDirectoryPermissions(dir, { platform: 'win32', identity, spawn: fakeSpawn(line) })
    assert.equal(check('OTHERDOMAIN\\alice:(OI)(CI)(F)').ok, false)
    assert.equal(check('DXXSH\\alice:(DENY)(F)').ok, false)
    assert.equal(check('S-1-5-21-9-9-9-1002:(OI)(CI)(F)').ok, false)
    assert.equal(check('DXXSH\\alice:(OI)(CI)(F)').ok, true)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('M6.5: 独立 browserProfileDir 也收紧到当前用户', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m65-profile-'))
  try {
    createBrowserRuntime({ browserProfileDir: dir, findBrowser: () => null })
    const check = checkDirectoryPermissions(dir)
    assert.equal(check.ok, true, JSON.stringify(check))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('M6.5: CDP Cookie 方法与页面凭据读取均被禁止', () => {
  assert.ok(FORBIDDEN_CDP_METHODS.size >= 4)
  assert.equal(checkCdpMethod('Network.getAllCookies'), 'cdp-credential-method')
  assert.equal(checkCdpMethod('Page.navigate'), null)
  assert.equal(checkExpression('document.cookie'), 'document-credential-store')
  assert.equal(checkExpression('document.title'), null)
})

test('M6.5: 日志与诊断元数据脱敏密码与 Cookie', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m65-log-'))
  try {
    const logger = createLogger({ logsDir: dir })
    logger.info('GET https://example.test/a?token=test-token password=hunter2', {
      password: 'hunter2',
      nested: { cookie: 'sid=abc' },
    })
    const text = fs.readFileSync(logger.path, 'utf8')
    assert.equal(text.includes('test-token'), false)
    assert.equal(text.includes('hunter2'), false)
    assert.equal(text.includes('sid=abc'), false)
    assert.match(text, /token=\*\*\*/)
    const headers = sanitizeLogText('Cookie: sid=abc; user=secret-value\nSet-Cookie: a=1; Path=/; HttpOnly\nAuthorization: Bearer zzz.yyy')
    assert.equal(headers.includes('sid=abc'), false)
    assert.equal(headers.includes('secret-value'), false)
    assert.equal(headers.includes('zzz.yyy'), false)
    assert.match(headers, /Cookie: \*\*\*/)
    assert.match(headers, /Set-Cookie: \*\*\*/)
    assert.match(headers, /Authorization: \*\*\*/)
    const meta = redactLogMeta({
      'X-Api-Key': 'api-secret',
      'X-Auth-Token': 'auth-secret',
      nested: { 'x-auth-token': 'nested-secret' },
    })
    assert.equal(meta['X-Api-Key'], '***')
    assert.equal(meta['X-Auth-Token'], '***')
    assert.equal(meta.nested['x-auth-token'], '***')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('M6.5: SSRF 拒绝私网与 IPv4-mapped 地址', async () => {
  await assert.rejects(
    () => assertPublicUrl('https://evil.example/', { lookup: async () => ({ address: '127.0.0.1', family: 4 }) }),
    /private address|SSRF blocked/,
  )
  await assert.rejects(
    () => assertPublicUrl('https://evil.example/', { lookup: async () => ({ address: '::ffff:127.0.0.1', family: 6 }) }),
    /private address|SSRF blocked/,
  )
  await assert.rejects(() => assertPublicUrl('http://127.0.0.1:8080/'), /private address|SSRF blocked/)
})

test('M6.5: 导出/导入原始路由 owner 门禁', async () => {
  const router = createApiRouter({ services: {} })
  for (const url of ['/topicbar/api/export', '/topicbar/api/import', '/topicbar/api/backups']) {
    const res = makeRes()
    await router.handle({ method: url.endsWith('backups') ? 'GET' : 'POST', url, body: '' }, res, { principal: { kind: 'guest' } })
    assert.equal(res.statusCode, 403, url)
    assert.equal(res.body.error.code, 'FORBIDDEN', url)
  }
})

test('M6.5: 分层与结构门禁可执行', () => {
  assert.deepEqual(checkLayers(), [])
  const r = spawnSync('node', ['scripts/check-structure.mjs'], { encoding: 'utf8', cwd: process.cwd() })
  assert.equal(r.status, 0, r.stderr || r.stdout)
})

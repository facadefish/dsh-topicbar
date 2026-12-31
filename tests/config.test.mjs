import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { normalizeConfig, getDataPaths, expandHome, SETTINGS_KEYS } from '../lib/config.js'

test('normalizeConfig: 默认值来自 DSH_HOME 下的 topicbar 目录', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-config-'))
  const config = normalizeConfig({}, { env: { DSH_HOME: home }, home })
  assert.equal(config.dataDir, path.join(home, 'topicbar'))
  assert.equal(config.refreshIntervalMin, 30)
  assert.equal(config.maxConcurrency, 4)
  assert.equal(config.retentionDays, 0)
  assert.equal(config.locale, 'zh')
  assert.equal(config.newsnowUrl, '')
  assert.equal(config.browserProfileDir, path.join(config.dataDir, 'browser'))
})

test('normalizeConfig: 非法值抛 INVALID_INPUT', () => {
  assert.throws(() => normalizeConfig({ locale: 'ja' }), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => normalizeConfig({ maxConcurrency: 0 }), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => normalizeConfig({ maxConcurrency: 5 }), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => normalizeConfig({ refreshIntervalMin: 9999 }), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => normalizeConfig({ dataDir: 'relative/path' }), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => normalizeConfig({ browserProfileDir: 'relative/profile' }), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => normalizeConfig({ newsnowUrl: 'not-a-url' }), (e) => e.code === 'INVALID_INPUT')
})

test('expandHome: ~ 与 ~/x 展开，自定义 home', () => {
  assert.equal(expandHome('~', '/custom/home'), '/custom/home')
  assert.equal(expandHome('~/x', '/custom/home'), path.join('/custom/home', 'x'))
  assert.equal(expandHome('/abs/x', '/custom/home'), '/abs/x')
})

test('getDataPaths: 覆盖 §5.1 数据目录布局', () => {
  const p = getDataPaths('/tmp/topicbar')
  assert.equal(p.dbPath, path.join('/tmp/topicbar', 'topicbar.db'))
  for (const k of ['filesDir', 'exportsDir', 'backupsDir', 'logsDir', 'runtimeDir', 'browserDir', 'migrationsDir']) {
    assert.ok(p[k].startsWith(path.join('/tmp/topicbar')))
  }
})

test('SETTINGS_KEYS: 只允许运行期设置，profile 级配置不可写', () => {
  assert.ok(!SETTINGS_KEYS.includes('dataDir'))
  assert.deepEqual([...SETTINGS_KEYS], ['uiPrefs', 'rateLimitProfile', 'disabledSources', 'autoSync', 'domainSearch'])
})

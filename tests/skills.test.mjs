import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  SKILL_NAMES,
  SKILL_DESCRIPTIONS,
  listSkills,
  getSkill,
  registerSkillDefinitions,
} from '../lib/skills/register.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CONTENT_DIR = path.join(ROOT, 'lib', 'skills', 'content')

// 三个技能正文都必须明确写出的边界口径（不创作、沿用 DSH 模型、插件不做 AI 判断）。
const COMMON_BOUNDARIES = [
  '历史选题',
  '历史文章',
  '选题名',
  '成稿标题',
  '用户确认后落卡',
  '不创作',
  '只做选题、不创作',
  '沿用 DSH 现有模型与功能，插件不做 AI 判断',
  '不写正文',
  '质量检查表',
  '边界声明',
]

test('skills: 三个技能正文文件存在且非空', () => {
  assert.equal(SKILL_NAMES.length, 3)
  for (const name of SKILL_NAMES) {
    const file = path.join(CONTENT_DIR, `${name}.md`)
    assert.ok(fs.existsSync(file), `缺少技能正文 ${file}`)
    const content = fs.readFileSync(file, 'utf8')
    assert.ok(content.trim().length > 200, `${name}.md 内容过短`)
    assert.ok(content.includes(name), `${name}.md 应包含技能名`)
  }
})

test('skills: 技能名符合 DSH 运行时技能校验规则', () => {
  const nameRe = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
  for (const name of SKILL_NAMES) {
    assert.match(name, nameRe)
    const desc = SKILL_DESCRIPTIONS[name]
    assert.equal(typeof desc, 'string')
    assert.ok(desc.trim().length > 0)
    assert.ok(desc.length <= 1024, `${name} 描述超过 DSH 1024 字符上限`)
    assert.ok(desc.includes('只做选题、不创作'), `${name} 描述应含「只做选题、不创作」`)
  }
  assert.ok(SKILL_DESCRIPTIONS['topicbar-topic-ideation'].includes('选题'))
  assert.ok(SKILL_DESCRIPTIONS['topicbar-topic-review'].includes('复盘'))
  assert.ok(SKILL_DESCRIPTIONS['topicbar-benchmark-analysis'].includes('对标'))
})

test('skills: listSkills 返回 3 个技能且与正文文件一致', () => {
  const skills = listSkills()
  assert.equal(skills.length, 3)
  assert.deepEqual(skills.map((s) => s.name), [...SKILL_NAMES])
  for (const skill of skills) {
    assert.deepEqual(Object.keys(skill).sort(), ['content', 'description', 'name'])
    assert.equal(skill.description, SKILL_DESCRIPTIONS[skill.name])
    assert.ok(skill.content.trim().length > 0)
    const onDisk = fs.readFileSync(path.join(CONTENT_DIR, `${skill.name}.md`), 'utf8')
    assert.equal(skill.content, onDisk)
  }
})

test('skills: getSkill 已知返回完整对象，未知返回 null', () => {
  for (const name of SKILL_NAMES) {
    const skill = getSkill(name)
    assert.equal(skill.name, name)
    assert.equal(skill.description, SKILL_DESCRIPTIONS[name])
    assert.equal(skill.content, fs.readFileSync(path.join(CONTENT_DIR, `${name}.md`), 'utf8'))
  }
  assert.equal(getSkill('topicbar-not-exists'), null)
  assert.equal(getSkill(''), null)
  assert.equal(getSkill(undefined), null)
})

test('skills: 三个技能正文都写明「只做选题、不创作」与 DSH 模型口径', () => {
  for (const skill of listSkills()) {
    for (const phrase of COMMON_BOUNDARIES) {
      assert.ok(skill.content.includes(phrase), `${skill.name}.md 缺少关键边界措辞：${phrase}`)
    }
  }
})

test('skills: topicbar-topic-ideation 覆盖输入、六步、证据与落卡边界', () => {
  const { content } = getSkill('topicbar-topic-ideation')
  for (const phrase of [
    'topicbar_topics action=context',
    'topicbar_profile',
    'topicbar_hot action=list',
    'topicbar_signals action=clusters|rising|quality',
    'topicbar_topics action=candidates',
    'topicbar_library action=list',
    'origin=own_article',
    '读定位与领域',
    '历史选题',
    '我的历史文章',
    '重复',
    '延续',
    '空白',
    '新方向',
    '建议角度',
    '目标读者',
    '证据',
    '理由',
    '下一步建议',
    '补证据',
    '补对标拆解',
    '可进入大纲',
    '先查证',
    'scorePreview',
    'duplicateOfTopic',
    'topicbar_topics action=explain',
    'topicbar_topics action=create',
    '用户手写字段',
    '不批量自动建卡',
    '不调用其他 agent/AI',
    '不覆盖用户手写字段',
  ]) {
    assert.ok(content.includes(phrase), `ideation 缺少：${phrase}`)
  }
  assert.ok(content.includes('工作标题（仅选题名') || content.includes('工作标题（选题名）'))
  assert.ok(content.includes('不是成稿标题'))
})

test('skills: topicbar-topic-review 覆盖历史复盘、查重与五类判定', () => {
  const { content } = getSkill('topicbar-topic-review')
  for (const phrase of [
    'topicbar_topics action=context',
    'history',
    'ownArticles',
    'overlaps',
    'gaps',
    '可补新证据',
    '可延续',
    '可归档',
    '近期重复',
    '领域空白',
    '复盘清单',
    '用户确认后',
    'topicbar_topics action=evidence',
    'topicbar_topics action=status',
    '不覆盖用户手写字段',
    '不批量自动流转',
    '不编造',
  ]) {
    assert.ok(content.includes(phrase), `review 缺少：${phrase}`)
  }
})

test('skills: topicbar-benchmark-analysis 覆盖 discover/add/analyze 与证据映射', () => {
  const { content } = getSkill('topicbar-benchmark-analysis')
  for (const phrase of [
    'topicbar_accounts action=discover',
    'topicbar_accounts action=add',
    'topicbar_accounts action=sync',
    'topicbar_accounts action=analyze',
    'addable',
    'addInput',
    'needs_profile_url',
    'unresolved_author',
    'accountId',
    'workItemId',
    'workRelation',
    'topicbar_topics action=candidates',
    'topicbar_topics action=create',
    'topicbar_topics action=evidence',
    'topicbar_topics action=context',
    '不编造',
    'refresh:true',
  ]) {
    assert.ok(content.includes(phrase), `benchmark 缺少：${phrase}`)
  }
})

test('skills: registerSkillDefinitions 通过 ctx.inject 注册 3 个运行时技能', () => {
  const registered = []
  const depsSeen = []
  const ctx = {
    inject(deps, cb) {
      depsSeen.push(deps)
      return cb({ skills: { register: (def) => { registered.push(def); return () => {} } } })
    },
  }
  const count = registerSkillDefinitions(ctx)
  assert.equal(count, 3)
  assert.deepEqual(depsSeen, [['skills']])
  assert.equal(registered.length, 3)
  assert.deepEqual(registered.map((d) => d.name), [...SKILL_NAMES])
  for (const def of registered) {
    assert.equal(def.source, 'runtime')
    assert.equal(def.provider, 'dsh-topicbar')
    assert.equal(def.description, SKILL_DESCRIPTIONS[def.name])
    assert.equal(def.content, getSkill(def.name).content)
  }
})

test('skills: ctx 缺少 inject 或 skills 时安全跳过不抛错', () => {
  assert.equal(registerSkillDefinitions(undefined), 0)
  assert.equal(registerSkillDefinitions(null), 0)
  assert.equal(registerSkillDefinitions({}), 0)
  assert.equal(registerSkillDefinitions({ inject: null }), 0)
  assert.doesNotThrow(() => registerSkillDefinitions({ inject: () => { throw new Error('boom') } }))
  assert.equal(registerSkillDefinitions({ inject: () => { throw new Error('boom') } }), 0)
  let count = 0
  assert.equal(registerSkillDefinitions({ inject: (_deps, cb) => cb({}) }), 0)
  assert.equal(registerSkillDefinitions({ inject: (_deps, cb) => cb({ skills: {} }) }), 0)
  assert.equal(registerSkillDefinitions({ inject: (_deps, cb) => cb(undefined) }), 0)
  // 重复调用仍各自注册 3 个（去重由 DSH skills.register 负责）
  const ctx = { inject: (_deps, cb) => cb({ skills: { register: () => { count += 1; return () => {} } } }) }
  assert.equal(registerSkillDefinitions(ctx), 3)
  assert.equal(count, 3)
})

test('skills: 发布包包含 3 个技能正文文件', () => {
  let files = null
  try {
    const out = execSync('npm pack --dry-run --json --ignore-scripts', {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const parsed = JSON.parse(out)
    files = parsed[0].files.map((f) => f.path.replace(/\\/g, '/'))
  } catch (error) {
    // npm 不可用时退回静态校验：package.json files 含 lib/ 且正文位于 lib/skills/content。
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
    assert.ok(pkg.files.includes('lib/'), 'package.json files 应包含 lib/')
  }
  if (files) {
    for (const name of SKILL_NAMES) {
      assert.ok(files.includes(`lib/skills/content/${name}.md`), `npm pack 缺少 lib/skills/content/${name}.md`)
    }
    assert.ok(files.includes('lib/skills/register.js'), 'npm pack 缺少 lib/skills/register.js')
  }
  for (const name of SKILL_NAMES) {
    assert.ok(fs.existsSync(path.join(CONTENT_DIR, `${name}.md`)))
  }
})

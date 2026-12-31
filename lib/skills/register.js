// 运行时技能注册：把插件内置的 3 个选题技能注册进 DSH 的 skills 服务。
// 技能正文随包发布（lib/skills/content/*.md），不改 DSH 安装目录、不写用户技能目录；
// 注册通过 ctx.inject(['skills'], ...) 绑定到插件上下文，插件卸载时随 Cordis fiber 自动移除。
import { readFileSync } from 'node:fs'

export const SKILL_PROVIDER = 'dsh-topicbar'
export const SKILL_SOURCE = 'runtime'

export const SKILL_NAMES = Object.freeze([
  'topicbar-topic-ideation',
  'topicbar-topic-review',
  'topicbar-benchmark-analysis',
])

export const SKILL_DESCRIPTIONS = Object.freeze({
  'topicbar-topic-ideation':
    '选题吧核心选题思考技能：读账号定位、历史选题、我的历史文章、热点与信号，产出带证据、理由与下一步建议的选题清单，用户确认后再落卡。触发：帮我想选题、找选题、今天写什么、从热点/领域/我的历史文章里出几个选题建议、把某个想法落成选题卡；只做选题、不创作。',
  'topicbar-topic-review':
    '选题吧历史选题复盘与查重技能：读历史选题、我的历史文章、重复/延续关系与领域空白，识别可补新证据、可延续、可归档、近期重复与空白方向，输出复盘清单；补证或状态流转需用户确认后执行。触发：复盘我的选题、哪些选题该补证据/该归档、我是不是重复做过了、选题查重、看看领域还有什么空白；只做选题、不创作。',
  'topicbar-benchmark-analysis':
    '选题吧对标发现与爆款拆解技能：用 accounts.discover 找对标候选，添加并同步后 analyze 拆解爆款主题，把爆款主题映射为选题候选或选题证据（accountId+workItemId+workRelation），并与历史选题/历史文章查重。触发：找对标账号、拆解对标爆款、看看同行什么火了、把对标作品变成我的选题；只做选题、不创作。',
})

function readSkillContent(name) {
  return readFileSync(new URL(`./content/${name}.md`, import.meta.url), 'utf8')
}

export function listSkills() {
  return SKILL_NAMES.map((name) => ({
    name,
    description: SKILL_DESCRIPTIONS[name],
    content: readSkillContent(name),
  }))
}

export function getSkill(name) {
  if (!SKILL_NAMES.includes(name)) return null
  return { name, description: SKILL_DESCRIPTIONS[name], content: readSkillContent(name) }
}

export function registerSkillDefinitions(ctx) {
  if (!ctx || typeof ctx.inject !== 'function') return 0
  let registered = 0
  const registerInto = (skillCtx) => {
    const skills = skillCtx?.skills
    if (!skills || typeof skills.register !== 'function') return
    for (const skill of listSkills()) {
      skills.register({
        name: skill.name,
        description: skill.description,
        source: SKILL_SOURCE,
        provider: SKILL_PROVIDER,
        content: skill.content,
      })
      registered += 1
    }
  }
  try {
    // Cordis：依赖已就绪时回调同步执行；skills 尚未挂载时由子 fiber 等就绪后再执行。
    ctx.inject(['skills'], registerInto)
  } catch {
    return 0
  }
  return registered
}

// 工具契约回归测试：防止工具定义字段写错（如把 parameters 写成 input）导致 DSH 在 schema 投影时报
// “parameters must be lossless JSON before schema projection”，或使用 DSH 不支持的 JSON Schema 关键字。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createToolDefinitions } from '../lib/tools/index.js'

const EXPECTED_TOOLS = [
  'topicbar_settings', 'topicbar_profile', 'topicbar_hot', 'topicbar_search', 'topicbar_read',
  'topicbar_library', 'topicbar_topics', 'topicbar_accounts', 'topicbar_signals',
]

// DSH assertSupportedJsonSchema 支持的 schema 关键字子集；多写的关键字会让 PTC 类型退化为 unknown，或在宿主校验时直接抛错。
const SUPPORTED_SCHEMA_KEYWORDS = new Set([
  'type', 'oneOf', 'properties', 'required', 'additionalProperties', 'items',
  'enum', 'const', 'description', 'title', 'default', 'examples',
])

function assertLosslessJson(value, path) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} 必须是有限数字`)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => assertLosslessJson(item, `${path}[${i}]`))
    return
  }
  assert.equal(typeof value, 'object', `${path} 含非 JSON 值：${typeof value}`)
  const proto = Object.getPrototypeOf(value)
  assert.ok(proto === Object.prototype || proto === null, `${path} 必须是纯对象`)
  for (const [key, child] of Object.entries(value)) assertLosslessJson(child, `${path}.${key}`)
}

function assertSupportedSchema(schema, path) {
  assert.ok(schema && typeof schema === 'object' && !Array.isArray(schema), `${path} 必须是 schema 对象`)
  for (const key of Object.keys(schema)) {
    assert.ok(SUPPORTED_SCHEMA_KEYWORDS.has(key), `${path}.${key} 不在 DSH 支持的 JSON Schema 子集内`)
  }
  if (schema.properties) {
    for (const [name, child] of Object.entries(schema.properties)) {
      assertSupportedSchema(child, `${path}.properties.${name}`)
    }
  }
  if (schema.items !== undefined) assertSupportedSchema(schema.items, `${path}.items`)
  if (schema.oneOf !== undefined) {
    assert.ok(Array.isArray(schema.oneOf), `${path}.oneOf 必须是数组`)
    schema.oneOf.forEach((child, i) => assertSupportedSchema(child, `${path}.oneOf[${i}]`))
  }
  if (schema.additionalProperties !== undefined && typeof schema.additionalProperties !== 'boolean') {
    assertSupportedSchema(schema.additionalProperties, `${path}.additionalProperties`)
  }
}

test('工具契约：9 个工具都提供 parameters（不能写成 input）且为 lossless JSON', () => {
  const tools = createToolDefinitions({ services: {} })
  assert.deepEqual(tools.map((tool) => tool.name), EXPECTED_TOOLS)
  for (const tool of tools) {
    assert.equal(Object.hasOwn(tool, 'input'), false, `${tool.name} 不应存在 input 字段`)
    assert.equal(tool.parameters?.type, 'object', `${tool.name} 缺少 object 类型的 parameters`)
    // 模拟 DSH projectToolSchema 的 snapshotJsonValue：必须能无损往返。
    assertLosslessJson(tool.parameters, `${tool.name}.parameters`)
    assert.deepEqual(JSON.parse(JSON.stringify(tool.parameters)), tool.parameters, `${tool.name}.parameters 必须可无损序列化`)
    assert.equal(typeof tool.description, 'string')
    assert.ok(tool.description.length > 0)
    assert.equal(typeof tool.execute, 'function')
    assert.equal(typeof tool.output?.render, 'function')
  }
})

test('工具契约：parameters 与 output.schema 只使用 DSH 支持的 JSON Schema 子集', () => {
  const tools = createToolDefinitions({ services: {} })
  for (const tool of tools) {
    assertSupportedSchema(tool.parameters, `${tool.name}.parameters`)
    assertSupportedSchema(tool.output.schema, `${tool.name}.output.schema`)
  }
})

test('工具契约：topicbar_signals 暴露 action 枚举与核心查询参数', () => {
  const tools = createToolDefinitions({ services: {} })
  const signals = tools.find((tool) => tool.name === 'topicbar_signals')
  assert.ok(signals)
  assert.deepEqual(signals.parameters.required, ['action'])
  const actions = signals.parameters.properties.action.enum
  for (const action of ['subscriptions', 'inbox', 'clusters', 'rising', 'quality', 'profile', 'feedback', 'rules', 'set_rule']) {
    assert.ok(actions.includes(action), `topicbar_signals 缺少 action: ${action}`)
  }
  assert.equal(signals.parameters.properties.windowHours.type, 'integer')
  assert.equal(signals.parameters.properties.stance.enum.length, 3)
})

test('工具契约：v7 工具暴露规范动作集合与只做选题的描述', () => {
  const tools = createToolDefinitions({ services: {} })
  const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]))
  const actionSet = (name) => byName[name].parameters.properties.action.enum
  for (const action of ['get', 'update', 'domains', 'unread', 'create_domain', 'update_domain', 'delete_domain', 'backfill_domain', 'templates', 'baseline', 'preferences', 'rules', 'set_rule', 'delete_rule', 'feedback', 'feedback_list', 'delete_feedback', 'clear_feedback', 'onboarding']) {
    assert.ok(actionSet('topicbar_profile').includes(action), `topicbar_profile 缺少 action: ${action}`)
  }
  for (const action of ['candidates', 'context', 'explain', 'rescore', 'delete', 'methods', 'method', 'generate']) {
    assert.ok(actionSet('topicbar_topics').includes(action), `topicbar_topics 缺少 action: ${action}`)
  }
  for (const action of ['discover', 'analyze', 'baseline']) {
    assert.ok(actionSet('topicbar_accounts').includes(action), `topicbar_accounts 缺少 action: ${action}`)
  }
  for (const action of ['list', 'refresh', 'mark', 'domains', 'domain_feed', 'domain_unread', 'mark_domain_item']) {
    assert.ok(actionSet('topicbar_hot').includes(action), `topicbar_hot 缺少 action: ${action}`)
  }
  assert.ok(actionSet('topicbar_settings').includes('capabilities'))
  for (const name of ['topicbar_profile', 'topicbar_hot', 'topicbar_read', 'topicbar_library', 'topicbar_topics', 'topicbar_accounts', 'topicbar_signals']) {
    assert.ok(byName[name].description.includes('只做选题'), `${name} 描述应声明只做选题`)
  }
  assert.ok(byName.topicbar_settings.description.includes('不创作'))
  // 旧 signals 动作与别名必须保留
  for (const action of ['subscriptions', 'subscribe', 'update_subscription', 'unsubscribe', 'backfill', 'inbox', 'unread', 'mark_hit', 'clusters', 'rising', 'quality', 'suggestions', 'profile', 'feedback', 'rules', 'set_rule']) {
    assert.ok(actionSet('topicbar_signals').includes(action), `topicbar_signals 缺少旧动作: ${action}`)
  }
})

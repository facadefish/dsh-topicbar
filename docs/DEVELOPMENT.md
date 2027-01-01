# 选题吧（TopicBar）开发指南

目标：让一个没参与过本项目的工程师在 10 分钟内知道**它是什么、代码从哪进、怎么跑、怎么验证、哪里最容易踩坑**。

## 0. 先读这 10 条

1. 这是一个 DSH 单插件，包名 `dsh-topicbar`，版本 `1.1.0`。
2. 它只做**本地、只读**的社媒选题工作台；只做选题，**不含创作**（不写正文/成稿文案、不发布、不排期），不发布、不评论、不点赞；不引入其他 agent/AI，判断由 DSH 既有模型完成，插件只给确定性事实与候选。
3. 运行时零第三方依赖：只用 Node 24 内置模块，SQLite 用 `node:sqlite`，浏览器用系统 Chrome/Edge + CDP。
4. 所有平台内容统一为 `ContentItem`，单库 SQLite + 内容寻址文件库；`materials.origin` 只有 `general` / `own_article`。
5. 入口链：`index.js` → `lib/index.js`（组合根）→ 服务 → 仓储/适配器；`lib/index.js` 注册 16 个服务键、9 个 Agent 工具与 3 个运行时技能（`apply(ctx)` 里 `ctx.effect(() => registerSkillDefinitions(ctx))`）。
6. UI、9 个 Agent 工具与 3 个选题方法技能共用 `lib/app` 服务，不允许各写一套业务逻辑。
7. 数据目录默认 `{DSH_HOME}/topicbar`；卸载插件不删数据。
8. 改 schema 必须新增迁移，旧迁移只增不改；伴随钩子 `<name>.backfill.mjs` 与迁移同事务执行且必须幂等，checksum 覆盖 SQL + 钩子源码；同时更新 `docs/ARCHITECTURE.md` 与 `docs/PRD.md` 数据字典。
9. 提交前至少跑：`npm test`（正确入口；`node --test tests/` 在 Node 24 会报错，这是已知现象，不要改用该写法）、`node scripts/check.mjs`；改客户端还要 `node scripts/build-client.mjs`。
10. 当前基线：**568/568** 测试通过（**57** 个测试文件），schema **v7**（**26** 张普通表 + 2 张 FTS 虚表），**9** 个 Agent 工具，**3** 个运行时技能，**16** 个 services 键，**103** 条 `router.add` / **81** 个唯一字面路径，`check.mjs` 与 `export-verify.mjs` 退出 0。

## 1. 它解决什么问题

内容创作者需要同时看热点、搜平台、读正文、存素材、管领域、拆对标账号、整理成可追溯的选题。TopicBar 把这条链路放进一个本地工作台：

**发现（领域 / 热榜 / 搜索 / 信号）→ 素材（含我的历史文章）→ 选题（候选池 / 选题思考 / 看板 / 方法）→ 对标（找对标 / 爆款拆解 / 方向基线）→ 定位 / 账号 → 导出/备份**

七个主页面（发现、素材、选题、对标、账号、定位、设置），数据只在本机，随时可整库导出。

## 2. 代码地图

```text
index.js                    DSH host 入口，仅再导出 lib/index.js
lib/index.js                组合根：配置、DB、迁移、仓库、HTTP、限速、冷却、适配器、服务、路由、工具、技能注册、调度器（含 domainSearchScheduler）
lib/app/                    应用服务
  hot-service.js            热榜缓存/刷新/来源状态
  search-service.js         多源搜索、逐平台状态、内存缓存/排序分页
  read-service.js           公开阅读、条目详情、读后收藏
  library-service.js        素材库、标签/备注、批量、收藏、导出配合（支持 origin=general/own_article）
  topic-service.js          选题、三态证据、评分 v2、状态流转、删除解锁
  profile-service.js        创作者画像、引导、偏好规则、行为账本、方向基线
  domain-service.js         领域 CRUD、模板、收件箱命中、自动搜索（6h/≤3 领域/每日预算）、回填
  capability-service.js     来源与平台能力矩阵（hot/search/read/account/benchmark）
  candidate-service.js      候选池合并、查重、偏好排序
  ideation-service.js       选题思考上下文组装（topics.context）
  account-service.js        账号与对标门面，组合 accounts/
  accounts/                 账号与对标实现
    dto.js / self-sync.js / benchmark-sync.js / session-manager.js
    discover.js             确定性找对标候选、逐平台状态、parsePublicTarget 校验
    analysis.js             爆款拆解与 account_analyses 缓存（TTL 7 天，同步失效）
  data-service.js           备份/恢复/导入/导出/清理
  export-service.js         素材/选题 Markdown/JSON/ZIP
  settings-service.js       运行期设置（含 domainSearch.dailyBudget）、来源开关、冷却、诊断入口
  diagnostics-service.js    版本/DB/文件/源健康/运行记录/脱敏日志
  signal-service.js / subscription-service.js  信号聚合与旧订阅兼容（deprecated 路由）
lib/domain/                 纯函数：模型、错误、评分、去重、URL、ID、脱敏、领域规则与模板
  profile.js                画像与 origin 校验（general / own_article）
  domain-templates.js       14 个领域模板
  candidates.js             候选生成与唯一键查重、剔除 own_article 的素材类
  ideation-context.js       选题思考上下文（热点/历史选题/我的历史文章/重叠/空白/词频）
  scoring.js                评分 v1/v2（权重 0.35/0.25/0.25/0.15）
  benchmark-analysis.js     爆款分级、双口径方向基线与交集互动率分组统计
  markdown-import.js        批量纯文本历史文章导入解析（受限 frontmatter / 时区 / 摘要裁剪）
  domain（规则）/ settings（domainSearch 校验 1–200）/ evidence / preferences / signals / value-objects
lib/ports/                  实际使用的接口契约：source-port / account-port
lib/adapters/
  runner.js                 超时/重试/限速/冷却/归一化/upsert/留痕
  normalizer.js             RawItem → content_items 行
  sources/                  热榜、公开搜索/阅读、登录态搜索/阅读、NewsNow
lib/accounts/               8 平台账号适配器 + public-benchmark.js
lib/browser/                Chrome 发现、CDP、独立 profile、受控出口代理、进程清理
lib/skills/                 运行时技能
  register.js               registerSkillDefinitions(ctx)：ctx.inject(['skills']) 注册 runtime 技能
  content/                  三个方法正文（topicbar-topic-ideation / topicbar-topic-review / topicbar-benchmark-analysis.md）
lib/infra/
  sqlite/                   DB、迁移（至 0007，含 0007_topic_core.backfill.mjs）、FTS、sql-utils.js、repositories
    repositories/           新增 domains / profile / topic-domains / account-analyses 等仓储
  http/client.js            SSRF 防护、固定 IP、重定向逐跳校验、代理
  backup/data-manager.js    VACUUM INTO、ZIP、staging、原子替换/回滚
  files/                    内容寻址文件库、ZIP、文本提取
  scheduler/interval-scheduler.js 单飞周期调度（backup/retention/autoSync/domainSearch 共用）
  logger.js / fs-permissions.js / redact 相关
lib/api/router.js           /topicbar/api，owner 校验，envelope，断连 AbortSignal 透传；含 /domains*、/profile*、/capabilities、/library/import-batch、/library?exactUrl=、/settings/storage-stats、/topics/{candidates,context,explain,rescore}、/methods*、/accounts/{discover,analyze,baseline}
lib/tools/index.js          9 个 Agent 工具（新增 topicbar_profile）
client/src/index.js         React UI（七个工作区 + Ctrl+K/⌘+K 快捷本地面板；导航与页签见 NAV_ITEMS / TopicsPage / DiscoverPage）
client/dist/client.js       构建产物，必须与源码同步
scripts/                    构建、门禁、冒烟、迁移检查、性能、导出 CLI
tests/                      node:test（57 个文件，568 项）
fixtures/                   离线契约样本
docs/                       PRD、架构、使用指南、开发指南
```

## 3. 本地运行

环境：支持 Windows、macOS 与 Linux；Node `^24.22.3 || >=26.13.1`，DSH `>=0.3.0-rc.5 <0.5.0-0`；登录态需要系统 Chrome/Edge。

### 3.0 DSH 0.4 兼容性（1.0.2）

- 审计目标：DSH **0.4.0-rc.2**（提交 `29eacede`）。`engines.dsh` 与 `dsh.engines.dsh` 均为 `>=0.3.0-rc.5 <0.5.0-0`，兼容性预检只读取 `engines.dsh`，0.4.0-rc.2 放行、0.5.0-rc.1 拒绝。
- 使用的 DSH API：`ctx.webServer.register({ kind: 'prefix', path: '/topicbar/api', auth: 'required', handler(req, res, peer) })`、`ctx.tools.register(...)`（9 个工具均含 `parameters` 与 `output.schema/render`）、`ctx.effect()`、`ctx.inject`（含 `ctx.inject(['skills'], …)` 注册运行时技能）、`ctx.slots` / `ctx.locale` 客户端注册、`window.__ModuleLoader__.load`。这些在 0.4.0-rc.2 中均保留。
- 0.4 破坏性变更（`cordis-associate-colon`、`input-trigger`、`client-commands`、`cordis-std-timer`、`workspace-environment`、`tool-registry-selector`、`agent-request-finish-event`、`subagent-results` 等）本插件均未使用或已有等价写法，详见升级指南逐项核对。
- 验证（1.0.2 审计时基线）：`npm test` 546/546 通过、`node scripts/check.mjs` 退出 0；`lib/index.js` 注册 9 个工具与 3 个运行时技能；DSH 0.4.0-rc.2 隔离 profile 加载无告警、`/topicbar/api` 无凭据 401 / 带会话 Cookie 合法只读端点 200、客户端脚本经 combo URL 下载并通过 `node --check`。

### 3.1 安装与刷新

开发期优先用 DSH 插件管理器：

```text
plugin_manager action=install_bundle target=<本仓库绝对路径>
plugin_manager action=set_plugin target=dsh-topicbar enabled=true
```

隔离环境也可用：

```bash
dsh plugin add <本仓库绝对路径> --profile <profile>
```

客户端改动先构建，再刷新 DSH 页面：

```bash
node scripts/build-client.mjs
```

### 3.2 直接跑检查

```bash
npm test
node scripts/check.mjs
```

- `npm test` 是正确测试入口（`node --test tests/` 在 Node 24 会报错，这是已知现象）。
- `check.mjs` = `check-layers` + `check-structure` + `build-client` + `node --test` + `migrate-check` + `smoke`。它不启动 DSH，也不会访问外网。

### 3.3 数据目录

默认 `{DSH_HOME}/topicbar`：

```text
topicbar.db     主库（WAL 模式）
files/          内容寻址文件库
backups/        手动/每日备份
logs/           JSONL 日志（30 天保留）
exports/        导出临时文件
```

配置项 `dataDir` 可改。浏览器 profile 使用独立目录，不进入备份/导出。

## 4. 核心链路

### 4.1 HTTP / Agent 请求

```text
UI tbApi / Agent tool / 技能方法读取（/methods）
  → lib/api/router.js（owner、路由、envelope）
  → lib/app/*-service.js（校验、编排、DTO）
  → repositories / adapters / file store
```

错误统一 `TopicBarError`，HTTP 状态由 `statusForCode()` 映射；响应形状 `{ok,data,error}`。

### 4.2 热榜刷新（并联动领域）

```text
scheduler → runner
  → registry 取 adapter
  → 限速/冷却/超时/重试
  → adapter.hot(ctx)
  → normalizeRawItem
  → upsert content_items + content_item_sources
  → fetch_runs / metrics_snapshots / events
  → 热榜入库后 onItemsIngested(rows) → domainService.matchItems(rows, 'hot') 写 domain_items
```

单源失败隔离，不拖垮其他源；成功抓取会清理冷却。

### 4.3 搜索 / 阅读

- 公开源走 `lib/adapters/sources/search|read` 的 HTTP 实现。
- 登录态源走 `lib/adapters/sources/login` 的 `PageSession`，只调用页面只读接口或 DOM 提取。
- 未登录/登录墙统一 `NOT_LOGGED_IN` + `loginUrl`，不把登录页当成功。
- 搜索结果按 `content_hash` 折叠同内容，返回逐平台状态与失败原因。
- 收藏/阅读可带 `origin=own_article`，由 `profile.js` 校验（只接受 `general` / `own_article`）。

### 4.4 登录态与公开对标

- 每平台一个独立 profile；有头/无头互斥。
- 登录：打开有头窗口，用户手动扫码；轮询 DOM `status()`，成功后同步我的账号。
- 公开对标不需要登录：`public-benchmark.js` 用匿名 profile/HTTP 公开入口读取资料与作品，实际条数写入 `limitations`。
- 找对标：`lib/app/accounts/discover.js` 生成确定性候选并逐平台返回状态；候选是否 `addable` 由注入的 `parsePublicTarget` 决定（小红书等需带 token 的公开主页 URL）。
- 爆款拆解：`lib/app/accounts/analysis.js` 基于已同步作品统计并缓存到 `account_analyses`，TTL 7 天，账号同步后失效。
- 退出只清该平台 profile，不碰其他平台。

### 4.5 领域自动搜索（domainSearchScheduler）

```text
lib/index.js: domainSearchScheduler（默认每 30 分钟，初始延迟 5 分钟；
  options.domainSearchIntervalMs / domainSearchInitialDelayMs 可覆盖）
  → domainService.runAutoSearch()
  → 取到期且 auto_search=1 的领域（每领域 6 小时一次，单轮最多 3 个领域）
  → 逐领域搜索并按规则命中写 domain_items（unread）
  → 全局每日预算 domainSearch.dailyBudget（1–200，默认 60；内部键 domainSearchBudget）
  → 超预算记 skipped_budget 事件并停止；返回 {searched, used, budget, stopped}
```

`POST /domains/:id/refresh` 触发一次自动搜索轮次（只有到期且 `auto_search=1` 的领域参与）；`POST /domains/:id/backfill` 回填该领域关键词历史。

### 4.6 选题候选与思考上下文

- `GET /topics/candidates`：`lib/domain/candidates.js` 合并领域、升温、共振、对标、素材五类来源，按唯一键去重；`own_article` 不进 material 类；偏好 `hide` 硬优先。
- `GET /topics/context`：`lib/domain/ideation-context.js` / `ideation-service.js` 组装只读上下文（窗口内热点与信号、历史选题、我的历史文章、重叠/重复/已用、领域空白、词频）。**只读、不调模型、不自动建卡**。
- `GET /topics/:id/explain`：只读返回评分 v2 拆解、理由与 stale 判定；`POST /topics/rescore` 重算；`DELETE /topics/:id` 在解除证据引用后删除。
- `GET /methods`、`GET /methods/:name`：读取 `lib/skills/content/*.md` 的正文与描述。

### 4.7 运行时技能注册

```text
lib/index.js apply(ctx)
  → ctx.effect(() => registerSkillDefinitions(ctx), 'dsh-topicbar: skills')
  → ctx.inject(['skills'], registerInto)
  → skills.register({ name, description, source: 'runtime', provider: 'dsh-topicbar', content })
```

三个技能：`topicbar-topic-ideation`、`topicbar-topic-review`、`topicbar-benchmark-analysis`。不写 DSH 安装目录或用户技能目录，随插件 fiber 卸载自动移除。

## 5. 数据模型要点

- `content_items`：统一内容；`content_hash` 是内容指纹，`dedupe_group` 默认等于它。
- `content_item_sources`：内容↔来源多对多；热榜按组折叠时 `duplicate_count` 只按唯一 item 计。
- `materials`：素材；`material_fts` 支持全文检索；`materials.item_id` 对同一条目最多一条素材；`origin` 枚举 `general` / `own_article`（`idx_materials_origin`）。
- `topics` / `topic_evidence`：每条选题至少一条证据（触发器 `trg_evidence_min_one` 强制），`topic_evidence` 三态：`item`（内容条目）/ `material`（素材）/ `work`（对标作品：`accountId` + `workItemId` + `workRelation`），三选一。删除被证据引用的对标账号/作品抛 `CONFLICT`（`details.topicIds`）。
- `domains` / `domain_items` / `topic_domains`：领域（规则、平台、`auto_search`）、命中收件箱（`state`：unread/read/favorited/dismissed，唯一键幂等）、选题↔领域关联（`source` auto/manual）。索引 `idx_domain_items_item`、`idx_topic_domains_domain`、`idx_topics_created_at`。
- `creator_profile`：单行创作者画像；`account_analyses`：爆款拆解缓存（TTL 7 天，同步后删除/失效）。
- `accounts` / `account_works` / `account_snapshots`：账号资料、作品、按天快照。
- `fetch_runs` / `metrics_snapshots` / `events`：抓取留痕、指标、事件；只追加。
- `keyword_subscriptions` / `subscription_hits`：旧关键词订阅规则与收件箱，**已冻结保留**（新数据写 `domains`/`domain_items`，旧 `/subscriptions*` 路由保留一版 deprecated 兼容）。
- `creator_signals` / `preference_rules`：创作者显式行为账本与三态偏好规则（`boost`/`demote`/`hide`，`hide` 硬优先）。
- `settings`：运行期设置与冷却状态；`domainSearchBudget` 为内部设置键（`domainSearch.dailyBudget` 的持久化）。

完整 DDL 以 `lib/infra/sqlite/migrations/0001_init.sql`–`0007_topic_core.sql` 为准，汇总见 `docs/ARCHITECTURE.md` §5，产品语义见 `docs/PRD.md` §4/§5。

## 6. 迁移与备份

### 6.1 迁移

- 位置：`lib/infra/sqlite/migrations/NNNN_*.sql`；0007 起支持伴随钩子 `NNNN_<name>.backfill.mjs`。
- 启动时 `migrate.js` 按版本顺序执行，事务内执行，失败回滚并保留迁移前备份。
- 伴随钩子必须导出 `up(db)`（同步、幂等），与迁移在同一事务内执行；`schema_migrations.checksum = sha256(sql + 钩子源码)`，钩子或 SQL 被改动会导致 checksum mismatch 并拒绝启动。
- `0007_topic_core.backfill.mjs`：`backfillTopicDomains(db, { now })`，按启用的领域规则回填既有选题到 `topic_domains`（`source='auto'`），幂等。
- 迁移只增不改；改表/加字段/改索引必须新增文件并同步文档。
- `node scripts/migrate-check.mjs` 期望：首次应用 `[1,2,3,4,5,6,7]`、`status v7`、幂等重跑跳过 1..7、坏迁移回滚到 version 0；`scripts/smoke.mjs` 期望 `health.db.schemaVersion === 7`。

### 6.2 备份 / 恢复 / 导出

- 备份：`VACUUM INTO` 一致性快照；默认保留最近 7 份（按 mtime）。
- 导出 ZIP：`manifest.json` + `db/topicbar.db` + `data/*.jsonl` + `files/**`，全部 SHA-256 校验。
- 恢复/导入：staging 解包 → 限额/路径/哈希/行数校验 → staging 迁移 → `integrity_check` + `foreign_key_check` → 停写 → 原子替换；失败回滚保留原库。
- 导入只允许空库；恢复需 `confirm`。
- 恢复前先停服务，避免 SQLite `EBUSY`。
- UI、`scripts/export-verify.mjs` 和 `topicbar_settings` 都提供对应动作。

## 7. 测试与门禁

```bash
npm test
node scripts/check.mjs
node scripts/build-client.mjs
node scripts/export-verify.mjs --help
```

- 当前 **568 项测试 / 57 个文件**。`npm test`（即 `node --test`）是正确入口；`node --test tests/` 在 Node 24 会报错，这是已知现象，不要写入脚本或文档。
- 覆盖：领域与模板、领域服务与自动搜索/预算、候选池与查重、选题思考上下文与服务、评分 v2、找对标与爆款拆解、证据三态、技能注册与 `/methods`、迁移 v7 与回填钩子、仓储、适配器、HTTP/SSRF、浏览器、账号、备份、设置、去重/离线、客户端源码与重构回归。与本轮 v7 相关的测试文件包括：`api-v7`、`services-v7`、`tools-v7`、`repositories-v7`、`migration-v7`、`refactor-regressions`、`domain-profile`、`domain-service`、`domain-v2`、`profile-service`、`candidates`、`candidate-service`、`ideation-context`、`ideation-service`、`capability-service`、`accounts-discover`、`accounts-analysis`、`benchmark-analysis`、`skills`、`topic-v2`、`client-v7-ui`、`client-accounts-ui`（完整列表以 `tests/` 为准）。
- `check-layers` 检查依赖方向；`check-structure` 检查插件清单、零依赖、禁止 Cookie 读取/平台写操作、必需文件；`migrate-check` 验证迁移（期望 `[1..7]` 与 `status v7`）；`smoke` 用临时目录离线启动（期望 `schemaVersion=7`）。
- 新增源必须有 fixture 与离线契约测试；新 UI 必须有源码/行为测试；新增 API 必须同时有 HTTP 与工具测试；新工具 action 补 `tool-contract` 测试；新迁移补幂等与回填钩子测试；改技能正文补 `skills` 测试。
- 真实 UI 走查不跑在 `npm test` 里，但发版前必须按 `README` 的截图/页面流程实际走一遍；不要用「本地看了一眼」代替自动化门禁。

## 8. 常见任务

| 任务 | 步骤 |
|---|---|
| 新增热榜源 | 建 `lib/adapters/sources/<platform>/index.js` → 导出 descriptor → 在 `lib/adapters/sources/index.js` 注册 → 加 fixture/契约测试 → 在 `docs/PRD.md` 附录补源清单 |
| 新增公开搜索/阅读 | 不是新建目录：在 `lib/adapters/sources/search/index.js` 或 `lib/adapters/sources/read/index.js` 里加适配器对象与数组项，实现 `meta` + `search/read`（阅读适配器另需 `canHandle`）→ 加 fixture + 状态/错误测试 |
| 新增登录态能力 | 参考 `lib/adapters/sources/login/*`，只用 `PageSession` 只读能力；未登录返回 `NOT_LOGGED_IN`；补 fail-closed 守卫测试 |
| 加领域模板 | 改 `lib/domain/domain-templates.js` → 同步「发现 → 领域」新建面板与测试 `domain-service` / `domain-profile` |
| 改自动搜索或预算 | `lib/app/domain-service.js`（6h/≤3 领域/预算）+ `lib/domain/settings.js`（1–200 校验）+ `lib/index.js` 的 `domainSearchScheduler` 选项；补 `domain-service` / `settings` 测试 |
| 加候选来源 | `lib/domain/candidates.js` 生成与唯一键 → `lib/app/candidate-service.js` → `/topics/candidates` → 补 `candidates` / `candidate-service` 测试 |
| 加或改选题方法技能 | 在 `lib/skills/content/` 新增/修改 `.md` → `lib/skills/register.js` 的 `SKILL_NAMES`/`SKILL_DESCRIPTIONS` → 补 `skills` 测试与 `GET /methods` 断言 |
| 改评分口径 | `lib/domain/scoring.js`（v2 权重×归一化分量；空画像+空领域必须等于 v1）→ 补 `domain-v2` / `topic-v2` / `services-v7` 测试 |
| 改 API | `lib/api/router.js` 加路由 → 服务方法 + 参数校验 → `lib/tools/index.js` 对应 action → 前端 `tbApi` → 测试 |
| 改 UI | `client/src/index.js` → `node scripts/build-client.mjs` → `npm test`（含 `client-*.test.mjs`）→ 手动 1024/1440、明暗、空态/错误态 |
| 改 schema | 新迁移（+ 必要时 `NNNN_*.backfill.mjs` 幂等钩子）→ `repositories/` → `docs/ARCHITECTURE.md` DDL → `docs/PRD.md` 数据字典 → `migrate-check` + 全量测试 |
| 改备份 | `lib/infra/backup/data-manager.js` + `lib/app/data-service.js` + `tests/m6-2.test.mjs`，重点测失败回滚与空库拒绝 |
| 改设置/诊断 | `settings-service.js` / `diagnostics-service.js` + 设置页 + `tests/m6-3*.test.mjs` |

新增源的固定 checklist：适配器对象（`meta.id` 必须带平台前缀与 `.`）→ 注册数组 → fixture + 离线契约测试 → 如新增平台则同步 `lib/accounts/` / 客户端平台清单 / PRD 数量；热榜源还需要 `lib/adapters/sources/index.js` 的注册项。改完跑 `node scripts/check.mjs`。

## 9. 排查清单

1. **插件没出现**：`plugin_manager list_plugins` 看 `include:topicbar` 是否 active；检查 `client/dist/client.js` 是否存在；执行 `node scripts/build-client.mjs` 后刷新。
2. **启动失败**：看 `{dataDir}/logs/`；先跑 `node scripts/check.mjs`；若报 migration checksum mismatch，说明改了旧迁移 SQL 或伴随钩子，不要绕过，改用新迁移；再检查数据目录 ACL 与 SQLite 文件锁。
3. **热榜某源失败**：`GET /topicbar/api/sources` 看 `lastError`/冷却；单源可用 fixture 离线复现；不要先改全局超时。
4. **登录态不可用**：确认系统 Chrome/Edge；看 `BROWSER_UNAVAILABLE` / `NOT_LOGGED_IN`；有头窗口是否被关闭；profile 是否被其他进程占用。
5. **领域自动搜索不跑**：默认关闭；检查领域 `auto_search=1`、是否启用、6 小时间隔、单轮 ≤3 领域、全局每日预算 `domainSearch.dailyBudget`（默认 60）与 `domainSearchBudget` 内部键、`skipped_budget` 事件、调度器初始延迟 5 分钟；可调 `POST /domains/:id/refresh` 验证一轮。
6. **选题思考/方法不可用**：检查 `/topicbar/api/methods` 是否返回 3 个方法、`lib/index.js` 的 `ctx.effect(() => registerSkillDefinitions(ctx))` 是否执行、DSH skills 服务是否可用；`topics.context` 只读，不会自动建卡。
7. **找对标不可添加**：`addable=false` 表示 `parsePublicTarget` 未通过；补公开主页 URL（小红书需带 `xsec_token`）；平台若在能力矩阵无对标能力则显示「不支持」。
8. **对标分析过期**：`account_analyses` 缓存 7 天，账号同步后失效，点「重新分析」即可。
9. **恢复失败 EBUSY**：停 DSH 服务或释放 DB 连接后重试；失败会回滚，不要手工覆盖 DB。
10. **UI 旧代码**：客户端改动后没有构建或页面没刷新；先 `node scripts/build-client.mjs`。
11. **测试数变化**：`npm test` 输出为准；新增测试就更新文档中的总数，不要凭记忆。
12. **跨平台路径**：代码内统一 `path.join`/`node:path`，不要硬编码 `/`；Windows 命令用 `where`/`taskkill`。

## 10. 边界与风险

- 平台页面/接口会变；适配器失败进入冷却并显示，不绕过验证码，不伪造成功。
- 登录态依赖真实用户扫码；CI/无人环境只能测未登录路径。
- `rsshub.hot` 需要 `rsshubUrl`，未配置时失败是预期。
- 公开对标条数受平台限制，`limitations` 是契约，不可删。
- 只做选题、不做创作：不写正文/成稿文案，不发布不排期；不引入其他 agent/AI，插件不调模型、不联网调用 AI；`topics.context` 只读、不自动建卡。
- 领域自动搜索默认关闭；每领域 6 小时、单轮 ≤3 领域、每日预算 1–200（默认 60）是产品口径，不要用定时器绕过。
- 旧 `/subscriptions*` 路由只保留一版 deprecated 兼容，新功能一律走领域。
- 性能以你自己机器上用 `scripts/seed-perf.mjs` 复测为准；不要用开发机数据承诺低配环境结果。
- 只读边界是产品底线，不做任何平台写操作。

## 11. 交接检查

- [ ] `npm test` 全绿（568/568），`node scripts/check.mjs` 退出 0。
- [ ] `client/dist/client.js` 与 `client/src/index.js` 同步（`build-client` 后无 diff 噪音）。
- [ ] 数据目录可写且权限仅当前用户；备份/恢复在隔离目录演练一次。
- [ ] 读过 `docs/ARCHITECTURE.md` §1/§5/§10 与 `docs/PRD.md` §4/§5/§12。
- [ ] 知道 `lib/index.js` 是唯一装配点，新增服务/适配器/工具/技能都要在这里接线。
- [ ] 知道任何历史文档都可能过期；以当前代码、测试和 `README` 为准。

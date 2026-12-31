# 选题吧（TopicBar）开发指南

目标：让一个没参与过本项目的工程师在 10 分钟内知道**它是什么、代码从哪进、怎么跑、怎么验证、哪里最容易踩坑**。

## 0. 先读这 10 条

1. 这是一个 DSH 单插件，包名 `dsh-topicbar`，版本 `1.0.2`。
2. 它只做**本地、只读**的社媒选题工作台；不发布、不评论、不点赞。
3. 运行时零第三方依赖：只用 Node 24 内置模块，SQLite 用 `node:sqlite`，浏览器用系统 Chrome/Edge + CDP。
4. 所有平台内容统一为 `ContentItem`，单库 SQLite + 内容寻址文件库。
5. 入口链：`index.js` → `lib/index.js`（组合根）→ 服务 → 仓储/适配器。
6. UI 与 8 个 Agent 工具共用 `lib/app` 服务，不允许各写一套业务逻辑。
7. 数据目录默认 `{DSH_HOME}/topicbar`；卸载插件不删数据。
8. 改 schema 必须新增迁移，旧迁移只增不改；同时更新 `docs/ARCHITECTURE.md` 与 `docs/PRD.md` 数据字典。
9. 提交前至少跑：`node --test`、`node scripts/check.mjs`；改客户端还要 `node scripts/build-client.mjs`。
10. 当前基线：358/358 测试通过（32 个文件），schema v6（21 表），8 个 Agent 工具，`check.mjs` 与 `export-verify.mjs` 退出 0。

## 1. 它解决什么问题

内容创作者需要同时看热点、搜平台、读正文、存素材、拆对标账号、整理成可追溯的选题。TopicBar 把这条链路放进一个本地工作台：

**发现（热榜）→ 搜索/阅读 → 素材库 → 选题看板 → 对标账号/我的账号 → 导出/备份**

六个主页面 + 设置页；数据只在本机，随时可整库导出。

## 2. 代码地图

```text
index.js                    DSH host 入口，仅再导出 lib/index.js
lib/index.js                组合根：配置、DB、迁移、仓库、HTTP、限速、冷却、适配器、服务、路由、工具、调度器
lib/app/                    应用服务
  hot-service.js            热榜缓存/刷新/来源状态
  search-service.js         多源搜索、逐平台状态、内存缓存/排序分页
  read-service.js           公开阅读、条目详情、读后收藏
  library-service.js        素材库、标签/备注、批量、收藏、导出配合
  topic-service.js          选题、证据、四维评分、状态流转
  async-utils.js            纯 JS 超时辅助（无 node: 依赖）
  account-service.js        账号与对标薄门面，组合 accounts/（dto / self-sync / benchmark-sync / session-manager）
  data-service.js           备份/恢复/导入/导出/清理
  export-service.js         素材/选题 Markdown/JSON/ZIP
  settings-service.js       运行期设置、来源开关、冷却、诊断入口
  diagnostics-service.js    版本/DB/文件/源健康/运行记录/脱敏日志
lib/domain/                 纯函数：模型、错误、评分、去重、URL、ID、脱敏
lib/ports/                  实际使用的接口契约：source-port / account-port（其余实现见 infra、browser、sqlite）
lib/adapters/
  runner.js                 超时/重试/限速/冷却/归一化/upsert/留痕
  normalizer.js             RawItem → content_items 行
  sources/                  热榜、公开搜索/阅读、登录态搜索/阅读、NewsNow
lib/accounts/               8 平台账号适配器 + public-benchmark.js
lib/browser/                Chrome 发现、CDP、独立 profile、受控出口代理、进程清理
lib/infra/
  sqlite/                   DB、迁移（至 0006）、FTS、sql-utils.js、repositories
  http/client.js            SSRF 防护、固定 IP、重定向逐跳校验、代理
  backup/data-manager.js    VACUUM INTO、ZIP、staging、原子替换/回滚
  files/                    内容寻址文件库、ZIP、文本提取
  scheduler/interval-scheduler.js 单飞周期调度（backup/retention/autoSync 共用）
  logger.js / fs-permissions.js / redact 相关
lib/api/router.js           /topicbar/api，owner 校验，envelope
lib/tools/index.js          8 个 Agent 工具（末尾追加 topicbar_signals）
client/src/index.js         React UI（单文件组件函数 + 少量 hooks）
client/dist/client.js       构建产物，必须与源码同步
scripts/                    构建、门禁、冒烟、性能、导出 CLI
tests/                      node:test（32 个文件，358 项）
fixtures/                   离线契约样本
docs/                       PRD、架构、使用指南、开发指南
```

## 3. 本地运行

环境：支持 Windows、macOS 与 Linux；Node `^24.22.3 || >=26.13.1`，DSH `>=0.3.0-rc.5 <0.5.0-0`；登录态需要系统 Chrome/Edge。

### 3.0 DSH 0.4 兼容性（1.0.2）

- 审计目标：DSH **0.4.0-rc.2**（提交 `29eacede`）。`engines.dsh` 与 `dsh.engines.dsh` 均为 `>=0.3.0-rc.5 <0.5.0-0`，兼容性预检只读取 `engines.dsh`，0.4.0-rc.2 放行、0.5.0-rc.1 拒绝。
- 使用的 DSH API：`ctx.webServer.register({ kind: 'prefix', path: '/topicbar/api', auth: 'required', handler(req, res, peer) })`、`ctx.tools.register(...)`（8 个工具均含 `parameters` 与 `output.schema/render`）、`ctx.effect()`、`ctx.inject`、`ctx.slots` / `ctx.locale` 客户端注册、`window.__ModuleLoader__.load`。这些在 0.4.0-rc.2 中均保留。
- 0.4 破坏性变更（`cordis-associate-colon`、`input-trigger`、`client-commands`、`cordis-std-timer`、`workspace-environment`、`tool-registry-selector`、`agent-request-finish-event`、`subagent-results` 等）本插件均未使用或已有等价写法，详见升级指南逐项核对；未发现需要改运行代码的项。
- 验证：`npm test` 358/358 通过；DSH 0.4.0-rc.2 隔离 profile 加载无告警、8 个工具注册、`/topicbar/api` 无凭据 401 / 带会话 Cookie 合法只读端点 200、客户端脚本经 combo URL 下载并通过 `node --check`、真实浏览器侧栏面板与主视图正常。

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
node --test
node scripts/check.mjs
```

`check.mjs` = `check-layers` + `check-structure` + `migrate-check` + 离线 smoke。它不启动 DSH，也不会访问外网。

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

## 4. 四条核心链路

### 4.1 HTTP / Agent 请求

```text
UI tbApi / Agent tool
  → lib/api/router.js（owner、路由、envelope）
  → lib/app/*-service.js（校验、编排、DTO）
  → repositories / adapters / file store
```

错误统一 `TopicBarError`，HTTP 状态由 `statusForCode()` 映射；响应形状 `{ok,data,error}`。

### 4.2 热榜刷新

```text
scheduler → runner
  → registry 取 adapter
  → 限速/冷却/超时/重试
  → adapter.hot(ctx)
  → normalizeRawItem
  → upsert content_items + content_item_sources
  → fetch_runs / metrics_snapshots / events
```

单源失败隔离，不拖垮其他源；成功抓取会清理冷却。

### 4.3 搜索 / 阅读

- 公开源走 `lib/adapters/sources/search|read` 的 HTTP 实现。
- 登录态源走 `lib/adapters/sources/login` 的 `PageSession`，只调用页面只读接口或 DOM 提取。
- 未登录/登录墙统一 `NOT_LOGGED_IN` + `loginUrl`，不把登录页当成功。
- 搜索结果按 `content_hash` 折叠同内容，返回逐平台状态与失败原因。

### 4.4 登录态与公开对标

- 每平台一个独立 profile；有头/无头互斥。
- 登录：打开有头窗口，用户手动扫码；轮询 DOM `status()`，成功后同步我的账号。
- 公开对标不需要登录：`public-benchmark.js` 用匿名 profile/HTTP 公开入口读取资料与作品，实际条数写入 `limitations`。
- 退出只清该平台 profile，不碰其他平台。

## 5. 数据模型要点

- `content_items`：统一内容；`content_hash` 是内容指纹，`dedupe_group` 默认等于它。
- `content_item_sources`：内容↔来源多对多；热榜按组折叠时 `duplicate_count` 只按唯一 item 计。
- `materials`：素材；`material_fts` 支持全文检索；`materials.item_id` 对同一条目最多一条素材。
- `topics` / `topic_evidence`：每条选题至少一条证据，`item_id` 或 `material_id` 恰一。
- `accounts` / `account_works` / `account_snapshots`：账号资料、作品、按天快照。
- `fetch_runs` / `metrics_snapshots` / `events`：抓取留痕、指标、事件；只追加。
- `keyword_subscriptions` / `subscription_hits`：关键词订阅规则与幂等命中收件箱（受 `cleanupCache` 保护）。
- `creator_signals` / `preference_rules`：创作者显式行为账本与三态偏好规则（`boost`/`demote`/`hide`，`hide` 硬优先）。
- `settings`：运行期设置与冷却状态。

完整 DDL 以 `lib/infra/sqlite/migrations/0001_init.sql`–`0006_subscriptions_and_feedback.sql` 为准，汇总见 `docs/ARCHITECTURE.md` §5，产品语义见 `docs/PRD.md` §4/§5。

## 6. 迁移与备份

### 6.1 迁移

- 位置：`lib/infra/sqlite/migrations/NNNN_*.sql`。
- 启动时 `migrate.js` 按版本顺序执行，事务内执行，失败回滚并保留迁移前备份。
- 迁移只增不改；改表/加字段/改索引必须新增文件，并同步文档。
- `node scripts/migrate-check.mjs` 可在空库/旧库上验证。

### 6.2 备份 / 恢复 / 导出

- 备份：`VACUUM INTO` 一致性快照；默认保留最近 7 份（按 mtime）。
- 导出 ZIP：`manifest.json` + `db/topicbar.db` + `data/*.jsonl` + `files/**`，全部 SHA-256 校验。
- 恢复/导入：staging 解包 → 限额/路径/哈希/行数校验 → staging 迁移 → `integrity_check` + `foreign_key_check` → 停写 → 原子替换；失败回滚保留原库。
- 导入只允许空库；恢复需 `confirm`。
- 恢复前先停服务，避免 SQLite `EBUSY`。
- UI、`scripts/export-verify.mjs` 和 `topicbar_settings` 都提供对应动作。

## 7. 测试与门禁

```bash
node --test
node scripts/check.mjs
node scripts/build-client.mjs
node scripts/export-verify.mjs --help
```

- 355 项测试覆盖领域、信号聚合/趋势/订阅、三态偏好、仓储、迁移（v6 / 21 表）、适配器、HTTP/SSRF、浏览器、账号、备份、设置、去重/离线、客户端源码与重构回归。
- `check-layers` 检查依赖方向；`check-structure` 检查插件清单、零依赖、禁止 Cookie 读取/平台写操作、必需文件；`migrate-check` 验证迁移；`smoke` 用临时目录离线启动。
- 新增源必须有 fixture 与离线契约测试；新 UI 必须有源码/行为测试；新增 API 必须同时有 HTTP 与工具测试。
- 真实 UI 走查不跑在 `node --test` 里，但发版前必须按 `README` 的截图/页面流程实际走一遍；不要用「本地看了一眼」代替自动化门禁。

## 8. 常见任务

| 任务 | 步骤 |
|---|---|
| 新增热榜源 | 建 `lib/adapters/sources/<platform>/index.js` → 导出 descriptor → 在 `lib/adapters/sources/index.js` 注册 → 加 fixture/契约测试 → 在 `docs/PRD.md` 附录补源清单 |
| 新增公开搜索/阅读 | 不是新建目录：在 `lib/adapters/sources/search/index.js` 或 `lib/adapters/sources/read/index.js` 里加适配器对象与数组项，实现 `meta` + `search/read`（阅读适配器另需 `canHandle`）→ 加 fixture + 状态/错误测试。`canHandle` 与 ctx 字段目前不在 `source-port.js` 强制校验，以 `lib/app/read-service.js`、`lib/app/search-service.js` 的真实调用为准（见 `docs/ARCHITECTURE.md` §3.2C） |
| 新增登录态能力 | 参考 `lib/adapters/sources/login/*`，只用 `PageSession` 只读能力；未登录返回 `NOT_LOGGED_IN`；补 fail-closed 守卫测试 |
| 改 API | `lib/api/router.js` 加路由 → 服务方法 + 参数校验 → `lib/tools/index.js` 对应 action → 前端 `tbApi` → 测试 |
| 改 UI | `client/src/index.js` → `node scripts/build-client.mjs` → `node --test tests/client-*.test.mjs` → 手动 1024/1440、明暗、空态/错误态 |
| 改 schema | 新迁移 → `repositories/` → `docs/ARCHITECTURE.md` DDL → `docs/PRD.md` 数据字典 → `migrate-check` + 全量测试 |
| 改备份 | `lib/infra/backup/data-manager.js` + `lib/app/data-service.js` + `tests/m6-2.test.mjs`，重点测失败回滚与空库拒绝 |
| 改设置/诊断 | `settings-service.js` / `diagnostics-service.js` + 设置页 + `tests/m6-3*.test.mjs` |

新增源的固定 checklist：适配器对象（`meta.id` 必须带平台前缀与 `.`）→ 注册数组 → fixture + 离线契约测试 → 如新增平台则同步 `lib/accounts/` / 客户端平台清单 / PRD 数量；热榜源还需要 `lib/adapters/sources/index.js` 的注册项。改完跑 `node scripts/check.mjs`。

## 9. 排查清单

1. **插件没出现**：`plugin_manager list_plugins` 看 `include:topicbar` 是否 active；检查 `client/dist/client.js` 是否存在；执行 `node scripts/build-client.mjs` 后刷新。
2. **启动失败**：看 `{dataDir}/logs/`；先跑 `node scripts/check.mjs`；检查数据目录 ACL 与 SQLite 文件锁。
3. **热榜某源失败**：`GET /topicbar/api/sources` 看 `lastError`/冷却；单源可用 fixture 离线复现；不要先改全局超时。
4. **登录态不可用**：确认系统 Chrome/Edge；看 `BROWSER_UNAVAILABLE` / `NOT_LOGGED_IN`；有头窗口是否被关闭；profile 是否被其他进程占用。
5. **恢复失败 EBUSY**：停 DSH 服务或释放 DB 连接后重试；失败会回滚，不要手工覆盖 DB。
6. **UI 旧代码**：客户端改动后没有构建或页面没刷新；先 `node scripts/build-client.mjs`。
7. **测试数变化**：`node --test` 输出为准；新增测试就更新文档中的总数，不要凭记忆。
8. **跨平台路径**：代码内统一 `path.join`/`node:path`，不要硬编码 `/`；Windows 命令用 `where`/`taskkill`。

## 10. 边界与风险

- 平台页面/接口会变；适配器失败进入冷却并显示，不绕过验证码，不伪造成功。
- 登录态依赖真实用户扫码；CI/无人环境只能测未登录路径。
- `rsshub.hot` 需要 `rsshubUrl`，未配置时失败是预期。
- 公开对标条数受平台限制，`limitations` 是契约，不可删。
- 性能以你自己机器上用 `scripts/seed-perf.mjs` 复测为准；不要用开发机数据承诺低配环境结果。
- 只读边界是产品底线，不做任何平台写操作。

## 11. 交接检查

- [ ] `node --test` 全绿，`node scripts/check.mjs` 退出 0。
- [ ] `client/dist/client.js` 与 `client/src/index.js` 同步（`build-client` 后无 diff 噪音）。
- [ ] 数据目录可写且权限仅当前用户；备份/恢复在隔离目录演练一次。
- [ ] 读过 `docs/ARCHITECTURE.md` §1/§5/§10 与 `docs/PRD.md` §4/§5/§12。
- [ ] 知道 `lib/index.js` 是唯一装配点，新增服务/适配器都要在这里接线。
- [ ] 知道任何历史文档都可能过期；以当前代码、测试和 `README` 为准。

# dsh-topicbar 以选题为核心的架构重构方案（评审稿 v7）

- 基线：`dsh-topicbar` `7f7c399`（v1.0.2，2026-12-31 已同步最新 `origin/main`）
- 参照物：`spacewrite` 0.26.0 实操视频（附件 `PixPin_2026-12-30_13-52-02.mp4`，40091412 bytes）及其官网 <https://spacewrite.app/#top>；视频信息与官网冲突处以视频实操为准；辅以视频中程序包（`app.asar` 解包，`package.json` 版本 0.27.0）核对本地数据目录、MCP 工具与 Agent 清单。**0.26.0（视频）与 0.27.0（包）事实分版本标注**。
- 交付物：本方案文档；**本方案不包含任何代码改动**
- 评审：v1 未通过（8 P0、3 P1/P2）→ v2 未通过（7 P0、4 P1、3 P2）→ v3 未通过（1 P0、4 P1、3 P2）→ v4 未通过（1 P0、3 P1、2 P2）→ v5 通过（2 条非阻断建议）→ v6 按用户新要求（`m00693`：Agent 结合热点与历史选题做选题思考，技能不能完全抛弃）补充选题思考与选题技能（未通过：4 P0、3 P1/P2）→ v7 按第 6 轮评审意见修订（4 P0、3 P1/P2 逐条闭合），v1→v2 见附录 D，v2→v3 见附录 E，v3→v4 见附录 F，v4→v5 见附录 G，v5→v6 见附录 H，v6→v7 见附录 I；第 7 轮评审通过（3 条非阻断建议）
- 修订要点（v5）：自动搜索到期条件统一为 `last_attempt_at`；每日预算持久化到 settings 并补重启测试；`domainIds` 变更触发评分重算；HTTP `/signals/suggestions` 保留旧实现旧 DTO；discover 平台状态给出 SearchService 原始状态映射表；证据删除措辞统一为仅删父行
- 修订要点（v6）：新增「选题思考（Agent 驱动）」闭环与 **3 个 DSH 运行时技能**（核心 `topicbar-topic-ideation` 选题思考技能，另 `topicbar-topic-review`、`topicbar-benchmark-analysis`）；`materials` 增列 `origin/platform/published_at` 承载「我的历史文章」；`topicbar_topics` 增只读 `context` 动作（热点候选 + 历史选题 + 我的历史文章 + 确定性重叠/空白提示）；`topicbar_library` 增可选增量参数；方法页/选题页增选题思考入口与提示词；边界、风险、迁移、路线与验收同步
- 修订要点（v7）：统一「选题工作标题（选题名）可由 Agent 建议并写入 `topics.title`，不得生成成稿标题/标题文案」口径（0.4、1.1、5.1、5.3、5.7、8、12）；`topics.context` 内部固定 `includeUsed=true` 取候选并标 `duplicate`；候选查重与 context 重叠统一为 Domain 纯函数 `overlapScore`（Dice `2×交集/(|A|+|B|)`，空集 0），关系判定按 `duplicate → extension → fresh` 短路并明确 `[0.2, 0.6)` 边界；`usedAt` 由 `topic.status` 事件派生（无则 null）；补齐素材新字段在 LibraryService/ReadService/仓储/工具/API 的全链路落位；`domainSearch.dailyBudget` 入 settings 白名单并与内部计数键 `domainSearchBudget` 分离；`context` DTO 统一 `scoreTotal`、分区/总 `truncated` 与 `ownArticleLimit` 全局上限口径

---

## 0. 结论先行

1. **spacewrite 的本质**是「本地文件为真源的创作工作台」：它自己不做模型，而是把平台能力做成可插拔插件、把创作方法做成技能（Skill）文件、把执行外包给外部 Agent（CLI/MCP），用界面承载热点/对标/收藏/账号/技能/插件配置。它的强项是**把上下文文件化、能力插件化、判断外包**。
2. **dsh-topicbar 的现状**是「本地只读社媒选题工作台」，已具备热榜、搜索、阅读、素材库、选题看板、对标、我的账号与 8 个 DSH 工具，但**选题核心链路仍不完整**：没有「创作者定位」，没有「关注领域」这一第一等公民，选题生成只是把素材标题克隆成卡片，对标只能手动添加且不能拆解，评分只含关键词命中+跨平台多样性且不可解释。
3. **改造主线**：把「选题」从一个页面升级为一条**可解释、可复核、可交接的闭环**——定位（我是谁/关注什么领域/主投平台）→ 领域流与信号 → 候选池（含对标爆款、共振、升温、未用素材）→ 证据化选题卡（四维评分 v2 + 事实型「为什么适合你」+ 选题简报）→ 决策与归档 → 导出交接。
4. **五方面取舍一句话**：素材（借鉴，适配为 SQLite+文件库并补素材包导出，并可标记「我的历史文章」）、热点（借鉴「领域」并统一承载现有关键词订阅）、账号（借鉴「找对标+拆解」，适配为确定性聚合，账号作品作为历史文章输入）、技能（**保留并强化为 3 个 DSH 运行时技能**，核心是选题思考技能，只讲选题方法）、Agent（**舍弃** spacewrite 的对话/外部 CLI/MCP，只保留 DSH 工具、提示词交接与 DSH 会话中现有 Agent 按技能做选题思考）。
5. **红线**：不包含任何创作功能（不写正文、成稿标题、标题文案、文案、封面、脚本、发布；选题卡的工作标题是选题名，不属于成稿标题）；不引入其他 Agent 或 AI（不接 CLI Agent、不建对话、不配模型/API Key、不调 LLM/ASR/OCR/Embedding）；只沿用 DSH 已有的模型（用户在 DSH 会话中配置的模型）与能力（工具注册、技能注册、Web 插件页、插件管理）。

---

## 1. 任务、约束与需求澄清

### 1.1 硬性约束

| 约束 | 本方案的处理 |
|---|---|
| 不做创作 | 选题卡止步于「选题简报」：工作标题、建议角度、目标读者、平台、证据、评分、理由、建议形式/篇幅/下一步（全部固定枚举 + 事实计数）。不生成正文/文案/成稿标题/标题文案/标题改写/封面/配图/脚本/发布；**选题工作标题（选题名）允许由 Agent 按选题技能建议、用户确认后写入 `topics.title`**；不提供任何创作类方法或技能 |
| 不引入其他 agent 和 AI | 不内嵌对话、不接 CLI Agent、不做 MCP Server、不配置模型/API Key、不调用任何 LLM/ASR/OCR/Embedding/生图接口；所有统计、匹配、打分、拆解为确定性纯函数；所有定性判断由 DSH 会话中的既有模型完成 |
| 适配而非照搬 | 逐项对照 spacewrite 的五个方面与架构分体，明确「可借鉴 / 需适配 / 应舍弃」三类（第 4 节），每项都给出 dsh 语境下的重新设计 |

### 1.2 需求澄清情况

已通读任务说明、附件视频、`docs/PRD.md`、`docs/ARCHITECTURE.md`、`docs/DETAIL.md`、`NOTES.md` 与当前源码。任务书对目标、边界、验收标准描述完整，**不存在必须中断追问才能继续的未决需求**，因此未触发 `grill me`。方案中涉及破坏性变更与库表迁移的决策点列在第 12 节「待用户确认」，实施前需用户点头，不影响本方案的评审。

---

## 2. spacewrite 逆推结论

> 证据来源：视频 16 张接触表（每 30 秒一帧）与 17 张高清关键帧逐帧辨识（`0.26.0`）；`app.asar` 解包后的 `out/main/index.js`、`mcpBridge.js`、`package.json`（`0.27.0`）；视频中本地数据目录的目录树。两版本事实分别标注。

### 2.1 产品形态与架构分体

spacewrite 是 Electron 桌面应用（`package.json`：`spacewrite` / `SpaceWrite` 0.27.0，主进程 `out/main/index.js`，依赖 `sherpa-onnx-node` 做本地语音转写、`pinyin-pro`），定位一句话写在它自己的 description 里：**「热点、对标账号、收藏同步和链接解析汇成素材，视频出字幕；Skill 库；稿件交给 Agent 写」**。

它的架构可以拆成六层，核心是**「文件即接口」**：

| 层 | 形态 | 关键事实 |
|---|---|---|
| 数据层 | 本地目录（非中心数据库） | `materials/<MMdd-平台-标题>/{content.md,text.md,transcript.json,image-text.json,meta.json,images/}`；`hot/topics/<领域>/posts.json` + 封面缓存；`accounts/<平台-账号>/{account.json,covers/,analysis.md}`；`finds/`（Agent 找到的对标候选）；`skills/<名称>/{SKILL.md,meta.json,source/}`；`drafts/`。Agent 直接读写这些文件，UI 读同一份文件 |
| 能力层（插件） | 插件注册中心 | 每插件声明平台/能力/认证方式/单价/权限：内置官方采集（小红书、公众号、抖音、X）、热榜聚合（今日热榜等）、付费第三方 API（TikHub、redfox、guaikei 等）、笔记（飞书/Notion/flomo）、发布（公众号/抖音等）；设置→插件页按平台展示卡片、状态与开关 |
| 方法层（技能） | Skill 库 | 内置技能库（视频技能页可见，覆盖写法、定位、标题、脚本、封面、视频、信息图等）+ 从 GitHub 安装；技能是 Markdown 方法文件，可被 Agent `list_skills/get_skill` 读取；Agent 明确说「方向判断来自你装的写作 Skill 集合」 |
| 执行层（Agent） | 内置对话 + 外部 Agent + MCP | 内置 Agent（多轮、历史、任务、Ctrl K 跳转）；可接外部 CLI Agent（设置→AI 可见 Codex、WorkBuddy、Kimi Code、MiniMax Code 等入口；0.27.0 包内可检出 16 个 Agent 标识，含 `codex-cli`、`claude-code`、`kimi-code`、`deepseek-harness`、`gemini-cli`、`opencode`、`qwen-code`、`cursor-agent`、`codebuddy`、`trae`、`zed` 等）；**MCP 暴露 33 个可调用工具**（视频 0.26.0 设置→MCP 页显示「可调用的功能 33」；0.27.0 包 `out/main/index.js` 中 `mcp.<name>` 工具键 33 个：`add_image_task`、`add_materials`、`check_creators`、`collect`、`collect_ways`、`complete_task`、`create_draft`、`edit_draft`、`get_account`、`get_draft`、`get_hot`、`get_material`、`get_skill`、`get_task`、`group_stats`、`list_accounts`、`list_drafts`、`list_materials`、`list_plugins`、`list_skills`、`list_tasks`、`mark_published`、`my_posts`、`read_doc`、`save_check`、`save_doc`、`save_draft`、`save_limits`、`save_picture`、`save_skill`、`search_creators`、`search_docs`、`update_task`；其中大量为创作/发布/任务工具）；**自身不配模型**，设置里只放 CLI 与 API Key 连接 |
| 界面层 | 导航 7 项 | Agent / 插件·技能 / 热点 / 对标 / 收藏 / 账号 / 创作（绑定文件夹）；设置含账号、通用、AI、MCP、组件、存储、关于 |
| 商业层 | 账号/订阅/更新 | 登录账号、兑换码、订阅、匿名统计、自动更新（视频中未激活） |

**分体要点**：数据（文件）↔ 能力（插件）↔ 方法（技能）↔ 执行（外部 Agent）四者互相解耦；产品只提供**上下文、工具与界面**，模型与额度借用外部 Agent；平台「读」与「写/发布」权限分离（发布需单独业务授权）。

### 2.2 素材管理

- **统一入口**：`add_materials` 从链接、平台收藏、本地文件收进素材；收藏页支持「粘贴链接」直接解析，也支持「从我的账号同步收藏」（小红书/公众号/抖音/X 登录态）。
- **素材即目录**：每个素材一个目录，正文 `content.md`、纯文本 `text.md`、元数据 `meta.json`、图片 `images/`；视频素材额外产出 `transcript.json`（本地 ASR，sherpa-onnx）与 `image-text.json`（OCR）。设置→组件页（视频 0.26.0，`sheet_09`）可见本地组件与体积：浏览器内核约 1.35 GB、视频/播客转文字约 160 MB、图片文字识别约 31 MB、读 YouTube 字幕约 24 MB。这些是**给 Agent 直接读的上下文单位**。
- **读写分离**：`list_materials/get_material` 给 Agent 读；UI 素材列表/详情展示同样文件；「素材用于创作」是下游 Agent 的事。`list_materials` 的说明写明：不带 `search` 只列用户收藏的，`notFavorite` 过滤未收藏条目。
- **成本透明**：`collect_ways` 返回每种采集方式的来源与价格（官方登录态、热榜、付费 API 分开标价），且说明「只是查价，不采集、不花钱」。

### 2.3 热点管理

- **双轨**：`热榜`（多源 rank 列表，可「从今日热榜添加」来源）与 `领域`（自定义领域标签 + 关键词，如 AI / 财经 / 情感 / 设计；跨内容平台近 7 天搜索，结果缓存到 `hot/topics/<领域>/posts.json`，封面本地缓存）。
- **领域可维护**：新建领域（名称 + 关键词）、领域详情、开关「自动更新领域」、按平台/领域筛选、卡片/列表视图、按最新/热度排序、单条收藏进素材。
- **选题衔接**：热点页提供「把热点给 Agent 做选题」——把当前筛选的热点/领域条目交给 Agent，由 Agent 产出选题（视频中 Agent 给出热点来源、为什么适合、建议角度与下一步）。
- **判断依据**：Agent 做选题时会读「我的账号」（方向/数据）+ 素材 + 对标 + 已装技能，而不是只看热度。

### 2.4 账号管理

- **我的账号**：小红书、公众号、抖音、X 扫码/登录态接入；同步资料、作品、收藏；作用有两个：让 Agent 知道「我在讲什么、数据怎么样」，以及把收藏同步成素材。
- **对标账号**：两种添加方式——粘贴主页链接/handle，或「让 Agent 帮你找对标」三步法：①输入自己的账号 → ②复制提示词发给 Agent（Agent 调 `check_creators`/`search_creators` 核实候选并写 `finds/`；`check_creators` 说明为「读博主主页核实：粉丝、最近 20 条作品、点赞中位数、近 30 天发了几条」）→ ③挑选添加。**添加对标弹窗（视频 0.26.0）显示「采集最近 100 条，最多 100」**，部分平台提示需填 API Key；存 `accounts/<平台-账号>/{account.json,covers/,analysis.md}`，展示资料、作品、爆款（按中位数倍数）、趋势。
- **只读与边界**：公开主页读取无需登录；平台风控/登录失效有明确状态；写操作（发布）是独立授权能力，不属于账号采集。

### 2.5 技能管理

- **形态**：`skills/<名称>/` 下 `SKILL.md`（方法正文）+ `meta.json` + 可选 `source/`；内置技能库（视频技能页可见多项）+ GitHub 安装；技能页支持分类筛选、详情、启用/卸载。
- **分类**：写法、定位、标题、脚本、封面、视频、信息图、配图等——**绝大多数是创作方法**；技能本身不含模型，只是给 Agent 读的指令文件。
- **双重作用**：既是 Agent 执行创作时的操作手册，也是 Agent 判断「这个账号方向是什么」的输入信号（视频中 Agent 原话大意：方向判断来自你装的写作 Skill 集合）。

### 2.6 Agent 管理

- **内置 Agent**：对话页（历史会话、任务、Ctrl K 跳转、模型/Agent 选择），可直接读本地素材/热点/对标/技能，输出选题或稿件。
- **外部 Agent**：设置→AI 里接入本机 CLI Agent（Codex、WorkBuddy、Kimi Code、MiniMax Code 等，包内可检出 16 个标识），或填模型 API（provider/Base URL/API Key）；「连接你的 Agent，沿用它的账号和额度」。
- **MCP 桥**：`out/main/index.js` 暴露 33 个 `mcp.<name>` 工具，任何支持 MCP 的 Agent 都能读素材、查热点、找对标、读写文档、存草稿、标记发布、建生图任务；`mcpBridge.js` 本身只是 stdio ↔ 命名管道的桥接启动器（创建命名管道、拉起带 `--mcp-pipe` 的子进程并转发 stdin/stdout），**不含工具清单**。
- **Agent 只做执行**：产品不训练、不自带模型；Agent 的失败有容错与任务记录；Agent 的产出落在 `drafts/` 或文档插件里。

### 2.7 流程方法

```
新手引导（身份 → 连接 Agent）
  → 配能力（插件：平台/热榜/文档/发布，看单价与认证）
  → 接我的账号（扫码，同步作品/收藏）
  → 装技能（按创作环节挑方法）
  → 看热点 / 领域流 / 搜索，收藏成素材
  → 找对标（Agent 候选 → 确认添加 → 看作品与 analysis.md）
  → 把热点/素材/账号/对标交给 Agent 出选题（来源 + 为什么适合 + 角度 + 下一步）
  → 交创作（draft/发布，本产品只做交接与记录）
```

### 2.8 可迁移的设计手法

1. **上下文文件化**：Agent 直接读开放格式文件，界面与 Agent 共享同一真源。
2. **能力插件化**：平台/来源声明能力、认证、健康与单价，界面按能力渲染；未接入显示原因而非假装可用。
3. **方法技能化**：把「怎么做」写成 Markdown 方法，Agent 按需读取，方法不含模型、可替换。
4. **判断外包**：产品只做采集、整理、统计与界面，定性判断交给外部 Agent；因此没有 AI 也能跑通「选题建议」。
5. **可解释选题**：每条选题都带热点来源、为什么适合你（账号方向/读者/素材/对标）、建议角度与下一步，而不是一个分数。
6. **引导式上手**：先问身份再谈配置，降低首启门槛。

### 2.9 spacewrite 中与「专注选题」无关的部分

创作与发布全链路（稿件/草稿/排版/封面/生图/视频脚本/发布/绑定创作文件夹）、技能市场里的创作类技能、任务与聊天、外部 Agent 与 MCP、商业账号/订阅/兑换码/匿名统计/自动更新、付费第三方 API、本地 ASR/OCR/转写模型、文档插件（飞书/Notion/flomo）——这些都不进入 dsh-topicbar。

---

## 3. dsh-topicbar 现状（基线 `7f7c399` / v1.0.2）

### 3.1 能力盘点

| 域 | 现状 | 代码锚点 |
|---|---|---|
| 热榜 | 57 路（原生 16 + NewsNow 41），缓存查询/刷新/来源状态，30 分钟调度，单源超时与重试 | `lib/app/hot-service.js:10`，`lib/adapters/hot/` |
| 搜索 | 17 个可搜平台（11 公开 + 6 登录态），逐平台状态 | `lib/adapters/search/`，`lib/app/search-service.js` |
| 阅读 | 21 个来源（12 公开 + 9 登录态），阅读抽屉、Markdown 渲染、收藏 | `lib/adapters/read/`，`lib/app/read-service.js` |
| 素材库 | 文本/链接/文件（SHA-256 内容寻址）、标签、备注、FTS5、批量、导出 Markdown/JSON/ZIP | `lib/app/library-service.js:42`，`lib/app/export-service.js:109` |
| 选题 | 五列看板（idea/researching/ready/used/archived）；至少 1 条证据（item 或 material，素材侧 `ON DELETE RESTRICT`）；四维评分 0.35/0.25/0.25/0.15；关键词；导出 | `lib/app/topic-service.js:144`，`lib/domain/scoring.js:37`，`lib/infra/sqlite/migrations/0003_topic_evidence_restrict.sql` |
| 选题生成 | `generate` 只是把素材标题克隆为选题卡（标题=素材标题或加前缀，角度/受众为空，理由为固定模板） | `lib/app/topic-service.js:435-463` |
| 灵感/偏好 | 灵感参考面板（共振簇/升温/偏好）、三态偏好规则（boost/demote/hide）、行为账本（save/adopt/edit/tag/mark_used/dismiss） | `lib/domain/preferences.js:8-20`，`lib/app/signal-service.js:409` |
| 信号 | 跨平台共振簇（加权 Dice 聚类）、升温（momentum）、采集质量报告、关键词订阅推送收件箱（TrendRadar 规则、回填、状态） | `lib/domain/signals.js:82,203,329,378`，`lib/app/subscription-service.js` |
| 对标 | **公开读取 7 个平台入口**，实际能力：bilibili 资料+作品（≤20，匿名偶发 12）、weibo 资料+约 10 条、douyin 资料+首屏约 8 条、x 资料+受上游波动；xiaohongshu 需 `xsec_token`；zhihu/wechat 公开不可用（`PLATFORM_LIMITED`）；kuaishou 仅登录态且不在对标平台列表。手动加 URL/handle，作品/爆款/趋势快照 | `lib/accounts/public-benchmark.js:12-22`，`lib/accounts/index.js:77-86`，`lib/app/account-service.js` |
| 我的账号 | **8 平台登录态**（bilibili/zhihu/weibo/xiaohongshu/douyin/x/wechat/kuaishou）；其中 bilibili/zhihu/weibo/xiaohongshu/douyin/x 有资料/作品同步实现，wechat/kuaishou 为 generic 仅登录态检测（`profile:false, works:false, favorites:false`）；**收藏同步代码路径存在（`self-sync.js:178-183` 写 `account_works(relation='favorite')`）但当前无适配器声明 `favorites:true`，实际未生效，也不进素材库**；冷却 | `lib/accounts/index.js:77-86`，`lib/accounts/generic.js:23-40`，`lib/app/accounts/self-sync.js:150-200` |
| 工具 | 8 个 DSH 工具：settings/hot/search/read/library/topics/accounts/signals | `lib/tools/index.js:54,111,148,177,196,261,306,346` |
| 界面 | 单文件 React 客户端，7 页：发现/搜索/素材/选题/对标/账号/设置；`NAV_ITEMS` 在 1076，页面分发在 3828-3860 | `client/src/index.js:1076,3828-3860` |
| 存储 | SQLite（WAL，schema v6，21 表）+ 文件内容寻址；备份/恢复/保留/导入导出；`cleanupCache` 仅保护素材、选题证据、账号作品与 `subscription_hits`（`lib/infra/backup/data-manager.js:283-299`）；`topics(created_at)` 无索引（0001–0006 未建，而 `lib/infra/sqlite/repositories/topics-repository.js:23-29` 持续按其过滤排序） | `lib/infra/sqlite/migrations/0001-0006` |
| 测试 | **33 个测试文件**（含 tool-contract、migration、v2-signals） | `tests/` |

### 3.2 与「选题核心」的差距

1. **没有创作者定位**：没有「我是谁、写给谁看、主投哪些平台、关注哪些领域」的实体。选题的 `audience` 只是一个可空文本字段，评分与理由都不读它。
2. **没有领域这一第一等公民**：热点按来源/平台/分类组织；关键词订阅是规则字符串 + 收件箱；跨平台共振/升温是情报指标。三者没有统一成「我关注的领域」，也不与选题画像联动。
3. **选题生成名不副实**：`generate` 是素材标题克隆，不做候选聚合、不做查重、不产出「为什么适合你」。
4. **评分口径窄且不可解释**：v1 相关度 = 关键词命中占比 + 跨平台多样性（`min(20, (平台数-1)×10)`，`lib/app/topic-service.js:162-165`）；竞争度只看同关键词近 7 天内容数（`competitionScore(max(0, sameKeyword-1))`）；没有画像/领域/平台匹配，没有拆解数据，用户看不出分怎么来的。
5. **对标只能手动加，且不能拆解**：没有「按领域/关键词找对标候选」的确定性聚合；没有爆款主题/标题词/互动中位数/发布节奏的拆解；对标作品不能作为选题证据。
6. **我的账号没有用于选题**：账号只同步资料/作品（收藏同步实际未生效），没有「方向基线」（近期主题、查重、与候选的重复/延续判断）。
7. **没有选题方法与选题思考链路**：DSH 有技能机制，但插件没有把「怎么做选题」沉淀为可被 DSH Agent 读取的选题技能；插件也没有为 Agent 整理「热点 + 历史选题 + 自己的历史文章」的思考上下文（当前工具只能零散查热榜/素材/账号），用户只能自己在对话里描述。
8. **能力不可见**：来源/搜索/阅读/账号/对标分散在设置与各页，缺少一张「来源 → 能力/认证/健康/开关」的总览。
9. **引导缺失**：首次打开直接面对 57 路热榜，没有「先定方向和领域」的路径。

### 3.3 必须保留的架构资产

- 分层规则：Interface → Application → Domain；Application 依赖 Port；Domain 零 I/O 纯函数；UI 与工具不直接碰 SQLite/适配器（`docs/ARCHITECTURE.md`）。
- 零第三方依赖、本地只读、开放格式、可备份导出（`PRD` 的 100 年 12 条硬规则）。
- 来源适配器契约、限速/冷却/并发守卫、诊断与保留策略。
- 8 个 DSH 工具的契约测试（`tests/tool-contract.test.mjs`）与 schema 迁移测试。

---

## 4. 逐项对照：可借鉴 / 需适配 / 应舍弃

### 4.1 可借鉴（概念直接借用，按 dsh 语境落地）

| # | 借鉴项 | spacewrite 做法 | dsh-topicbar 落地 |
|---|---|---|---|
| B1 | 领域作为热点第一公民 | 领域标签+关键词，跨平台近 7 天热点流，自动更新开关 | 新增 `domains` 实体（名称 + TrendRadar 规则 + 平台 + 自动搜索开关），统一承载现有关键词订阅与收件箱；发现页首屏为领域流 |
| B2 | 可解释选题 | Agent 输出热点来源 + 为什么适合 + 建议角度 + 下一步 | 选题卡新增事实型 `reasons[]`（由领域/平台/热度/共振/对标/账号基线/素材确定性生成）+ `brief`（建议形式/篇幅/下一步，固定枚举）；定性 `rationale/angle` 留给 DSH Agent 或用户 |
| B3 | 找对标三步法 | 输入我的账号 → 提示词给 Agent → 挑选添加 | 插件做确定性候选聚合 `accounts.discover`（按领域规则跨平台搜索，按作者聚合作品数/互动/代表作/理由）；UI 支持一键添加或「复制提示词到 DSH 对话」 |
| B4 | 对标爆款拆解 | `analysis.md`、爆款按中位数倍数、作品采样 | `accounts.analyze`：样本数、互动中位数、爆款数、Top 作品、标题高频词、爆款主题簇、发布节奏、确定性洞察；缓存到 `account_analyses`；对标作品可作为选题证据 |
| B5 | 引导式上手 | 身份选择 → 连接 Agent 两步引导 | 首次打开 3 步引导：定位（主投平台+关注领域，预置领域模板）→ 基线（连接我的账号/添加对标，均可跳过）→ 开始（领域流/候选池） |
| B6 | 能力/插件可见 | 插件页按平台展示能力、认证、状态、开关 | 设置→「来源与能力」：**按来源行**展示热榜/搜索/阅读/账号/对标能力、认证方式（公开/登录态）、健康与冷却、启用开关、限速档（见 5.8） |
| B7 | 开放导出交接 | 文件即接口，Agent 直接读 | 保留现有 Markdown/JSON/ZIP 导出；新增「选题简报」导出（选题卡+证据+评分拆解+理由+brief）与素材包导出（每素材一目录：content.md/meta.json/assets） |
| B8 | Agent 选题思考与技能方法 | 内置 Agent 读取素材/账号/对标/技能文件，结合热点产出选题并落卡 | DSH Agent 通过 3 个运行时技能（核心 `topicbar-topic-ideation`）与 `topicbar_topics:context`（热点候选 + 历史选题 + 我的历史文章 + 重叠提示）做选题思考：先产出建议清单与理由，用户确认后再 `create` 落卡；插件只整理上下文、不内嵌 Agent/模型 | 借鉴其「方法技能化 + Agent 带上下文思考」，执行交给 DSH 现有会话与模型 |

### 4.2 需适配（借思想、换实现）

| # | spacewrite | dsh-topicbar 适配 | 理由 |
|---|---|---|---|
| A1 | 内置 Agent 对话 + 外部 CLI Agent + 33 个 MCP 工具 + API Key/模型设置 | **不做对话、不接外部 Agent、不做 MCP Server、不配模型/Key**；只保留 9 个 DSH 工具；UI 提供「复制提示词到 DSH 对话」的提示词交接卡片（找对标、选题思考、从候选出选题、拆解对标） | 任务红线：不引入其他 agent/AI；DSH 会话本身就是 Agent 入口，模型由用户在 DSH 配置 |
| A2 | 创作类技能库 + GitHub 技能市场 | 保留 **3 个 DSH 运行时技能**：核心选题技能 `topicbar-topic-ideation`（选题思考方法：结合热点、历史选题、自己的历史文章产出新选题）、`topicbar-topic-review`（历史选题与历史文章复盘/查重）、`topicbar-benchmark-analysis`（对标拆解）；通过 `ctx.skills.register` 注册（DSH 现有机制），内容只讲选题方法；技能内容文件放 `lib/skills/content/`（已在 `package.json` `files` 的 `lib/` 白名单内）；UI 选题→方法页只读展示同一份 Markdown；不联网安装、不建技能市场、不含创作技能 | **技能不能完全抛弃**：选题思考方法必须以技能沉淀给 DSH Agent；技能服务于选题，而不是创作；复用 DSH 技能目录，不造第二套技能系统；确保随包发布 |
| A3 | 插件市场：付费 API（TikHub/redfox/今日热榜等）、单价、权限、发布插件 | 不引入任何付费接口/插件市场/发布能力；把现有来源适配器 + 账号适配器统一投影为「来源与能力」只读视图（逐来源能力/认证/健康/开关/限速） | 零成本、只读、本地；付费与发布不在选题定位内 |
| A4 | 文件系统为唯一真源，Agent 直接读写目录 | 保留 SQLite + 文件内容寻址为真源（FTS、事务、备份、保留策略需要）；Agent 通过 DSH 工具访问；开放导出包（B7）用于交接 | 现有 100 年规则与工程资产；文件直读会绕过校验与脱敏 |
| A5 | 热点 = 热榜 + 领域（领域主动跨平台搜索，自动更新） | 领域统一承载现有关键词订阅（TrendRadar 规则、回填、状态）；领域流 = 热榜命中 + 领域搜索命中；**自动搜索默认关闭**，开启后每领域最多 6 小时一次、只搜领域平台、遵守现有 30 秒/平台限速与冷却，登录态平台未登录则跳过并标注 | 避免无谓请求与风控；登录态能力不假装可用 |
| A6 | 素材：视频转字幕/OCR/转写（本地模型） | 不做 ASR/OCR/转写/图片文字提取；保留文本/链接/文件导入、FTS、标签、导出；收藏同步后置（见 4.4） | 不引入 AI 模型；现有文本提取（PDF/DOCX 等）保留 |
| A7 | 选题由 Agent 在对话里产出 | 插件产出**确定性候选池**（领域流、共振簇、升温、对标爆款、未用素材）+ 评分预览 + 理由，并提供 `topics.context` 思考上下文（热点候选 + 历史选题 + 我的历史文章 + 重叠/空白提示）；DSH Agent 按选题技能做选题思考，**先给建议清单与理由，用户确认后再通过 `topics.create` 落卡**；`generate` 增加「从候选建卡」路径并保留旧素材路径；不自动建卡、不覆盖手写标题 | 插件不做判断，但要把判断所需上下文整理好（含历史）；选题思考由 DSH 会话中的 Agent 完成，保留人的最终决定权 |
| A8 | 我的账号用于「让 Agent 知道我在讲什么、数据怎么样」 | 账号页增加「方向基线」：近期作品主题词、发布节奏、平均互动；**我的账号同步作品（`is_self=1`）与素材库中标记为「我的历史文章」的素材**共同构成历史文章输入，供选题思考与候选查重（重复/延续/空白）；账号作品主题可一键加入关注领域（确定性高频词） | 不调模型也能让账号数据参与选题；历史文章是选题思考的关键输入 |
| A9 | 引导：身份 → 连接 Agent | 引导：定位（主投平台+关注领域模板）→ 基线（账号/对标可跳过）→ 开始；产物写入 `creator_profile` 与 `domains` | 领域与画像是选题评分的输入，引导必须产出数据 |
| A10 | 界面 7 项导航（Agent/插件技能/热点/对标/收藏/账号/创作） | 导航 7 项：发现（领域/热榜/搜索/信号）/素材/选题（候选/看板/方法）/对标（已关注/找对标）/账号/定位/设置；搜索并入发现；新增定位页；偏好规则与行为账本归入定位；灵感参考并入候选池 | 保持 7 项不膨胀；每个页面都对应选题闭环的一环 |

### 4.3 应舍弃（明确不做）

| # | 舍弃项 | 原因 |
|---|---|---|
| D1 | 创作全链路：稿件/草稿/排版/封面/配图/生图/视频脚本/发布/绑定创作文件夹 | 任务红线「不做创作」 |
| D2 | 对话界面、会话历史、任务、模型选择、API Key、生图 API、外部 CLI Agent 适配器、MCP 桥、DSH 反向外供 | 任务红线「不引入其他 agent 和 AI」；DSH 已有会话与工具 |
| D3 | 本地 ASR/OCR/转写/Embedding 等模型 | 属于 AI 能力；任务红线 |
| D4 | 技能市场：GitHub 安装技能、创作类技能（写法/标题/脚本/封面/视频/信息图/配图） | 与选题无关；**选题技能保留并强化（3 个运行时技能，核心为选题思考技能）**；不保留创作类技能与技能市场 |
| D5 | 插件市场、付费 API（TikHub/redfox/今日热榜/guaikei 等）、单价/计费/权限/发布插件 | 零成本、只读；付费接口不在定位内 |
| D6 | 商业层：账号登录、兑换码、订阅、匿名统计、自动更新 | 本地插件无商业面 |
| D7 | 文档插件（飞书/Notion/flomo）、发布记录、任务广场 | 与选题无关 |
| D8 | 全局 Ctrl K 跳转、卡片/列表视图切换等纯界面便利 | 非核心；P2 可选，不纳入首版 |
| D9 | 自动建卡、自动改写标题、自动生成文案 | 越界到创作/决策；插件只提供候选、事实与上下文。**边界说明**：DSH Agent 在用户会话中按选题技能产出建议、经用户确认后调用 `topics.create` 落卡属于用户确认的交互，不是插件自动建卡；插件不提供定时/无确认的批量自动建卡 |

### 4.4 后置项（本轮不做，依赖未满足）

| 项 | spacewrite 做法 | 现状与后置原因 | 后续立项条件 |
|---|---|---|---|
| 收藏转素材 | 从我的账号同步平台收藏进素材库 | 现有同步只写 `account_works(relation='favorite')`；`lib/accounts/index.js:19-30` 与 `lib/accounts/generic.js:37` 中 `favorites` 默认 `false`，无任何适配器实现 `favorites()`；`self-sync.js:52-55` 仅在能力声明与实现同时存在时才读取收藏。真实数据入口为零，mock 行测试不能形成端到端能力 | 先由某个明确平台实现并声明 `favorites:true` 并通过真实登录态验收，再单独立项（含工具/API/迁移/验收）；本轮不交付、不设 `importFavorites` 工具或 API、不写进本轮闭环 |

---

## 5. 目标设计：以选题为核心的改造

### 5.1 选题闭环

```
定位（画像：定位/读者/主投平台；领域：名称+规则+平台+自动搜索；偏好规则）
        │
        ▼
发现（领域流：热榜命中+领域搜索命中+收件箱；热榜；搜索；信号：共振/升温/质量）
        │  收藏为素材 / 阅读 / 忽略
        ▼
素材库（文本/链接/文件；标签；未用素材；可标记「我的历史文章」）
        │
        ├──────────────┐
        ▼              ▼
对标（找对标候选 → 添加 → 爆款拆解）    我的账号（作品同步 → 方向基线 = 我的历史文章）
        │              │
        └──────┬───────┘
               ▼
候选池（领域流 + 共振簇 + 升温 + 对标爆款 + 未用素材；查重；偏好过滤；评分预览；事实理由）
               │
               ▼
选题思考上下文（topicbar_topics:context：热点候选 + 历史选题 + 我的历史文章 + 确定性重叠/空白提示）
               │  选题技能（topicbar-topic-ideation / topicbar-topic-review）→ DSH Agent 思考 → 建议清单 → 用户确认
               │  一键建卡 / DSH Agent 挑选（复制提示词）
               ▼
选题卡（工作标题 / 建议角度 / 读者 / 平台 / 证据（条目|素材|对标作品）/ 四维评分 v2 + 拆解 / 事实理由 / 选题简报 / 状态流转）
               │
               ├──▶ 历史选题（看板全部状态；作为下一轮选题思考与查重的输入）
               ▼
决策与归档（看板流转 idea→researching→ready→used→archived；导出选题简报/素材包，交给外部创作环节）
```

**边界**：闭环终点是「选题简报 + 证据 + 理由 + 状态」。插件内不写正文、不生成成稿标题或标题文案、不改写标题、不做封面/脚本/发布；选题卡的工作标题是选题名（可由 Agent 建议、用户确认后写入 `topics.title`），不是成稿标题；「建议角度」是一句话方向，「下一步」是交给创作环节的交接说明（平台/体裁/篇幅/证据清单）。**选题思考**的产出是选题建议与选题卡（工作标题、角度、读者、平台、证据、理由），不是正文或可发布文案；思考由用户在 DSH 会话中驱动其现有 Agent 按选题技能完成，插件只整理确定性上下文，不内嵌 Agent 或模型。

### 5.2 领域模型与数据表（schema v7，迁移 `0007_topic_core.sql`）

新增/变更：

```sql
creator_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  positioning TEXT, audience TEXT, platforms_json TEXT, notes TEXT,
  onboarding_done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT

domains (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  rule TEXT NOT NULL,                 -- 复用 TrendRadar 规则：普通词 OR、+ 必须、!/- 排除、引号短语
  keywords_json TEXT,                 -- 展示/评分用关键词表；NULL 时由 rule 经 parseSubscriptionRule 派生
  platforms_json TEXT,                -- 领域覆盖平台；NULL = 全部
  auto_search INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  max_hits_per_run INTEGER,           -- 迁移自 keyword_subscriptions.max_hits_per_run
  last_matched_at TEXT,               -- 迁移自 keyword_subscriptions.last_matched_at
  last_attempt_at TEXT,               -- 最近一次被调度尝试的时间（含跳过/失败），仅用于公平调度
  last_searched_at TEXT,              -- 最近一次实际发起平台搜索的时间
  last_search_status TEXT,            -- ok | skipped_budget | skipped_cooldown | skipped_not_logged_in | skipped_disabled | failed
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT

domain_items (                        -- 领域流 = 收件箱；多来源用数组表达
  domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  origins_json TEXT NOT NULL DEFAULT '["unknown"]',  -- 来源集合：hot/search/read/unknown
  first_seen_at TEXT NOT NULL,
  matched_terms_json TEXT,
  state TEXT NOT NULL DEFAULT 'unread' CHECK (state IN ('unread','read','saved','dismissed')),
  PRIMARY KEY (domain_id, item_id)
) STRICT

CREATE INDEX idx_domain_items_item ON domain_items(item_id);   -- cleanupCache 反查

topic_domains (                       -- 选题—领域归属快照（竞争度与历史可比性的唯一口径）
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'auto' CHECK (source IN ('manual','auto')),  -- 人工归属 / 自动匹配
  matched_at TEXT NOT NULL,
  PRIMARY KEY (topic_id, domain_id)
) STRICT

CREATE INDEX idx_topic_domains_domain ON topic_domains(domain_id, topic_id);  -- 按领域找同领域选题

account_analyses (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  generated_at TEXT NOT NULL,
  sample_size INTEGER NOT NULL,
  summary_json TEXT NOT NULL
) STRICT

-- 现状 topics(created_at) 无索引（0001–0006 未建），0007 补：
CREATE INDEX idx_topics_created_at ON topics(created_at);

-- materials 增列：承载「我的历史文章」与历史上下文（v6）
ALTER TABLE materials ADD COLUMN origin TEXT NOT NULL DEFAULT 'general' CHECK (origin IN ('general','own_article'));
ALTER TABLE materials ADD COLUMN platform TEXT;      -- own_article 可选：来源平台（如 wechat/zhihu）
ALTER TABLE materials ADD COLUMN published_at TEXT;  -- own_article 可选：发布时间 ISO
CREATE INDEX idx_materials_origin ON materials(origin, created_at);  -- 历史文章摘要/列表过滤

-- topics 增列
ALTER TABLE topics ADD COLUMN reasons_json TEXT;     -- 事实型理由快照（数组）
ALTER TABLE topics ADD COLUMN brief_json TEXT;       -- 仅固定枚举 + 事实计数（见 5.3/8）
ALTER TABLE topics ADD COLUMN score_version INTEGER NOT NULL DEFAULT 2;
ALTER TABLE topics ADD COLUMN origin_json TEXT;      -- {candidateKey, kinds, domainIds, clusterKey?, itemId?, materialId?, accountId?, workItemId?, workRelation?}

-- topic_evidence 重建：第三类证据「对标作品」；保留素材侧 RESTRICT；复合外键指向 account_works 主键
topic_evidence_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES content_items(id) ON DELETE CASCADE,
  material_id TEXT REFERENCES materials(id) ON DELETE RESTRICT,
  account_id TEXT,
  work_item_id TEXT,
  work_relation TEXT,
  quote TEXT,
  weight REAL NOT NULL DEFAULT 1.0,
  CHECK ((item_id IS NOT NULL) + (material_id IS NOT NULL) + (work_item_id IS NOT NULL) = 1),
  CHECK (
    (work_item_id IS NULL AND account_id IS NULL AND work_relation IS NULL)
    OR (work_item_id IS NOT NULL AND account_id IS NOT NULL AND work_relation IS NOT NULL)
  ),
  FOREIGN KEY (account_id, work_item_id, work_relation)
    REFERENCES account_works(account_id, item_id, relation) ON DELETE RESTRICT
) STRICT
-- 唯一索引：
--   idx_evidence_item    ON topic_evidence(topic_id, item_id) WHERE item_id IS NOT NULL
--   idx_evidence_material ON topic_evidence(topic_id, material_id) WHERE material_id IS NOT NULL
--   idx_evidence_work    ON topic_evidence(topic_id, account_id, work_item_id, work_relation) WHERE work_item_id IS NOT NULL
--   idx_evidence_work_ref ON topic_evidence(account_id, work_item_id, work_relation) WHERE work_item_id IS NOT NULL  -- 外键子表检查/账号删除反查
--   idx_evidence_item_ref ON topic_evidence(item_id) WHERE item_id IS NOT NULL
--   idx_evidence_material_ref ON topic_evidence(material_id) WHERE material_id IS NOT NULL
--   idx_evidence_topic   ON topic_evidence(topic_id)

-- 「每题至少一条证据」数据库层兜底（服务层 removeEvidence 已有 CONFLICT 检查）
CREATE TRIGGER trg_evidence_min_one
BEFORE DELETE ON topic_evidence
WHEN EXISTS (SELECT 1 FROM topics WHERE id = OLD.topic_id)
 AND (SELECT COUNT(*) FROM topic_evidence WHERE topic_id = OLD.topic_id) <= 1
BEGIN
  SELECT RAISE(ABORT, 'topic must keep at least one evidence');
END;
```

**证据外键与删除保护规则（对应评审 P0-1）**

1. 对标作品证据引用 `account_works(account_id, item_id, relation)` 完整复合主键（`account_works` 无 `id` 列，主键见 `0001_init.sql:98-105`），外键 `ON DELETE RESTRICT`：删除被证据引用的账号/作品关系会被数据库拒绝。
2. 服务层在 `accounts.remove` 与 `accounts.refresh`（清理失效作品前）先查 `topic_evidence`（走 `idx_evidence_work_ref`）：若被引用，抛 `CONFLICT`，`details` 带 `topicIds`，提示「先为这些选题替换/移除该作品证据（若它是唯一证据，先添加其它证据），或删除选题」；**归档不解除引用**。解锁路径：① 给选题添加新证据（`evidence`）→ 再 `evidence-delete` 旧作品证据；② 直接 `topics.delete` 删除选题（见 5.10，仅删除 `topics` 父行，由外键级联清理 `topic_evidence` 与 `topic_domains`；触发器 `EXISTS topics` 条件不拦截级联删除）。DB `RESTRICT` 为兜底。
3. 素材证据保留 `ON DELETE RESTRICT`（`0003_topic_evidence_restrict.sql` 语义不回退）；条目证据保留 `ON DELETE CASCADE`，但 `cleanupCache` 已有 `topic_evidence` 保护，不存在通过缓存清理级联删除证据的路径。
4. 「每题至少一条证据」：服务层 `removeEvidence`（`lib/app/topic-service.js:415-428`）先校验并抛 `CONFLICT`；DB 触发器 `trg_evidence_min_one` 兜底直接 DELETE 与级联 DELETE（连接打开时启用 `PRAGMA recursive_triggers = ON`，使 `topics`/`content_items` 级联删除也触发；触发器带 `EXISTS topics` 条件，删除选题本身时不拦截）。
5. 迁移测试覆盖：合法/非法复合外键、素材 RESTRICT 保留、账号删除被拒、最少一条证据触发器（直接删 + 级联删）、迁移后原证据行数与 id 保留。

**其他约束**

- **「我的历史文章」语义（v6）**：`materials.origin='own_article'` 标记为「我的历史文章」；它与「我的账号（`accounts.is_self=1`）同步的作品（`account_works.relation='work'`）」共同构成历史文章输入（见 5.7.2）。`own_article` 素材**不进入候选池 `material` 类**（`candidates` 的未用素材仅取 `origin='general'` 且未被任何选题引用），但**仍可作为选题证据**（`ON DELETE RESTRICT` 规则不变）；`cleanupCache` 仅清 `content_items`，素材行不受影响（现有保护不变）。
- 偏好规则 `preference_rules`、行为账本 `creator_signals` 保持不变；`keyword_subscriptions`/`subscription_hits` 迁移后**冻结保留一版**（停止写入），下一版（0008）移除。
- 领域规则解析与匹配**直接复用** `parseSubscriptionRule` / `matchSubscription`（`lib/domain/signals.js:329,378`），不另写规则引擎。
- 领域模板（引导用）：`lib/domain/domain-templates.js`，约 12 个（AI 与科技、财经投资、职场成长、情感关系、教育学习、健康养生、美食、旅行、穿搭美妆、数码家电、汽车、设计创意、创业商业、读书写作），每项含名称、示例规则、默认平台。
- `topic_domains` 写入与归属规则（对应评审 P1-4）：
  - **人工归属（`source='manual'`）**：`topics.create`/`topics.update` 传 `domainIds` 时，在事务内把该选题的人工行替换为传入集合（去重、校验领域存在；传 `[]` 清空人工行）；`matched_at=now`。人工行**只由 `domainIds` 入参改动**。
  - **自动归属（`source='auto'`）**：选题 create / evidence 增删改 / update（标题、关键词或平台变更）/ `generate` 建卡 / `rescore` 时，在事务内按当前领域规则对证据文本做确定性匹配，**仅重算 auto 行**：删除不再命中的 auto 行，对命中领域 `INSERT ... ON CONFLICT(topic_id, domain_id) DO UPDATE SET matched_at=excluded.matched_at, source=CASE WHEN topic_domains.source='manual' THEN 'manual' ELSE 'auto' END`（人工行保留，不被降级）；`matched_at=now`。
  - **删除领域**：`domains.delete` 经 `ON DELETE CASCADE` 删除该领域下全部 manual/auto 行，选题与证据不受影响；人工归属中引用已删领域的 id 在下一次 `domainIds` 写入时校验报 `INVALID_INPUT`。
  - 读取（`explain`）不写。历史选题由 v7 迁移钩子 `backfillTopicDomains()` 在同事务内计算写入 `source='auto'`（见 9）。

### 5.3 评分 v2 与可解释理由

**四维权重不变**（0.35 / 0.25 / 0.25 / 0.15，`lib/domain/scoring.js:37`），保证看板与历史可比；变化在口径与可解释。v1 精确定义（`lib/app/topic-service.js:143-173`）：

- `keywordHit = relevanceScore(keywords, texts)`（命中关键词数/关键词总数×100）
- `diversity = min(20, max(0, 平台数-1)×10)`
- `relevance_v1 = min(100, keywordHit + diversity)`
- `freshness = freshnessScore(latest, now)`；`heat = heatScore(stats, bestRank)`
- `sameKeyword = countRecentByKeyword(主关键词, 近 7 天)`；`competition_v1 = competitionScore(max(0, sameKeyword-1)) = clamp(10×(sameKeyword-1), 0, 100)`

**v2 封闭定义**

| 维度 | v2 公式 | 退化性质 |
|---|---|---|
| 相关度 relevance | `min(100, keywordHit + diversity + fitBonus)`；`fitBonus = (domains 非空 ? (domainHit ? 10 : 0) : 0) + (画像 platforms 非空 ? (platformHit ? 10 : 0) : 0)`；`domainHit` = 任一启用领域规则命中证据文本；`platformHit` = 任一证据平台 ∈ 画像 `platforms` | **无画像平台且无启用领域时 `fitBonus=0`，`relevance_v2 ≡ relevance_v1`**（保留 v1 的 diversity 项，不改成纯关键词） |
| 新鲜度 freshness | 不变 | 相同 |
| 热度 heat | 不变；证据含对标作品时，互动量取该作品 `stats_json` 汇总 | 相同 |
| 竞争度 competition | `matchedDomains` 为空 → `competition_v1`；否则 `round1(0.6×competition_v1 + 0.4×min(100, 20×sameDomainTopics))`；`sameDomainTopics` = 近 30 天创建、状态 ≠ archived、排除本题、在 `topic_domains` 中与本题 `matchedDomains` 有交集的去重选题数（`topics.created_at` 现状无索引，0007 补 `idx_topics_created_at`；按领域反查走 `idx_topic_domains_domain(domain_id, topic_id)`） | `topic_domains` 无交集 → 回到 v1 分量；历史归属由迁移回填，不随规则变更漂移 |

- `score_json = {version: 2, relevance, freshness, heat, competition, total, breakdown: {keywordHit, diversity, fitBonus:{domainHit, platformHit}, latestAt, stats, bestRank, sameKeyword, sameDomainTopics, matchedDomains, competitionV1, weights:{relevance:0.35,freshness:0.25,heat:0.25,competition:0.15}}}`。
- **写入与只读语义**：
  - 写评分：`topics.create`、`evidence`/`evidence-update`/`evidence-delete`、`update`（标题/关键词/平台/证据变化时，**以及 `domainIds` 人工归属新增/移除/清空时**——`domainIds` 改变 `matchedDomains` 进而改变竞争度，必须在同一事务内按新归属重算 `score_json` 与 `reasons_json`，对应评审 P1-2）、`generate`、`rescore`（显式重算全部）。写评分同时刷新 `topic_domains`（只重算 `source='auto'` 行，保留 `manual` 行，见 5.2）与 `reasons_json`。
  - **`explain` 只读**：返回 `{stored: score_json, fresh: 重算结果, reasons, reasonsSnapshot, stale}`，不写任何表（测试断言 DB 行内容不变）。
  - 历史选题 `score_version=1`：读取照旧；下一次写操作时重算为 v2 并置 `score_version=2`；设置页/工具提供 `rescore` 显式重算全部（写操作）。
- 测试：空画像+空领域 ≡ v1（relevance/freshness/heat/competition/total 全等）；仅画像、仅领域、两者都有；多领域归属；`topic_domains` 快照不随规则变更；**人工归属持久性**：传 `domainIds` 后改标题/增删证据/`rescore`，manual 行仍在且 `source='manual'`；改 `domainIds` 可移除人工行；`domainIds:[]` 清空人工行但保留 auto 行；删除领域级联删除该领域 manual/auto 行；auto 命中与 manual 同行时 `source` 保持 `manual`；`explain` 只读；`rescore` 写回；历史 v1 读取。

**事实型理由 `reasons[]`**（确定性，由证据/画像/领域/账号/对标/素材计算；每条带 `type`、`text`、`refs`；`explain` 实时重算返回，写操作时快照落 `reasons_json`）：

| type | 触发 | 示例 |
|---|---|---|
| `domain` | 证据文本命中领域规则 | 命中关注领域「AI 与科技」（关键词：大模型、Agent） |
| `platform` | 证据平台 ∈ 画像主投平台 | 证据来自公众号，是你的主投平台 |
| `resonance` | 条目属于跨平台共振簇（≥2 平台） | 同一事件出现在 3 个平台（微博/知乎/抖音） |
| `heat` | 有排名/互动数据 | B站热榜第 3 名，互动 12.3 万 |
| `benchmark` | 命中对标账号爆款主题 | 对标 @xxx 近 30 天爆款主题「AI 编程」与本题材共享词：Agent、工作流 |
| `baseline` | 与我的账号作品比较 | 你近 30 条作品未出现该主题 / 与你 11-28 的作品共享词：DeepSeek |
| `material` | 素材库有未用相关素材 | 素材库另有 3 条相关素材未用于其他选题 |
| `freshness` | 首见时间 | 首见于 2 小时前 |
| `viral` | 对标作品爆款等级 | 对标作品互动 8.3 万，为中位数 4.2 倍（爆款） |

理由只陈述可核验事实，不写「一定会火」等预测；定性判断由用户或 DSH Agent 写入 `rationale`/`angle`。

**选题简报 `brief_json`（字段级边界，对应评审 P2）**

```json
{ "format": "图文|短视频|长文|清单|对比|问答",
  "length": "短|中|长",
  "nextStep": "补证据|补对标拆解|可进入大纲|先查证",
  "evidenceCount": 2,
  "platform": "bilibili" }
```

- 只允许上述固定枚举与事实计数，由插件确定性生成（format/length 按证据平台与来源类型映射：视频平台→短视频，长文平台→长文，其余→图文；nextStep 按证据数与查重结果映射）；**不含任何自由文本字段**，不接受模型写入。
- 模型在 DSH 会话中可写 `rationale`/`angle`/`audience`（选题判断）与**选题工作标题**（`topics.title`，仅选题名/工作名，可由 Agent 按选题技能建议、用户确认后落卡）；**不得生成成稿标题、标题文案、正文、文案或可直接发布的文本**；验收测试断言 `brief_json` 无自由文本字段、`topics.update` 拒绝写入未知 brief 字段，且技能正文/工具描述统一「选题名 vs 成稿标题」口径。

### 5.4 候选池

`topics.candidates({ domainId?, platform?, windowHours=72, limit=30, includeUsed=false })`，五类来源全部确定性聚合：

| kind | 来源 | 证据 | 说明 |
|---|---|---|---|
| `domain` | `domain_items`（unread/read，仅启用领域） | item | 领域流中的条目；未配置领域时回退到热榜近期高排名条目（`domainId=null`） |
| `cluster` | `clusterEvents` 近 window 小时、`minPlatforms≥2` | 代表 item（`primaryItemId`） | 复用 `lib/domain/signals.js:82`；**输入仅限已剔除 `hidden` 的条目**（见下「偏好」），簇成员条目并入该簇候选 |
| `rising` | `computeMomentum` 升温榜 | item | 复用 `lib/domain/signals.js:203` |
| `benchmark` | 对标账号近 30 天爆款/现象级作品 | account_work | 复用 `classifyViral`（`lib/domain/scoring.js`） |
| `material` | 未被任何选题引用的近期素材 | material | 将未用素材纳入候选池；旧素材建卡路径继续保留（见下「双路径」） |

**候选身份（合并与唯一键，对应评审 P0-3）**

- 条目型候选（`domain`/`rising`/`cluster`）按代表条目合并为**一个**候选：`key = item:<representativeItemId>`；`kinds` 为命中来源子集（固定顺序 `domain`、`rising`、`cluster`）；`domainIds` 为命中的领域 id 排序数组；`clusterKey`/`platforms`/`platformCount`/`itemCount`/`bestRank`/`latestAt` 仅当 `kinds` 含 `cluster` 时给出。簇成员条目不再单独成候选：其 `domain`/`rising` 属性并入所属簇候选（`kinds`、`domainIds` 取并集）。`domainId=null` 的回退热榜条目 key 仍为 `item:<itemId>`。
- 对标作品：`key = work:<accountId>:<workItemId>:<workRelation>`；素材：`key = material:<materialId>`。
- 键在单次重算内**全局唯一**；**不设 TTL、不落库、不缓存**：`generate({candidateKeys})` 在当前数据上重新计算候选并按键匹配，匹配不到返回 `STALE_CANDIDATE`（`details.missingKeys`），提示重新获取候选。键内不含时间戳，不存在「键龄」判定。
- `origin_json` 记录 `{candidateKey, kinds, domainIds, clusterKey?, itemId?|materialId?|accountId+workItemId+workRelation}`。

**查重**（按底层 `item_id` 闭合）：已用集合 = `topic_evidence.item_id` ∪ `topic_evidence.work_item_id` ∪ `materials.item_id`（仅被 material 证据引用的素材）∪ `materials.id`（被 material 证据引用的素材本身）；候选任一底层 item 命中已用集合（`includeUsed=false`）则跳过；`material` 候选额外按 `material_id` 判重。标题与未归档选题的 **Dice 重叠系数** ≥0.6 → 标记 `duplicateOfTopic` 并默认不进入一键建卡；重叠系数统一为 `2×|A∩B| / (|A|+|B|)`（`A`/`B` 为 `tokenize` 去停用词后的词集合，任一为空集时为 0），由 Domain 纯函数 `overlapScore(aTokens, bTokens)`（`lib/domain/candidates.js`）实现，候选查重与 `topics.context` 重叠共用同一函数。

**偏好（沿用现有画像，对应评审 P1-1）**：直接复用 `buildCreatorProfile` 与 `evaluateCandidate`（`lib/domain/preferences.js:75,173`，不改语义）：

- **过滤顺序（隐藏先行，对应第 3 轮评审 P1-1）**：先对**全部原始条目**（含未来会并入簇的成员）逐条调用 `evaluateCandidate`；`visibility='hidden'` 的条目在**聚类与合并之前**剔除——隐藏条目不得成为簇代表、不得作为簇成员、不得贡献 `platforms`/`platformCount`/`itemCount`/`bestRank`/`domainIds`，也不得进入 `reasons`（与现有 `lib/app/signal-service.js:121-130` 先过滤 hide 再聚类的语义一致）。`clusterEvents` 与 `computeMomentum` 的输入均为过滤后的非隐藏条目；之后才做候选身份合并与排序。
- 候选转为 `evaluateCandidate` 的 candidate 形状（`platform/title/summary/authorId/authorName/tags`；对标作品取作品标题、账号 authorId/authorName、平台；素材取标题/平台/标签）。
- `visibility='hidden'`（任一 hide 规则命中）→ 直接剔除；`affinity`（boost +5 / demote −3 / 隐式行为画像：平台×0.4、作者×0.6、标签×0.6、关键词×0.5，限幅 ±`IMPLICIT_CAP`）**直接加到排序分**（与现有 `suggestions` 的 `affinity + signalBoost` 语义一致）；`evalRes.reasons` 以 `type:'preference'` 合并进 `reasons`（如「关注规则（keyword）：AI」「常关注平台：bilibili」）；`visibility`（`boosted`/`demoted`/`neutral`）写入候选输出。
- 行为账本（`save/adopt/edit/tag/mark_used/dismiss`）经 `buildCreatorProfile` 的隐式画像生效，不再另设「近 7 天 dismiss 乘 0.9」等规则。

**排序（确定系数）**：`baseTotal` = 用候选证据构造的 `scorePreview.total`（v2 口径）；`sourceBonus` = `kinds` 各来源奖励的**最大值**（不叠加）：`cluster` = +5×min(platformCount-1, 3)（≤15），`rising` = +5，`domain` = 0；`benchmark` = 现象级 +12 / 爆款 +8 / 潜力 +3 / 其他 0；`material` = 0。`total = clamp(0, 100, round1(baseTotal + sourceBonus + affinity))`；同分依次按 `sourceBonus` 降序、`publishedAt` 降序、`key` 字典序。

**输出**：`{key, kinds, title, platform, url, publishedAt, domainIds, clusterKey?, platforms?, platformCount?, itemCount?, scorePreview:{total, breakdown}, preference:{visibility, affinity}, reasons[], evidence:{itemId|materialId|accountId+workItemId+workRelation, quote}, duplicateOfTopic?}`。

**建卡 `topics.generate` 双路径**：

- **候选路径**（传 `candidateKeys` 或 `source:'candidates'`；可带 `count`/`domainId`）：按 key 建卡，缺省取排名靠前且非重复的前 count 条；标题用候选标题（工作标题），`angle` 留空、`audience` 取画像读者、`platform` 取画像主投平台或证据平台、`rationale` 留空、`reasons`/`brief` 写确定性默认值、`origin_json` 记录来源；返回 `{generated, topics}`（同形）。
- **旧素材路径**（未传 `candidateKeys`/`source` 时）：**保持现有行为与全部旧参数**（`count`/`limit`、`materialIds`、`q`、`tag`、`type`、`platform`、`from`、`to`、`titlePrefix`、`angle`、`audience`、`keywords`/`keyword`）；**`rationale` 入参现状即被忽略（`lib/app/topic-service.js:447-456` 固定模板），保持忽略，不声称生效**；返回同形 `{generated, topics}`；补评分 v2 与 `reasons`/`brief` 字段。
- `signals.suggestions` 由候选池取代（旧 action 保留一个版本作别名，映射见附录 B）。

### 5.5 对标发现与拆解

**`accounts.discover({ domainId?, keyword?, platforms?, windowHours=168, minWorks=2, limit=10, includeUndated=false })`**

1. **查询计划**：取词 = 领域规则解析出的必选词（`+词`）与可选词（普通词），排除词（`!`/`-`）用于本地过滤；`queries = [required.join(' ') || optional.slice(0,3).join(' ')]`，显式 `keyword` 时 `queries=[keyword]`；**每个平台每次调用只发 1 条查询**（预算 = 平台数 × 1），结果取适配器上限 50 条。
2. **平台**：`platforms` 显式指定；否则领域平台 ∩ 可搜平台；否则画像主投平台；默认 `['bilibili','zhihu','weibo','xiaohongshu','douyin','kuaishou','x','wechat']` ∩ 可搜平台（实际可搜集合以 `searchRegistry` 为准）。
3. **时间窗**：`publishedAt` 优先、缺失回退 `fetchedAt`，只保留 `>= now - windowHours×3600e3` 的条目；两者都缺失的条目在 `includeUndated=false`（默认）时不纳入并计入 `undatedSkipped`，`includeUndated=true` 时纳入并标注 `dateUnknown:true`。排除词命中的标题/摘要本地剔除。
4. **作者聚合**：同平台内按 `authorId`（缺失时按归一化 `authorName` 精确匹配）聚合；**不同平台同名作者不合并**；`authorId` 缺失的为低置信（`confidence:'low'`）。**本轮不修改 RawItem、`lib/domain/normalize.js` 与搜索适配器，不新增 `profileUrl` 字段**（`normalize.js:21-42` 无该字段，现有搜索适配器也不产出）。聚合字段：`postCount`、`totalInteractions`、`avg`、`median`、`max`、`topWorks(3)`、`matchedTerms`、`latestAt`。
5. **可添加判定（`addable`，对应评审 P1-3）**：唯一判据是「能构造出 `accounts.add` 可解析的目标」——`accounts.add` 用 `parsePublicTarget(platform, rawTarget)` 解析（`lib/app/accounts/benchmark-sync.js:190-200` 调 `parsePublic`，即 `lib/accounts/public-benchmark.js:32` 的 `parsePublicTarget`），只接受该平台的主页 URL 或 handle/平台 ID。因此对每个聚合作者调用 `try { parsePublicTarget(platform, authorId) }`：
   - 成功 → `addable=true`、`addInput=authorId`、`addReason='ok'`（当前映射：`bilibili` 数字 mid、`weibo` ≥5 位数字 uid、`douyin` secUid、`x` handle，均与 `parsePublicTarget` 各平台分支一致）。
   - `xiaohongshu`/`zhihu`：`parsePublicTarget` 只接受主页 URL（`xiaohongshu.com/user/profile/<userId>`、`zhihu.com/people/<token>`），归一化结果没有主页 URL → `addable=false`、`addReason='needs_profile_url'`、`manualHint='复制该账号主页链接后用 accounts.add 添加'`（不编造 URL）。
   - `authorId` 缺失、格式不符或平台不在上述集合 → `addable=false`、`addReason='unresolved_author'`（缺失时同时 `confidence='low'`）、`manualHint` 同上。
   - 不在 discover 输出中声明无法构造的字段；未来若要在小红书/知乎自动可添加，需先扩展 RawItem/归一化/适配器产出主页 URL 并另行评审。
6. 过滤 `postCount ≥ minWorks`；排序按 `avg × log1p(postCount)`；`lowConfidence` 单独计数。
7. 复用 `SearchService` 的逐平台状态、限速、冷却与并发守卫；`add` 沿用现有入口。`SearchService.runAdapter` 实际返回 `status ∈ ok|cached|skipped|error`（`lib/app/search-service.js:110-112,117,166-172`），discover 的 `platformStatuses[].status` 是**映射而非原样**，映射如下（原 `errorCode` 保留在 `errorCode` 字段，`cached` 额外写 `cached:true`）：

   | SearchService 返回 | discover status | 说明 |
   |---|---|---|
   | `ok` 且 `count>0` | `ok` | 正常返回条目 |
   | `ok` 且 `count=0` | `empty` | 搜索成功但零结果，不是失败 |
   | `cached` 且 `count>0` | `ok`（`cached:true`） | 匿名缓存命中，视同成功 |
   | `cached` 且 `count=0` | `empty`（`cached:true`） | — |
   | `skipped`（冷却 `RATE_LIMITED`） | `cooling` | 原样保留 `errorCode:'RATE_LIMITED'` |
   | `error` 且 `error.code='NOT_LOGGED_IN'` | `not_logged_in` | 登录态缺失，附 `loginUrl` |
   | `error` 其他（超时/解析/限速/网络等） | `failed` | 保留 `errorCode` 与 `message`，进入 `failures` |
   | 平台无搜索适配器或未实现 | `unsupported` | 不调用搜索 |
   | 未发起请求（预算/停用等跳过） | 不写入 `platformStatuses` | 仅计入外层汇总字段 `skipped:[{platform, reason}]` |

   不把失败当空结果；测试覆盖 `cached→ok`、零结果→`empty`、冷却→`cooling`、未登录→`not_logged_in`、其他错误→`failed`、无适配器→`unsupported`。
8. **输出 Schema**：`{candidates:[{platform, authorId?, authorName, avatarUrl?, addable, addInput?, addReason:'ok'|'needs_profile_url'|'unresolved_author', manualHint?, postCount, avgInteractions, medianInteractions, topWorks, reasons[], confidence:'high'|'low'}], lowConfidence:<int>, lowConfidenceCandidates:[...], undatedSkipped:<int>, platformStatuses:[{platform, status:'ok'|'empty'|'failed'|'not_logged_in'|'cooling'|'unsupported', errorCode?, cached?:boolean, loginUrl?:string, itemsCount, candidatesCount}], failures:[{platform, code, message}], skipped:[{platform, reason}]}`；`platformStatuses` 中 `cached:true` 表示匿名缓存命中（仅 `cached` 返回时写）；`loginUrl` 仅在 `status='not_logged_in'` 时附；`skipped` 汇总未发起请求的平台（预算/停用等，`reason` 如 `budget`/`disabled`）；`includeUndated=true` 纳入的无日期条目在其 `topWorks` 条目上标 `dateUnknown:true`。**兼容保留（旧调用）**：入参额外接受旧 `keywords:string[]`（按空格拼为单条查询，等价 `keyword`）与 `add:boolean`（对 `addable=true` 候选直接调用 `accounts.add`），输出额外保留旧 DTO 的 `total`（候选总数，截断前）、`added`（自动添加结果数组）、`keywords`（实际查询词数组）；这些兼容字段不改变上述核心 Schema 语义，未传 `add` 时不产生任何写入。

**`accounts.analyze({ id, refresh? })`**（读 `account_works`，缓存到 `account_analyses`，同步后失效）

- 样本量、时间窗、互动中位数/均值/最大、爆款数（`classifyViral` 等级分布：样本不足/数据偏低/普通/潜力/爆款/现象级）。
- Top 5 作品（标题、URL、互动、爆款等级、时间）。
- 标题高频词（`tokenize` 去停用词，Top 15）。
- 爆款主题簇：对作品标题做加权 Dice 聚类（复用 `lib/domain/signals.js` 的 `tokenizeTitle`/`weightedDice` 思路，纯函数），输出 `{terms, workCount, avgInteractions, exampleWorkIds}`。
- 发布节奏：平均间隔天数、按周分布。
- 确定性洞察句（模板化事实）：如「近 30 条作品中爆款 4 条」「爆款集中在主题：AI 编程（3/4）」「发布频率约 2.3 天/条」。

**我的账号方向基线** `accounts.baseline()`（或 `profile.get()` 附带）：我的账号近 30 条作品的高频词 Top 15、发布节奏、平均互动、近期主题簇；用于候选查重与 `baseline` 理由；不落新表（按需计算）。

**对标作品作为证据**：`topic_evidence` 的 `(account_id, work_item_id, work_relation)` 复合外键打通后，候选池 `benchmark` 类、对标详情「加入选题证据」都可直接挂作品（传 `accountId`+`workItemId`+`workRelation`）；证据视图统一显示作品标题/平台/互动/时间/账号。

### 5.6 定位与引导

- **定位页**：画像表单（一句话定位、目标读者、主投平台多选、备注）+ 关注领域管理（列表/新建/编辑/删除、规则语法提示、自动搜索开关、最近命中数）+ 偏好规则（boost/demote/hide，`hide` 硬优先）+ 行为账本（最近反馈、清空）+ 「重新引导」。
- **引导（首次打开自动弹出，可跳过，完成后不再弹）**：
  1. 你是谁：主投平台多选 + 关注领域（从模板勾选或自定义，至少 1 个或跳过）。
  2. 基线：连接我的账号（跳账号页，可跳过）/ 添加对标（跳对标页，可跳过）。
  3. 开始：去领域流 / 去候选池 / 复制「让 DSH 帮我做选题」提示词。
- 产物：`creator_profile`、`domains`（模板写入）、`onboarding_done=1`。引导只写用户明确选择的内容，不预填判断。
- **领域自动搜索全局预算（对应评审 P1-3，v5 统一口径）**：串行（并发 1）；**到期唯一口径**：`auto_search=1 AND enabled=1 AND (last_attempt_at IS NULL OR last_attempt_at <= now-6h)`（`last_searched_at` 仅作实际搜索时间记录，不参与调度）；按 `COALESCE(last_attempt_at, '')` 升序、`id` 升序取前 3 个（单轮 ≤3 领域）；**调度公平性**：被选中的领域无论结果如何都写 `last_attempt_at=now`（`ok`/`failed`/`skipped_cooldown`/`skipped_not_logged_in`/`skipped_disabled` 均推进），`last_searched_at` 仅在**实际发起至少一次平台搜索**时更新（全部平台冷却/未登录/停用时只写 `last_attempt_at` 与状态）；每领域只搜 `platforms_json` ∩ 可搜平台，单轮每领域最多 6 个平台；全局每日请求预算 `settings.domainSearch.dailyBudget`（默认 60，上限 200，按自然日计，请求数 = 实际发出的搜索次数）。**预算持久化与读写分离（对应评审 P1-1/P1-2）**：`domainSearch` 加入 `SETTINGS_KEYS` 白名单（`lib/domain/settings.js` 默认 `{dailyBudget:60}`；`lib/app/settings-service.js` 校验 `dailyBudget` 为 1–200 整数，且 `settings.set`/`topicbar_settings` 只接受 `{dailyBudget}`，拒绝并剥离 `budget` 等未知字段）；当日计数作为**内部键** `domainSearchBudget = {date:'YYYY-MM-DD', used:<int>}` 存于 settings 表，仅由 `lib/app/domain-service.js` 通过 settings 仓储直接读写，不暴露给 `settings.set`/`topicbar_settings`；调度循环串行执行，每发起一次平台搜索前在同一串行步骤内先检查 `used < dailyBudget`，再写 `used = used + 1`（日期变化则先重置 `{date: 今日, used: 0}`），随后才调用搜索；因此重启/崩溃不丢当日计数。预算耗尽时本轮不选择新领域、不更新 `last_attempt_at`、不写领域状态，仅记一条 `events('domain.search', {status:'skipped_budget'})`，待下一个自然日继续；平台冷却/未登录/停用分别记 `skipped_cooldown`/`skipped_not_logged_in`/`skipped_disabled`；失败记 `failed` 与 errorCode；不做队列积压与取消恢复，下一轮按到期（`last_attempt_at IS NULL OR last_attempt_at <= now-6h`）重新计算。**测试**：① 公平性——领域 1–3 持续冷却/未登录时第一轮记 `last_attempt_at`，下一轮轮到领域 4 并成功执行；② 间隔——跳过/失败领域在 6 小时内不会被再次选中，6 小时后恢复到期；③ 预算持久化——`used=59` 后模拟重启（重新加载 settings），仍只能再执行 1 次请求；跨自然日重置为 0。

### 5.7 方法：3 个 DSH 运行时技能与 Agent 选题思考（v6 重点）

#### 5.7.1 运行时技能（3 个，核心是选题技能）

- 通过 `ctx.inject(['skills'], (skillCtx) => skillCtx.skills.register({ name, description, source: 'runtime', provider: 'dsh-topicbar', content }))` 注册（与 DSH 内置 CUA/inspector 技能同一机制；插件卸载时自动移除）。
- **内容源与发包**：`lib/skills/content/topicbar-topic-ideation.md`、`lib/skills/content/topicbar-topic-review.md`、`lib/skills/content/topicbar-benchmark-analysis.md`，由 `lib/skills/register.js` 以 `readFileSync(new URL('./content/xxx.md', import.meta.url))` 读取；`package.json` 的 `files` 白名单已含 `lib/`，随包发布（当前白名单**不含 `assets/`**，故不把技能放 `assets/`）。UI 选题→方法页与 `topics method` 动作只读展示同一份内容；技能不含可执行脚本、不联网、不配置模型。
- **`topicbar-topic-ideation`（选题思考技能，核心）**：
  - 输入：`topicbar_topics action=context`（热点候选、历史选题、我的历史文章、重叠/空白提示，见 5.7.3），辅以 `topicbar_profile get/baseline`、`topicbar_hot list`、`topicbar_signals`（clusters/rising/quality）、`topicbar_topics candidates`、`topicbar_library list`。
  - 方法步骤（写入技能正文）：① 先读定位与领域，明确读者、主投平台与边界；② 读历史选题与我的历史文章（账号作品 + 历史文章素材），列出已覆盖主题与近期重复；③ 从热点/领域流/信号找新鲜事（新事件、新数据、新争议、新案例），对照历史判断关系：**重复**（换角度或放弃）、**延续**（有新证据/新进展）、**空白**（领域有热点但历史没做过）、**新方向**；④ 为每条建议写清：工作标题（仅选题名，可落卡为 `topics.title`，不是成稿标题）、建议角度（一句话）、目标读者、平台、证据（热点条目/素材/对标作品/历史文章，至少 1 条且可引用）、理由（为什么现在、为什么适合我、与历史的关系）、下一步建议（固定枚举）；⑤ 用 `candidates`/`explain` 复核评分与查重；⑥ **先输出建议清单给用户，经用户确认后再调用 `topicbar_topics action=create` 落卡**；用户不确认则只保留建议；不覆盖用户手写字段、不批量自动建卡。
  - 质量检查表：每条建议 ≥1 条可引用证据；与历史选题/历史文章的关系已说明；不重复已 `used` 选题除非有新证据；证据均来自本地可查条目；不写正文/标题文案/脚本/封面。
  - 边界声明：只做选题思考与落卡；不写正文、不生成成稿标题/标题文案/文案/脚本；不调用其他 agent/AI。
- **`topicbar-topic-review`（历史复盘/查重技能）**：读 `topics.context` 的 `history`/`ownArticles`/`overlaps` 与看板，识别「历史选题里哪些可补新证据/可延续/可归档」「近期重复」「领域空白」；输出复盘清单；可建议给历史选题 `evidence` 补证或 `status` 流转（需用户确认）。
- **`topicbar-benchmark-analysis`**：如何用 `accounts.discover` 找候选、`add` 后 `analyze`、把爆款主题映射成候选/选题证据；同样声明边界。
- 不含：创作方法、标题生成、脚本/封面/配图、任何联网安装或可执行脚本。

#### 5.7.2 历史输入（历史选题与我的历史文章）

- **历史选题**：`topics` 全部状态（含 `used`/`archived`），附领域（`topic_domains`）、关键词、评分、证据数、创建/使用时间；来自现有看板，无需额外录入。
- **我的历史文章**（两个来源合并）：
  1. **我的账号作品**：`accounts.is_self=1` 的账号经现有同步写入 `account_works.relation='work'` 的作品（现有 6 平台同步：bilibili/zhihu/weibo/xiaohongshu/douyin/x；其余平台登录后可通过来源 2 导入）。
  2. **素材库标记「我的历史文章」**：`materials.origin='own_article'`，导入时勾选或批量标记；可选填 `platform`/`publishedAt`；支持现有文本/链接/文件导入与文本提取（不做 ASR/OCR/转写）。
- **素材库 UI 与工具**：导入表单/编辑/批量操作增 `origin`（通用 / 我的历史文章），列表可按 `origin` 筛选并显示徽标；`topicbar_library` 增**可选增量参数** `origin`/`platform`/`publishedAt`（`create`/`update`/`bulk` 的 `bulkAction:'set_origin'`；`list` 过滤 `origin`），旧调用不传即保持原行为（见附录 B.6）。
- **新字段全链路落位（对应评审 P1-1）**：Domain 校验（`origin` ∈ `general|own_article`；`platform` 可空或平台枚举；`publishedAt` 可空 ISO 日期）→ Application `lib/app/library-service.js`（`createText`/`uploadFile`/`update` 写入并映射新字段；`bulk` 增 `set_origin` 事务分支；`favoriteItem` 默认 `general`）与 `lib/app/read-service.js`（URL 导入 `save:true` 在新建/更新素材时写入 `origin`/`platform`/`publishedAt`，默认 `general`/`null`）→ Infra `lib/infra/sqlite/repositories/materials-repository.js`（`create`/`update`/`list` 行映射与 `origin` 过滤）→ Interface `lib/tools/index.js`（`topicbar_library` 的 `create`（含 `url` 分支把增量参数传给 `read.read`）/`update`/`upload`/`bulk`/`list`）与 `lib/api/router.js` 素材路由。
- **隐私**：全部本地 SQLite，不上传、不调用模型；`context` 只读本地库；导出仍为本地文件。

#### 5.7.3 `topicbar_topics action=context` 思考上下文（确定性，无模型调用）

- 参数：`{ domainId?, windowHours=72, candidateLimit=30, historyLimit=30, ownArticleLimit=30 }`；上限：`candidateLimit`/`historyLimit`/`ownArticleLimit` ≤ 100，`windowHours` ∈ [1, 720]；`domainId` 存在时校验存在；只读，不写库、不调模型。`context` 取热点候选时**内部固定 `includeUsed=true`**（见下），不暴露该参数。
- 返回 `{ok:true,data}`：

```json
{
  "profile": { "positioning": "...", "audience": "...", "platforms": ["bilibili"], "domainCount": 3, "ruleCount": 2 },
  "hot": { "items": [ { "candidateKey": "item:...", "kinds": ["domain"], "title": "...", "platform": "weibo", "url": "...", "scoreTotal": 72.5, "reasons": ["..."], "domainIds": ["d1"] } ], "total": 40, "truncated": true },
  "history": { "items": [ { "topicId": "...", "title": "...", "angle": "...", "audience": "...", "platform": "bilibili", "status": "used", "domainIds": ["d1"], "keywords": ["..."], "scoreTotal": 68.0, "evidenceCount": 2, "createdAt": "...", "usedAt": "..." } ], "total": 12, "truncated": false, "terms": [ { "term": "AI", "count": 5 } ] },
  "ownArticles": {
    "fromAccounts": { "count": 18, "accounts": [ { "accountId": "...", "platform": "bilibili", "count": 18, "recent": [ { "itemId": "...", "title": "...", "publishedAt": "...", "interactions": 1200, "url": "..." } ] } ] },
    "fromMaterials": { "count": 4, "recent": [ { "materialId": "...", "title": "...", "platform": "wechat", "publishedAt": "...", "sourceUrl": "..." } ] },
    "total": 22, "truncated": false, "terms": [ { "term": "开源", "count": 6 } ], "hasOwnArticles": true
  },
  "overlaps": [ { "candidateKey": "item:...", "relation": "extension", "matchedHistory": [ { "topicId": "...", "title": "...", "overlap": 0.38 } ], "matchedOwnArticles": [ { "source": "account_work", "id": "...", "title": "...", "overlap": 0.31 } ] } ],
  "gaps": [ { "domainId": "d2", "name": "AI 与科技", "hotCount": 9, "lastTopicAt": null } ],
  "limits": { "windowHours": 72, "candidateLimit": 30, "historyLimit": 30, "ownArticleLimit": 30, "truncated": false }
}
```

- **重叠与空白算法（确定性，复用 `tokenize` + 停用词，统一 `overlapScore` = Dice `2×|A∩B|/(|A|+|B|)`，空集为 0，与 5.4 候选查重同一 Domain 纯函数）**：按 `duplicate → extension → fresh` 短路判定——① `duplicate`：候选标题与任一历史选题（标题+关键词）overlap ≥ 0.6，或候选证据条目已被历史选题引用；② 否则 `extension`：与任一历史选题 overlap ∈ [0.2, 0.6)，或与我的历史文章（账号作品标题 / `own_article` 素材标题）overlap ≥ 0.2，或候选所属领域存在未归档历史选题；③ 否则 `fresh`。`matchedHistory`/`matchedOwnArticles` 只列命中项及其 overlap。`history.terms`/`ownArticles.terms` 为最近 90/180 天标题+关键词词频 top 20；`gaps` 为近 `windowHours` 有热点命中但 30 天内无未归档选题的领域。只输出共享词与计数事实，不写语义结论。测试：阈值 0.2/0.6 边界（0.2 为 extension、0.6 为 duplicate、0.1999 为 fresh）、空词集 overlap=0、短路优先级。
- **已用证据判重（对应评审 P0-2）**：`context` 取热点候选时内部固定 `includeUsed=true`（复用 5.4 五类来源与排序，但不剔除已被历史选题引用的条目），再按上述关系标 `duplicate`（候选证据被历史选题引用即 `duplicate`）；外部 `candidates` 默认 `includeUsed=false` 不变。回归测试：已建卡热点再次进入 `context` 被标 `duplicate`，而默认 `candidates` 仍排除它。
- **`history.items[].usedAt` 来源（对应评审 P0-4）**：不新增表列；由 `events` 中该主题最近一条 `type='topic.status'` 且 `payload_json.status='used'` 的 `created_at` 在应用层派生（按 `created_at DESC, id DESC` 取首条），无此事件时为 `null`；`history.items` 仍按 `topics.created_at DESC` 排序；不要求回填旧数据。
- **分页与截断口径（对应评审 P2）**：`hot.items` 上限 `candidateLimit`，`hot.total` 为截断前候选总数；`history.items` 上限 `historyLimit`，`history.total` 为截断前历史选题总数；`ownArticleLimit` 是 `ownArticles` 合并列表的**全局上限**（账号作品与 `own_article` 素材按 `publishedAt` 降序、缺失排后、同时间按 id 升序合并后取前 N；`fromAccounts.recent`/`fromMaterials.recent` 为其中各来源子集；`fromAccounts.count`/`fromMaterials.count`/`total` 为截断前完整计数）；`hot.truncated`/`history.truncated`/`ownArticles.truncated` 分别表示各分区是否截断，`limits.truncated` 为三者逻辑或。
- `history.items` 默认最近 `historyLimit`（30）条全部状态按 `topics.created_at` 倒序；`ownArticles.fromAccounts` 与 `accounts.baseline` 同口径（`is_self=1` 的 `work` 作品），`fromMaterials` 取 `materials.origin='own_article'`；`total` 为两者截断前完整计数之和；合并列表受 `ownArticleLimit` 全局上限约束；无历史文章时 `hasOwnArticles:false`（技能与 UI 提示可先导入历史文章）。
- 不做：不调用模型、不生成建议文本、不自动建卡、不写入任何表。

#### 5.7.4 Agent 选题思考流程与边界

1. 用户在 DSH 会话加载 `topicbar-topic-ideation`（或从 UI「复制选题思考提示词」粘贴到 DSH 会话）。
2. Agent 调 `topicbar_topics action=context`（必要时再调 `topicbar_hot list`、`topicbar_signals`、`topicbar_profile baseline`、`topics candidates`）。
3. Agent 按技能方法产出**建议清单**（每条含工作标题（选题名，可落卡为 `topics.title`，不是成稿标题）/角度/读者/平台/证据/理由/与历史关系），先给用户确认。
4. 用户确认后，Agent 调 `topicbar_topics action=create` 落卡（`evidence` 至少 1 条：热点条目/素材（含 `own_article`）/对标作品；`rationale` 写清与历史的关系；`brief` 由插件生成）；用户不确认则不落卡。
5. Agent 用 `explain` 复核评分/查重/理由，必要时 `evidence` 补证或 `status` 流转；历史复盘用 `topicbar-topic-review`。
- 边界：产出为选题建议与选题卡（工作标题为选题名，不是成稿标题）；不写正文/成稿标题/标题文案/文案；不内嵌 Agent、不调用其他 agent/AI；插件不自动建卡。

#### 5.7.5 UI 入口与验收

- 选题→方法页：列出 3 个技能正文；顶部「选题思考」卡片显示历史文章状态（我的账号作品数 + 历史文章素材数、最近一篇）、历史选题数，以及「复制选题思考提示词」按钮（提示词：加载 `topicbar-topic-ideation` → 调 `topicbar_topics action=context` → 给 3–5 个建议 → 我确认后再落卡）。
- 选题→候选页/看板页顶部同卡片入口；账号页方向基线显示「我的历史文章」计数与导入入口（跳素材页）。
- **验收**：`npm pack` 产物解包安装后，3 个技能注册、`list`/读取内容、卸载移除均通过；测试断言打包产物包含 3 个内容文件；`context` 单测（有/无历史文章、重复/延续/新方向、gaps、上限与截断、只读不写库）；UI 构建与提示词复制测试；工具契约更新（`topicbar_topics:context`、`topicbar_library` 增量参数与旧调用回归）。

### 5.8 来源与能力视图

`GET /capabilities`（新）：合并热榜/搜索/阅读/账号/对标注册表 + `sources` 状态 + `cooldown` + `settings.disabledSources`，**以来源为行、平台为分组**：

```json
{
  "sources": [
    { "sourceId": "weibo.hot", "kind": "hot", "platform": "weibo", "name": "微博热搜",
      "auth": "public", "enabled": true, "rateProfile": "hot",
      "health": { "lastSuccessAt": "...", "lastErrorAt": null, "errorCode": null, "errorCount": 0, "coolingUntil": null } },
    { "sourceId": "xiaohongshu.search", "kind": "search", "platform": "xiaohongshu", "name": "小红书搜索",
      "auth": "login", "enabled": true, "rateProfile": "search",
      "health": { "lastSuccessAt": "...", "lastErrorAt": "...", "errorCode": "NOT_LOGGED_IN", "errorCount": 0, "coolingUntil": null } },
    { "sourceId": "account:bilibili", "kind": "account", "platform": "bilibili", "name": "B站账号",
      "auth": "login", "enabled": null, "capabilities": { "login": true, "status": true, "profile": true, "works": true, "favorites": false },
      "health": { "lastSuccessAt": "...", "lastErrorAt": null, "errorCode": null, "errorCount": 0, "coolingUntil": null } }
  ],
  "platforms": [ { "platform": "weibo", "name": "微博", "kinds": ["hot", "search", "read", "benchmark"] } ]
}
```

- `kind` ∈ `hot`（57 路，逐源一行，`enabled` 来自 `disabledSources`，健康来自 `sources` 表）、`search`（17 行，`sourceId` 为注册表 id 如 `xiaohongshu.search`，`rateProfile` 取注册表值如 `search`）、`read`（21 行）、`account`（8 行，`enabled:null` 不可关，`capabilities` 表达 login/status/profile/works/favorites）、`benchmark`（7 行，`enabled:null` 不可关，`capabilities` 表达 profile/works 支持级别：`true`/`partial`/`token`/`false`）。示例中的 `weibo.hot` 的 `rateProfile` 为 `hot`（`lib/adapters/sources/weibo/index.js:4-5`）；`sourceId`/`rateProfile` 一律取注册表实际值，不构造 `search:<platform>` 形式的 id（`lib/adapters/sources/login/search.js:71-75,421-425`）。
- **保留现有开关语义**：`disabledSources` 继续同时作用于热榜、搜索、阅读三类源（`docs/ARCHITECTURE.md:184-188`、`lib/tools/index.js:63-66`），每行可关；账号/对标是逐账号能力，不做全局开关。
- 设置→「来源与能力」按平台分组渲染来源行：能力徽标、认证方式（公开/登录态）、健康/冷却/错误码、启用开关（仅 hot/search/read 行可写回 `disabledSources`）、限速档。不展示价格、不提供安装/购买。

### 5.9 信息架构（导航 7 项）

| 导航 | 页签/内容 | 相对现状 |
|---|---|---|
| 发现 | 领域 / 热榜 / 搜索 / 信号（共振、升温、采集质量） | 搜索页并入；新增领域页签；关键词推送→领域收件箱；信号页签收拢 |
| 素材 | 列表/卡片、导入、标签、筛选、批量、导出；**可标记「我的历史文章」**（origin） | 基本不变；补素材包导出（P2）；增历史文章标记/筛选 |
| 选题 | 候选 / 看板 / 方法；**选题思考入口（复制提示词）** | 新增候选与方法页签；看板卡片显示评分拆解+理由+简报；灵感参考并入候选 |
| 对标 | 已关注 / 找对标；详情含爆款拆解 | 新增找对标与拆解 |
| 账号 | 我的账号、方向基线（含我的历史文章计数） | 新增方向基线；收藏转素材为后置项（4.4） |
| 定位 | 画像、领域管理、偏好规则、行为账本、重新引导 | 新增页面 |
| 设置 | 存储 / 来源与能力 / 采集 / 界面 / 诊断 | 采集分区升级为来源与能力视图 |

- 现有 `TopicsPage` 的「灵感参考」与「偏好规则」面板拆分：灵感→候选页签，规则→定位页。
- 深链/默认页：`uiPrefs.defaultPage` 保持；新增 `uiPrefs.lastPage` 可选（P2）。

### 5.10 DSH 工具面（8 → 9 个）

| 工具 | 变化 | actions |
|---|---|---|
| `topicbar_profile`（新） | 定位、领域、偏好规则、行为账本、领域模板、方向基线、引导 | `get`、`update`、`domains`、`unread`、`create_domain`、`update_domain`、`delete_domain`、`backfill_domain`、`templates`、`baseline`、`preferences`、`rules`、`set_rule`、`delete_rule`、`feedback`、`feedback_list`、`delete_feedback`、`clear_feedback`、`onboarding` |
| `topicbar_hot` | 旧调用不变；增领域流与状态流转 | 无 `action` 或 `action:list`（旧参数原样生效；+可选 `domainId`、`state`）、`action:refresh`（等价旧 `refresh:true`）、`action:mark`（domainId+itemId+state） |
| `topicbar_topics` | 增候选、解释、重算、方法、**思考上下文**；证据支持对标作品；`generate` 双路径 | `list`、`get`、`create`、`generate`、`delete`、`candidates`、`context`、`explain`、`rescore`、`update`、`status`、`evidence`、`evidence-update`、`evidence-delete`、`stats`、`export`、`methods`、`method` |
| `topicbar_accounts` | 增找对标与拆解 | 原有 13 个 + `discover`、`analyze`、`baseline` |
| `topicbar_signals` | 旧 action 全部保留一版别名；规范面收窄为外部信号 | 规范：`clusters`、`rising`、`quality`；别名（一版内映射到新工具，见附录 B）：`subscriptions`、`subscribe`、`update_subscription`、`unsubscribe`、`backfill`、`inbox`、`unread`、`mark_hit`、`suggestions`、`profile`、`feedback`、`feedback_list`、`delete_feedback`、`clear_feedback`、`rules`、`set_rule`、`delete_rule` |
| `topicbar_library` | 参数增量（可选 `origin`/`platform`/`publishedAt`；`bulkAction:'set_origin'`；`list` 过滤 `origin`），旧调用不变 | 原有全部 action + 增量参数 |
| `topicbar_search`、`topicbar_read`、`topicbar_settings` | 不变 | 不变 |

- **兼容承诺**：一版内**无破坏性变更**——旧 action、旧参数、旧返回 DTO 全部保持（逐字段映射与副作用说明见附录 B；`generate` 的 `rationale` 现状即被忽略，保持忽略）；新增字段为增量（`reasons`/`brief`/`scoreVersion`）；`topicbar_topics:context` 与 `topicbar_library` 的可选参数为增量。下一版移除别名属于下一版的破坏性变更，另行确认。`topicbar_signals` 的描述与 enum 更新，标注哪些是别名。
- `topicbar_topics:context`：参数与返回见 5.7.3；只读、不写库、不调模型；`candidates` 的 material 类排除 `origin='own_article'` 素材；`create`/`evidence` 允许引用 `own_article` 素材作为证据。
- `topicbar_topics:delete`：`{id}`，事务内**只执行 `DELETE FROM topics WHERE id=?`**，由外键 `ON DELETE CASCADE` 清理 `topic_domains` 与 `topic_evidence`（**不先显式删除证据**，否则最后一条证据会触发 `trg_evidence_min_one`；触发器带 `WHEN EXISTS (SELECT 1 FROM topics WHERE id=OLD.topic_id)` 条件，父行删除后的级联不拦截）；返回 `{id, deleted:true}`，不存在抛 `NOT_FOUND`；用于「删除选题以解锁被引用的对标账号/作品」；HTTP `DELETE /topics/:id`；不提供批量删除。验收：单证据选题可被 `delete` 成功删除；直接 `DELETE FROM topic_evidence` 删最后一条仍被触发器拒绝。
- `tests/tool-contract.test.mjs` 同步更新为 9 工具契约，并新增「旧调用回归」：每个旧 action/参数组合按附录 B 调用，断言返回字段与副作用（订阅命中→领域流、偏好规则、反馈账本、素材 generate 等）与改造前一致。
- 所有工具返回保持 `{ok, data}`/`{ok:false, error:{code,message}}`；工具描述同步改写，明确「只做选题、不创作」。

### 5.11 HTTP API 变化

新增：`GET/PUT /profile`；`GET/POST /domains`；`GET/PATCH/DELETE /domains/:id`；`GET /domains/:id/feed`；`POST /domains/:id/refresh`（自动搜索）；`POST /domains/:id/backfill`；`GET /domains/unread`；`GET /topics/candidates`；**`GET /topics/context`**（参数同 5.7.3，只读）；`GET /topics/:id/explain`；`POST /topics/rescore`；`DELETE /topics/:id`；`GET /methods`、`GET /methods/:name`（3 个技能）；`GET /accounts/discover`；`POST /accounts/:id/analyze`；`GET /accounts/baseline`；`GET /capabilities`。素材相关接口（列表/创建/更新/批量）增**可选** `origin`/`platform`/`publishedAt` 与 `list` 的 `origin` 过滤，旧调用不变。
保留兼容：`/subscriptions*` 一个版本内映射到 domains（deprecated 标注，字段同形）；**`GET /signals/suggestions` 一个版本内继续调用保留的旧 `signals.suggestions` 实现并返回旧 DTO**（`{items:[{itemId, clusterKey, title, url, platform, platforms, platformCount, itemCount, bestRank, latestAt, visibility, reasons}], total, profileSummary, note}`），与工具别名语义一致（对应评审 P1-3）；新路由 `/topics/candidates` 才返回候选 DTO。补现有 HTTP 响应 golden 回归测试。

### 5.12 模块落位（遵守现有分层）

- Domain（零 I/O）：`lib/domain/profile.js`（画像/领域校验）、`lib/domain/domain-templates.js`、`lib/domain/candidates.js`（候选聚合/查重/偏好应用，含共享 `overlapScore` 纯函数）、`lib/domain/ideation-context.js`（历史摘要/词频/重叠/空白，复用 `overlapScore`）、`lib/domain/reasons.js`（事实理由生成）、`lib/domain/benchmark-analysis.js`（作品拆解/主题簇）、`lib/domain/scoring.js`（v2 口径，新增纯函数，保留 v1 导出）、`lib/domain/signals.js`（复用规则解析/匹配/聚类/动量）。
- Application：`lib/app/profile-service.js`、`lib/app/domain-service.js`（领域 CRUD/流/自动搜索/来源合并/内部预算键 `domainSearchBudget` 读写）、`lib/app/settings-service.js`（`domainSearch.dailyBudget` 校验，拒绝 `budget`）、`lib/app/library-service.js`（素材新字段 CRUD/批量 `set_origin`）、`lib/app/read-service.js`（URL 导入写新字段）、`lib/app/candidate-service.js`（组合 repos + domain 函数）、`lib/app/ideation-service.js`（组装 `topics.context`：候选（`includeUsed=true`）+ 历史选题（`usedAt` 由事件派生）+ 我的历史文章 + 重叠/空白 + 截断口径）、`lib/app/topic-service.js`（评分 v2/理由/explain/rescore/证据三态/选题-领域快照）、`lib/app/account-service.js` + `lib/app/accounts/discover.js`、`lib/app/accounts/analysis.js`、`lib/app/capability-service.js`。
- Interface：`lib/tools/index.js`（9 工具，`topicbar_library` 增量参数与 `url` 分支透传）、`lib/api/*`（路由，素材接口增量参数）、`lib/skills/register.js` + `lib/skills/content/topicbar-topic-ideation.md`、`topicbar-topic-review.md`、`topicbar-benchmark-analysis.md`（运行时技能）、`client/src/index.js`（页面改造，可拆分为 `client/src/pages/*.js` 以控制单文件体积，构建产物仍为单 bundle）。
- Infra：`lib/infra/sqlite/migrations/0007_topic_core.sql` + 同事务迁移钩子 `0007_topic_core.backfill.mjs`（`up(db)`，在 SQL 之后、写入 `schema_migrations` 之前于同一事务内执行；`lib/infra/sqlite/migrate.js` 扩展支持 `.sql` + 伴随 `.mjs`，checksum 覆盖两者；钩子抛错则整事务回滚并按现有机制从备份恢复）、repos 扩展（`domains`、`profile`、`topics` 新列、`materials` 新列与 `origin` 过滤/行映射（`materials-repository.js`）、`account_analyses`、`topic_domains`、证据复合外键、新增索引；settings 内部键 `domainSearchBudget` 经现有 `settings-repository.js` 读写）、`lib/infra/backup/data-manager.js`（`cleanupCache` 增 `domain_items` 保护）。
- 依赖方向与现有规则一致：Application 不 import 适配器实现；Domain 不 import Node 内建；UI/工具不直接访问 SQLite/适配器。

### 5.13 后置项：收藏转素材（本轮不做）

- 现状：`self-sync` 仅把收藏写入 `content_items` 与 `account_works(relation='favorite')`（`lib/app/accounts/self-sync.js:178-183`）；`lib/accounts/index.js:19-30` 通用能力默认 `favorites:false`，无任何适配器实现 `favorites()`，`self-sync.js:52-55` 仅在声明与实现同时存在时才读取收藏，因此真实数据入口为零。
- 决策（对应评审 P0-5）：**移出本轮闭环与 P3 交付**；本轮不新增 `importFavorites` 工具/API/表/测试，不把「收藏同步」计入「我的账号」现有能力（`/capabilities` 中 `favorites` 按适配器真实值输出 `false`）。
- 后置立项条件：先由某个明确平台实现并声明 `favorites:true` 并通过真实登录态验收，再单独立项（导入用例、按 `item_id` 去重、来源标注、事务与幂等测试、工具/API 扩展）。

---

## 6. 与「专注选题」定位的对应关系

| 选题环节 | 用户/Agent 的问题 | 插件能力 | 来源（借鉴/适配/自研） |
|---|---|---|---|
| 定方向 | 我是谁、写给谁、主投哪、关注什么 | 定位画像 + 关注领域 + 领域模板 + 引导 | 借鉴 spacewrite 领域/引导（B1/B5），自研画像 |
| 找信号 | 今天有什么值得看 | 领域流（热榜命中+搜索命中+收件箱）、热榜、搜索、共振/升温 | 现有 + 借鉴领域（B1/A5） |
| 选素材 | 这个值得留吗、能当证据吗、是不是我的历史文章 | 素材库、阅读、未用素材；**历史文章标记（我的历史文章）** | 现有 + 适配（`origin`；收藏转素材为后置项，见 4.4） |
| 看对标 | 谁做得好、为什么好 | 找对标候选、爆款拆解、对标作品作证据 | 借鉴 spacewrite 找对标/analysis（B3/B4） |
| 看自己 | 我最近在讲什么、会不会重复 | 方向基线、候选查重、**我的历史文章（账号作品 + 历史文章素材）** | 借鉴账号用于方向（A8） |
| 出候选 | 今天能做什么选题 | 候选池（五类来源）+ 评分预览 + 理由；**选题思考上下文（热点候选 + 历史选题 + 我的历史文章 + 重叠/空白提示）** | 借鉴可解释选题（B2/A7/B8） |
| 评估 | 为什么适合我、分怎么来的 | 四维评分 v2 + 拆解 + 事实理由 | 自研（可解释） |
| 思考 | 结合热点和历史，我能做什么新选题 | 选题技能（`topicbar-topic-ideation`/`topicbar-topic-review`）+ `topics.context` → DSH Agent 建议清单 → 用户确认后落卡 | 借鉴 spacewrite Agent + 技能方法（B8/A2/A7） |
| 决策 | 做不做、怎么做方向 | 看板状态、角度/读者/简报、DSH Agent 提示词交接 | 借鉴（B2/A1） |
| 交接 | 交给创作环节 | 选题简报/素材包导出（开放格式） | 借鉴（B7） |
| 方法 | 我该怎么判断 | 3 个 DSH 运行时技能（核心 `topicbar-topic-ideation`）+ 方法页 | 适配（A2） |

**每个现有功能都映射到上表某一环**；映射不到创作/发布/聊天/商业的功能（D1–D8）不进入方案。

---

## 7. 对 DSH 现有模型与功能的沿用

| DSH 能力 | 本插件的沿用方式 | 明确不做的 |
|---|---|---|
| DSH 会话中的模型 | 所有定性判断（候选取舍、选题思考、角度、受众、推荐理由文字、与历史的关系）由用户在 DSH 会话中已配置的模型完成；插件只提供工具与确定性事实/上下文（含 `topics.context`、重叠/词频/空白计算） | 不调用任何外部/内置 LLM API，不配置 API Key，不做模型选择界面，不做 Embedding/ASR/OCR；模型不得写 `brief_json`，不得生成可发布文案 |
| DSH 工具机制（`ctx.tools.register`） | 9 个 `topicbar_*` 工具（沿用现有注册方式与 `{ok,data}` 协议） | 不做 MCP Server，不做独立工具协议 |
| DSH 技能机制（`ctx.skills.register`） | 注册 3 个选题方法运行时技能（`source:'runtime'`，`provider:'dsh-topicbar'`），核心 `topicbar-topic-ideation`（选题思考）、`topicbar-topic-review`、`topicbar-benchmark-analysis`；内容文件在 `lib/skills/content/` 随包发布，卸载自动移除 | 不建第二套技能系统，不做技能市场/联网安装/创作技能 |
| DSH 会话与对话 | 「复制提示词到 DSH 对话」交接卡片：把当前领域/候选/对标/选题思考上下文写成一段提示词，用户粘贴到 DSH 会话，由 DSH Agent 加载选题技能、调工具完成 | 不内嵌对话、不保存会话、不做任务系统 |
| DSH Web 插件页 + `webServer` 路由 | 沿用现有 `/topicbar/api` 与客户端页面；改造页面与新增路由 | 不另起服务、不做移动端/桌面壳 |
| DSH 插件管理与 profile | 沿用 `plugin_manager`/`dsh plugin` 安装启用；零第三方依赖 | 不做自动更新、匿名统计、商业账号 |
| DSH 权限/审批 | 工具调用受 DSH 会话现有权限策略约束；插件不自建授权体系 | 不做付费权限/业务授权 |
| 其他 Agent | 不感知、不调用；DSH 是否使用子代理由用户与 DSH 决定 | 不接 Kimi/Codex/Claude 等 CLI，不做 `dsh acp` 反向外供 |

---

## 8. 明确不包含的内容

- **不含创作功能**：不生成/改写正文、成稿标题、标题文案、文案、脚本、封面、配图、音视频（选题卡的工作标题是选题名，可由 Agent 建议并写入 `topics.title`，不是成稿标题）；不发布、不排期、不绑定创作文件夹；3 个方法技能只讲选题；选题思考产出的是选题建议与选题卡（工作标题、角度、读者、平台、证据、理由），不是正文或可发布文案；选题卡的 `brief_json` 只允许 5.3 定义的固定枚举与事实计数（`format`/`length`/`nextStep`/`evidenceCount`/`platform`），**无自由文本字段**，属于选题决策与交接，不是可发布内容；验收测试断言 brief 字段集合与枚举取值。
- **不引入其他 agent**：不内嵌对话、不接外部 CLI Agent、不做 MCP、不调 DSH 子代理、不做多 Agent 协作；选题思考由用户在 DSH 会话中驱动其现有 Agent 完成，插件不新增 Agent。
- **不引入其他 AI**：不调用 LLM/ASR/OCR/Embedding/生图/TTS；不下载模型；不配 API Key；不引入付费 AI 接口；`topics.context` 的重叠/词频/空白计算为确定性算法，不含模型调用。
- **不引入付费 API 与商业能力**：不接 TikHub/redfox/今日热榜等付费源；不做插件市场、订阅、兑换码、统计上报。

---

## 9. 数据迁移（schema v6 → v7）

1. 迁移前自动备份（沿用现有备份机制）。
2. **迁移原子性（对应评审 P0-4）**：现有 `migrate()` 在 `db.exec(m.sql)` 成功后立即插入 `schema_migrations` 并 `COMMIT`（`lib/infra/sqlite/migrate.js:108-135`），若把 Node 回填放在迁移之后，回填失败或进程中断会让库停在「已标记 v7 但 `topic_domains` 缺失」的状态且下次迁移跳过 0007。v7 改为**同事务迁移钩子**：`migrate.js` 读取 `0007_topic_core.sql` 的伴随文件 `0007_topic_core.backfill.mjs`（`export function up(db)`），在 `BEGIN IMMEDIATE` 内依次执行 SQL → 钩子 → 插入 `schema_migrations` → `COMMIT`；任一步抛错则 `ROLLBACK` 并按现有机制从备份恢复。checksum = `sha256(sql 文本 + 钩子文本)`，两者任一变化都会触发 checksum mismatch。不引入 pending 状态表、不依赖启动后续跑。
3. `0007_topic_core.sql`（事务内）：
   - 新建 `creator_profile`（插入默认行 id=1）、`domains`、`domain_items`、`topic_domains`、`account_analyses`。
   - `topics` 增列 `reasons_json`、`brief_json`、`score_version`（默认 2；已有行回填 1）、`origin_json`；新增 `idx_topics_created_at`。
   - 重建 `topic_evidence`：新增 `account_id`/`work_item_id`/`work_relation` 与复合外键（`ON DELETE RESTRICT`）、`material_id` 保留 `ON DELETE RESTRICT`、唯一索引与引用索引（见 5.2）、触发器 `trg_evidence_min_one`；保留原行与 id。
   - `materials` 增列（v6）：`origin TEXT NOT NULL DEFAULT 'general' CHECK (origin IN ('general','own_article'))`、`platform TEXT`、`published_at TEXT`；建 `idx_materials_origin(origin, created_at)`；已有素材默认 `general`（无歧义回填）。
   - 回填 `domains`：`id=keyword_subscriptions.id`、`name=COALESCE(NULLIF(name,''), rule)`、`rule`、`keywords_json=NULL`（读取时由规则派生）、`platforms_json`、`enabled`、`max_hits_per_run`、`last_matched_at`、`auto_search=0`、`last_attempt_at=NULL`、`last_searched_at=NULL`、`last_search_status=NULL`、时间戳。
   - 回填 `domain_items`：来自 `subscription_hits`（`domain_id=subscription_id`、`item_id`、`first_seen_at=matched_at`、`matched_terms_json`、`state`）；`origins_json` **按 `sources.kind` 回填**（对应评审 P0-1）：`SELECT DISTINCT s.kind FROM content_item_sources cis JOIN sources s ON s.id = cis.source_id WHERE cis.item_id = h.item_id AND s.kind IN ('hot','search','read') ORDER BY s.kind` 组成的 JSON 数组；结果为空才写 `'["unknown"]'`。搜索与阅读都会写 `content_item_sources`（`lib/app/search-service.js:136-140`、`lib/app/read-service.js:138-142` 调 `repos.items.linkSource`），因此不能以「存在来源关联」判定为 hot。`account` 类来源不计入。
   - 旧表 `keyword_subscriptions`/`subscription_hits` 保留只读、停止写入，下一版（0008）移除；`/subscriptions*` API 与 `topicbar_signals` 旧 action 一个版本内映射兼容。
4. 迁移钩子 `up(db)` 内的 Node 步骤：
   - `backfillTopicDomains(db)`：对已有选题按证据文本与迁移后的领域规则做确定性匹配写入 `topic_domains`（幂等、同事务）。
   - 新写入的 `domain_items.origins_json` 由领域匹配钩子按实际入口取并集：热榜刷新→`hot`、领域自动搜索→`search`、阅读→`read`；无来源关联的旧条目保持 `unknown`。
5. `cleanupCache`（`lib/infra/backup/data-manager.js:283-299`）：在现有 `subscription_hits` 保护之外增加 `domain_items` 保护（表存在性判断，与 `subscription_hits` 同模式）——`AND NOT EXISTS (SELECT 1 FROM domain_items di WHERE di.item_id = content_items.id)`（走 `idx_domain_items_item`）；`account_works`、`topic_evidence`、`materials` 保护保持。`domain_items.item_id ON DELETE CASCADE` 因此不会随缓存清理级联删除未读/已读/忽略状态。
6. 迁移测试：
   - v6 样例库（含订阅、命中、选题、证据、账号作品）→ v7 行数/外键/索引/CHECK/触发器校验；重复迁移幂等；失败回滚。
   - **钩子原子性**：钩子抛错 → SQL 与 `schema_migrations` 一并回滚（库仍为 v6，可从备份恢复）；重启/重跑后成功；重复执行幂等；`schema_migrations.checksum` 随 SQL 或钩子任一变化失配。
   - **来源回填**：仅搜索（`search` 来源）→ `["search"]`；仅阅读 → `["read"]`；热榜+搜索混合 → `["hot","search"]`；多来源去重；无来源关联 → `["unknown"]`；`account` 类来源不计入。
   - 复合外键：合法作品证据可写入；不存在的 (account,item,relation) 被拒；删除被引用账号/作品被 RESTRICT 拒绝；服务层 `accounts.remove` 抛 `CONFLICT` 且不删数据；解锁路径（先加新证据再删旧证据；`topics.delete`）测试。
   - 素材 RESTRICT 保留；删除最后一条证据被服务层与触发器双重拦截；删除选题本身不被触发器拦截。
   - `cleanupCache` 保留 `domain_items`（含 dismissed 墓碑）、`subscription_hits`、`account_works`、`topic_evidence`、`materials` 引用条目。
   - **索引验收**：`EXPLAIN QUERY PLAN` 断言 `sameDomainTopics` 命中 `idx_topics_created_at` 与 `idx_topic_domains_domain`、`cleanupCache` 反查命中 `idx_domain_items_item`、账号删除/外键检查命中 `idx_evidence_work_ref`、历史文章列表按 `origin` 过滤命中 `idx_materials_origin`。
   - **materials 增列（v6）**：已有素材默认 `general`；非法 `origin` 被 CHECK 拒绝；`origin`/`platform`/`published_at` 可空与更新；`own_article` 素材可作选题证据且删除受 `RESTRICT` 保护；`candidates` material 类排除 `own_article`；现有素材 CRUD/导出/FTS/`cleanupCache` 回归不变。

---

## 10. 实施路线与验收

> 实施在方案评审通过并经用户确认第 12 节决策点后启动；本方案只交方案。

| 阶段 | 内容 | 验收 |
|---|---|---|
| P0 | 评审通过、用户确认迁移与决策点、ADR 落 `docs/ARCHITECTURE.md` | 文档一致 |
| P1 | schema v7 + 索引 + **`materials` 增列（`origin/platform/published_at`）** + repos + 同事务迁移钩子（复合外键/触发器/按 `sources.kind` 回填/`backfillTopicDomains`）+ `cleanupCache` 保护；`profile-service`、`domain-service`（领域 CRUD/流/回填/来源合并/自动搜索全局预算与 `last_attempt_at` 公平调度/人工归属保留） | `pnpm test` 全绿；迁移/幂等/回滚/钩子失败恢复/外键/删除保护与解锁/来源保真（仅搜索、仅阅读、混合、无来源）/缓存清理/索引 `EXPLAIN QUERY PLAN` 测试；**materials 增列默认值/CHECK/过滤/作证据/候选排除/旧功能回归测试**；人工 `domainIds` 在改标题/证据/`rescore` 后仍保留、`domainIds:[]` 清空人工行、删领域级联测试；**`domainIds` 新增/移除/清空后竞争度与 `score_json` 同步更新测试**；自动搜索跳过前 3 个领域后第 4 个仍执行测试、**跳过/失败领域 6 小时内不重复选中且 6 小时后恢复测试**、**预算持久化（`used=59` 重启后仅 1 次、跨日重置）测试**；**`domainSearch` 设置白名单与 `dailyBudget` 校验测试、`settings.set` 写入 `budget`/未知字段被拒且内部 `domainSearchBudget` 不受影响测试**；**materials 新字段经 LibraryService/ReadService/仓储/工具/API 全链路写入、`set_origin` 事务、URL 导入写新字段、旧调用回归测试** |
| P2 | 评分 v2 + 拆解 + 事实理由 + `explain`（只读）+ `rescore`；`topic-service` 三态证据与 `topic_domains` 快照；brief 枚举边界 | 单测：空画像+空领域 ≡ v1；单分量缺失；多领域；历史版本；`explain` 不写库；brief 字段集合与枚举 |
| P3 | 候选池（五类来源/合并身份与唯一键/跨类型查重/隐藏先行过滤再聚类/沿用偏好画像/确定系数排序）+ `generate` 双路径；`accounts.discover`/`analyze`/`baseline`；**`ideation-context` 纯函数 + `ideation-service` + `topics.context`（历史选题/我的历史文章/重叠/空白/词频）** | 候选键唯一性与 STALE 测试；簇成员并入测试；跨类型查重测试；偏好 hide/affinity/reasons 测试；**隐藏成员不进簇测试（hidden 成员不成为代表/不贡献 platformCount/itemCount/domainIds/reasons）**；discover 查询计划/时间窗/无日期/低置信作者/输出 Schema 测试（mock 适配器，含 `addable` 与 `parsePublicTarget` 一致、小红书/知乎 `needs_profile_url`、无 `profileUrl` 字段、**平台状态映射表 cached/empty/cooling/not_logged_in/failed/unsupported 测试**）；拆解快照测试；**`context` 测试：有/无历史文章（`hasOwnArticles`）、账号作品与 `own_article` 素材合并、重复/延续/新方向阈值、gaps、上限与截断、只读不写库、词频**；**`context` 回归：已用证据 `includeUsed=true` 标 `duplicate` 且默认 `candidates` 仍排除、Dice 0.2/0.6 边界与空词集、`usedAt` 事件派生/无事件 `null`、分区截断与 `limits.truncated` 并集、`ownArticleLimit` 全局上限合并排序** |
| P4 | 9 工具 + HTTP API + **3 个运行时技能（`topicbar-topic-ideation`/`topicbar-topic-review`/`topicbar-benchmark-analysis`）** + 方法页 | `tool-contract.test.mjs` 9 工具契约（含 `topics.context`、`library` 增量参数与旧调用） + 附录 B 旧调用 golden 回归（含 `inbox`/`unread`/`mark_hit` 副作用/`suggestions` DTO/`generate` 忽略 `rationale`）；3 技能注册/读取/卸载测试 + `npm pack` 含 3 个内容文件 + 技能正文含「历史选题/历史文章/选题名 vs 成稿标题/用户确认后落卡/不创作」断言、`context` DTO 字段（`scoreTotal`/各分区 `truncated`/`limits.truncated`）契约测试；API 路由测试（含 `DELETE /topics/:id`、`GET /topics/context`、`GET /signals/suggestions` 旧 DTO golden 回归） |
| P5 | 客户端 IA 改造（发现/选题/对标/账号/定位/设置）、来源级能力视图、引导、提示词交接；**选题思考入口/复制提示词、素材「我的历史文章」标记与筛选、账号历史文章计数** | 客户端构建测试；页面交互测试；真实浏览器走查（领域→候选→**选题思考（热点+历史）→ 建议 → 确认落卡**→explain→导出；素材标记历史文章） |
| P6 | 文档（PRD/ARCHITECTURE/DETAIL/README）、NOTES、验收清单 | 文档与实现一致；无遗留旧口径 |

**实施验收硬指标**：零新增第三方依赖；`pnpm test` 全绿；不出现任何 LLM/外部 Agent/API Key/ASR/OCR 调用（代码检索 + 依赖审计）；导出格式仍为开放 Markdown/JSON/ZIP；`topicbar_topics` 等工具描述明确「不创作」；`brief_json` 无自由文本；打包产物含 3 个技能内容文件；3 个技能正文含选题思考方法（热点 + 历史选题 + 我的历史文章）与「用户确认后落卡、不写正文」边界声明；`topics.context` 只读且无模型调用。

---

## 11. 风险与对策

| 风险 | 对策 |
|---|---|
| 找对标依赖搜索登录态，结果可能稀薄 | 逐平台返回成功/失败/未登录/冷却；每平台 1 条查询控制预算；候选不足时明说并给出「手动粘贴主页」入口；不编造数据；不把失败当空结果 |
| 领域自动搜索触发平台风控 | 默认关闭；每领域 ≤1 次/6 小时；只搜领域平台；遵守现有 30 秒/平台限速、冷却与并发守卫；关键词上限；**全局预算**（5.6）：串行并发 1、单轮 ≤3 个领域、每领域单轮 ≤6 个平台、全局每日 ≤60 次请求（用户可写 `settings.domainSearch.dailyBudget`，1–200，默认 60），当日计数持久化在内部键 `domainSearchBudget={date,used}`（仅 domain-service 读写，`settings.set` 不可改写，重启不丢）；到期唯一按 `last_attempt_at`；超预算记 `skipped_budget` 并写入 `events`，不积压队列 |
| 评分口径变化影响历史可比 | 权重不变；空画像+空领域严格等于 v1；`topic_domains` 快照保证历史归属不漂移；`version` 与 `breakdown` 落库；历史按需重算；`explain` 只读可复核 |
| 中文分词/主题簇启发式误判 | 复用现有停用词与 tokenize；理由只写「共享词」事实不写语义结论；拆解标注样本量与时间窗；样本不足给提示 |
| 迁移丢数据/破坏外键/删掉最后证据/回填半途失败 | 迁移前备份；SQL 与 Node 回填在**同一事务**内执行（同事务迁移钩子），失败整事务回滚；复合外键 + RESTRICT + 触发器 + 服务层检查四重保护；旧表冻结保留一版；迁移/钩子失败恢复/幂等/回滚测试；用户确认后再执行 |
| 破坏性变更影响既有 Agent 提示词 | 一版内无破坏性变更；附录 B 逐项映射；旧 action/参数/返回结构回归测试；工具描述更新；版本说明写入 DETAIL |
| 范围蔓延到创作 | 每个新字段/接口过「选题闭环」检查；`brief_json` 固定枚举且无自由文本；方法技能与文档写入边界声明；评审项检查 |
| 页面重构影响可用性 | 保持 7 项导航；保留默认页设置；分阶段合并（先加定位/候选/找对标，再收拢搜索与灵感） |
| 选题思考越界为创作/自动建卡 | 技能正文与工具描述写死边界（只出建议/选题卡、用户确认后落卡）；插件不自动建卡；`brief_json` 固定枚举；验收断言技能内容与工具描述 |
| 历史文章与历史选题隐私泄露 | 全部本地 SQLite；`context` 只读本地库、不发网络、不调模型；提示词只带用户主动复制的内容；导出为本地文件 |
| 历史重叠/词频误判 | 重叠只输出共享词与阈值事实（`duplicate`/`extension`/`fresh`），最终判断由 Agent/用户；`context` 返回 `limits`/`truncated`；词频仅作参考 |
| `materials` 增列影响现有功能 | ALTER 仅加列（默认 `general`）+ 索引，旧查询/导出/工具参数不变；回归测试覆盖现有素材 CRUD/导出/FTS/`cleanupCache` |

---

## 12. 决策记录与待用户确认

**已定（方案内决策）**

- ADR-1：插件不做 AI 判断，只做确定性事实与候选；判断由 DSH 既有模型完成（依据：任务红线 + spacewrite「判断外包」手法）。
- ADR-2：领域统一承载关键词订阅（不并存两套概念）；自动搜索默认关闭（依据：成本/风控）。
- ADR-3：评分权重不变、口径升级并落 `breakdown`；空画像+空领域严格等于 v1（依据：连续性 + 可解释）。
- ADR-4：方法以 DSH 运行时技能分发，内容放 `lib/skills/content/` 随 `lib/` 白名单发布（依据：复用 DSH 现有机制，不造第二套技能系统，确保发包可用）。
- ADR-5：搜索并入发现、新增定位页，保持 7 项导航（依据：信息架构围绕选题闭环）。
- ADR-6：对标作品证据用 `account_works` 复合主键外键 + `ON DELETE RESTRICT`；解锁路径为「先加新证据再删旧证据」或 `topics.delete` 删除选题（归档不解除引用），错误提示与文档一致（依据：数据库完整性 + 不破坏「每题至少一条证据」）。
- ADR-7：能力视图以来源为行、平台为分组；`disabledSources` 保留对热榜/搜索/阅读三类源的开关语义（依据：不丢失现有来源级语义与能力）。
- ADR-8：候选身份按代表条目合并（`item:<id>` / `work:...` / `material:<id>`），键不落库、不缓存、无 TTL，重算匹配不到即 `STALE_CANDIDATE`；偏好沿用 `buildCreatorProfile`/`evaluateCandidate`（依据：唯一可实施 + 复用现有语义）。
- ADR-9：v7 迁移采用同事务迁移钩子（SQL + `up(db)` 同一事务），不引入 pending 状态；索引在 0007 一次性补全（依据：现有 `migrate()` 事务边界，失败即回滚）。
- ADR-10：收藏转素材移出本轮（0 个适配器实现 `favorites`），列为后置项（依据：无真实数据入口）。
- ADR-11：选题技能保留并强化为 3 个运行时技能，核心 `topicbar-topic-ideation`（选题思考），方法沉淀给 DSH Agent（依据：用户 `m00693` 明确要求 + spacewrite 方法技能化手法）；技能只讲选题、不含创作。
- ADR-12：历史输入统一为「我的账号作品（`is_self=1`、`relation='work'`）+ 素材 `origin='own_article'`」；`topics.context` 只做确定性上下文组装（重叠/空白/词频），不调模型、不自动建卡（依据：沿用 DSH 现有模型、保留人的决定权）。
- ADR-13：工作标题 = 选题名（`topics.title`，允许 Agent 建议、用户确认后写入）；模型与插件均不得生成成稿标题、标题文案或可发布文本（依据：5.3 brief 边界与选题思考流程的一致性）。
- ADR-14：`topics.context` 内部固定 `includeUsed=true` 取候选；候选查重与 context 重叠共用 Domain 纯函数 `overlapScore`（Dice `2×交集/(|A|+|B|)`）；关系按 `duplicate → extension → fresh` 短路；`usedAt` 由 `topic.status` 事件派生；`ownArticleLimit` 为全局上限（依据：第 6 轮评审 P0-2/3/4、P2）。

**待用户确认（涉及库表迁移/破坏性变更，实施前需点头）**

1. 将 `keyword_subscriptions`/`subscription_hits` 迁移为 `domains`/`domain_items`，旧表冻结保留一版（下一版移除别名与旧表）。
2. 重建 `topic_evidence`：第三类证据「对标作品」用 `(account_id, work_item_id, work_relation)` 复合外键 `ON DELETE RESTRICT`；素材侧 `RESTRICT` 保留；新增「每题至少一条证据」触发器；删除被证据引用的账号需先移除证据。
3. 工具面 8→9：新增 `topicbar_profile`；`topicbar_signals` 旧 action 保留一版别名；`topicbar_topics.generate` 双路径（旧素材路径不变，新增候选路径）。
4. 导航合并（搜索并入发现、新增定位页、灵感参考并入候选池）与偏好规则移入定位页。
5. `topicbar_topics` 新增 `delete` 动作（用于解锁被引用的对标账号/作品）；新增 `topicbar_profile:unread` 与 `topicbar_hot:mark` 的领域映射（见附录 B）。
6. v6 增量：`materials` 增列 `origin`/`platform`/`published_at` + 索引（ALTER ADD COLUMN，默认 `general`）；`topicbar_topics` 增 `context` 动作；`topicbar_library` 增可选参数（`origin`/`platform`/`publishedAt`、`bulkAction:'set_origin'`、`list` 过滤 `origin`）；3 个运行时技能（核心选题思考技能）。均为增量，不破坏旧调用。

---

## 附录 A：现有功能去留清单

| 现有功能 | 处置 | 说明 |
|---|---|---|
| 热榜 57 路 / 刷新 / 来源状态 | 保留 | 发现→热榜；来源健康并入来源级能力视图 |
| 搜索 17 平台 / 逐平台状态 | 保留 | 并入发现→搜索；供 discover 复用 |
| 阅读 21 来源 / 收藏 | 保留 | 不变 |
| 素材库（导入/标签/FTS/批量/导出） | 保留 + 增强 | 补素材包导出（P2）；**增「我的历史文章」标记（`origin`）与筛选**；收藏转素材为后置项（4.4） |
| 选题看板 / 证据 / 四维评分 / 导出 | 保留 + 升级 | 评分 v2、理由、brief 枚举、三态证据（含对标作品）、explain（只读）、rescore、delete、查重、选题-领域快照 |
| `topics.generate` | 保留 + 扩展 | 新增候选路径；旧素材路径与全部旧参数不变 |
| 选题思考（新） | 新增 | `topics.context` 上下文 + 3 个运行时技能（核心选题思考）+ DSH Agent 建议清单 → 用户确认后落卡；不自动建卡、不创作 |
| 灵感参考（suggestions） | 合并 | 并入候选池；旧 action 别名一版 |
| 偏好规则 / 行为账本 | 保留 | 迁入定位页；作用于候选过滤/排序 |
| 跨平台共振 / 升温 / 采集质量 | 保留 | 发现→信号；同时作为候选来源 |
| 关键词订阅 / 收件箱 | 改造为领域 | 订阅→领域，收件箱→领域流（来源数组）；自动搜索默认关 |
| 对标（手动添加/作品/爆款/趋势） | 保留 + 增强 | 新增 discover、analyze、作品作证据（复合外键） |
| 我的账号（登录/同步/收藏/冷却） | 保留 + 增强 | 新增方向基线；**我的账号作品作为「我的历史文章」来源之一**；能力按适配器真实声明展示（`favorites` 当前均为 `false`；收藏转素材为后置项） |
| 设置（存储/采集/界面/诊断） | 保留 + 改造 | 采集分区升级为来源级「来源与能力」 |
| 8 个 DSH 工具 | 改造为 9 个 | 见 5.10 与附录 B；`topicbar_topics` 增 `context`、`topicbar_library` 增可选增量参数；一版内无破坏性变更 |
| 备份/恢复/保留/导入导出 | 保留 | 迁移前备份；`cleanupCache` 增 `domain_items` 保护 |
| 引导 | 新增 | 3 步引导写画像/领域 |

## 附录 B：工具 action 迁移表（逐项契约）

**B.1 `topicbar_signals` → 新位置（一版内全部保留为别名，参数与返回同形）**

| 旧 action | 旧参数 | 新规范位置 | 新参数与返回映射 |
|---|---|---|---|
| `subscriptions` | `enabled` | `topicbar_profile:domains` | `{enabled}`；返回 `{items:[{id,name,rule,platforms,enabled,maxHitsPerRun,lastMatchedAt,unreadCount,totalHits,createdAt,updatedAt}], total, unreadTotal}` 同形 |
| `subscribe` | `rule`/`keyword`、`platforms`、`name`、`enabled`、`maxHitsPerRun`、`backfill`、`backfillLimit` | `topicbar_profile:create_domain` | 同名参数；返回 domain 对象 + `backfill:{scanned,matched,skipped}`（与现 `create` 同形） |
| `update_subscription` | `id`/`subscriptionId` + `name/rule/platforms/enabled/maxHitsPerRun` | `topicbar_profile:update_domain` | 同形 |
| `unsubscribe` | `id`/`subscriptionId` | `topicbar_profile:delete_domain` | 同形 |
| `backfill` | `id`/`subscriptionId`、`limit` | `topicbar_profile:backfill_domain` | 返回 `{scanned, matched, skipped}` 同形 |
| `inbox` | `subscriptionId`、`state`、`limit`、`offset` | `topicbar_hot:list`（`domainId`、`state`、`limit`、`offset`） | **扁平条目**（`lib/app/subscription-service.js:192-223`）：`{subscriptionId, subscriptionName, subscriptionRule, itemId, matchedAt, matchedTerms, state, platform, title, summary, url, canonicalUrl, authorName, publishedAt, fetchedAt, tags}` + 外层 `{items, total, unreadTotal, limit, offset, hasMore}`；规范面字段改为 `domainId/domainName/domainRule`（其余同名同义），别名把三字段映射回 `subscription*` |
| `unread` | `subscriptionId?`（可选） | `topicbar_profile:unread`（`domainId?`） | 返回 `{unreadTotal}`（`lib/app/subscription-service.js:226-227`）；别名把 `subscriptionId` 映射为 `domainId` |
| `mark_hit` | `subscriptionId`、`itemId`、`state`、`note?` | `topicbar_hot:mark`（`domainId`、`itemId`、`state`、`note?`） | 返回 `{subscriptionId, itemId, state, materialId?, unreadTotal}`（规范面 `domainId` 替代 `subscriptionId`）；**副作用保持不变**：同状态重放返回 `{unchanged:true}`；`read` 不覆盖 `saved`/`dismissed`；`saved` 调 `library.favoriteItem`（建素材 + 记 `save` 行为，`materialId` 回传）；`dismissed` 经 `onCreatorSignal` 记 `dismiss`（`lib/app/subscription-service.js:238-286`） |
| `suggestions` | `windowHours`、`limit` | `topicbar_topics:candidates` | 旧返回（`lib/app/signal-service.js:409-470`）：`{items:[{itemId, clusterKey, title, url, platform, platforms, platformCount, itemCount, bestRank, latestAt, visibility, reasons}], total, profileSummary:{ruleCount,hideCount,signalCount}, note}`。别名一版内**保留原实现**（簇+升温+偏好评估的旧函数）直接返回旧结构；规范面 candidates 见 5.4。下一版移除别名时再删除旧实现 |
| `profile` | — | `topicbar_profile:preferences` | 返回偏好画像（原 `signals.profile()` 结构）同形 |
| `feedback` | `signalAction`/`feedbackAction`、`facet`、`value`、`scope`、`topicId`、`itemId`、`materialId`、`note` | `topicbar_profile:feedback` | 同形 |
| `feedback_list` | `signalAction`、`limit`、`offset` | `topicbar_profile:feedback_list` | 同形 |
| `delete_feedback` | `id` | `topicbar_profile:delete_feedback` | 同形 |
| `clear_feedback` | — | `topicbar_profile:clear_feedback` | 同形 |
| `rules` | `scope`、`stance` | `topicbar_profile:rules` | 同形 |
| `set_rule` | `id`、`facet`、`value`、`scope`、`stance`、`note` | `topicbar_profile:set_rule` | 同形 |
| `delete_rule` | `id` | `topicbar_profile:delete_rule` | 同形 |
| `clusters` / `rising` / `quality` | 原参数 | 不变（`topicbar_signals` 规范面） | 同形 |

**B.2 `topicbar_hot`**

| 调用 | 行为 |
|---|---|
| 旧调用（无 `action`；`platform/source/category/keyword/sort/page/pageSize/limit/refresh:boolean`） | **完全不变**（`refresh:true` 先刷新再返回缓存；返回 `{ok, data}` 同形） |
| `action:'list'`（新） | 等价无 action；可加 `domainId`、`state` 读领域流 |
| `action:'refresh'`（新） | 等价 `refresh:true` |
| `action:'mark'`（新） | 必填 `domainId`+`itemId`+`state`；等价旧 `mark_hit` |

**B.3 `topicbar_topics`**

| action | 参数与行为 |
|---|---|
| `list`/`get`/`create`/`update`/`status`/`evidence`/`evidence-update`/`evidence-delete`/`stats`/`export` | 原参数与返回不变；`evidence*` 新增可选 `accountId`+`workItemId`+`workRelation`（与 `itemId`/`materialId` 三选一）；返回新增 `reasons`/`brief`/`scoreVersion`（增量字段，不删旧字段） |
| `generate`（旧素材路径） | 未传 `candidateKeys`/`source` 时保持现行为：`count`/`limit`、`materialIds`、`q`、`tag`、`type`、`platform`、`from`、`to`、`titlePrefix`、`angle`、`audience`、`keywords`/`keyword` 生效；**`rationale` 入参现状即被忽略（固定模板，`lib/app/topic-service.js:447-456`），保持忽略**；返回 `{generated, topics}` 同形，topics 项为增量字段（`reasons`/`brief`/`scoreVersion`） |
| `delete`（新） | `{id}`；事务内 `DELETE FROM topics WHERE id=?`，由级联清理 `topic_domains`/`topic_evidence`（不先删证据）；返回 `{id, deleted:true}` |
| `generate`（候选路径，新） | 传 `candidateKeys` 或 `source:'candidates'`（可带 `count`/`domainId`）；返回 `{generated, topics}` 同形；键失效返回 `STALE_CANDIDATE` |
| `candidates`（新） | 5.4 参数与输出 |
| `explain`（新） | `{id}`；只读，返回 `{stored, fresh, reasons, reasonsSnapshot, stale}` |
| `rescore`（新） | `{ids?}`；显式重算并写库，返回 `{rescored}` |
| `context`（新） | 5.7.3 参数与输出；只读，不写库、不调模型 |
| `methods`/`method`（新） | 列出/读取 3 个运行时技能内容（只读） |

**B.4 `topicbar_accounts`**

| action | 参数与行为 |
|---|---|
| 原 13 个（`list/get/add/update/sync/status/login/logout/remove/benchmark/refresh/works/snapshots`） | 参数与返回不变；`remove` 被证据引用时返回 `CONFLICT`（`details.topicIds`） |
| `discover`（新） | 5.5 参数与输出 |
| `analyze`（新） | `{id, refresh?}`；返回拆解快照 |
| `baseline`（新） | 无参；返回方向基线 |

**B.5 `topicbar_profile`（新）**：actions 见 5.10；`get` 返回 `{profile, domains, unreadTotal, onboardingDone}`；`create_domain` 支持 `backfill`（默认 true，与旧 `subscribe` 一致）与 `backfillLimit`。

**B.6 未变与增量工具**：`topicbar_search`、`topicbar_read`、`topicbar_settings` 的现有 action/参数/返回不变；`topicbar_library` 现有 action/参数/返回不变，增量可选参数 `origin`/`platform`/`publishedAt`、`bulkAction:'set_origin'` 与 `list` 的 `origin` 过滤（旧调用不传即默认行为不变）；`topicbar_topics` 新增 `context` 动作（5.7.3），原有 action 不变。收藏转素材仍为后置项，不新增 action。

**B.7 破坏性变更清单**：一版内**无**（别名与双路径覆盖全部旧调用）；下一版移除 `topicbar_signals` 别名与旧表时另行确认。

## 附录 C：spacewrite 逆推证据索引

- 视频（0.26.0）：16 张接触表（`sheet_01`–`sheet_16`，每 30 秒一帧）+ 17 张高清关键帧（`hi/`），覆盖设置（账号/通用/AI/MCP/组件/存储/关于）、新手引导、插件·技能、添加平台、我的账号、对标账号（含「让 Agent 帮你找对标」提示词页、添加对标弹窗「采集最近 100 条，最多 100」）、技能列表与安装、插件列表、内置 Agent 对话、外部 Agent 配置、热点（热榜/领域/领域详情/添加领域/自动更新）、收藏（粘贴链接/同步）、素材详情（视频转写/OCR 文本）、我的账号详情等。
- 设置→MCP 页（`sheet_09`）：显示「可调用的功能 33」，并列出工具说明（`list_tools`、`get_hot`、`check_creators`「读博主主页核实：粉丝、最近 20 条作品、点赞中位数、近 30 天发了几条」、`list_materials`、`add_materials`、`collect_ways`「只是查价，不采集、不花钱」、`collect`、`list_plugins` 等）。
- 设置→组件页（`sheet_09`，sha256 `17d6aa9d4a9bf942e6659f0be9cef09754277c01e01219e59056b1db2123dc11`）：浏览器内核约 1.35 GB、视频/播客转文字约 160 MB、图片文字识别约 31 MB、读 YouTube 字幕约 24 MB。
- 设置→AI 页（`sheet_09`）：本机 CLI（Codex、WorkBuddy、Kimi Code、MiniMax Code）+ 模型 API（provider/Base URL/API Key）+ 连接你的 Agent。
- `app.asar` 解包（0.27.0）：`package.json` 版本 0.27.0，依赖 `sherpa-onnx-node`/`pinyin-pro`；`out/main/index.js` 中 `mcp.<name>` 工具键 33 个（清单见 2.1）；外部 Agent 标识 16 个（`codex-cli`、`claude-code`、`kimi-code`、`deepseek-harness`、`gemini-cli`、`opencode`、`qwen-code`、`cursor-agent`、`codebuddy`、`trae`、`zed` 等）；付费源标识 `tikhub`、`redfox`、`guaikei`、`今日热榜`；`out/main/mcpBridge.js` 仅为 stdio ↔ 命名管道桥接启动器（创建管道、拉起 `--mcp-pipe` 子进程、转发 stdin/stdout），不含工具清单。
- 官网 <https://spacewrite.app/#top>：仅作定位参考；与视频不一致处以视频为准。
- **证据产物清单（本地临时目录，未入库）**：
  - 附件视频 `PixPin_2026-12-30_13-52-02.mp4`，sha256 `b9fef31065f98da0168f48ac84fecec4006658efdbbc612948ee318a3329c699`；
  - 接触表 `.tmp-video/sheet_01.jpg`–`sheet_16.jpg`（`sheet_09.jpg` sha256 `17d6aa9d…3dc11`；`sheet_10.jpg` sha256 `5da2416d…1afb71`）；
  - 高清关键帧 `.tmp-video/hi/`（17 张）；
  - 0.27.0 解包目录 `.tmp-video/spacewrite/app/`（`package.json` sha256 `45af9674c4a677689556e79063441f2566d6c238a7c2f43465c0b7e9c2ee4129`）。**0.27.0 相关结论（MCP 工具键 33、Agent 标识 16、`mcpBridge.js` 结构、付费源标识）仅据该本地解包产物说明，若评审环境未包含解包目录则无法独立复核；0.26.0 视频事实均可在接触表/关键帧中核对。**

## 附录 D：v1 → v2 评审修订记录

| 评审项 | 级别 | v1 问题 | v2 修订位置 |
|---|---|---|---|
| 1 对标作品证据外键与删除保护 | P0 | 引用不存在的 `account_works.id`；素材侧改回 CASCADE | 5.2 复合外键 + RESTRICT + 触发器 + 服务层检查；5.5；9；12 决策 2 |
| 2 订阅→领域来源与缓存清理 | P0 | 全部回填 `origin='hot'`；`domain_items` 未被 `cleanupCache` 保护；单 `origin` 字段 | 5.2 `origins_json`；5.13 之外见 9 第 2/4 步；3.1 存储行；10 P1 |
| 3 工具兼容契约 | P0 | `hot` 的 `refresh`、订阅字段/回填/未读、`generate` 旧参数未映射 | 5.10；附录 B 逐项映射；10 P4 旧调用回归 |
| 4 评分 v2 封闭定义 | P0 | 漏 v1 diversity；同领域选题数无来源；`explain` 读写不一致 | 5.3 封闭公式 + `topic_domains` 快照 + `explain` 只读 / `rescore` 写；10 P2 |
| 5 现状事实错误 | P0 | 对标能力夸大；收藏同步当成已有素材入库；测试数 35；客户端行号 | 3.1 重写；3.2 第 4/6 条；4.1 B8 改新增用例；5.13 收藏转素材；附录 A |
| 6 spacewrite 事实错误 | P0 | MCP 35→33；采样 20–50→100/100；`mcpBridge.js` 归因 | 2.1、2.4、2.6；附录 C 分版本标注 |
| 7 技能发包路径 | P0 | 技能放 `assets/skills/` 不在 `files` 白名单 | 5.7 `lib/skills/content/` + `npm pack` 验收；4.2 A2；12 ADR-4 |
| 8 来源与能力视图 | P0 | 平台级单布尔丢失来源语义与搜索/阅读开关 | 5.8 来源级行 + 平台分组；`disabledSources` 三类源语义保留；12 ADR-7 |
| P1-1 候选键与跨类型查重 | P1 | 无键编码/有效期；`clusterKey` 不稳定；跨类型绕过 | 5.4 稳定键 + 解析 + STALE + 底层 item 查重 + 确定系数 |
| P1-2 discover 查询扇出与时间窗 | P1 | `windowHours` 无过滤；查询数/无日期/同名作者未定义 | 5.5 查询计划/预算/时间窗/无日期/低置信作者 |
| P2 简报边界 | P2 | 未明确 brief 枚举边界 | 5.3 brief_json 固定枚举；8；7 模型行；10 P2 验收 |

## 附录 E：v2 → v3 评审修订记录

| 评审项 | 级别 | v2 问题 | v3 修订位置 |
|---|---|---|---|
| 1 领域来源回填 | P0 | 以「存在 `content_item_sources`」判 hot，搜索/阅读也被写该表（`search-service.js:136-140`、`read-service.js:138-142`） | 9 第 3 步按 `sources.kind` 聚合 `hot/search/read`，空才 `unknown`；9 第 6 步来源测试（仅搜索/仅阅读/混合/去重/无来源） |
| 2 旧工具 DTO 与副作用 | P0 | `inbox` 结构、`unread` 参数、`suggestions` 字段、`generate.rationale` 与真实代码不符 | 附录 B.1 `inbox`/`unread`/`mark_hit`/`suggestions` 逐字段映射与副作用；B.3 `generate` 注明 `rationale` 保持忽略；5.4；5.10 兼容承诺；10 P4 golden 回归 |
| 3 候选键碰撞与 TTL | P0 | `item:<id>` 跨 domain/rising 碰撞；15 分钟 TTL 无法实现 | 5.4 合并身份（`item:`/`work:`/`material:` 唯一键、kinds/domainIds 合并、奖励取最大值）、取消 TTL 仅重算匹配 + `STALE_CANDIDATE`；5.2 `origin_json`；12 ADR-8 |
| 4 迁移原子性 | P0 | SQL 迁移提交后再跑 Node 回填，失败/中断不可恢复 | 9 第 2 步同事务迁移钩子（SQL + `up(db)` 同事务，checksum 覆盖两者）；5.12；10 P1；11 风险；12 ADR-9 |
| 5 收藏转素材无数据入口 | P0 | 0 个适配器实现 `favorites`，功能全程禁用 | 4.4 后置项；5.13 改为后置说明；移除 API/工具/路线/附录 A/12 决策；6 映射表更新；12 ADR-10 |
| 6 组件体积与附件冲突 | P0 | 180MB/248MB 与 `sheet_09` 不符 | 2.2、附录 C 改为约 160MB/24MB 并附 `sheet_09` sha256 |
| 7 索引陈述与缺失索引 | P0 | 误称 `topics(created_at)` 有索引；新表/外键/清理查询缺索引 | 3.1 存储行更正；5.2 新增 `idx_topics_created_at`、`idx_topic_domains_domain`、`idx_domain_items_item`、`idx_evidence_work_ref`、`idx_evidence_item_ref`、`idx_evidence_material_ref`；5.3 口径；9 索引验收（EXPLAIN QUERY PLAN） |
| P1-1 行为账本沿用 | P1 | 候选只用了 hide 与近 7 天 dismiss | 5.4 偏好改为复用 `buildCreatorProfile` + `evaluateCandidate`（affinity 直接加分、eval reasons 合并）；12 ADR-8 |
| P1-2 账号解锁流程 | P1 | 提示「归档」不解除外键；无删除选题入口 | 5.2 证据规则 2 解锁路径；5.10/5.11 `topics.delete` 与 `DELETE /topics/:id`；9 测试；12 待确认 5 |
| P1-3 自动搜索全局预算 | P1 | 只有每领域 6h，无全局预算 | 5.6 预算条款（并发 1、单轮 ≤3 领域、每领域 ≤6 平台、每日 ≤60 请求、跳过状态与 `events`）；5.2 `last_search_status`；11 风险 |
| P2-1 discover 参数与 Schema | P2 | 签名缺 `includeUndated`，输出未定义 | 5.5 签名 + 第 7 条输出 Schema（candidates/lowConfidence/undatedSkipped/platformStatuses/failures） |
| P2-2 工具表自相矛盾 | P2 | `topicbar_library` 一边「不变」一边新增 action | 收藏转素材后置后已移除新增 action，5.10 与 B.6 一致 |
| P2-3 附件可复核性 | P2 | `hi/` 与 0.27.0 解包产物未列路径/哈希 | 附录 C 证据产物清单（路径 + sha256）与 0.27.0 结论复核范围声明 |

## 附录 F：v3 → v4 评审修订记录（第 3 轮）

| 评审项 | 级别 | v3 问题 | v4 修订位置 |
|---|---|---|---|
| 1 闭环图残留收藏同步 | P0 | 5.1 闭环图仍写「作品/收藏同步」 | 5.1 改为「我的账号（作品同步 → 方向基线）」；收藏仅留在 4.4、5.13 后置项 |
| 1 隐藏偏好与聚类顺序 | P1 | 簇先复用 `clusterEvents` 后合并，隐藏成员可能污染代表项 | 5.4 「过滤顺序（隐藏先行）」：先逐条 `evaluateCandidate` 剔除 hidden，再聚类/合并，hidden 不贡献 platforms/platformCount/itemCount/bestRank/domainIds/reasons；cluster 行与 P3 测试更新 |
| 2 自动搜索调度饥饿 | P1 | `last_searched_at` 仅在成功搜索时更新，冷却/未登录领域长期占前 3 | 5.2 新增 `last_attempt_at`；5.6 调度按 `last_attempt_at` 取前 3，选中即推进（含跳过/失败），`last_searched_at` 仅在发起搜索时更新，预算耗尽不推进；9 回填 `last_attempt_at=NULL`；P1 公平性测试 |
| 3 discover 可添加判定 | P1 | 泛化为「有 authorId 或 profileUrl」；normalize 无 profileUrl | 5.5 第 4–8 条重写：不扩展 RawItem/normalize/适配器、不输出 profileUrl；`addable` 唯一判据为 `parsePublicTarget(platform, authorId)` 通过，给出 addInput/addReason/manualHint；小红书/知乎为 `needs_profile_url`；输出 Schema 与测试更新 |
| 4 人工领域归属被覆盖 | P1 | 自动归属覆盖写入 `topic_domains`，无来源标记 | 5.2 `topic_domains` 增 `source` 列（manual/auto）；人工行只由 `domainIds` 入参改动、自动刷新只重算 auto 行并保留 manual 行、删领域级联、写入时机与测试；5.3 写评分口径同步 |
| 5 topics.delete 删除顺序 | P2 | 文字称先删证据再删选题，会触发触发器 | 5.10 与 B.3 改为只执行 `DELETE FROM topics WHERE id=?` 走外键级联，不先删证据；补单证据选题可删、直接删最后证据仍被拒的验收 |
| 6 能力视图示例 id/rateProfile | P2 | `search:xiaohongshu`、`rateProfile:null/standard` 与注册表不符 | 5.8 示例改为 `xiaohongshu.search`、`rateProfile:'search'`、`weibo.hot` 的 `rateProfile:'hot'`，并注明 sourceId/rateProfile 取注册表实际值 |
| 7 素材候选措辞冲突 | P2 | 「替代旧 generate 素材路径」与双路径保留矛盾 | 5.4 `material` 行改为「纳入候选池；旧素材建卡路径继续保留」 |

## 附录 G：v4 → v5 评审修订记录

| 评审项 | 级别 | v4 问题 | v5 修订位置 |
|---|---|---|---|
| 1 自动搜索到期口径 | P0 | 同时用 `last_searched_at` 与 `last_attempt_at` 两套到期条件，跳过/失败领域可高频重复选中 | 5.6 到期唯一口径改为 `last_attempt_at IS NULL OR last_attempt_at <= now-6h`，`last_searched_at` 仅记录实际搜索时间；新增「跳过/失败 6 小时内不重复选中、6 小时后恢复」测试；11 风险同步 |
| 2 每日预算持久化 | P1 | 未定义当日已用请求数存哪里，重启可绕过上限 | 5.6 持久化 `settings.domainSearch.budget={date,used}`，串行检查+递增后发请求，跨日重置；新增 `used=59` 重启后仅 1 次与跨日重置测试；11 风险 |
| 3 人工 domainIds 触发重算 | P1 | `domainIds` 改变竞争度但未列入写评分条件 | 5.3 写评分条件加入 `domainIds` 新增/移除/清空，同事务重算 `score_json`/`reasons_json`；10 P1 测试 |
| 4 HTTP suggestions 兼容 | P1 | HTTP 只写映射到 candidates，与附录 B 保留旧 DTO 不一致 | 5.11 改为旧路由继续调用旧实现返回旧 DTO，新路由才用 candidates；10 P4 HTTP golden 回归 |
| 5 discover 状态映射 | P2 | 写「原样返回状态」但 Schema 状态集与 SearchService 的 ok/cached/skipped/error 不同 | 5.5 第 7 条给出映射表（cached→ok/empty、skipped→cooling、NOT_LOGGED_IN→not_logged_in、其他 error→failed、无适配器→unsupported），保留 errorCode；10 P3 映射测试 |
| 6 证据删除措辞 | P2 | 5.2 仍写「事务内删证据与选题」，与 5.10 只删父行不一致 | 5.2 规则 2 统一为「仅删除 `topics` 父行，由外键级联清理 `topic_evidence` 与 `topic_domains`」 |

---

## 附录 H：v5 → v6 修订记录（用户新要求）

用户要求（`m00693`）：让 Agent 根据热点和历史选题进行新的选题思考（尤其用户有自己的历史文章时），这是重要功能点，技能不能完全抛弃（例如选题技能）。v5 已通过评审，本版在 v5 基础上做增量设计，重新提交评审。

| 修改点 | 位置 | 说明 |
|---|---|---|
| 选题技能保留并强化为 3 个 | 0.4、3.2#7、4.1 B8、4.2 A2、4.3 D4、5.7.1、7、附录 A | 核心 `topicbar-topic-ideation`（选题思考）、`topicbar-topic-review`（历史复盘/查重）、`topicbar-benchmark-analysis`；技能只讲选题方法，不含创作；方法页与 `topics method` 展示同一份 |
| Agent 选题思考闭环 | 5.1 闭环图、4.2 A7、5.7.4、5.9、10 P4/P5 | 热点候选 + 历史选题 + 我的历史文章 → `topics.context` → Agent 按技能产出建议清单 → 用户确认后 `topics.create` 落卡；不自动建卡、不写正文 |
| 历史输入 | 5.2（materials 增列 + own_article 语义）、5.7.2、9、10 P1/P3 | 我的历史文章 = 我的账号作品（`is_self=1`、`relation='work'`）+ 素材 `origin='own_article'`；素材可标记/筛选/批量；own_article 不进候选池 material 类但可作证据 |
| 思考上下文 | 5.7.3、5.10、5.11、5.12、附录 B.3/B.6 | `topicbar_topics:context` 只读、确定性（重叠/词频/空白），返回结构见 5.7.3；`topicbar_library` 可选增量参数；旧调用不变 |
| 工具面 | 5.10、附录 A、附录 B.6 | 仍为 9 工具；`topicbar_topics` 增 `context`；`topicbar_library` 从「不变」改为「参数增量」，旧调用回归测试 |
| 边界与红线 | 0.4、4.3 D9、5.1、5.7、8、11 | 明确选题思考产出为选题建议/选题卡，不是正文或可发布文案；不新增 Agent/模型；`context` 不含模型调用；用户确认后才落卡 |
| 迁移与测试 | 5.2、9、10 P1/P3/P4/P5、11 | materials ALTER + 索引 + CHECK；`context` 单测（有/无历史文章、重复/延续/新方向、gaps、截断、只读）；技能 3 文件打包与正文边界断言；UI 走查含选题思考与历史文章标记 |
| 决策记录 | 12 | 新增 ADR-11（技能保留强化）、ADR-12（历史输入与 context）；待用户确认新增第 6 项（materials 增列与工具增量） |

---

## 附录 I：v6 → v7 修订记录（第 6 轮评审；第 7 轮评审通过，剩 3 条非阻断建议：直接创建 used 时 usedAt 边界、settings 校验拒绝/剥离措辞统一、discover 输出补 cached/loginUrl 字段）

第 6 轮评审（`kimi-code/k3.1-pro`）：不通过（4 P0、3 P1/P2）。本版逐条闭合：

| 编号 | 级别 | 问题 | 修改 |
|---|---|---|---|
| 1 | P0 | 5.3 仍写模型「不得生成候选标题」，与 v6 技能/流程要求 Agent 生成工作标题并落卡冲突 | 全稿统一：工作标题=选题名（可写 `topics.title`），模型不得生成成稿标题/标题文案/可发布文本；0.4、1.1、5.1、5.3、5.7.1、5.7.4、8、ADR-13 同步 |
| 2 | P0 | `context` 的已用证据判重被候选默认 `includeUsed=false` 提前过滤 | 5.7.3：`context` 内部固定 `includeUsed=true` 取候选再标 `duplicate`，外部 `candidates` 默认不变；补回归测试（P3） |
| 3 | P0 | 5.4「交集/较小集合」与 5.7.3「Dice」公式不一致，0.2–0.6 与 ≥0.6 边界重叠 | 统一 Domain 纯函数 `overlapScore`（Dice `2×|A∩B|/(|A|+|B|)`，空集 0），`duplicate → extension → fresh` 短路，`[0.2, 0.6)`；补 0.2/0.6/空词集测试 |
| 4 | P0 | `history.items[].usedAt` 无 schema/迁移来源 | 5.7.3：由 `events(type='topic.status', payload.status='used')` 最近一条派生，无事件为 `null`，不新增列、不回填 |
| 5 | P1 | 素材新字段应用层落位缺 `library-service.js`/`read-service.js`/仓储/工具 URL 分支 | 5.7.2 新字段全链路落位、5.12 模块落位、10 P1 测试同步 |
| 6 | P1 | `domainSearch` 未进 Settings 白名单；用户可写与内部计数未分离 | 5.6：`domainSearch` 入 `SETTINGS_KEYS` 并校验 `dailyBudget` 1–200，`settings.set` 拒绝/剥离 `budget`；内部键 `domainSearchBudget` 仅 domain-service 读写；11 风险、5.12、10 P1 测试同步 |
| 7 | P2 | `context` 示例 `scorePreview` 与数值混用、`hot.truncated` 与 `limits.truncated` 不一致、`ownArticleLimit` 作用域不明 | 5.7.3：统一 `scoreTotal`；分区 `truncated` 与 `limits.truncated`（三者逻辑或）；`ownArticleLimit` 为合并列表全局上限，给出排序与计数口径 |

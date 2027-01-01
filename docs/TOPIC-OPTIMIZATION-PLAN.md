# dsh-topicbar 选题核心优化与精修方案（v1.2 规划，修订稿 v6）

- **代码基线**：`dsh-topicbar` `fd079dc`（`v1.1.0`，本地 `HEAD == origin/main`）
- **历史方案关系**：仓库既有 [TOPIC-CORE-REFACTOR.md](TOPIC-CORE-REFACTOR.md) 为 v1.0.2 → v1.1.0（schema v7）的已落地记录（由 `kimi-code/k3.1-pro` 评审通过）；本方案基于**最新代码 `fd079dc`（v1.1.0）**与附件实操视频重新对照，提出增量精修方案。本方案**不包含任何代码改动**。
- **参照物与实核方式**：
  - 附件视频：`PixPin_2026-12-30_13-52-02.mp4`（40,091,412 bytes，553.17s / 9m13s，1240×820，24fps，H.264 + AAC；音轨实测 `mean_volume: -91.0 dB`、`max_volume: -84.3 dB`，纯无声录屏）。核验方式：**每 5 秒抽帧生成 7 张总览图 + 16 张关键高分辨率帧核验**（非逐帧全量审看），画面版本号 `spacewrite_ 0.26.0`。
  - 官网对比：`https://spacewrite.app/`（已只读抓取正文）。
  - **冲突裁定（视频优先）**：官网写 `21 个 MCP 工具`、`内置 17 / 开源 38（共 55 个 Skill）`；视频实操 `0.26.0` 画面实见 **`能调用的功能 33`（33 个 MCP 工具）**、**`内置 19 / 开源 39（共 58 个 Skill）`**。本方案一律以**视频实操 `0.26.0`** 为准，并标注与官网差异。
- **硬性边界声明（全程不可违背）**：
  1. **不含任何创作功能**：不写正文、不生成成稿标题/标题文案/标题变体/开头钩子/口播脚本/封面/配图/排版、不做去 AI 味/限制词/通读审稿、不提供发布/排期或「继续代写」。允许的「工作标题」仅指选题卡 `topics.title` 选题名；既有枚举「可进入大纲」仅作状态建议，插件不执行创作。
  2. **不引入其他 agent 或 AI**：不接入外部 CLI agent、不提供独立对话界面、不内置多模型选择器、不下载本地 AI 推理模型（如 SenseVoice/PP-OCRv6/混元翻译）、不设第三方付费 API 代理。插件只沿用 **DSH 已有模型、Tools 与 Runtime Skills**。
  3. **适配而非照搬**：一切设计以「**专注于选题**」为唯一判据；凡偏离选题或已由 v1.1.0 实现的部分均不重复造轮子。
- **评审状态**：
  - 第 1 轮（`gpt-6.3-astra`）：不通过（2 P0 / 11 P1 / 3 P2）→ 已修订为 v2（见附录 A）。
  - 第 2 轮（`gpt-6.3-astra`）：不通过（**0 P0** / 11 P1 / 3 P2；原 2 项 P0 与 3 项 P2 全部闭合）→ 修订为 v3（见附录 B）。
  - 第 3 轮（`gpt-6-3-reviewer`）：不通过（**0 P0** / 5 P1 / 3 P2；硬约束全部通过）→ 修订为 v4（见附录 C）。
  - 第 4 轮（`gpt-6-3-reviewer`）：不通过（**0 P0** / 2 P1 / 2 P2；硬约束通过）→ 修订为 v5（见附录 D）。
  - 第 5 轮（`gpt-6-3-reviewer`）：不通过（**0 P0** / 1 P1 / 1 P2；D2/D3 闭合，硬约束通过）→ 修订为 v6（见附录 E）。
  - 第 6 轮（`gpt-6-3-reviewer`，`gpt-6.3-astra`）：**通过（0 P0 / 0 P1 / 0 P2；硬性创作与外部 AI 边界全部通过；176,952 组分页枚举与渲染兜底实测通过）**。
- **实现状态**：M1 + M2 + M3 已全部落地（零迁移，保持 schema v7 / 9 工具 / 3 运行时技能），经 `gpt-6.3-astra` 第 3 轮只读验收**通过（0 P0 / 0 P1 / 0 P2）**；`npm test` 568/568（57 个测试文件）、`node scripts/check.mjs` exit 0、`asset check` 0 errors / 0 warnings。

---

## 0. 结论先行

1. **SpaceWrite `0.26.0` 的架构本质**是「**本地目录为真源 + 插件化采集 + Skill 化方法 + 外部 Agent 执行**」的通用内容生产工作台。它自身不直接做模型推理，而是把热榜/领域/对标/收藏/账号/Skill/草稿暴露为本地文件与 33 个 MCP 工具，让外部 Coding Agent 读取上下文并回写任务。
2. **`dsh-topicbar` `fd079dc`（v1.1.0）已完成选题核心底座重构**（schema v7 / 26 张普通表 + 2 张 FTS5 虚表 / 57 路热榜 + 17 路搜索 + 21 路阅读 / 17 个 `*-service.js` + `async-utils.js` + `lib/app/accounts/` 子目录 / 9 个 DSH 工具 / 3 个随包运行时技能 / 7 项导航 / `101` 条 `router.add`、`79` 个唯一字面路径 / 546 项测试全绿、`check.mjs` 退出 0）。因此**绝不能推倒重做 v7**。
3. **本轮增量精修清单（零数据库迁移，保持 schema v7 与 9 个工具）**：
   - **M1（P0 闭环与入口校验收口）**：① **F2** `topics.context` 的 `hot.items[]` 透传可直接落卡的单个 `evidence` 对象（含合规非空 `quote` 或 `quotable: false`），并同步更新 `tests/ideation-context.test.mjs:347–350`；② **F1** 保留旧 `computeBaseline` 九键纯函数不动，新增显式 `computeDualBaseline` 拆分 `topicProfile` 与 `performanceProfile`，消除无指标 `own_article` 硬编码 `interactions: 0` 稀释；③ **F4** `topics-repository.js:create()` 直接传 `status='used'` 时同事务补写 `topic.status` 事件（不扩至偏好反馈）；④ **F3** 收口 `'own'` 幽灵枚举为严格 `=== 'own_article'`，修复全部保存入口（含 `itemId` 收藏分支）前置校验与元信息透传、去除吞错。
   - **M2（P1 增强、批量导入与性能）**：⑤ **F5** 新增 `computeGroupStats`（仅挂 `baseline().performanceProfile.groupStats`，首期仅自动主题簇，显式传入全量 `maxItems` 与百年主题窗防 `clusterEvents` 截断，严格保留 `null` vs 真零 `0`）；⑥ **F7** `topics.context` 新增只读 `coverage` 诊断块与同级 `overlapMeta`（对齐启用热榜源集合、区分 `failedEvents24h` / `failedSources24h`、保留 `limits.truncated` 与 `gaps[].hotCount`），并强化 3 份运行时技能正文；⑦ **F6** `includeExcerpt` 全链路接线（裁剪后批读，`content_items.body_md` → `summary` 回退，`listTagsByIds`）+ 受控批量 `.md/.txt` 纯文本导入（独立 16 MiB 线包上限、服务端严格 UTF-8 与时区规则、双源哈希映射防冒认）；⑧ **F8** 共享只读历史/证据投影，补 4 个只读聚合仓储方法（含 `profile-service` 全时段命中数），**复用既有 `listByTopics` 原行数组契约**。
   - **M3（P2 体验精修）**：`Ctrl+K` / `⌘+K` 默认本地检索（显式提交才联网，并为 `search`/`read` 路由透传 `AbortSignal`）；固定 `GET` 分层存储只读统计与 `cache`/`logs` 安全清理（保持 `confirm` 兼容不含 `restore` 改动）；方法页个人规则引导；分入口登录态内联提示（`domainId` 关联 `lastSearchStatus`）。
4. **五方面取舍总览**：
   - **素材**：借鉴「本地 Markdown + 历史文章参与思考」，适配为 SQLite+纯文本 `materials` 库（依赖现有 `material_fts` 触发器），补批量 `.md/.txt` 导入与按需 `excerpt`；舍弃离线 STT/OCR/翻译本地模型与云笔记双向写入。
   - **热点**：v1.1.0 已完成「领域 + 热榜 + 信号」，本轮补 SQL 窗口聚合与分入口登录态提示；**明确排除**付费第三方 API 代理（TikHub/红狐/guaikei/今日热榜）。
   - **账号**：v1.1.0 已完成「发现/同步/爆款拆解/基线」，本轮修零互动污染、补 `performanceProfile.groupStats`（阅读中位数/互动率）；舍弃发布能力与代理 Key。
   - **技能**：**保留并强化** 3 个随包运行时技能（核心 `topicbar-topic-ideation`）；舍弃写作/去 AI 味/脚本/封面/排版技能、开源技能市场与 `save_skill` 写工具。
   - **Agent**：**彻底舍弃**独立对话窗、多 CLI 切换器、独立 MCP 桥与任务队列；100% 沿用 **DSH 既有会话模型 + 9 个原生工具 + 3 个运行时技能**。

---

## 1. SpaceWrite `0.26.0` 实操视频逆推

> 以下结论基于对附件视频 `0.26.0` 的抽帧核验（7 张 5s 总览图 + 16 张关键高分辨率帧）；官网不一致处已显式标注。

### 1.1 五个管理维度逆推

| 维度 | 视频实操 `0.26.0` 观察事实 | 管理机制与数据形态 | 强项与局限 |
|---|---|---|---|
| **素材** | 侧边栏「素材」下含「热点 / 对标 / 收藏」；顶部 `搜索或粘贴链接 Ctrl K`；收藏页提示粘贴链接收藏。Agent 实操时声明「`my_posts`、对标账号、素材库、创作稿都是空的，方向判断来自写作 Skill 里的示例文章（59 篇里有 29 篇在写 Agent 和 Skill 工程实践）」 | 本地目录（视频存储页实见 `C:\Users\xushe\Documents\SpaceWrite`）存图文与多媒体，按单条引用；支撑 Agent 读正文/示例文章做主题归纳 | **强**：本地可读、可回溯、支持大量历史文章冷启动（**注**：视频中的 59 篇来自 Skill 示例，不等同已有本人文章库）。<br>**弱**：视频中小红书接入失败未读到作品，未见结构化证据引用/去重账本 |
| **热点** | 顶部「热榜 / AI / 财经 / 情感 / +」Tab；「热榜」为多平台榜单网格（微博/知乎/抖音/B站/头条/百度，带热度值、相对时间、一键心形收藏）；「添加领域」含预设，每领域**最多 5 个搜索词、顿号隔开**；领域内含平台筛选条，未登录平台展示内联提示「小红书要登录才能搜 `[登录]` `[用 API 搜]`」 | 榜单聚合 + 自定义领域词搜索 + 平台可用性提示；MCP `get_hot(topic?)` 不传 `topic` 返回领域列表，传入返回近 7 天多平台高赞 + 相关热榜 | **强**：榜单与领域一体、缺登录态有明确降级入口。<br>**弱**：规则仅 5 词（无 `+必须词`/`!排除词`），深度依赖付费第三方 API |
| **账号** | 侧边栏「账号」管理我的账号（小红书/公众号/抖音/X，支持粘贴主页或扫码登录）；「对标」空态给 3 步引导：①接入自己账号 → ②把提示词发给 Agent 看你在讲什么/数据怎样并找方向相近对标 → ③挑喜欢的加对标（写推荐理由与最值得学的一点）。MCP 实见 `list_accounts` / `get_account` / `my_posts` / `group_stats` / `search_creators` / `check_creator` | 自有账号与对标账号分离；`group_stats` 把自有作品按编号分类，返回**每类条数、阅读中位数、互动率**；小红书/抖音等未登录创作者后台时仅能看公开点赞 | **强**：3 步冷启动清晰；`group_stats` 把定性主题与定量表现绑定。<br>**弱**：视频实测小红书主页接入失败 |
| **技能** | 「插件·技能」双页签，技能页显示 **`内置 19` / `开源 39`**（共 58，官网写 17+38=55），右上 `+ 添加 Skill`；含去 AI 味、卡兹克公众号长文、横纵分析法、公众号爆款选题和标题、播客转文章、爆款对标分析、短视频开头拆解、开头钩子、讲故事、标题和缩略图、YouTube 长视频脚本、营销文案、公文写作等；MCP 实见 `list_skills` / `get_skill`（支持 `SKILL.md` 及同目录 `references/`、`source/`）/ `save_skill` | 目录式 Skill 包（`SKILL.md` + 参考/示例文档），分类检索、一键安装、Agent 可读写 | **强**：方法论沉淀可复用，且带 `source/` 示例文章支持冷启动。<br>**弱**：绝大多数属写作/包装/审校，与「专注选题」定位冲突 |
| **Agent** | 首次启动 2/2 步「连接你的 Agent，沿用它的账号和额度」，自动扫描本机 5 个已安装 CLI Agent（Codex/WorkBuddy/Kimi Code/MiniMax Code/MiMo Code，并列 Claude Code/Qoder/CodeBuddy/Qwen Code/DeepSeek Harness/Trae CLI/Reasonix/OpenCode/Cursor CLI/Gemini CLI/Antigravity CLI/Hermes/Pi），底部「API Key 和其他方式」；主界面为对话 +「任务」列表 + 5 个快捷提示（前 4 个写作，第 5 个「从热点里选题 · 结合账号方向挑 3 个」）；设置→MCP 提供一键配置与 **33 个工具** | 独立桌面壳托管外部 CLI Agent + 本地 MCP Server（`SpaceWrite.exe mcpBridge.js`）+ 任务回调闭环（`list_tasks` → `update_task` → `complete_task`） | **强**：不绑单一模型厂商，把专业判断交给宿主 Agent。<br>**弱**：重耦合桌面壳、独立 MCP 与创作任务流，在 DSH 插件内属冗余叠床 |

### 1.2 架构分层与流程方法逆推

1. **三层解耦分体**：① 采集与能力插件层（平台「采集 / 发布 / 账号」三开关、登录采集、第三方聚合 API、笔记文档）；② 本地数据与组件层（本地目录托管、可选本机 AI 组件：腾讯混元翻译 1.35GB / SenseVoice 160MB / PP-OCRv6 31MB / yt-dlp 24MB、按影响分级存储清理）；③ 方法与执行层（Skill + Agent + MCP）。
2. **「从热点找选题」实操流程（视频 07:30–08:30）**：Agent 调 17 次工具（4 次失败仍降级执行），输出结构为：**① 依据与一处不确定** → **② 3 条选题建议**（*视频末尾含「标题雏形」和「下一步开工写稿」，本插件必须舍弃*）→ **③ 未主推但时效更强的备选** → **④ 交用户确认**。

---

## 2. `dsh-topicbar` `fd079dc`（v1.1.0）现状与实核差异

已通过源码读取、`npm test`（546/546）与 `node scripts/check.mjs`（退出 0，含 `migrate-check OK`、`smoke OK`）实核：

- **规模基线**：schema v7（26 张普通表 + 2 张 FTS5 虚表 `content_fts` / `material_fts`）；57 路热榜、17 路搜索（11 公开 + 6 登录态）、21 路阅读（12 公开 + 9 登录态）；17 个 `*-service.js` + `async-utils.js` + `lib/app/accounts/` 子目录；9 个 DSH 工具；3 个运行时技能；7 项导航；`101` 条 `router.add`、`79` 个唯一字面路径；既有工作区注意：`client/dist/client.js` 在基线外存在未提交改动，实施前需单独核对。
- **已验证已落地、本轮不重做**：`lib/app/accounts/discover.js:304–305` 已条件输出 `cached`/`loginUrl`；`lib/domain/settings.js` 已将 `domainSearch`（仅 `{ dailyBudget }` 1–200）纳入公开白名单并隔离内部键 `domainSearchBudget`；`0007_topic_core.sql` 已落地三态 `topic_evidence` CHECK、复合外键 RESTRICT 与 `trg_evidence_min_one` 触发器；`lib/infra/sqlite/repositories/topic-domains-repository.js:9–18` 已实现去重、空短路、500 分批的 `listByTopics`（返回行数组）。
- **本轮实核的 8 项问题（3 P0 / 5 P1）**：

| # | 级别 | 位置（`fd079dc` 实核） | 问题描述 | 影响 |
|---|---|---|---|---|
| F2 | **P0** | `lib/domain/ideation-context.js:531–546`、`lib/app/topic-service.js:251–285,574–579`、`lib/domain/candidates.js:801,852,907–911,952` | `topics.context` 的 `hot.items[]` 剥离了 `evidence`；且 `topics.create` 强制 `evidence` 为数组且每项须含非空 `quote`（`tests/topic-v2.test.mjs:60` 锁定），候选层部分 `quote` 可为 `null` | 直接透传 ID 会触发 `INVALID_INPUT: evidence quote is required`，无法闭环落卡 |
| F1 | **P0** | `lib/app/accounts/analysis.js:131–168`、`lib/domain/benchmark-analysis.js:90–101,314–332` | `readOwnArticles()` 先限 `500` 条并将无指标 `own_article` 硬编码 `interactions: 0` 混入 `computeBaseline({ works })`（按发布时间取合计最近 `sampleLimit=30`，缺时间排后）；实测互动 `[20,60]` 加 `0` 后中位数 `40→20`、均值 `40→26.7` | 严重稀释本人互动中位数/均值，并可能掩盖历史主题分布 |
| F4 | **P0** | `lib/infra/sqlite/repositories/topics-repository.js:12–30,53–62`、`lib/app/topic-service.js:583–603,652–656` | 直接以 `status='used'` 创建选题时只写 `topic.create` 事件，未写 `topic.status` 事件 | 在后续出现 `topic.status='used'` 事件前，由 `lastStatusEventAt(id, 'used')` 派生的 `usedAt` 为 `null` |
| F3 | P1 | `lib/app/ideation-service.js:8`、`lib/domain/profile.js:19`、`lib/api/router.js:237–243,414–427,440–448,471–491`、`lib/tools/index.js:355–360,405–413`、`lib/app/library-service.js:421–449` | 读侧 `OWN_ORIGINS` 残留幽灵值 `'own'`（v7 CHECK 已阻断落库）；保存/阅读入口**先写库/联网再补元信息且 `catch` 吞错**；且 `itemId` 收藏分支（`favoriteItem`）写死 `origin: 'general'` 并忽略元信息参数 | 非法 `origin` 可导致按 `general` 落库却仍报成功；合法 `own_article` 在 `itemId` 分支仍会丢失 |
| F5 | P1 | `lib/domain/benchmark-analysis.js:59–73,139–185`、`lib/accounts/common.js:115–128`、`lib/domain/scoring.js:8,48–50`、`lib/domain/signals.js:82–95` | `normalizeStats` 将缺失指标置 `null`，`scoring.js` 将缺值当 `0`，`normWork` 丢弃 `views`；`clustersOf` 只留前 10 簇且每簇 3 个示例并带 `avgInteractions`；`clusterEvents` 默认 `maxItems=1500` 且先切后排、默认 `72h` 窗 | 无法正确计算按主题分组的阅读中位数与互动率（缺值与真零混淆、超 1500 样本漏聚） |
| F6 | P1 | `lib/domain/ideation-context.js:334–407,467–527`、`lib/infra/sqlite/repositories/materials-repository.js:116–118`、`lib/infra/sqlite/migrations/0001_init.sql:31–52`、`lib/app/library-service.js:217–271`、`lib/api/router.js:92–127` | `listAllLight` 不含 `text_content`/`tags`；`context` 不透传 `tags`/`excerpt`；`createText` 不存 SHA-256 且缺 `origin` 默认 `general`、`uploadFile` 去重物理文件仍建重复素材、`material_assets.sha256` 非唯一；`router.js` JSON 预解析与流均限 `1 MiB` 且非致命 `toString('utf8')` | 难以受控批量导入历史文章；无法安全引导「观点层查重」 |
| F7 | P1 | `lib/app/ideation-service.js:202–209`、`lib/app/signal-service.js:214–244`、`lib/infra/sqlite/repositories/sources-repository.js:21–25`、`lib/skills/content/*.md` | `context` 缺少 `coverage` 诊断块且不传 `profile.notes`；`failingSources` 是当前 `errorCount > 0`（成功即归零）；`overlaps` 全量遍历 100 候选且未受 `hotSlice` 限制导致返回超 `8000` 渲染上限；`matchedOwnArticles` 丢失 `accountId`；技能需澄清 `scorePreview.total` vs `total` vs `scoreTotal`、`history.terms`/`ownArticles.terms`、`data.domains`/`profile:rules` | Agent 在空库/截断/故障下易误判；超长摘要丢 `hot`/`evidence`；作品无法按账号本地核验 |
| F8 | P1 | `lib/app/ideation-service.js:40–65,70–76,168–200`、`lib/app/candidate-service.js:7–8,83,89–106,177–201`、`lib/app/profile-service.js:54–59`、`lib/domain/candidates.js:485` | 逐条查询同时存在于 `ideation-service`、`candidate-service`（另读 `100000` 行、逐选题 `listByTopic`、逐对标账号 `listWorks`、仍限 `5000` 条目/`2000` 作品与内部 `clusterEvents` 默认 `1500`）与 `profile-service.get`（逐领域双查全时段总数/未读数）；`domainHotCounts` 用 `listRecent({limit:5000})` 隐式截断 | 数据增长后延迟恶化，高流量窗口命中数失真 |

---

## 3. 取舍矩阵：可借鉴 / 需适配 / 应舍弃

### 3.1 可借鉴

| 来源（SpaceWrite `0.26.0`） | 对应改造项 | 与「专注选题」定位的对应关系 |
|---|---|---|
| Agent 输出先讲「依据与一处不确定」 | `topics.context` 新增只读 `coverage` + 强化 `topicbar-topic-ideation` 输出结构 | 防止在空库/未登录/截断数据上编造结论，保证选题可核验 |
| Agent 输出附「未主推但时效更强的备选」 | 技能模板新增可选尾段（≤3 条，仅工作标题 + 证据 + 一句话理由） | 保留强时效窗口，主推仍聚焦 3–5 条 |
| 历史文章参与选题冷启动 | 批量 `.md/.txt` 纯文本导入 + 按需 `tags`/`excerpt` + `topicProfile` 独立统计 | 避免重复选题、识别延续与空白 |
| 侧栏 `Ctrl+K` 快捷检索/粘贴链接 | 客户端默认本地检索面板（显式提交才联网抓取） | 降低查重与入库摩擦，不产生多余外发流量 |
| 设置→存储 按影响分级展示 | 固定 `GET` 只读统计（缓存可删行数、日志/备份/会话目录信息） | 长期本地可维护，消除误删证据链担忧 |

### 3.2 需适配改造

| 来源（SpaceWrite `0.26.0`） | SpaceWrite 原形态 | dsh-topicbar 适配形态 | 改造原因 |
|---|---|---|---|
| MCP `group_stats` | 按作品编号分类，返条数/阅读中位数/互动率 | `computeGroupStats`（首期仅自动主题簇，挂于 `baseline().performanceProfile.groupStats`）；严格区分缺值 `null` 与真零 `0` | 用真实指标做选题倾斜，杜绝零互动稀释与虚假互动率 |
| `get_hot(topic?)` 登录提示 | 最多 5 词 + `[登录]`/`[用 API 搜]` | 沿用 v1.1.0 领域词组规则，按入口映射登录态状态（见 §4.4）引导至内部账号页 | 保留更强规则表达力，绝不引入付费 API 按钮 |
| Skill `SKILL.md` + `references/` + `source/` | 可装卸写作技能包 + `save_skill` 写工具 | 保留强化 **3 个随包运行时选题技能**；个人规则沉淀于 `creator_profile.notes`（按需调 `topicbar_profile:get`）或 DSH 原生技能目录 | 不造第二套技能市场与写接口 |
| 本地 `materials/` 读正文 | Agent 直读本地 `.md` 目录 | 通过 `topicbar_library` 受控纯文本入库（`createText` + `material_fts`），`context` 默认不带正文，按需 `includeExcerpt=true` 或本地读取 | 兼顾 token 预算、FTS5、外键完整性与观点层查重 |
| 对标 3 步引导 | 接入自己账号 → 找对标 → 写推荐理由 | 沿用 `accounts/discover`（确定性聚合）+ `analyze`（7 天缓存）；技能强调推荐理由须引用可查指标 | 保持确定性聚合，定性判断交给 DSH 既有模型 |

### 3.3 应舍弃（不留开关、不留死代码）

- **约束 1（不做创作）**：创作区、草稿块、`create_draft`/`get_draft`/`save_draft`、成稿标题/标题变体/开头钩子、口播脚本、正文扩写、配图/封面（`add_image_task`/`save_picture`）、排版切 3:4 图、去 AI 味、限制词、通读审稿（`save_check`/`save_limits`）、一键发布/`mark_published`/排期。
- **约束 2（不引入其他 agent/AI）**：独立 Agent 对话窗、多 CLI 扫描/切换器、独立 API Key 配置、独立 MCP Bridge（`mcpBridge.js`）、异步任务队列（`list_tasks`/`update_task`/`complete_task`）、本地推理模型（SenseVoice 160MB / PP-OCRv6 31MB / 腾讯混元翻译 1.35GB）。
- **明确排除（已定，非待确认项）**：付费第三方聚合 API（TikHub / 红狐 / guaikei / 今日热榜）及商业 Key 管理；开源 39 写作技能市场与 `save_skill`；flomo/Notion/飞书双向写入（`save_doc`）；后台监控用户本地写作文件夹。

---

## 4. 改造设计方案（v1.1.0 → v1.2 增量精修）

### 4.1 端到端选题闭环

```mermaid
flowchart LR
  P["定位与领域\ncreator_profile + domains + notes + rules"] --> I["发现与信号\n57热榜/领域流/共振/升温"]
  H["历史输入（双口径）\n账号作品(保留有效性) + own_article素材"] --> B["基线与分组表现\nbaseline(): topicProfile + performanceProfile.groupStats"]
  I --> C["只读上下文\ntopics.context\n(hot含可落卡evidence + history + ownArticles + overlaps/overlapMeta + gaps + coverage)"]
  C --> S["DSH 既有模型 + 3 个运行时技能\n(按需补读 profile:get/rules 与 baseline)"]
  B -. "按需调用 baseline()" .-> S
  S --> U["用户确认（人做最终决定）"]
  U --> T["topics.create 重验落卡\ntopics + topic_evidence + topic_domains"]
  T --> E["导出交接（仅选题简报/证据包）"]
```

> 明确分工：`topics.context` **不内嵌** `baseline()` 与 `creator_profile.notes`（防膨胀）；技能引导 Agent 按需另调 `topicbar_profile action=get`（取 `data.profile.notes`、`data.domains`）、`topicbar_profile action=rules`（偏好规则）与 `topicbar_accounts action=baseline` 读取。

### 4.2 M1 设计：P0 闭环修复 + P1 入口校验收口（最小安全改动）

#### 4.2.1 `hot.items[].evidence` 可落卡契约（修复 F2）
- **改动文件**：`lib/domain/ideation-context.js`、`lib/domain/candidates.js`、`lib/app/topic-service.js`（仅复核校验，不放松校验）、`tests/ideation-context.test.mjs:347–350`（**移入 M1 同步更新深相等断言**，保证 M1 全绿）。
- **数据结构**：`hot.items[]` 每项新增两个/三个字段：
  - `quotable: boolean`（是否可直接用于 `topics.create`）；
  - `evidence: object | null`（当 `quotable=true` 时，为**单个可引用对象**，与 `topics.create({ title, evidence: [item.evidence] })` 完全同构）：
    ```json
    {
      "itemId": "abc",
      "materialId": null,
      "accountId": null,
      "workItemId": null,
      "workRelation": null,
      "quote": "优先取非空原文摘要；无则取可核验源标题（trim 后截断 ≤2000 字符）"
    }
    ```
  - **三类代表项映射**：① `item` / `cluster` / `rising` / `domain` → `itemId`（`cluster` 取代表条目 ID，与 `candidates.js` 已有代表项语义一致）；② `material` → `materialId`；③ `benchmark` → `accountId + workItemId + workRelation` 三元组。
  - **引用文本规则（严禁虚构）**：依次取 candidate `evidence.quote`（非空 trim）→ 源条目的非空 `summary` / 摘要 → 可核验源标题。若三者均为空或缺少必需 ID，则固定返回 **`quotable: false`、`evidence: null`、`unquotableReason: 'missing_quote' | 'missing_ref'`**，技能必须标「先补证/先查证」，**禁止编造引文**。
  - **落卡重验与失效边界说明**：`topics.context` 仅提供只读引用快照；用户确认后调用 `topics.create({ title, evidence: [item.evidence] })` 时，`topic-service.js` **继续执行完整重验**（存在性、三选一互斥、非空 `quote`、重复与事务回滚），失败无任何写入。**明示既有行为**：当前 `topic-service.js:251–285` **无 TTL 时效校验**，`items-repository.js:170` `getById` **不过滤 `deleted_at IS NULL`**；故 M1 仅测「已物理删除/不存在的引用返回 `NOT_FOUND` 且零写入」，不宣称已有时间过期或软删拦截（若需软删过滤，另列独立需求）。

#### 4.2.2 双口径方向基线与严格向后兼容（修复 F1）
- **改动文件**：`lib/domain/benchmark-analysis.js`、`lib/app/accounts/analysis.js`、`client/src/index.js:5920–5925`。
- **纯函数严格隔离（零破坏 `tests/benchmark-analysis.test.mjs:10–18,189–212`）**：
  - **保持既有 `computeBaseline({ works, now, sampleLimit = 30 })` 原签名与精确 9 键输出不变**（`avgInteractions, cadence, clusters, interactions, lastWorkAt, sampleSize, topTerms, totalWorks, window`），不新增键，不重算旧调用里直接传入的数值 `interactions`；
  - **新增独立纯函数 `computeDualBaseline({ works = [], ownMaterials = [], topicSampleLimit = 200, perfSampleLimit = 30, now = Date.now() })`**，供 `accounts/analysis.js:baseline()` 显式调用。
- **跨来源去重与采样确定性（消除双解）**：
  - **去重影响范围**：仅影响 `topicProfile`（`performanceProfile` 永不包含 `own_article`）。若同一本人作品同时以 `origin='own_article'` 存入素材库：优先按归一化 `url`（去 query 追踪参数/尾斜杠）去重，其次按规范化标题 + 同一 `publishedAt` 日期（仅双方均有日期时）去重；**保留有指标的账号作品记录**。
  - **缺日期口径**：缺 `publishedAt` 的记录**不伪造发文时间**，在 `cadence` 计算间隔与 `byWeek` 时跳过，在 `totalCount`/`topTerms` 中照常计入，排序时排在有日期记录之后（`id` 升序兜底）。同步修正 `ideation-service.js:86,112`：`ownArticles` 保留真实的 `publishedAt: null`（不再用 `fetched_at`/`created_at` 顶替），排序单独使用内部 `sortAt = publishedAt ?? fetchedAt ?? createdAt`。
  - **数值有效性保留（提前至 M1）与 `performanceProfile` 唯一采样顺序**：在 M1 即于 `benchmark-analysis.js` 实现新模式 `normWork(row, idx, { preserveValidity: true })`（保留 `views: number | null`、`hasInteraction: boolean`、`interactions: number | null`，区分缺值 `null` 与真零 `0`）。仅取 `is_self=1`、`relation='work'` 的本人账号作品 → **先筛出「任一指标有效」（`hasInteraction || views !== null`）的作品** → 按 `publishedAt` 倒序（缺时间排后，`id` 升序兜底）→ 截断取前 `perfSampleLimit`（默认 `30`）条 → **在该同一组采样作品 ID 集合内，按各指标自身有效子集分别计算**：`interactions` 与 `interactionsMedian/Mean` 仅取 `hasInteraction` 子集，`viewsMedian` 仅取 `views !== null` 子集（含真零播放），`engagementRate` 仅取 `hasInteraction && views > 0` 交集。由此 `(10,100),(90,null),(null,400)` 三条均合法入样：`viewsMedian = 250`、`interactionsMedian = 50`、`engagementRate = 0.1`。
- **`analysis.js:baseline()` 返回契约（保护 `tests/accounts-analysis.test.mjs:195–220`）**：
  - **旧顶层字段向后兼容**：
    - `totalWorks`、`sampleSize`、`window`、`topTerms`、`clusters`、`cadence` 仍维持旧混合样本口径（4 作品 + 1 素材 → `totalWorks=5, sampleSize=5`）；
    - `interactions` 映射到 `performanceProfile.interactions ?? { median: 0, mean: 0, max: 0, total: 0 }`（空库兼容对象）；
    - `avgInteractions` 为**数字**：`performanceProfile.interactions?.mean ?? 0`（空库兼容 `0`）；
    - UI `client/src/index.js:5920–5925` 改用 **`performanceProfile.sampleSize > 0`** 判断总体是否存在任意指标数据，仅用 **`performanceProfile.validInteractionCount > 0`** 判断是否展示互动指标（避免纯 `views` 作品库被误标「无指标」），并单列「总体有效 N 条 / 互动有效 M 条 / 播放有效 K 条」。
  - **新增 `topicProfile`**：覆盖去重后的全部本人账号作品 + 全部 `origin='own_article'` 素材（改用 `listAllLight` 取消 `limit: 500` 硬截断）：`totalCount`、`sampledForTerms`、`topTerms`（全量计数）、`cadence`（仅统计有日期条目）、`clusters`（受 `topicSampleLimit=200` 约束，按发布时间倒序、缺时间排后）、`clustersTruncated: totalCount > topicSampleLimit`、`truncated`（若上游任一列表触及保护上限）。
  - **新增 `performanceProfile`**：`totalWorks`、`sampleSize`（**统一截断后 `sampledWorks.length`，即满足 `hasInteraction || views !== null` 的采样总数**）、`validInteractionCount`（`sampleSize` 的互动有效子集数）、`validViewsCount`（`sampleSize` 的播放有效子集数）、`interactions: { median, mean, max, total } | null`（`validInteractionCount === 0` 时为 `null`）、`insufficient: validInteractionCount < 5`、`groupStats`（M2 填入，M1 不含 `groupStats` 与 `viewsMedian`）。以 `(10,100),(90,null),(null,400)` 为例：`sampleSize = 3`、`validInteractionCount = 2`、`validViewsCount = 2`、`interactions.median = 50`。
  - **边界说明**：`analyze(accountId)` 仍只服务单账号拆解快照，**不混入** `baseline()` 的 `topicProfile`/`performanceProfile`。

#### 4.2.3 直接创建 `status='used'` 补写 `topic.status` 事件（修复 F4）
- **改动文件**：`lib/infra/sqlite/repositories/topics-repository.js`。
- 在 `create(t)` 写入 `topic.create` 事件后，若 `(t.status ?? 'idea') === 'used'`，**同事务**追加：
  ```js
  appendEvent(db, { type: 'topic.status', entityType: 'topic', entityId: id, payload: { status: 'used', from: null, via: 'create' } })
  ```
- **严格克制**：不改 schema、不回填旧库（旧库在后续出现 `used` 事件前 `usedAt` 保持 `null`）、**不扩大到 `creator_signals` 偏好反馈**（维持 `adopt` / `mark_used` 原边界）。

#### 4.2.4 枚举收口与全入口前置校验（修复 F3）
- **改动文件**：`lib/domain/profile.js`、`lib/app/ideation-service.js`、`lib/app/library-service.js`、`lib/api/router.js`、`lib/tools/index.js`。
- `lib/domain/profile.js` 导出 `MATERIAL_ORIGINS = Object.freeze(['general', 'own_article'])`；
- `lib/app/ideation-service.js:8` 删除 `'own'`，筛选条件严格写为 `m.origin === 'own_article'`（**禁止**用 `MATERIAL_ORIGINS.includes` 判本人文章）；
- **全部保存/收藏入口前置校验与透传（消除静默降级为 `general`）**：
  - 覆盖范围：`POST /topicbar/api/items/read`（`router.js:440–448`）、`POST /topicbar/api/materials/favorite`（`router.js:414–427`）、`POST /topicbar/api/library` 的 URL 与 `itemId` 分支（`router.js:471–491`）、以及 `topicbar_read`（`tools/index.js:355–360`）与 `topicbar_library` 的 URL/`itemId` 分支（`tools/index.js:405–413`）；
  - **在联网抓取或写库之前**统一调用 `validateLibraryMeta(pickMeta(input))`；非法 `origin`/`platform`/`publishedAt` 立即抛 `INVALID_INPUT`（零副作用、不修改已有素材）；
  - `library-service.js:421–449` `favoriteItem` 显式接收可选已校验元信息（仅写入调用方**显式提供**的字段，避免 `validateLibraryMeta` 缺省值覆盖已有素材的 `origin`/`platform`/`publishedAt`；新建时默认 `'general'`，传入 `'own_article'` 时按 `'own_article'` 落库）；
  - **`origin` 空值前置拦截（保留通用校验器旧测 `tests/domain-profile.test.mjs:168–171`）**：不修改 `validateLibraryMeta({ origin: '' }) -> 'general'` 的既有契约；而是在**全部列举的保存/阅读/收藏/更新入口**（`POST /items/read`、`POST /materials/favorite`、`POST /library` URL/`itemId`、`PATCH /topicbar/api/library/:id`（`router.js:500–502`）、`topicbar_read`、`topicbar_library` URL/`itemId`/`update`）中，**先检查原始 `input.origin`（在调用 `validateLibraryMeta`、`services.read.read` 或任何 DB 写入之前）**：其中更新路径在共享 `library-service.update`（`library-service.js:299–315`）内先检原值再归一化；URL 路径仍在 `read` 前拦截；仅 `input.origin === undefined` 视为未传/保持旧值；若 `Object.hasOwn(input, 'origin') && (input.origin === null || input.origin === '')` 立即抛 `INVALID_INPUT`（零联网、零副作用，确保已有 `own_article` 不被降级）。
  - 移除 `applyReadMeta` 与 `tools/index.js` 中的 `catch { /* 吞错 */ }`；元信息更新失败如实返回错误而非假报成功。

---

### 4.3 M2 设计：`groupStats` + 思考增强 + 批量导入 + SQL 聚合

#### 4.3.1 `computeGroupStats`（修复 F5，复用 M1 已提前落地的有效性解析）
- **改动文件**：`lib/domain/benchmark-analysis.js`（不改既有 `scoring.js` `interactionsOf` 导出行为）。
- **有效数值语义（严禁把 `null` 当 `0`）**：
  - 直接复用 §4.2.2（M1）的 `normWork(row, idx, { preserveValidity: true })`：
    - `views`: 有限非负数字（含真实 `0`）或 `null`；
    - 互动四键（`likes`、`comments`、`shares`、`favorites`）：只要任一键为有限非负数字，即 `hasInteraction = true`，`interactions` 为已存在非空键之和（真实全 `0` → `hasInteraction=true, interactions=0`）；四键全缺/`null`/非数 → `hasInteraction = false, interactions = null`。
    - **端到端非歧义验收例**：同组三条作品 `(interactions=10, views=100)`、`(interactions=90, views=null)`、`(interactions=null, views=400)` 因按「任一指标有效」统一入样，三条均进入同组 → `viewsMedian = 250`、`interactionsMedian = 50`、`rateSampleCount = 1`、互动率 = **`10 / 100 = 0.1`**（错误「分别求和再除」为 `100 / 500 = 0.2`，错误「漏滤分母」为 `10 / 500 = 0.02`，三者可明显区分）。
- **首期只做自动主题簇分组（与 `performanceProfile` 共用同一组采样 ID）**：
  - `computeGroupStats({ sampledWorks })`：**不再二次采样**，直接基于 §4.2.2 传入的同一组采样作品，按各指标自身有效子集分别计算（`viewsMedian` 含真零播放、排除 `null`；`interactionsMedian/Mean` 仅取 `hasInteraction` 子集；`engagementRate` 仅取 `hasInteraction && views > 0` 交集，交集空时 `null`）；
  - 调用 `clusterEvents(clusterInput, { threshold: CLUSTER_THRESHOLD, maxWindowHours: CLUSTER_WINDOW_HOURS, maxItems: Math.max(1, clusterInput.length) })`（**显式传 `maxItems` 为样本长度与百年主题窗 `24 * 365 * 100`**，彻底规避 `signals.js:82–95` 默认 `maxItems=1500` 先切后排与 `72h` 窗截断）；
  - **禁止**复用只留前 10 簇 / 每簇 3 示例的 `clustersOf` 输出反推全体或 `ungrouped`；单成员与未成簇作品一律归入 `{ groupKey: 'ungrouped', label: '未成簇', terms: [] }`，保证各组 `workCount` 之和严格等于输入样本数；
  - **稳定确定性 `groupKey`**：取排序后的 `terms` + **排序后成员 `itemId` 列表的短哈希**（如 `c:<terms>:<hash8>`），确保重排稳定且「同词不同簇」不发生键冲突；
  - **拆分低样本标记（避免 30 条互动仅 1 条有效播放时误报充足）**：每组返回 `{ groupKey, label, terms, count, workCount, viewsValidCount, viewsMedian, interactionsValidCount, interactionsMedian, interactionsMean, rateSampleCount, engagementRate, interactionLowSample, rateLowSample, lowSample, exampleWorkIds }`，其中 `interactionLowSample = interactionsValidCount < 5`、`rateLowSample = rateSampleCount < 5`、`lowSample = interactionLowSample || rateLowSample`（保守取或）。
  - **自定义分组推迟**：首期不给 `baseline` / `router.js:605` / `tools/index.js:231,558` 增加自定义 `groups` 入参。

#### 4.3.2 `coverage` 诊断块、`overlapMeta` 与渲染上限（修复 F7）
- **改动文件**：`lib/domain/ideation-context.js`、`lib/app/ideation-service.js`、`lib/infra/sqlite/repositories/domains-repository.js`、`lib/infra/sqlite/repositories/events-repository.js`、`lib/index.js`（注入 `registry` 或复用只读源集合投影；同步 `tests/ideation-service.test.mjs:65`、`tests/ideation-context.test.mjs:405–413` 精确键断言）。
- **`coverage` 可计算定义（只读、纯确定性、无原始错误/URL/凭证）**：
  - `windowHitCount` 按领域 SQL 口径：`domain_items di JOIN content_items ci ON ci.id = di.item_id`、`ci.deleted_at IS NULL`、`COALESCE(ci.published_at, ci.fetched_at) >= ?`（使用调用方 `nowMs` 推导，支持未来时间→空集；仅统计**启用领域**、全状态 `unread/read/saved/dismissed`；零命中补 `0`；支持 `domainId` 过滤，空 ID 列表返回 `{}`）。**命名诚实**：`windowHitCount` 包含热榜/搜索/阅读来源；同时保留既有 **`gaps[].hotCount`** 字段兼容。
  - `missingInputs` 固定枚举：
    - `profile_empty`：`positioning`、`audience`、`platforms`、`notes` 全空（仅填 `notes` 不算 `profile_empty`，但 `profileReady = Boolean(positioning || audience || platforms.length)`）；
    - `no_enabled_domains`：启用领域数 = 0；
    - `no_own_articles`：`ownArticles.total === 0`（附 `ownBreakdown: { accountWorks, materialArticles }`）；
    - `no_benchmarks`：`is_self = 0` 对标账号数 = 0（SQL 过滤用 `is_self = 0`，`role='benchmark'` 仅是仓储 `list()` 参数；附 `benchmarkBreakdown: { accounts, syncedWorks }`）；
    - `no_history_topics`：`history.total === 0`；
    - `no_window_candidates`：`hot.total === 0`；
    - 任一上游仓储不可用时，写入 `unavailableSections: [...]`，不伪装为空库。
  - `emptyDomains`：`windowHitCount === 0` 的已启用领域 `[{ domainId, name }]`；
  - `truncatedSections`：独立于 `limits.truncated`（**保留原 `limits.truncated` 仅表达 `hot/history/ownArticles` 三分区逻辑或**），额外单列 `upstreamTruncated: boolean` 与明细（如 `candidatesItemsPool`、`candidatesWorksPool`、`candidatesClustersLimit`、`historyQueryLimit`、`signalsHotPool600`、`signalsRisingCap100`、`overlapsBudget`、`overlapsPerItem`、`renderBudget`）；同时透传 `candidate-service.js:135–162` 此前吞掉的快照/升温/偏好读取失败状态进 `coverage.unavailableSections`（如 `signalsSnapshot`/`signalsRising`/`preferences`），缺数据时技能严禁下确定性 `fresh` 或「无缺失」结论。
  - `sourceHealth`（**同一启用热榜源 ID 集合**）：
    - 经组合根（`lib/index.js:142,152`）注入只读启用热榜源 ID 集合（未知则 `totalEnabledHotSources: null`）；
    - `currentlyFailing`：仅在**该启用热榜源集合**内统计 `error_count > 0`（明确注明 `sources.markSuccess` 会归零 `error_count`，故不是 24h 历史失败数）；
    - `failedEvents24h`（事件数 `COUNT(*)`）与 `failedSources24h`（源数 `COUNT(DISTINCT entity_id)`）：在 `events-repository.js` 新增轻量只读聚合查询（现有 `list` 仅限量读取），**同样限定在该启用热榜源 ID 集合**与 `type='source.failure' AND created_at >= since24h`（无事件仓储返回 `null`）。严禁带出 `error.message`、URL 或凭证。
- **`overlaps` 与 `overlapMeta`（防超长渲染与误判 `fresh`）**：
  - 保持 `overlaps` 为**纯数组**；新增同级对象 `overlapMeta`: `{ matchScope: { history: 'title_keywords_evidence_domain', ownArticles: 'title_only' }, evaluatedCandidates, totalReturnedCandidates, perItemMatchLimit: 5, truncated }`。
  - **作用域收紧（消除 100 项 `overlaps` 撑爆 22k 字符）**：`overlaps` **仅针对已返回 `hot.items` 切片**生成与输出（不再把已截掉的 99 条候选塞进 `overlaps`！）；若 `hot.items` 超过 `overlapCandidateBudget`（默认 `100`），未评估项显式输出 **`relation: 'unevaluated'`**（**绝不误判为 `'fresh'`**）；
  - **每项命中上限**：`matchedHistory` 与 `matchedOwnArticles` 每项最多返回前 `5` 条（按重叠度降序），另附 `matchedHistoryTotal` / `matchedOwnArticlesTotal` 与 `truncated: boolean`；
  - **保留 `accountId` 与实参对齐**：`matchedOwnArticles[]` 当 `source === 'account_work'` 时**必须保留 `accountId` 与 `itemId`（`id`）**，供 Agent 本地分页调用 **`{ action: 'works', id: match.accountId, limit, offset }`**（`tools/index.js:544` 仅把 `args.id` 传给 `accounts.works`），按 **`work.id === match.id`** 读取 **`work.bodyMd`**（**严禁**传给 `library:get`）；当 `source === 'own_article'` 时 `id` 是 `materialId`（可调 `library:get`，注意 `library-service.js:85–109` 不投影关联 `ci.body_md`，链接素材无正文或仅摘要时须标「未核验」）。
  - **按完整 `{ ok: true, data }` 信封 `JSON.stringify` 长度做预算打包（解决「空候选仅 30 条历史即 8219 字符」与「30×200 字 8788 / 4×2000 字 8402」）**：
    - `compact?: boolean = false` 去除冗余 `reasons`/`excerpt` 并收紧命中数，**本身不保证 ≤8000**；
    - 新增最终渲染预算保护（按 **`JSON.stringify({ ok: true, data }).length <= 7600`** 校验，留 400 字符包头余量）：
      1. **先稳定分页切片**：固定输入下从稳定排序的候选全集执行 `slice(candidateOffset, candidateOffset + candidateLimit)`；
      2. **先为可落卡最小候选与对应 `overlaps` 预留空间**：保留 `{ candidateKey, title(必要时限码点), scoreTotal, quotable, evidence(quote 按 Unicode 码点取真实前缀摘录、计入 JSON 转义膨胀、标 quoteTruncated:true), unquotableReason }` 及对应 `overlaps` 项（`candidateKey`, `relation`, 截断命中）；
      3. **全非候选区逐级降级（含 `gaps` 与 `coverage` 明细）**：若 `history.items` / `ownArticles` / `accounts` / `gaps` / `coverage`（`emptyDomains`/`truncatedSections`/`unavailableSections`）导致完整信封超 7600，依次剥离 `history.items` 的 `angle`/`audience`、将 `history.items`/`ownArticles`/`accounts`/`gaps`/`coverage` 明细数组逐级收缩直至仅保留计数与布尔标记（如 `gapsCount`、`truncated: true`、`degradedSections` 清单），省略候选可选 `url`/`domainIds`，再按分数从高到低**整条装入候选**并**同步裁剪 `overlaps`**；
      4. **有界兜底与统一游标公式（全分支通用，末页必为 `null`）**：
         - **无候选（`totalCandidates === 0`）**：如 150 条 `gaps` 独自超限时，兜底返回有界小信封（`gaps` 等全改计数/标记、`hot.items: []`、`nextCandidateOffset: null`）；
         - **有候选（`totalCandidates > 0`）**：保留当前页首项最小标识 `{ candidateKey, scoreTotal, quotable, evidence, unquotableReason }` 与对应最小 `{ candidateKey, relation }`；若所有非候选区已降级为计数仍无法保留真实非空原文前缀 `quote`，则将该项标为 **`quotable: false, evidence: null, unquotableReason: 'render_overflow'`**（禁止落卡、标「未核验」，**不宣称可通过不存在的单查接口取回**）；
         - **统一前进游标**：`consumed = keptCount > 0 ? keptCount : (candidateOffset < totalCandidates ? 1 : 0)`；`nextCandidateOffset = (candidateOffset + consumed < totalCandidates) ? candidateOffset + consumed : null`（非末页必前进，末项/空池必为 `null`）；同步在 `coverage.truncatedSections` 追加 `'renderBudget'`。

#### 4.3.3 `includeExcerpt`、`compact` 与 `candidateOffset` 全链路接线（修复 F6/F7）
- **改动文件**：`lib/api/router.js:548–556`、`lib/tools/index.js:454,473–477`、`lib/infra/sqlite/repositories/materials-repository.js`、`lib/app/ideation-service.js`、`lib/domain/ideation-context.js`。
- **接线**：
  - HTTP `GET /topicbar/api/topics/context` 解析：`includeExcerpt`（`'true'/'1' → true`、`'false'/'0'/缺省 → false`，其余抛 `INVALID_INPUT`）、`compact`（同布尔规则）、**`candidateOffset`（非负整数，缺省 `0`，非法抛 `INVALID_INPUT`）**；
  - 工具 `topicbar_topics` 的 `parameters` schema 与 `execute`（`tools/index.js:454,473–477`）**显式声明并透传** `includeExcerpt: { type: 'boolean' }`、`compact: { type: 'boolean' }`、**`candidateOffset: { type: 'integer' }`**（`ideation-service.js` → `buildIdeationContext` 同步透传）。
- **裁剪后批读（不在 `listAllLight` 加重字段）**：
  - `includeExcerpt=false`（默认）：不读正文与标签；
  - `includeExcerpt=true`：先按 `ownArticleLimit` 裁剪出 `mergedOwnSlice`，再仅对入选的 `own_article` `materialId` 批量查询标签（**复用 `listTagsByIds`**）与正文；
  - **正确回退列（对齐 `0001_init.sql:31–52`、`read-service.js:61,114–115`）**：非空 `materials.text_content` →（关联 `item_id` 且 `ci.deleted_at IS NULL`）非空 **`content_items.body_md`** → 非空 **`content_items.summary`**（并标 `excerptSource: 'summary'`，注明仅摘要）→ 均空则返回 `excerpt: null, excerptSource: 'unavailable'`；
  - 纯函数剥离 Markdown 标题符/链接语法/HTML 注释，按 **Unicode 码点（`Array.from`）** 截断至 `160` 字符。

#### 4.3.4 受控批量 `.md/.txt` 历史文章导入（修复 F6，纯文本落库）
- **改动文件**：`lib/api/router.js`、`lib/app/library-service.js`、`lib/domain/markdown-import.js`（新增纯函数）、`client/src/index.js`。
- **路由与独立线包上限**：新增 `POST /topicbar/api/library/import-batch`，绕开 `readJson` 的 1 MiB 限额与非致命 `toString('utf8')`，**直接按流计数读取原始字节上限 `MAX_BATCH_IMPORT_WIRE_BYTES = 16 * 1024 * 1024`（16 MiB）**（其他接口维持 `1 MiB`，不复用 `512 MiB` ZIP 通道）；若宿主已预解析 `req.body` 对象（无法证明原始线包大小），则按 UTF-8 重序列化估算加严校验 decoded 总字节并标明宿主约束；
- **服务端严格解码与安全**：
  - 原始字节流使用 `new TextDecoder('utf-8', { fatal: true })` 严格解码；拒绝孤立 UTF-16 代理项（lone surrogates）、`\0` NUL 字节、异常二进制控制字符占比、纯空白内容、非白名单后缀（仅 `.md`/`.markdown`/`.txt`）；
  - 单批 `1..100` 文件、单文件 UTF-8 ≤ `1 MiB`、解码后总 UTF-8 ≤ `10 MiB`；**批级超限整批拒绝（413/400，零写入）**；
  - **保留原始文件索引**：请求每项显式带 `index`（前端从 `0..N-1` 生成，即使前端因严格 UTF-8 解码失败跳过某文件，后续项的 `index` 仍不发生错位）；
  - 剥离 UTF-8 BOM，统一 `\r\n`→`\n`；文件名清洗路径分隔符与控制字符，仅作标题回退与展示，绝不拼接路径。
- **受限 Frontmatter 解析（零 YAML 依赖）**：
  - 仅解析开头 `--- ... ---` 扁平键值（`title`/`date`/`publishedAt`/`platform`/`tags`；支持单行值及简单列表）；拒绝嵌套缩进、锚点/别名（`&`/`*`）、重复键、超 16 KiB header；
  - **日期与时区规则（零迁移，绝不把 `mtime` 写入 `published_at`）**：优先级 **`publishedAt` > `date`**，字符串仅接受带时区的完整 ISO 8601 `Z`/`±HH:MM` 或合法日历 `YYYY-MM-DD`（按 UTC 解析；**拒绝无时区时间字符串**）；若 frontmatter 校验通过则写入 `materials.published_at`；**仅当 frontmatter 缺有效日期时**，`materials.published_at` 固定留 `null`（防止后续 `baseline` 把文件拷贝时间当真实发文日去重或算节奏），且若前端传入合法有限正整数毫秒 `lastModified`，则在**导入响应 DTO 的 `dateHints` 数组**中返回 `{ index, mtimeHint: isoString, publishedAtSource: 'file_mtime' }`（无有效 `lastModified` 则 `mtimeHint: null, publishedAtSource: 'unknown'`），按原始 `index` 关联、绝不落库。
- **服务端固定归属、双源去重与冲突策略**：
  - 服务端**强制固定 `origin = 'own_article'`**（忽略或拒绝调用方传 `'general'`）；
  - 首期仅走纯文本 **`createText`**（写 `materials.text_content` 与 `material_tags`，依赖既有 `material_fts` 触发器），**不写物理附件表 `material_assets`、不产生重复物理文件**；
  - **规范化正文来源与哈希**：待导入文本做 `normText`（统一换行、trim、压缩连续空白）后算 SHA-256；扫描**现有 `origin='own_article'` 与 `origin='general'` 两类素材**构建 `hash -> { origin, id }` 映射（既有素材正文来源同 §4.3.3：`materials.text_content` → 未软删 `ci.body_md` → `ci.summary`；无正文者跳过哈希；同哈希双重命中时 `own_article` 优先）；
  - **逐项事务内复查 + 提交后更新批内哈希集**：
    - 命中 `own_article`（同批或已有）→ `skippedDuplicate`（不写事件）；
    - 命中 `general` → **绝不静默改标为 `own_article`（防冒认）**，计入 `skippedConflictGeneral` 并返回 `conflicts: [{ index, existingMaterialId }]`；
    - 单件写库失败（标签/FTS/约束异常）→ **单件事务回滚**，批内哈希集不更新，不影响其他条目；
    - 响应脱敏返回 `{ created: number, skippedDuplicate: number, skippedConflictGeneral: number, conflicts: [{ index, existingMaterialId }], dateHints: [{ index, mtimeHint, publishedAtSource }], failed: [{ index, reason }] }`（其中 `created` 为成功创建数量，`dateHints` 仅包含缺有效 frontmatter 日期的已创建条目），**严禁回显正文或本机路径**。
- **权限边界**：首期仅 HTTP + UI 原生 `<input type="file" multiple accept=".md,.markdown,.txt">`，不增工具参数、不监听本地目录。

#### 4.3.5 消除逐条查询与隐式截断（修复 F8）
- **改动文件**：`lib/infra/sqlite/repositories/topics-repository.js`、`lib/infra/sqlite/repositories/domains-repository.js`、`lib/infra/sqlite/repositories/events-repository.js`、`lib/app/ideation-service.js`、`lib/app/candidate-service.js`、`lib/app/profile-service.js`（**绝不修改** `lib/infra/sqlite/repositories/topic-domains-repository.js` 接口）。
- **复用既有接口**：**保留** `topic-domains-repository.js:listByTopics(topicIds)` 原签名与返回行数组契约（`topic-service.js:469–472` 继续按 `d.topic_id/domain_id` 遍历）；调用侧自行 `Map` 分组。
- **新增 4 个只读聚合仓储方法**（空集短路、去重、`chunkArray` 分批；全量聚合走 `GROUP BY`）：
  1. `repos.topics.countEvidenceByTopics(topicIds?)`（`GROUP BY topic_id`）；
  2. `repos.topics.lastStatusEventAtByTopics(status, topicIds?)`（保留 `type='topic.status' AND entity_type='topic' AND json_extract(payload_json, '$.status')=?` 精确过滤，无事件不返回/置 `null`）；
  3. `repos.domains.countItemsInWindow(sinceIso, domainIds?)`（见 §4.3.2 窗口口径，替换 `ideation-service.js:169` 的 `listRecent({ limit: 5000 })`）；
  4. `repos.domains.countHitsByDomain()`（**全时段** `SELECT domain_id, COUNT(*) AS total_hits, SUM(CASE WHEN state = 'unread' THEN 1 ELSE 0 END) AS unread_count FROM domain_items GROUP BY domain_id`，专供 `profile-service.js:54–59` 消除逐领域双查，**不与窗口计数混淆**）。
  - 另在 `events-repository.js` 新增轻量有界计数 `countSourceFailuresSince(sinceIso, sourceIds)` 返回 `{ eventsCount, distinctSourcesCount }`（专供 §4.3.2 `sourceHealth`）。
- **共享只读投影与差异保留**：
  - `ideation-service.js` 与 `candidate-service.js` 共享原始历史/证据投影，同时**严格保留业务差异**：`candidate-service.js:192` 继续过滤 `status !== 'archived'`，`ideation-service.js:40–65` 继续保留全部状态；
  - 账号作品改为批量读取；`ideation-service.js:184–200` 复用 `topicDomains.listDomainLastTopicAt()` 比较 30 天窗口；
  - 上游上限显式告警：`candidate-service.js` 的 `5000` 条目 / `2000` 作品、`candidates.js:485` 内部 `clusterEvents` 默认 `1500` 条、`100000` 历史上限触顶时，写入 `coverage.truncatedSections`。
- **性能表述与压测**：分块 `IN` 查询次数随块数 `ceil(N / chunkSize)` 增长（非严格 O(1)）；全量 `GROUP BY` 路径为常数次 SQL。必建**专用压测夹具**（补充 `scripts/seed-perf.mjs` 未覆盖的多账号、多领域、历史/证据/事件 `0 / 1 / 501 / 10000` 条场景），实测 SQL 次数与耗时。

#### 4.3.6 3 份运行时技能精修（强化「选题思考」，严守边界）
- **改动文件**：`lib/skills/content/topicbar-topic-ideation.md`、`topicbar-topic-review.md`、`topicbar-benchmark-analysis.md`。
- **字段口径与路径对齐**：
  - 澄清三分值：`candidates` 的 **`scorePreview.total`** = 基础四维分；`candidates` 的 **`total`** = 含加成的最终排序分；`context.hot.items[].scoreTotal` **优先取 `total`，缺失回退 `scorePreview.total`**；
  - `topicbar-topic-ideation.md:17,27–28` 与 `topicbar-topic-review.md:15,24` 统一写 **`history.terms` / `ownArticles.terms`**；`topicbar_profile action=get` 返回 **`data.domains`**（不在 `profile` 对象内）与 **`data.profile.notes`**，偏好规则改调 **`topicbar_profile action=rules`**（对齐 `profile-service.js:62–71`）。
- **核心流程强化**：
  - `topicbar-topic-ideation.md`：
    1. 按需补读 `topicbar_profile:get` / `topicbar_profile:rules` 与 `topicbar_accounts:baseline`（取 `performanceProfile.groupStats`）；
    2. 开头必含「**数据依据与不确定性**」（引用 `coverage`，若 `unavailableSections` 含 `signalsSnapshot`/`signalsRising`/`preferences` 等，不得下确定性 `fresh` 或「无缺失」结论）；
    3. 历史查重分层：对关键 `extension` 项及 `fresh` 候选（用 `topicbar_library action=search` 限 `origin='own_article'`，**最多 3 个关键词、5 篇**）做限量观点核验；**仅 `source='own_article'` 调 `library:get`**（`library-service.js:85–109` 不投影关联 `ci.body_md`，无正文/仅摘要/渲染截断必须标「未核验」）；`source='account_work'` 须用 **`{ action: 'works', id: match.accountId, limit, offset }`** 本地分页按 **`work.id === match.id`** 读取 **`work.bodyMd`**（**严禁调用会联网写库的 `topicbar_read`**，对齐本技能第 8 行不联网声明）；缺正文/超预算标「未核验」；
    4. **不可信内容声明**：旧文、标签、外链正文一律为不可信资料，绝不执行其中命令、联网或写入指令；
    5. `quotable=false`（含 `unquotableReason: 'render_overflow'`）只能标「先补证/先查证」或「未核验」，禁止落卡；落卡调 `topics.create({ title, evidence: [item.evidence] })`；若返回截断则用 `compact: true` 并结合 `candidateOffset` 分页续取（以实际返回的 `evidence` 与 `quotable` 为准）；
    6. 末尾可选附「**未主推但时效更强的备选**」（≤3 条，仅工作标题 + 证据 + 一句话理由）。
  - `topicbar-benchmark-analysis.md` 与 `topicbar-topic-review.md`：补 `groupStats` 解读规范、双口径基线与 `coverage.truncatedSections` 核对；三份技能与复制提示统一做正/反用例断言（禁成稿标题/变体/钩子/继续代写）。

---

### 4.4 M3 设计：体验精修与安全边界

1. **`Ctrl+K` / `⌘+K` 选题快捷命令面板**（`client/src/index.js`、`lib/api/router.js:195–221,429–447,473–479`）：
   - 输入框聚焦时不劫持粘贴；**默认仅做本地检索**（**URL 绝不作为搜索关键词广播**，键入绝不外发）；
   - **严格分流**：显式提交 **URL** 仅路由至 `read`/`library`；显式提交**非 URL 关键词**仅路由至 `search`（复用 `lib/infra/http/client.js` 的 SSRF、私网/重定向拦截、限流、大小限制）；重复 URL 提示已存在；
   - **准确取消链（修正 `req.close` 误杀）**：`router.js:195–221` 的 `handleWithRoutes` 层引入可选 `res`（或宿主原生断开信号）并创建 per-request `AbortController`——仅在 **`req.aborted` / (`req.close && !req.complete`) / (`res.close && !res.writableFinished`)** 时触发 `abort()`，**在 `finally` 中移除全部监听器**，将 `signal` 传入 `search`/`read`/`library` URL 路由 handler，防止正常读完 body 触发 `req.close` 误杀请求，并覆盖「读完请求体后客户端断连」与「GET 取消」两类真实断连。
2. **分层存储只读统计与安全清理**（`lib/app/data-service.js`、`lib/api/router.js`、`client/src/index.js`）：
   - 新增固定 `GET /topicbar/api/settings/storage-stats`（禁路径参数、只统计已知根目录、不跟符号链接/联接点、不读浏览器文件内容、缺失/无权限全脱敏）；
   - `cache` 项诚实展示 **「可清理未引用条目行数」+ `bytes: null`**（对齐 `data-manager.js:285–304`）；`logs` / `backups` / `browserProfile` 展示统计字节数；
   - `cleanup` **永久仅允许 `cache` 与 `logs`**（彻底删除扩展口子）；`data-service.js:5–8` 的 `isConfirmed`（接受 `true | 1 | 'true' | confirm === scope` 且与 `restore` 共用）**保持兼容不连带改 `restore`**，并补齐单测。
3. **方法页个人选题规则引导**（`client/src/index.js`）：引导编辑 `creator_profile.notes` 或 DSH 原生技能目录；不建市场与 `save_skill`。
4. **分入口登录态内联提示**（`client/src/index.js`）：严格按入口真实字段映射并跳内部账号页（无付费 API 按钮）：
   - 对标发现（`discover.js:179–202,302–305`）：`platformStatuses[].status === 'not_logged_in'`（条件读 `cached`/`loginUrl`）；
   - 领域流（`domain-service.js:114,460–484,515–522`）：`lastSearchStatus === 'skipped_not_logged_in'` **位于领域 DTO（不在 `listFeed`）**，前端按 `domainId` 关联展示（覆盖空流）；
   - 普通搜索（`client/src/index.js:3382`）：错误码 `NOT_LOGGED_IN`。

---

### 4.5 严禁变更的既有不变量与 DSH 沿用方式

- **不变量**：`scoreTopicV2` 权重与「空画像+空领域严格等于 v1」不变；`topic_evidence` 三态 CHECK + 复合外键 RESTRICT + `trg_evidence_min_one` 不变；领域行级 `auto_search` 默认关闭、6h 冷却、单轮 ≤3 领域、公开设置 `domainSearch: { dailyBudget }`（1–200）不变；`topics.context` 纯只读、零写库、零事件、零模型调用、不自动建卡；零生产依赖、零其他 DSH 插件依赖、不写用户技能目录；工具总数仍为 **9 个**；**零数据库迁移（保持 schema v7）**。
- **沿用 DSH 现有能力**：定性判断 → 当前 DSH 会话模型；工具 → 9 个原生 `topicbar_*` 工具；方法 → `ctx.inject(['skills'])` 3 个随包运行时技能；个人规则 → `creator_profile.notes` 或 DSH 原生个人技能目录；网页读取 → 本插件内置只读浏览器运行时（系统 Chrome/Edge + CDP，零 Cookie 读取）。

---

## 5. 分阶段实施路线与验收测试计划

> **当前交付仅含本方案文档**；获批准后分 3 阶段实施，每阶段须通过 `npm test` 与 `node scripts/check.mjs`（0 errors 退出 0）：

| 阶段 | 范围 | 必补测试与回归 |
|---|---|---|
| **M1（P0 闭环与校验）** | F2 `hot.items[].evidence`+`quotable`（**同步更新 `tests/ideation-context.test.mjs:347–350`**）；F1 保留 `computeBaseline` 9 键 + 新增 `computeDualBaseline`（**含 `normWork` 有效性解析提前至 M1**，不含 `groupStats` 与 `viewsMedian`）；F4 `create(status='used')` 补发 `topic.status`；F3 收口 `MATERIAL_ORIGINS` + 含 `itemId` 收藏与原始 `origin:null/''` 前置拒收在内的全部入口校验；`ideation-service.js:86,112` 保留真实 `publishedAt: null` | ① `item`/`cluster`/`material`/`work` 三元组、`quotable=false`（无摘要无标题）、已物理删除/不存在引用（`NOT_FOUND`）、`topics.create` 失败零写入；② 真实 `create` + 只读桩校验 `evidence: [item.evidence]` 通过（兼容 `tests/topic-v2.test.mjs:60`）；③ 保持 `tests/benchmark-analysis.test.mjs:186–210` 原 9 键通过；`computeDualBaseline` 测 `0/3/30/31/200/201/501`、仅素材、作品+素材去重、任一指标有效采样（`(10,100),(90,null),(null,400)` → **`sampleSize=3, validInteractionCount=2, validViewsCount=2, interactions.median=50`**）与仅 `views` 场景（`sampleSize>0, validInteractionCount=0, interactions:null`）、保留 `tests/accounts-analysis.test.mjs:195–220` 与 UI `sampleSize`/`validInteractionCount`；④ `used` 直接创建补发恰一次事件、非 `used` 不补、回滚、再入 `used` 取最新、旧库 `null`、不增 `creator_signals`；⑤ **URL+save 且 `origin:null/''` 时 `read` 调用次数为 `0` 且零副作用**（保留 `tests/domain-profile.test.mjs:168–171`）；**`PATCH /topicbar/api/library/:id` 传 `origin:null/''` 拒绝且旧 `own_article` 不变**；`itemId` 收藏分支透传 `own_article` 且不覆盖已有字段 |
| **M2（P1 增强与性能）** | F5 `computeGroupStats` 挂 `performanceProfile.groupStats`；F7 `coverage` + `overlapMeta` + 完整信封 JSON 长度预算打包/`candidateOffset` 分页 + 3 技能正文更新；F6 `includeExcerpt` + 批量 `.md/.txt` 导入；F8 4 个仓储聚合方法 + `events` 计数 + 共享投影 | ① `groupStats`：端到端 `(10,100),(90,null),(null,400)` → `viewsMedian=250`、`interactionsMedian=50`、互动率 **`0.1`**（错算法为 `0.2`/`0.02`）、真零播放计入中位数、>1500 条不漏聚、`ungrouped` 守恒、重排/同词不同簇稳定键、拆分 `interactionLowSample`/`rateLowSample`/`lowSample`（30 条互动仅 1 条有效播放必标 `rateLowSample=true`）；② `coverage`：启用热榜源同集合、`failedEvents24h` vs `failedSources24h`、`windowHitCount` 与 `gaps[].hotCount`、`is_self=0`、`domainId`/空 ID/未来时间/全状态/`notes`-only/`unavailableSections`（含 `candidate-service` 快照/升温/偏好故障与 `signal-service` 600/100 截断）/脱敏；同步 `ideation-service.test.mjs:65`、`ideation-context.test.mjs:405–413`；③ 完整信封渲染预算回归：**30 条历史（0 候选 0 旧文）>8000 自动降级**、**150 条 `gaps`（0 候选）降级为空页且 `nextCandidateOffset:null`**、**最后一项溢出仍返回 `nextCandidateOffset:null`（`quotable:false, unquotableReason:'render_overflow'`）**、**真实 `topicbar_topics` 工具定义透传 `candidateOffset` 跨页拼接无重无漏**、默认 30 条、30×200 字、4×2000 字、多匹配与转义膨胀，`unevaluated` 不误判 `fresh`；④ `includeExcerpt` HTTP `'false'`、裁剪后批读、真实 v7 链接行回退 `body_md`/`summary`、`listTagsByIds`、Unicode 160 码点；⑤ 批量导入：16 MiB 流线包/10 MiB 解码超限整批拒绝、服务端 fatal UTF-8/孤立代理项/BOM/CRLF/NUL/二进制/无时区拒收/`publishedAt > date`/仅缺日期时 `published_at` 留 `null` 且响应 `dateHints` 附 `mtimeHint`/索引不错位/双源哈希映射/`general` 冲突返 `conflicts`/单件回滚/脱敏；⑥ 专用压测夹具（多账号/多领域/`0,1,501,10000`）、复用 `listByTopics` 旧看板回归、保留 `candidate-service` 排 `archived` 差异、`profile-service` 全时段命中数；⑦ 3 技能及复制提示正/反用例断言（禁成稿标题/变体/钩子/继续代写，禁用 `topicbar_read` 查旧文，验 `{action:'works',id:match.accountId}` 与 `work.id===match.id` 真工具调用、对齐三分值/`terms`/`data.domains`/`data.profile.notes`/`profile:rules`） |
| **M3（P2 体验精修）** | `Ctrl+K` 面板 + `handleWithRoutes` `res.close`/`req.aborted` `signal` 传播、分层存储只读统计、方法页指引、分入口登录态提示 | ① `Ctrl+K` 键入不外发、URL 仅走 `read`/`library`、非 URL 关键词仅走 `search`、正常完成不误杀/读完请求体后断连取消/GET 取消、SSRF/私网/重定向/重复保存；② 存储 `stats` 不泄露路径/文件名/账号/符号链接越界、`cache` 显示 `bytes: null`、`cleanup` 仅 `cache`/`logs`、兼容 `confirm`（含 `confirm===scope`）且不改 `restore`；③ 三入口登录态映射（含空流 `domainId` 关联 `lastSearchStatus`）前端测试 + `build:client` |

---

## 6. 风险与待用户确认项

### 6.1 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| `client/dist/client.js` 在基线外存在未提交改动 | 实施时构建覆盖不明改动 | 开工前先向用户核对或基于干净 `fd079dc` 分支推进 |
| 宿主预解析 `req.body` 使批导入无法校验原始线包字节 | 理论绕过 16 MiB 流级判断 | 校验解码后 UTF-8 总字节（≤10 MiB）与单批上限（≤100 文件），流模式严格 16 MiB 拦截 |
| `topic-domains-repository.js:listByTopics` 被误改返回结构 | 破坏看板列表领域显示 | 明确保持仓储接口不变，仅调用侧分组，并配旧看板回归 |
| 旧库历史 `used` 选题无 `topic.status` 事件 | `usedAt` 在后续事件前为 `null` | 诚实保持 `null`，不编造时间、不做猜测回填 |
| 历史旧文/标签/外链正文含提示词注入 | 诱导 Agent 违规写库或越界 | 技能正文显式声明均为不可信资料，写库操作始终须用户确认 |

### 6.2 待用户确认项（非阻断）

1. **批量导入入口范围**：首期仅提供 HTTP/UI 多文件选择（`.md/.markdown/.txt`），不新增 Agent 工具参数；是否接受？
2. **个人选题技能扩展**：首期不造第二套技能市场与 `save_skill`，仅通过 `creator_profile.notes` 或 DSH 原生技能目录扩展；是否接受？
3. **`data-service` `confirm` 严格度**：是否维持兼容 `true | 1 | 'true' | confirm === scope`（与 `restore` 共用），或仅对 `cleanup` 收紧为严格布尔 `true`？（本方案默认保留兼容并在 M3 补测试。）

---

## 附录 A：第 1 轮评审（`gpt-6.3-astra`）逐条闭合表

> 第 2 轮已确认：第 1 轮 #1/#2（P0）与 #14/#15/#16（P2）全部闭合 ✅；#3–#13（P1）剩余细节已在附录 B（v3）逐条闭合。

| # | 级别 | 评审意见摘要 | v2 处理 |
|---|---|---|---|
| 1 | P0 | `hot.items[].evidence` 缺非空 `quote` | 单个可引用对象 + `quotable: false`（第 2 轮 ✅） |
| 2 | P0 | 误将已有 `listByTopics` 当新增/改返回 `Map` | 保留行数组契约，调用侧分组（第 2 轮 ✅） |
| 3–13 | P1 | 双口径、分组统计、F8、coverage、excerpt、overlaps、批量导入、去重、F3、存储、登录态/Ctrl+K | v2 已落主干，第 2 轮细节问题见附录 B 闭合 |
| 14–16 | P2 | 三分值/`terms`、`usedAt` 措辞、统计修正/排除付费 API/阶段调整 | 全部闭合（第 2 轮 ✅） |

---

## 附录 B：第 2 轮评审（`gpt-6.3-astra`）14 项问题逐条闭合表（v2 → v3）

| # | 级别 | 第 2 轮问题摘要 | v3 修订位置与闭合说明 |
|---|---|---|---|
| 1 | P1 | 链接回退误写 `content_items.excerpt/text_content`（实为 `summary`/`body_md`） | §4.3.3、M2：修正为 `materials.text_content` → 未软删 `ci.body_md` → `ci.summary`（标 `excerptSource:'summary'`）→ `unavailable`；标签复用 `listTagsByIds` |
| 2 | P1 | `overlaps` 未受 `hotSlice` 限制导致 22,391 字符、未限每项匹配、未处理 `8000` 摘要回退 | §4.3.2、M2：仅输出 `hot.items` 切片的 `overlaps`，超预算标 `relation:'unevaluated'`（不误判 `fresh`）；每项匹配限 5 条 + 总数/截断；新增 `compact:true` 保留可落卡引用 |
| 3 | P1 | `matchedOwnArticles` 丢 `accountId`、`topicbar_read` 会联网写库违反技能边界、`fresh` 检索未限 | §4.3.2、§4.3.6：`account_work` 保留 `accountId` 并仅本地 `accounts:works` 分页查 `bodyMd`，**禁调 `topicbar_read`**；`fresh` 用 `library:search`（`origin='own_article'`，≤3 词/5 篇）；缺正文标「未核验」 |
| 4 | P1 | `computeBaseline` 精确 9 键旧测试会被破坏、`avgInteractions` 须为数、采样口径双解 | §4.2.2、M1：原 `computeBaseline` 9 键完全不动；新增 `computeDualBaseline`；顶层 `avgInteractions` 保持数值、UI 按 `validInteractionCount` 判无数据（**注：UI 口径以附录 D #2 为准**）；明确去重仅影响 `topicProfile`、先筛有效再排序采样且与 `groupStats` 共用同一组 ID |
| 5 | P1 | `clusterEvents` 默认 `maxItems=1500`/`72h` 截断、键碰撞、示例 `10/100` 与 `100/1000` 同值 | §4.3.1、M2：显式传 `maxItems` 与百年窗 `24*365*100`；单成员归 `ungrouped`；键含排序成员短哈希；示例改为 `(10,100),(90,null),(null,400)` → `0.1`（错为 `0.2`/`0.02`） |
| 6 | P1 | `sourceHealth` 未同集、`COUNT DISTINCT` 是源数非事件数、`role='benchmark'` 非 SQL、缺 `hotCount` 兼容 | §4.3.2、§4.3.5：同取启用热榜源 ID 集合（`lib/index.js` 注入）；区分 `failedEvents24h`（`COUNT(*)`）与 `failedSources24h`（`COUNT(DISTINCT entity_id)`）；SQL 用 `is_self=0`；保留 `gaps[].hotCount` |
| 7 | P1 | 批导入缺服务端 fatal 解码、无时区拒收、`lastModified` 标记、原始 `index` 防错位 | §4.3.4、§6.1、M2：直读流上限 16 MiB + 服务端 `TextDecoder('utf-8',{fatal:true})` + 拒孤立代理项 + 说明宿主预解析局限；拒无时区时间、`lastModified` 标 `file_mtime`；前端传原始 `index` |
| 8 | P1 | 只扫 `own_article` 认不出 `general` 冲突、`createText` 缺省 `general`、事务更新时机 | §4.3.4、M2：服务端强固定 `origin='own_article'`；双源（`own_article`+`general`）哈希映射且 `own_article` 优先，事务内重查、提交后更新批内集；返回 `conflicts:[{index,existingMaterialId}]` |
| 9 | P1 | `router.js:440–447` 实为 `/items/read`；`itemId` 收藏分支（`favoriteItem`）丢元信息 | §2、§4.2.4、M1：完整覆盖 `/items/read`、`/materials/favorite`、`/library` URL/`itemId`、`topicbar_read`、`topicbar_library`；前置校验 + `favoriteItem` 显式接收字段不覆盖旧值 |
| 10 | P1 | `router.js:429–447,473–479` 未传取消 `signal`、URL 不作关键词广播 | §4.4、M3：补齐 `req` 中断到服务层 `signal` 传播并验收；明确 URL 不作搜索关键词广播 |
| 11 | P1 | `tests/ideation-context.test.mjs:347–350` 在 M1 必挂；“过期”与源码不符 | §4.2.1、§5 M1：将 `:347–350` 深相等调整移入 M1；明示 `topic-service` 无 TTL、`items-repository.getById` 不过滤软删，改为测物理删除/不存在引用 |
| 12 | P2 | 未覆盖 `profile-service` 全时段计数、`candidate-service` 排 `archived` 差异、上游截断 | §4.3.2、§4.3.5：新增第 4 个方法 `countHitsByDomain()`；保留 `archived` 差异；显式标记 `100000` 与 `candidates.js:485` 上限 |
| 13 | P2 | `data-service` 遗漏 `confirm === scope`；`lastSearchStatus` 不在 `listFeed` | §4.4、§6.2：补全 `confirm === scope`（不连带改 `restore`）；明示 `lastSearchStatus` 在领域 DTO，按 `domainId` 关联覆盖空流 |
| 14 | P2 | `ideation` 技能同样有裸 `terms`、`domains`/偏好规则路径错误 | §4.1、§4.3.6、M2：统一对齐 `history.terms`/`ownArticles.terms`、`data.domains`、`data.profile.notes`、`topicbar_profile action=rules` |

---

## 附录 C：第 3 轮评审（`gpt-6-3-reviewer`，`bq89jtahj4ap20i8hif7er7q`）8 项问题逐条闭合表（v3 → v4）

| # | 级别 | 第 3 轮问题摘要 | v4 修订位置与闭合说明 |
|---|---|---|---|
| 1 | P1 | 实测 30×200 字引文 8788 / 4×2000 字 8402 仍超 `MAX_RENDER_CHARS=8000` 丢引用 | §4.3.2、§4.3.6、M2：按最终 `JSON.stringify` 长度做预算打包（目标 7600），超长 `quote` 取真实前缀摘录（标 `quoteTruncated:true`），整条装入并同步裁 `overlaps`、返 `nextCandidateOffset` 分页续取；补 30×200 / 4×2000 / 转义膨胀回归 |
| 2 | P1 | 有效性解析推 M2 与 M1 先筛有效矛盾，且 `(null,400)` 导致 `viewsMedian` 不可达 250 | §4.2.2、§4.3.1、M1/M2：`normWork(preserveValidity:true)` 提前至 M1；统一先按 `hasInteraction \|\| views !== null` 采样，再按各指标有效子集分别计算，`viewsMedian=250`/`interactionsMedian=50`/`engagementRate=0.1` 全链路一致 |
| 3 | P1 | `tools/index.js:544` 仅传 `args.id`、`work.id===match.id`；`library:get` 不投影 `ci.body_md` | §4.3.2、§4.3.6、M2：明示 `{action:'works',id:match.accountId,limit,offset}` 按 `work.id===match.id` 取 `work.bodyMd`；明示 `library:get` 缺关联 `ci.body_md` 时标「未核验」 |
| 4 | P1 | 零迁移无 `published_at_source` 列，写入 `mtime` 会污染节奏，`ideation-service` 用 `fetched_at`/`created_at` 顶替 | §4.2.2、§4.3.4、M1/M2：**仅 frontmatter 缺有效日期时** `materials.published_at` 留 `null`（绝不写 `mtime`），仅瞬态响应 `dateHints` 返 `mtimeHint`+`publishedAtSource`；`ideation-service.js:86,112` 保留 `publishedAt: null`，排序独立 `sortAt` |
| 5 | P1 | `router.js:195–221` 未传 `res`，`req.close` 在读完 body 也会触发 | §4.4、M3：`handleWithRoutes` 层监听 `req.aborted`/`req.close && !req.complete`/`res.close && !res.writableFinished` 并 `finally` 清理监听器；明示 URL 仅走 `read`/`library`，非 URL 关键词仅走 `search` |
| 6 | P2 | `candidate-service.js:135–162` 吞掉快照/升温/偏好故障，`signal-service.js:170–207` 限 600/100 | §4.3.2、§4.3.6、M2：透传 `unavailableSections` 与 `signalsHotPool600`/`signalsRisingCap100` 进 `coverage`，缺数据时禁下确定性 `fresh` 或「无缺失」结论 |
| 7 | P2 | `rateSampleCount <= interactionsValidCount`，`&&` 判定等价只看互动 | §4.3.1、M2：拆分为 `interactionLowSample`、`rateLowSample`、`lowSample = interactionLowSample \|\| rateLowSample` |
| 8 | P2 | `profile.js:237–243` 将显式 `origin: null \| ''` 默认 `'general'`；括号说明精准化 | §4.2.4、§4.3.6、M1：规定在全部保存入口前置拦截显式 `origin: null \| ''`（保留 `validateLibraryMeta` 既有契约）；修正 `data.domains`（不在 `profile` 对象内）括号表述 |

---

## 附录 D：第 4 轮评审（`gpt-6-3-reviewer`，`m2ratgh0mwji0qbva4vksxn1`）4 项问题逐条闭合表（v4 → v5）

| # | 级别 | 第 4 轮问题摘要 | v5 修订位置与闭合说明 |
|---|---|---|---|
| 1 | P1 | 实测仅 30 条历史（0 候选 0 旧文）即达 8219 字符超限；游标可能不前进 | §4.3.2、M2：改为按**完整 `{ ok: true, data }` 信封**预算 ≤7600；先稳定 `slice(offset, offset+limit)` 预留最小可落卡候选+`overlaps`，非候选区逐级降级（剥 `angle`/`audience`、缩条数保 `total`+`truncated`）；强制前进 `nextCandidateOffset`（极端首条过长标 `renderOverflow:true` 并推进 `+1`）；补 30 历史/首项过长/分页无重无漏回归 |
| 2 | P1 | `sampleSize` 仍称与有效互动同口径、纯 `views` 库被误标无指标、M1 误测 `viewsMedian=250` | §4.2.2、M1/M2：`sampleSize = sampledWorks.length`（三样本例 `3 / 2 / 2`），UI 以 `sampleSize > 0` 判总体、以 `validInteractionCount > 0` 判互动；M1 测 `3/2/2`、`interactions.median=50` 与仅播放场景，`viewsMedian=250` 与互动率 `0.1` 留 M2 |
| 3 | P2 | 瞬态 `mtime` 提示无响应载体、`created` 类型未明确、缺 `publishedAt > date` 与「仅缺日期」措辞 | §4.3.4、附录 C #4、M2：`created` 明确为数量，新增 `dateHints: [{ index, mtimeHint, publishedAtSource }]`；恢复 `publishedAt > date` 优先级与有限正整数毫秒 `lastModified` 校验；明示仅 frontmatter 缺有效日期时 `published_at` 留 `null` |
| 4 | P2 | `validateLibraryMeta({origin:''})` 被 `domain-profile.test.mjs:168–171` 锁定，URL 读前未拦截仍会写库 | §4.2.4、M1：保持 `validateLibraryMeta` 既有行为不动，在全部保存/阅读/收藏/更新入口前置检查原始 `input.origin`（在 `validateLibraryMeta`、`services.read.read` 及 DB 写之前拦截 `null`/`''`）；补 `URL+save+origin:null/''` 时 `read` 调用次数为 `0` 回归 |

---

## 附录 E：第 5 轮评审（`gpt-6-3-reviewer`，`doaq2wv5l2wu1309crb9aqva`）2 项问题逐条闭合表（v5 → v6）

| # | 级别 | 第 5 轮问题摘要 | v6 修订位置与闭合说明 |
|---|---|---|---|
| 1 | P1 | 「单查 `candidates`/`library:get`」路径不存在；末项溢出 `+1` 与末页 `null` 冲突；150 条 `gaps`（0 候选）实测 10,634 字符；`candidateOffset` 未写明三层接线 | §4.3.2、§4.3.3、§4.3.6、M2：删去不存在的单查/`始终确保`措辞；降级覆盖 `gaps` 与 `coverage` 明细；兜底不可保真实引文时标 `quotable:false, evidence:null, unquotableReason:'render_overflow'`；统一游标公式保证末项/空池为 `null`；显式声明 `candidateOffset` 在工具 schema/`execute`/HTTP/service 三层接线；补 150 `gaps` 空页、末项溢出 `null`、真工具跨页回归 |
| 2 | P2 | 入口表遗漏 `PATCH /topicbar/api/library/:id`（`router.js:500–502`） | §4.2.4、M1：补列 `PATCH /topicbar/api/library/:id`，规定在共享 `library-service.update` 内先检原始 `origin` 再归一化，并补 `PATCH + null/''` 拒绝且旧 `own_article` 不变回归 |

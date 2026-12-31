# NOTES
状态：v7 重构已实施完成并经 kimi 3.1 pro 验收通过（第 2 轮通过，P1/P2 建议已处理；schema v7/26 表/9 工具/3 技能/546 测试，check.mjs 退 0）
目标：以情报搜集、聚合与信号转化为绝对核心，沉淀创作者专属判断与偏好，提供附带的个性化灵感推荐（不代替创作者决定）
下次：在 DSH 中实测真实联网环境（热榜成功率、登录态浏览器、基准机性能、三个运行时技能在真实宿主中的可见性）；不加外部推送通道，按需推进流式 ZIP 与二进制上传接口；代码改动尚未提交 Git
技能：无
最后决定：保持纯本地应用内收件箱（不加外部推送通道）；补齐跨平台共振默认 `minPlatforms=2` 切换、收件箱分页「加载更多」与灵感卡直接「收藏」；`99ca343` 已通过 GPT 审计与原子脱敏终验；`topicbar_signals` 误把 `parameters` 写成 `input` 导致 DSH 工具投影失败，已修复并移除 DSH schema 不支持的 `minimum`/`maximum`，新增 `tests/tool-contract.test.mjs`；已用 `pnpm add github:facadefish/dsh-topicbar` 更新 `~/.dsh/profiles/web` 到 `97f44ec`，启用 include:topicbar 并同步 dshmarket 状态，实测 `topicbar_signals`/`topicbar_hot`/`topicbar_search` 均正常返回；本轮按 `docs/TOPIC-CORE-REFACTOR.md` v7 实施选题核心重构：schema v7 新增 creator_profile/domains/domain_items/topic_domains/account_analyses 并把 topic_evidence 重建为 item/material/work 三态（旧 keyword_subscriptions/subscription_hits 冻结保留、`/subscriptions*` 路由留一版 deprecated 兼容）；领域统一承载订阅与收件箱，自动搜索默认关闭、每领域 6 小时、单轮 ≤3 领域、每日预算 `domainSearch.dailyBudget` 默认 60（1–200）；选题新增候选池/context/explain/rescore/delete 与 3 个运行时技能（`lib/skills/` 随包注册、不写用户技能目录）；评分 v2 权重不变、空画像+空领域严格等于 v1；新增 `topicbar_profile` 共 9 工具；素材 origin 仅 `general`/`own_article`；对标新增确定性 discover、爆款拆解（缓存 7 天、同步失效）与方向基线，被证据引用的账号/作品删除抛 CONFLICT；不含创作、不引入其他 agent/AI、`topics.context` 只读不调模型不自动建卡
更新日期：2026-12-31

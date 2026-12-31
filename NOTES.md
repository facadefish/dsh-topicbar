# NOTES
状态：1.0.1 DSH 0.4 兼容（engines.dsh 放宽到 <0.5.0-0，0.4.0-rc.2 隔离宿主与真实浏览器复核通过），已推送远端并发布 v1.0.1；v2.1 + 体验层改进已推送远端；修复 topicbar_signals 工具声明并补契约测试（schema v6 / 21 表 / 8 工具 / 358 项测试）
目标：以情报搜集、聚合与信号转化为绝对核心，沉淀创作者专属判断与偏好，提供附带的个性化灵感推荐（不代替创作者决定）
下次：在 DSH 中实测真实联网环境（热榜成功率、登录态浏览器、基准机性能）；不加外部推送通道，按需推进流式 ZIP 与二进制上传接口
技能：无
最后决定：保持纯本地应用内收件箱（不加外部推送通道）；补齐跨平台共振默认 `minPlatforms=2` 切换、收件箱分页「加载更多」与灵感卡直接「收藏」；`99ca343` 已通过 GPT 审计与原子脱敏终验；`topicbar_signals` 误把 `parameters` 写成 `input` 导致 DSH 工具投影失败，已修复并移除 DSH schema 不支持的 `minimum`/`maximum`，新增 `tests/tool-contract.test.mjs`；已用 `pnpm add github:facadefish/dsh-topicbar` 更新 `~/.dsh/profiles/web` 到 `97f44ec`，启用 include:topicbar 并同步 dshmarket 状态，实测 `topicbar_signals`/`topicbar_hot`/`topicbar_search` 均正常返回
更新日期：2026-12-31

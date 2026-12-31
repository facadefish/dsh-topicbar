// 领域模板（引导用，纯常量）：每项 {name, rule, platforms, keywords}。
// rule 语法为 TrendRadar 风格词组（普通词 OR、+ 必须、!/- 排除、双引号短语），必须能通过 parseSubscriptionRule。
export const DOMAIN_TEMPLATES = Object.freeze([
  Object.freeze({
    name: 'AI 与科技',
    rule: '大模型 Agent "AI 编程" 人工智能 深度学习 !广告',
    platforms: Object.freeze(['bilibili', 'zhihu', 'wechat', 'x', 'juejin']),
    keywords: Object.freeze(['大模型', 'Agent', 'AI 编程', '人工智能', '深度学习']),
  }),
  Object.freeze({
    name: '财经投资',
    rule: 'A股 港股 美股 基金 财报 利率 !荐股',
    platforms: Object.freeze(['xueqiu', 'weibo', 'zhihu', 'wechat', 'bilibili']),
    keywords: Object.freeze(['A股', '港股', '美股', '基金', '财报', '利率']),
  }),
  Object.freeze({
    name: '职场成长',
    rule: '职场 面试 简历 晋升 副业 裁员',
    platforms: Object.freeze(['xiaohongshu', 'zhihu', 'wechat', 'bilibili']),
    keywords: Object.freeze(['职场', '面试', '简历', '晋升', '副业', '裁员']),
  }),
  Object.freeze({
    name: '情感关系',
    rule: '恋爱 婚姻 分手 亲密关系 相亲',
    platforms: Object.freeze(['xiaohongshu', 'weibo', 'douyin', 'zhihu']),
    keywords: Object.freeze(['恋爱', '婚姻', '分手', '亲密关系', '相亲']),
  }),
  Object.freeze({
    name: '教育学习',
    rule: '考研 高考 留学 学习方法 英语学习',
    platforms: Object.freeze(['xiaohongshu', 'zhihu', 'bilibili', 'wechat']),
    keywords: Object.freeze(['考研', '高考', '留学', '学习方法', '英语学习']),
  }),
  Object.freeze({
    name: '健康养生',
    rule: '健康 养生 减脂 睡眠 跑步 !偏方',
    platforms: Object.freeze(['xiaohongshu', 'wechat', 'douyin', 'bilibili']),
    keywords: Object.freeze(['健康', '养生', '减脂', '睡眠', '跑步']),
  }),
  Object.freeze({
    name: '美食',
    rule: '美食 菜谱 探店 烘焙 咖啡',
    platforms: Object.freeze(['xiaohongshu', 'douyin', 'bilibili', 'weibo']),
    keywords: Object.freeze(['美食', '菜谱', '探店', '烘焙', '咖啡']),
  }),
  Object.freeze({
    name: '旅行',
    rule: '旅行 攻略 自驾 徒步 签证',
    platforms: Object.freeze(['xiaohongshu', 'douyin', 'bilibili', 'weibo']),
    keywords: Object.freeze(['旅行', '攻略', '自驾', '徒步', '签证']),
  }),
  Object.freeze({
    name: '穿搭美妆',
    rule: '穿搭 美妆 护肤 香水 发型',
    platforms: Object.freeze(['xiaohongshu', 'douyin', 'bilibili', 'weibo']),
    keywords: Object.freeze(['穿搭', '美妆', '护肤', '香水', '发型']),
  }),
  Object.freeze({
    name: '数码家电',
    rule: '数码 手机 评测 耳机 笔记本 家电',
    platforms: Object.freeze(['bilibili', 'zhihu', 'weibo', 'x', 'douyin']),
    keywords: Object.freeze(['数码', '手机', '评测', '耳机', '笔记本', '家电']),
  }),
  Object.freeze({
    name: '汽车',
    rule: '汽车 新能源车 试驾 电动车 智能驾驶',
    platforms: Object.freeze(['bilibili', 'douyin', 'weibo', 'zhihu']),
    keywords: Object.freeze(['汽车', '新能源车', '试驾', '电动车', '智能驾驶']),
  }),
  Object.freeze({
    name: '设计创意',
    rule: '设计 平面设计 UI 插画 摄影 创意',
    platforms: Object.freeze(['xiaohongshu', 'bilibili', 'zhihu', 'juejin']),
    keywords: Object.freeze(['设计', '平面设计', 'UI', '插画', '摄影', '创意']),
  }),
  Object.freeze({
    name: '创业商业',
    rule: '创业 商业模式 融资 独立开发 SaaS',
    platforms: Object.freeze(['x', 'zhihu', 'wechat', 'bilibili']),
    keywords: Object.freeze(['创业', '商业模式', '融资', '独立开发', 'SaaS']),
  }),
  Object.freeze({
    name: '读书写作',
    rule: '读书 书单 写作 读书笔记 小说',
    platforms: Object.freeze(['zhihu', 'wechat', 'xiaohongshu', 'bilibili']),
    keywords: Object.freeze(['读书', '书单', '写作', '读书笔记', '小说']),
  }),
])

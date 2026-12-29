// M5.2 账号适配器清单：7 个对标平台 + 快手 login-only。
import { TopicBarError } from '../domain/errors.js'
import * as bilibiliModule from './bilibili.js'
import * as zhihuModule from './zhihu.js'
import weiboAdapter from './weibo.js'
import xiaohongshuAdapter from './xiaohongshu.js'
import douyinAdapter from './douyin.js'
import xAdapter from './x.js'
import { createGenericAccountAdapter } from './generic.js'
import { normalizeWorkList } from './common.js'
export {
  PUBLIC_BENCHMARK_META, publicBenchmarkPlatforms, parsePublicTarget, fetchPublicBenchmark,
} from './public-benchmark.js'

function pageOf(ctx) {
  return ctx?.page ?? ctx?.session ?? ctx
}

function fromModule(mod) {
  return {
    meta: {
      id: mod.id,
      platform: mod.id,
      name: mod.label,
      kind: 'account',
      auth: 'login',
      rateProfile: 'account',
      loginUrl: mod.loginUrl ?? null,
      capabilities: { login: true, status: true, profile: true, works: true, favorites: false },
    },
    async login() {
      return { platform: mod.id, loginUrl: mod.loginUrl, mode: 'browser', message: '请在已打开的浏览器窗口中完成登录。' }
    },
    status: (ctx) => mod.status(pageOf(ctx)),
    async profile(ctx) {
      if (typeof mod.profile === 'function') {
        return mod.profile(pageOf(ctx), { precomputedStatus: ctx?.precomputedStatus ?? null })
      }
      const s = await mod.status(pageOf(ctx))
      if (s.state !== 'logged_in') {
        throw new TopicBarError('NOT_LOGGED_IN', `${mod.label}资料同步需要登录态`, { platform: mod.id, state: s.state, reason: s.reason })
      }
      const a = s.account ?? {}
      const nativeId = mod.id === 'bilibili' ? a.mid : (a.id ?? a.mid ?? null)
      if (!nativeId) throw new TopicBarError('PARSE_ERROR', `${mod.label}登录态已确认但未返回账号 ID`, { platform: mod.id })
      const handle = mod.id === 'bilibili' ? String(a.mid) : String(a.urlToken ?? a.id)
      return {
        platform: mod.id,
        nativeId: String(nativeId),
        handle,
        displayName: a.uname ?? a.name ?? null,
        avatarUrl: null,
        bio: null,
        profileUrl: mod.id === 'bilibili'
          ? `https://space.bilibili.com/${nativeId}`
          : `https://www.zhihu.com/people/${handle}`,
        followers: null,
        following: null,
        worksCount: null,
        verified: false,
        fetchedAt: new Date().toISOString(),
        raw: a,
      }
    },
    async works(ctx, options = {}) {
      const result = await mod.works(pageOf(ctx), options)
      const items = Array.isArray(result) ? result : (result?.items ?? [])
      return normalizeWorkList(mod.id, items, {
        limit: options.limit ?? 20,
        fetchedAt: new Date().toISOString(),
      })
    },
    normalize: mod.normalizeDynamicItem ?? mod.normalizeArticle,
  }
}

export const accountAdapters = [
  fromModule(bilibiliModule),
  fromModule(zhihuModule),
  weiboAdapter,
  xiaohongshuAdapter,
  douyinAdapter,
  createGenericAccountAdapter('wechat'),
  xAdapter,
  createGenericAccountAdapter('kuaishou', { loginOnly: true }),
]

export const accountPlatforms = accountAdapters.map((a) => a.meta.id)
export const benchmarkPlatforms = accountPlatforms.filter((p) => p !== 'kuaishou')

export function getAccountAdapter(platform) {
  return accountAdapters.find((a) => a.meta.id === platform) ?? null
}

export function listAccountAdapters() {
  return accountAdapters.map((a) => ({ ...a.meta, hasLogin: true, hasStatus: true }))
}

export default accountAdapters

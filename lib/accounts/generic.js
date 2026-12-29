import { TopicBarError } from '../domain/errors.js'
import { loginDescriptor, makeMeta, pageOf } from './common.js'

const PROFILE_HINTS = {
  weibo: { homeUrl: 'https://weibo.com/', loginUrl: 'https://passport.weibo.com/sso/signin' },
  xiaohongshu: { homeUrl: 'https://www.xiaohongshu.com/', loginUrl: 'https://www.xiaohongshu.com/login' },
  douyin: { homeUrl: 'https://www.douyin.com/', loginUrl: 'https://www.douyin.com/user/self' },
  wechat: { homeUrl: 'https://mp.weixin.qq.com/', loginUrl: 'https://mp.weixin.qq.com/' },
  x: { homeUrl: 'https://x.com/home', loginUrl: 'https://x.com/i/flow/login' },
  kuaishou: { homeUrl: 'https://www.kuaishou.com/', loginUrl: 'https://www.kuaishou.com/' },
}

const MARKETING = {
  weibo: '微博',
  xiaohongshu: '小红书',
  douyin: '抖音',
  wechat: '公众号',
  x: 'X',
  kuaishou: '快手',
}

/**
 * 六个尚未做过 S3 的账号适配器的最小、诚实实现。
 * 只承诺登录态检测与登录入口；profile/works 明确返回能力未实现，不伪造数据。
 */
export function createGenericAccountAdapter(platform, { loginOnly = false } = {}) {
  const hints = PROFILE_HINTS[platform]
  if (!hints) throw new Error(`unknown account platform: ${platform}`)

  const meta = makeMeta(platform, {
    name: MARKETING[platform] ?? platform,
    homeUrl: hints.homeUrl,
    loginUrl: hints.loginUrl,
    loginOnly,
    profile: false,
    works: false,
    favorites: false,
  })

  async function status(ctx) {
    const page = pageOf(ctx)
    try {
      await page.goto(hints.homeUrl, { timeoutMs: 30000 })
      await new Promise((resolve) => setTimeout(resolve, 1200))
      const signal = await page.evaluate(`(() => {
        const u = String(location.href || '');
        const t = String(document.body?.innerText || '').slice(0, 5000);
        const loginUrl = /login|signin|passport/i.test(u);
        const loginWord = /(登录|立即登录|扫码登录|Log in|Sign in)/i.test(t);
        const loginButton = Array.from(document.querySelectorAll('button, a, [role=button]')).slice(0, 600)
          .some((el) => /^(登录|立即登录|扫码登录|Log in|Sign in)$/i.test((el.innerText || el.textContent || '').trim()));
        const avatar = !!document.querySelector('img[alt*=avatar i], .avatar, [data-testid*=avatar i]');
        return { url: u, loginUrl, loginWord, loginButton, avatar };
      })()`, { timeoutMs: 8000 })
      const loggedOut = signal.loginUrl || signal.loginWord || signal.loginButton
      const state = loggedOut ? 'logged_out' : signal.avatar ? 'logged_in' : 'unknown'
      return { platform, state, confidence: state === 'unknown' ? 'low' : 'medium', reason: 'generic DOM/URL heuristic', url: signal.url }
    } catch (error) {
      if (error instanceof TopicBarError) throw error
      return { platform, state: 'unknown', confidence: 'low', reason: String(error?.message ?? error) }
    }
  }

  async function login(ctx) {
    return loginDescriptor(platform, hints.loginUrl)
  }

  async function profile() {
    throw new TopicBarError('NOT_IMPLEMENTED', `${MARKETING[platform] ?? platform} 资料同步尚未实现（M5.2 只交付登录态检测）。`)
  }

  async function works() {
    throw new TopicBarError('NOT_IMPLEMENTED', `${MARKETING[platform] ?? platform} 作品同步尚未实现（M5.2 只交付登录态检测）。`)
  }

  return { meta, login, status, profile, works }
}

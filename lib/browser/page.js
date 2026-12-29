// BrowserSession 门面：把 CDP PageSession 收敛为 ARCHITECTURE §3.4 的 BrowserSession 契约。
// 页面操作只读：不提供 Cookie API；所有表达式仍会经过 forbidden.js 的静态/运行时检查。
import fs from 'node:fs'
import path from 'node:path'
import { TopicBarError } from '../domain/errors.js'

function qselector(selector) {
  return JSON.stringify(String(selector))
}

export function createPageSession(page, { platform = null } = {}) {
  let closed = false
  const assertOpen = () => {
    if (closed) throw new TopicBarError('BROWSER_SESSION_CLOSED', '浏览器会话已关闭')
  }

  return {
    platform,
    page,
    async goto(url, { timeoutMs = 30000, waitUntil = 'domcontentloaded' } = {}) {
      assertOpen()
      const result = await page.goto(url, { timeoutMs })
      if (waitUntil === 'networkidle') {
        // CDP Page 没有通用的 network-idle 事件；给 XHR 留短暂沉默窗口，不阻塞所有导航。
        await new Promise((resolve) => setTimeout(resolve, 300))
      }
      return result
    },
    async evaluate(script) {
      assertOpen()
      return page.evaluate(script)
    },
    async currentUrl() {
      assertOpen()
      return page.currentUrl()
    },
    async text(selector) {
      assertOpen()
      return page.evaluate(`(() => { const e = document.querySelector(${qselector(selector)}); return e ? (e.innerText || '') : '' })()`)
    },
    async html(selector) {
      assertOpen()
      if (selector === undefined || selector === null) return page.evaluate('document.documentElement.outerHTML')
      return page.evaluate(`(() => { const e = document.querySelector(${qselector(selector)}); return e ? e.outerHTML : '' })()`)
    },
    async click(selector) {
      assertOpen()
      const clicked = await page.evaluate(`(() => { const e = document.querySelector(${qselector(selector)}); if (!e) return false; e.click(); return true })()`)
      if (!clicked) throw new TopicBarError('BROWSER_ELEMENT_NOT_FOUND', `找不到可点击元素：${selector}`)
    },
    async waitFor(selector, timeoutMs = 10000) {
      assertOpen()
      await page.waitForFunction(`document.querySelector(${qselector(selector)}) !== null`, { timeoutMs, throwOnTimeout: true })
    },
    // S3 账号适配器沿用 CDP 页面的 waitForFunction(expr,{timeoutMs,intervalMs}) 签名；
    // 这里透传，供登录态/作品页等待 DOM 就绪，不改变既有 BrowserSession 公开方法。
    async waitForFunction(expression, { timeoutMs = 10000, intervalMs = 200 } = {}) {
      assertOpen()
      return page.waitForFunction(expression, { timeoutMs, intervalMs, throwOnTimeout: true })
    },
    async screenshot(filePath) {
      assertOpen()
      const shot = await page.send('Page.captureScreenshot', { format: 'png' }, { timeoutMs: 15000 })
      fs.mkdirSync(path.dirname(filePath), { recursive: true })
      fs.writeFileSync(filePath, Buffer.from(shot.data, 'base64'))
      return { path: filePath, bytes: Buffer.byteLength(shot.data, 'base64') }
    },
    async close() {
      if (closed) return
      closed = true
      await page.closeTarget()
    },
  }
}

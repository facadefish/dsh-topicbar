// Zero-dependency minimal CDP client over Node's built-in WebSocket (Node >= 22).
// Deliberately exposes only page operations; there is no cookie API here.
import { sleep } from './process-utils.js';
import { checkCdpMethod, checkExpression } from './forbidden.js';

export class CdpError extends Error {
  constructor(message, { code = 'CDP_ERROR', method, data } = {}) {
    super(message);
    this.name = 'CdpError';
    this.code = code;
    this.method = method;
    this.data = data;
  }
}

export class CdpConnection {
  constructor(ws, { url } = {}) {
    this.ws = ws;
    this.url = url;
    this.nextId = 1;
    this.pending = new Map(); // id -> {resolve, reject, timer, method}
    this.eventWaiters = new Set();
    this.eventHandlers = new Map(); // method -> Set<(event) => void>, persistent listeners
    this.closed = false;
    this.debug = false;
    ws.addEventListener('message', (ev) => this._onMessage(ev));
    ws.addEventListener('close', () => this._onClose(new CdpError('CDP connection closed', { code: 'CDP_CLOSED' })));
    ws.addEventListener('error', () => {
      // A 'close' event follows; nothing to do here.
    });
  }

  /**
   * One connection attempt. Fails with CDP_CONNECT_TIMEOUT after `timeoutMs`;
   * callers retry until their own deadline (Chrome may not be listening yet).
   */
  static connect(wsUrl, { timeoutMs = 15000 } = {}) {
    return new Promise((resolve, reject) => {
      let ws;
      try {
        ws = new WebSocket(wsUrl);
      } catch (err) {
        reject(new CdpError(`invalid CDP WebSocket URL: ${err?.message || err}`, { code: 'CDP_BAD_URL' }));
        return;
      }
      let done = false;
      const finish = (err, conn) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) {
          try {
            ws.close();
          } catch {}
          reject(err);
        } else {
          resolve(conn);
        }
      };
      const timer = setTimeout(() => {
        finish(new CdpError(`CDP WebSocket connect timeout after ${timeoutMs}ms`, { code: 'CDP_CONNECT_TIMEOUT' }));
      }, timeoutMs);
      ws.addEventListener('open', () => finish(null, new CdpConnection(ws, { url: wsUrl })), { once: true });
      ws.addEventListener('error', () => finish(new CdpError('CDP WebSocket connect failed (error event)', { code: 'CDP_CONNECT_FAILED' })), { once: true });
      ws.addEventListener(
        'close',
        (ev) => finish(new CdpError(`CDP WebSocket closed during connect (code ${ev?.code ?? '?'})`, { code: 'CDP_CONNECT_CLOSED' })),
        { once: true },
      );
    });
  }

  _onMessage(ev) {
    let msg;
    try {
      msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
    } catch {
      return;
    }
    if (msg.id !== undefined) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) {
        p.reject(new CdpError(`${p.method}: ${msg.error.message}`, { code: msg.error.code, data: msg.error.data, method: p.method }));
      } else {
        p.resolve(msg.result);
      }
      return;
    }
    if (!msg.method) return;
    const event = { method: msg.method, params: msg.params || {}, sessionId: msg.sessionId };
    for (const w of [...this.eventWaiters]) {
      if (w.method !== event.method) continue;
      if (w.sessionId && w.sessionId !== event.sessionId) continue;
      if (w.predicate && !w.predicate(event)) continue;
      this.eventWaiters.delete(w);
      clearTimeout(w.timer);
      w.resolve(event);
    }
    const handlers = this.eventHandlers.get(event.method);
    if (handlers) {
      for (const handler of [...handlers]) {
        try {
          const result = handler(event);
          if (result && typeof result.catch === 'function') result.catch(() => {});
        } catch { /* listeners are isolated from the CDP read loop */ }
      }
    }
  }

  _onClose(err) {
    if (this.closed) return;
    this.closed = true;
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
    for (const w of [...this.eventWaiters]) {
      clearTimeout(w.timer);
      w.reject(err);
    }
    this.eventWaiters.clear();
    this.eventHandlers.clear();
  }

  send(method, params = {}, { sessionId, timeoutMs = 20000 } = {}) {
    if (this.closed) {
      return Promise.reject(new CdpError(`CDP connection closed; cannot send ${method}`, { code: 'CDP_CLOSED', method }));
    }
    const violation = checkCdpMethod(method);
    if (violation) {
      return Promise.reject(
        new CdpError(`CDP method ${method} is forbidden in this spike (${violation}); login state is detected via DOM/API only`, {
          code: 'CDP_FORBIDDEN_METHOD',
          method,
        }),
      );
    }
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new CdpError(`CDP ${method} timeout after ${timeoutMs}ms`, { code: 'CDP_TIMEOUT', method }));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      try {
        this.ws.send(JSON.stringify(payload));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new CdpError(`CDP send failed for ${method}: ${err?.message || err}`, { code: 'CDP_SEND_FAILED', method }));
      }
    });
  }

  waitForEvent(method, { sessionId, timeoutMs = 20000, predicate } = {}) {
    if (this.closed) {
      return Promise.reject(new CdpError(`CDP connection closed; cannot wait for ${method}`, { code: 'CDP_CLOSED' }));
    }
    return new Promise((resolve, reject) => {
      const waiter = { method, sessionId, predicate, resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        this.eventWaiters.delete(waiter);
        reject(new CdpError(`CDP event timeout: ${method} after ${timeoutMs}ms`, { code: 'CDP_EVENT_TIMEOUT', method }));
      }, timeoutMs);
      this.eventWaiters.add(waiter);
    });
  }

  /** Persistent event listener; returns an unsubscribe function. */
  on(method, handler) {
    if (typeof handler !== 'function') return () => {};
    if (!this.eventHandlers.has(method)) this.eventHandlers.set(method, new Set());
    const set = this.eventHandlers.get(method);
    set.add(handler);
    return () => {
      set.delete(handler);
      if (set.size === 0) this.eventHandlers.delete(method);
    };
  }

  close() {
    const err = new CdpError('CDP connection closed by client', { code: 'CDP_CLOSED' });
    try {
      this.ws.close();
    } catch {}
    this._onClose(err);
  }
}

/** Page-level helper bound to a flattened CDP session. */
export class PageSession {
  constructor(browser, targetId, sessionId) {
    this.browser = browser;
    this.targetId = targetId;
    this.sessionId = sessionId;
    this.navigations = 0;
  }

  send(method, params = {}, { timeoutMs = 20000 } = {}) {
    return this.browser.send(method, params, { sessionId: this.sessionId, timeoutMs });
  }

  async init() {
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    return this;
  }

  /**
   * Navigate and wait until document.readyState is interactive/complete.
   * Tolerates execution-context destruction while a redirect/SPA swap is in flight.
   */
  async goto(url, { timeoutMs = 30000 } = {}) {
    const started = Date.now();
    this.navigations++;
    const r = await this.send('Page.navigate', { url }, { timeoutMs });
    if (r?.errorText) {
      throw new CdpError(`navigation failed: ${r.errorText} (${url})`, { code: 'NAVIGATION_FAILED' });
    }
    const ready = await this.waitForReady({ timeoutMs: Math.max(1000, timeoutMs - (Date.now() - started)) });
    return { url, frameId: r?.frameId, loaderId: r?.loaderId, readyState: ready.readyState, ms: Date.now() - started };
  }

  async waitForReady({ timeoutMs = 30000, intervalMs = 150 } = {}) {
    const started = Date.now();
    let lastErr = null;
    while (Date.now() - started < timeoutMs) {
      try {
        const rs = await this.evaluate('document.readyState', { timeoutMs: 3000 });
        if (rs === 'complete' || rs === 'interactive') return { readyState: rs, ms: Date.now() - started };
      } catch (err) {
        lastErr = err?.message || String(err);
      }
      await sleep(intervalMs);
    }
    throw new CdpError(`waitForReady timeout after ${timeoutMs}ms (${lastErr || 'no readyState'})`, { code: 'NAVIGATION_TIMEOUT' });
  }

  /** Evaluate an expression in the page. Returns the JSON value. */
  async evaluate(expression, { timeoutMs = 20000 } = {}) {
    const violation = checkExpression(expression);
    if (violation) {
      throw new CdpError(`page expression is forbidden in this spike (${violation}); do not read browser credentials`, {
        code: 'EVALUATE_FORBIDDEN_EXPRESSION',
        method: 'Runtime.evaluate',
      });
    }
    const res = await this.send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true, userGesture: true },
      { timeoutMs },
    );
    if (res?.exceptionDetails) {
      const d = res.exceptionDetails;
      const desc = d.exception?.description || d.text || 'evaluation exception';
      throw new CdpError(`page evaluate failed: ${String(desc).slice(0, 500)}`, { code: 'EVALUATE_EXCEPTION' });
    }
    return res?.result?.value;
  }

  /**
   * Poll an expression until truthy. Returns {ok, waitedMs}; throws only on timeout
   * if `throwOnTimeout` is set.
   */
  async waitForFunction(expression, { timeoutMs = 10000, intervalMs = 250, throwOnTimeout = false } = {}) {
    const started = Date.now();
    let lastErr = null;
    while (Date.now() - started < timeoutMs) {
      try {
        const v = await this.evaluate(`Boolean(${expression})`, { timeoutMs: 4000 });
        if (v) return { ok: true, waitedMs: Date.now() - started };
      } catch (err) {
        lastErr = err?.message || String(err);
      }
      await sleep(intervalMs);
    }
    if (throwOnTimeout) {
      throw new CdpError(`waitForFunction timeout after ${timeoutMs}ms (${lastErr || expression.slice(0, 120)})`, {
        code: 'WAIT_FUNCTION_TIMEOUT',
      });
    }
    return { ok: false, waitedMs: Date.now() - started, lastError: lastErr };
  }

  async currentUrl() {
    try {
      return await this.evaluate('location.href', { timeoutMs: 5000 });
    } catch {
      return null;
    }
  }

  async title() {
    try {
      return await this.evaluate('document.title', { timeoutMs: 5000 });
    } catch {
      return null;
    }
  }

  async closeTarget() {
    try {
      await this.browser.send('Target.closeTarget', { targetId: this.targetId }, { timeoutMs: 5000 });
    } catch {}
  }
}

/** Browser-level CDP helper: version, targets, page sessions. */
export class BrowserClient {
  constructor(connection) {
    this.connection = connection;
  }

  static async connect(wsUrl, opts = {}) {
    const conn = await CdpConnection.connect(wsUrl, opts);
    return new BrowserClient(conn);
  }

  send(method, params = {}, opts = {}) {
    return this.connection.send(method, params, opts);
  }

  async getVersion() {
    return this.send('Browser.getVersion', {}, { timeoutMs: 8000 });
  }

  async listPageTargets() {
    const { targetInfos = [] } = await this.send('Target.getTargets', {}, { timeoutMs: 8000 });
    return targetInfos.filter((t) => t.type === 'page');
  }

  /**
   * Open a page session. By default reuses an existing about:blank tab
   * (Chrome always starts one when launched with about:blank).
   */
  async openPage({ reuseBlank = true } = {}) {
    let targetId = null;
    if (reuseBlank) {
      const pages = await this.listPageTargets();
      const blank = pages.find((t) => t.url === 'about:blank' || t.url === '');
      if (blank) targetId = blank.targetId;
    }
    if (!targetId) {
      const r = await this.send('Target.createTarget', { url: 'about:blank' }, { timeoutMs: 8000 });
      targetId = r.targetId;
    }
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true }, { timeoutMs: 8000 });
    const page = new PageSession(this, targetId, sessionId);
    await page.init();
    return page;
  }

  close() {
    this.connection.close();
  }
}

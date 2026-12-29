// 应用层纯异步工具（无 node: 模块依赖）：超时与 AbortSignal 竞态。
export async function withTimeout(promise, ms, signal, { timeoutMessage = 'operation timeout', abortMessage = 'operation aborted' } = {}) {
  if (signal?.aborted) throw Object.assign(new Error(abortMessage), { code: 'ABORTED' })
  let timer
  let onAbort
  try {
    const timeout = new Promise((_, rej) => {
      timer = setTimeout(() => rej(Object.assign(new Error(timeoutMessage), { code: 'TIMEOUT' })), ms)
      if (signal) {
        onAbort = () => rej(Object.assign(new Error(abortMessage), { code: 'ABORTED' }))
        signal.addEventListener('abort', onAbort, { once: true })
      }
    })
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
    if (signal && onAbort) signal.removeEventListener('abort', onAbort)
  }
}

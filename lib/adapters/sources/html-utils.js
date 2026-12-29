// 轻量 HTML/RSS 文本工具（仅内置模块；供 M6 原生与 NewsNow 适配器复用）。
export function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

export function stripTags(html) {
  return decodeEntities(String(html ?? '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

export function stripCdata(s) {
  return String(s ?? '').replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
}

export function xmlText(xml, tag) {
  const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(String(xml ?? ''))
  return m ? stripCdata(decodeEntities(m[1].trim())) : ''
}

/** 解析 RSS 2.0 / Atom 为 NewsNow 形状；无条目返回空数组，由调用方抛错。 */
export function parseRss(xml) {
  const out = []
  const xmlTextRaw = String(xml ?? '')
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi
  let m
  while ((m = itemRe.exec(xmlTextRaw))) {
    const block = m[1]
    const linkTag = /<link\b[^>]*>([\s\S]*?)<\/link>/i.exec(block)?.[1]
    const url = stripCdata(decodeEntities(linkTag ?? '')).trim() || (/<link\b[^>]*href=["']([^"']+)["']/i.exec(block)?.[1] ?? '')
    const title = xmlText(block, 'title')
    const guid = xmlText(block, 'guid') || xmlText(block, 'id')
    if (!url || !title) continue
    out.push({
      id: guid || url, title, url,
      extra: { hover: stripTags(xmlText(block, 'description') || xmlText(block, 'content')) },
      pubDate: xmlText(block, 'pubDate') || xmlText(block, 'published') || xmlText(block, 'updated') || undefined,
    })
  }
  if (out.length) return out
  const entryRe = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi
  while ((m = entryRe.exec(xmlTextRaw))) {
    const block = m[1]
    const url = /<link\b[^>]*href=["']([^"']+)["']/i.exec(block)?.[1] ?? xmlText(block, 'id')
    const title = xmlText(block, 'title')
    if (!url || !title) continue
    out.push({
      id: xmlText(block, 'id') || url, title, url,
      extra: { hover: stripTags(xmlText(block, 'summary') || xmlText(block, 'content')) },
      pubDate: xmlText(block, 'published') || xmlText(block, 'updated') || undefined,
    })
  }
  return out
}

export function attr(tag, name) {
  const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(String(tag ?? ''))
  return m ? decodeEntities(m[1]) : ''
}

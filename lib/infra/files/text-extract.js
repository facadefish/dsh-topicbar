// 轻量文本提取：纯文本类直接解码，HTML 去标签后归并空白（零外部依赖）。
const TEXT_EXT = new Set(['.txt', '.md', '.markdown', '.json', '.csv', '.tsv', '.log', '.yaml', '.yml', '.xml'])
const HTML_EXT = new Set(['.html', '.htm'])

function looksText(mime = '') {
  return /^text\//i.test(mime) || /json|xml|csv|markdown|yaml/i.test(mime)
}

export function extractText(buffer, name = '', mime = '') {
  if (buffer === null || buffer === undefined) return ''
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  const ext = String(name || '').toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? ''
  const html = HTML_EXT.has(ext) || /html/i.test(mime)
  if (!html && !TEXT_EXT.has(ext) && !looksText(mime)) return ''
  let s = buf.toString('utf8')
  if (html) {
    s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  }
  return s.replace(/\r\n/g, '\n').trim()
}

export default extractText

// SQLite 查询辅助纯函数（转义 LIKE、占位符分块）。

export function escapeLike(q) {
  return String(q).replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

export function quoteFtsMatch(q) {
  return '"' + String(q).replaceAll('"', '""') + '"'
}

export const SQL_CHUNK_SIZE = 500

export function chunkArray(items, size = SQL_CHUNK_SIZE) {
  const out = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

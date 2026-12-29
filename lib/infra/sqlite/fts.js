// FTS5 能力探测与查询（trigram 优先，短查询 LIKE 降级）。

let cached = new WeakMap()

export function probeFts(db) {
  if (cached.has(db)) return cached.get(db)
  let result = { available: false, trigram: false }
  try {
    const row = db.prepare("SELECT sqlite_compileoption_used('ENABLE_FTS5') AS v").get()
    result.available = Number(row?.v) === 1
  } catch { result.available = false }
  if (result.available) {
    try {
      db.exec("CREATE VIRTUAL TABLE temp.__topicbar_fts_probe USING fts5(x, tokenize='trigram')")
      db.exec('DROP TABLE temp.__topicbar_fts_probe')
      result.trigram = true
    } catch { result.trigram = false }
  }
  cached.set(db, result)
  return result
}

function escapeLike(q) {
  return String(q).replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

function quoteMatch(q) {
  return '"' + String(q).replaceAll('"', '""') + '"'
}

export function searchContent(db, query, limit = 20) {
  const q = String(query ?? '').trim()
  if (!q) return []
  const p = probeFts(db)
  if (p.available && p.trigram && q.length >= 3) {
    return db.prepare('SELECT c.* FROM content_fts f JOIN content_items c ON c.rowid = f.rowid WHERE content_fts MATCH ? LIMIT ?')
      .all(quoteMatch(q), limit)
  }
  const like = `%${escapeLike(q)}%`
  return db.prepare("SELECT * FROM content_items WHERE title LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\' OR body_md LIKE ? ESCAPE '\\' LIMIT ?")
    .all(like, like, like, limit)
}

export function searchMaterials(db, query, limit = 20) {
  const q = String(query ?? '').trim()
  if (!q) return []
  const p = probeFts(db)
  if (p.available && p.trigram && q.length >= 3) {
    return db.prepare('SELECT m.* FROM material_fts f JOIN materials m ON m.rowid = f.rowid WHERE material_fts MATCH ? LIMIT ?')
      .all(quoteMatch(q), limit)
  }
  const like = `%${escapeLike(q)}%`
  return db.prepare("SELECT * FROM materials WHERE title LIKE ? ESCAPE '\\' OR note LIKE ? ESCAPE '\\' OR text_content LIKE ? ESCAPE '\\' LIMIT ?")
    .all(like, like, like, limit)
}

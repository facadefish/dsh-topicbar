// account_analyses 仓储（v7）：账号分析缓存（同步/删除账号时失效）。
export function createAccountAnalysisRepository(db) {
  return {
    get(accountId) {
      return db.prepare('SELECT * FROM account_analyses WHERE account_id = ?').get(accountId) ?? null
    },
    // summary 为对象（或已是 JSON 字符串）；generatedAt/sampleSize 必填。
    save(accountId, { generatedAt, sampleSize, summary } = {}) {
      const summaryJson = typeof summary === 'string' ? summary : JSON.stringify(summary ?? null)
      db.prepare(`INSERT INTO account_analyses (account_id, generated_at, sample_size, summary_json) VALUES (?, ?, ?, ?)
        ON CONFLICT(account_id) DO UPDATE SET generated_at = excluded.generated_at,
          sample_size = excluded.sample_size, summary_json = excluded.summary_json`)
        .run(accountId, generatedAt, sampleSize, summaryJson)
      return this.get(accountId)
    },
    remove(accountId) {
      return db.prepare('DELETE FROM account_analyses WHERE account_id = ?').run(accountId).changes
    },
  }
}

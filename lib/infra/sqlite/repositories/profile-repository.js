// creator_profile 仓储（v7）：单行画像（id=1）。
export function createProfileRepository(db) {
  const repo = {
    get() {
      return db.prepare('SELECT * FROM creator_profile WHERE id = 1').get() ?? null
    },
    // 部分更新：positioning, audience, platforms_json, notes, onboarding_done；自动写 updated_at。
    update(f = {}) {
      const cur = repo.get()
      if (!cur) return null
      const positioning = f.positioning === undefined ? cur.positioning : f.positioning
      const audience = f.audience === undefined ? cur.audience : f.audience
      let platformsJson = cur.platforms_json
      if (f.platforms_json !== undefined) platformsJson = f.platforms_json
      else if (f.platforms !== undefined) platformsJson = Array.isArray(f.platforms) ? JSON.stringify(f.platforms) : (f.platforms ?? null)
      const notes = f.notes === undefined ? cur.notes : f.notes
      let onboardingDone = cur.onboarding_done
      if (f.onboarding_done !== undefined) onboardingDone = f.onboarding_done ? 1 : 0
      else if (f.onboardingDone !== undefined) onboardingDone = f.onboardingDone ? 1 : 0
      const updatedAt = new Date().toISOString()
      db.prepare(`UPDATE creator_profile SET positioning = ?, audience = ?, platforms_json = ?, notes = ?,
        onboarding_done = ?, updated_at = ? WHERE id = 1`)
        .run(positioning ?? null, audience ?? null, platformsJson ?? null, notes ?? null, onboardingDone, updatedAt)
      return repo.get()
    },
  }
  return repo
}

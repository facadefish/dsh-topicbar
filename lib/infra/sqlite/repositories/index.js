// StoragePort 的 SQLite 实现：组合全部仓储。
import { withTransaction } from '../db.js'
import { createSettingsRepository } from './settings-repository.js'
import { createItemRepository } from './items-repository.js'
import { createSourceRepository } from './sources-repository.js'
import { createEventRepository } from './events-repository.js'
import { createFetchRunRepository } from './fetch-runs-repository.js'
import { createMetricsRepository } from './metrics-repository.js'
import { createMaterialRepository } from './materials-repository.js'
import { createTopicRepository } from './topics-repository.js'
import { createAccountRepository } from './accounts-repository.js'
import { createSubscriptionRepository } from './subscriptions-repository.js'
import { createPreferencesRepository } from './preferences-repository.js'
import { createDomainRepository } from './domains-repository.js'
import { createProfileRepository } from './profile-repository.js'
import { createTopicDomainRepository } from './topic-domains-repository.js'
import { createAccountAnalysisRepository } from './account-analyses-repository.js'

export function createRepositories(db) {
  return {
    settings: createSettingsRepository(db),
    items: createItemRepository(db),
    sources: createSourceRepository(db),
    events: createEventRepository(db),
    fetchRuns: createFetchRunRepository(db),
    metrics: createMetricsRepository(db),
    materials: createMaterialRepository(db),
    topics: createTopicRepository(db),
    accounts: createAccountRepository(db),
    subscriptions: createSubscriptionRepository(db),
    preferences: createPreferencesRepository(db),
    domains: createDomainRepository(db),
    profile: createProfileRepository(db),
    topicDomains: createTopicDomainRepository(db),
    accountAnalyses: createAccountAnalysisRepository(db),
    transaction(fn) { return withTransaction(db, fn) },
  }
}

export {
  createSettingsRepository, createItemRepository, createSourceRepository, createEventRepository,
  createFetchRunRepository, createMetricsRepository, createMaterialRepository, createTopicRepository,
  createAccountRepository, createSubscriptionRepository, createPreferencesRepository,
  createDomainRepository, createProfileRepository, createTopicDomainRepository, createAccountAnalysisRepository,
}

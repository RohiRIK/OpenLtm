// @rohirik/openltm-core — public API
export type { LtmCoreConfig, LtmAdapterContext, LtmAdapterOptions } from "./adapterTypes.js";

// DB singleton + configuration
export { getDb, initDb, migrateDb, configure, waitForInit, _setDbForTesting, withRetry, DB_PATH,
         getSetting, setSetting, getAllSettings, getConfiguredDbPath } from "./shared-db.js";
export { configureCore, configureDocs } from "./db.js";
export { CONNECTION_PRAGMAS, applyConnectionPragmas, isSqliteBusy } from "./sql.js";

// Core memory operations
export {
  learn, recall, getMemoryById, forget, relate, getSimilarMemoriesByVec,
  getContextMerge, getContextMergeWithGraph, computeDecayScore, updateLastUsed,
  exportMarkdown, exportGraphJson, flagStaleByPaths, revalidate,
  SUPERSEDE_RELATIONS, normalizeEventTime,
} from "./db.js";
export type {
  Memory, MemoryWithRelations, MemoryCategory, RelationshipType, MemoryRelation,
  LearnInput, LearnResult, RecallInput, FlagStaleResult,
  SupersedeRelation, SupersedeKind, SupersedeOutcome,
} from "./db.js";
export { detectQueryIntent, recencyRanks, type QueryIntent } from "./recall/intent.js";
export { adaptiveCutoff, matchStrengths, ADAPTIVE_DEFAULTS } from "./recall/adaptive.js";
export { checkIntegrity, repairIntegrity } from "./integrity.js";
export { damagedDbAdvice, isDamagedDbError, listBackups, restoreBackup } from "./backup.js";
export type { BackupInfo, RestoreResult } from "./backup.js";
export { buildCapsule, openCapsule, importCapsule, CAPSULE_FORMAT, CAPSULE_VERSION } from "./capsule.js";
export { extractFacts, scanMemoryFacts, applyFacts, FACTS_COLLECTION, FACTS_FIELDS } from "./facts.js";
export type { Fact, FactCandidate, ApplyFactsResult } from "./facts.js";
export type { CapsulePayload, CapsuleEnvelope, CapsuleMemory, ExportOptions, ImportOptions, ImportResult } from "./capsule.js";
export { maskPii, maskPiiForProvider, maskPiiForAgent, piiMode, introducesPiiPlaceholder, luhnValid, PII_PATTERNS, PII_PLACEHOLDERS, PII_MODES, _resetPiiModeForTesting } from "./pii.js";
export type { PiiMode, PiiMaskResult } from "./pii.js";
export type { IntegrityCheck, IntegrityCheckId, IntegrityReport, IntegrityOptions, RepairResult } from "./integrity.js";

// Context items
export { addItem, getItems, getProjectContext, exportContextMarkdown, trimProgress, promote } from "./context.js";
export type { ProjectContext } from "./context.js";

// Migrations
export {
  runPendingMigrations, getMigrationStatus, getMigrationFiles, findChecksumMismatches,
} from "./migrations.js";

// DAO types
export type {
  ContextItemRow, ContextItemType, MemorySlim, AuditOp, ProvenanceRow, ConflictRow,
} from "./dao/types.js";
export { getRecentConflicts } from "./dao/conflicts.js";
export { insertProvenance, insertAudit, queryAudit, listProvenance, snapshotMemory, listProvenanceBatch } from "./dao/provenanceAudit.js";
export { setEmbedding, getEmbedding, deleteEmbedding, listMemoryIdsMissingEmbedding } from "./dao/embeddings.js";
export { listByProject, upsertGoal, appendProgress, addDecision, addGotcha, addContextItem } from "./dao/contextItems.js";

// Memory origin (owner statement vs agent observation vs …)
export { MEMORY_ORIGINS, DEFAULT_ORIGIN, isMemoryOrigin, ORIGIN_PARAM_DESCRIPTION } from "./origin.js";
export type { MemoryOrigin } from "./origin.js";

// Collections: structured types the agent defines (migration 033)
export {
  FIELD_TYPES, FILTER_OPS, LIMITS as COLLECTION_LIMITS, COLLECTION_ORIGINS, AUTHORITY_NOTE, CollectionError,
  defineCollection, evolveCollection, listCollections, resolveCollection, setCollectionStatus, collectionIndexLines,
  putRecord, getRecord, archiveRecord, queryRecords, searchRecords, recallRecords, embedRecord, backfillRecordEmbeddings,
  collectionsById, managedIndexes, MAX_INDEXES as COLLECTION_MAX_INDEXES, INDEX_MIN_RECORDS as COLLECTION_INDEX_MIN_RECORDS,
  runCollectionTool, runRecordTool, COLLECTION_ACTIONS, RECORD_ACTIONS, COLLECTION_TOOL_DESCRIPTION, RECORD_TOOL_DESCRIPTION,
  COLLECTION_TOOL_JSON_SCHEMA, RECORD_TOOL_JSON_SCHEMA,
} from "./collections/index.js";
export type {
  FieldSpec, FieldType, Filter, FilterOp, Collection, CollectionSummary, CollectionOrigin, RecordView, RecordHit,
  CollectionToolArgs, RecordToolArgs, ToolContext as CollectionToolContext, ToolOutcome as CollectionToolOutcome,
  DefineCollectionInput, EvolveCollectionInput, EvolveResult, PutRecordInput, PutRecordResult, QueryRecordsInput, QueryRecordsResult,
} from "./collections/index.js";

// Stale flags and store statistics
export { listStaleMemories, memoryStats } from "./stats.js";
export type { StaleMemory, ListStaleOptions, MemoryStats } from "./stats.js";

// Utilities
export { ensurePrivateDbFile, usePrivateUmask, writePrivateFile } from "./lib/privateFiles.js";
export { scrubSecrets, scrubOrRefuse, scrubForEgress, scrubForProvider, isEgressScrubFailed, SCRUB_FAILED_PLACEHOLDER, _forceScrubThrowForTesting } from "./secretsScrubber.js";
export { PRIVATE_TAG, hasPrivateTag, filterPrivateMemories } from "./privacy.js";
export { normalizeKey } from "./dedup.js";
export { normalizeAnchorPath, normalizeAnchorPaths } from "./anchors.js";
export { embedText, getLlmConfig, callLlm } from "./embeddings.js";

// Recall utilities
export { categorise } from "./recall/categorise.js";
export { buildExplainer, computeTemperature } from "./recall/explainer.js";
export type { MemoryTemperature, RecallExplainer, ExplainerInput } from "./recall/explainer.js";

// Project identity — the one cwd → project_scope resolver every host uses
export {
  normalizeProjectName, scopeName, findRepoRoot, repoIdentityRoot, fallbackProjectName,
  resolveProjectName, resolveProjectNameDetailed,
  legacyClaudeSlug, legacyLastSegment,
  readRegistryFile, loadProjectRegistry, migrateLegacyRegistry,
  migrateLegacyContextFiles, hasContextFiles, isSafeProjectDirName, CONTEXT_FILES,
  projectHasData, getHomeDir, getLegacyClaudeDir, getClaudeTranscriptsDir, getLegacyRegistryPath,
  getClaudePluginDataDir, CLAUDE_PLUGIN_DATA_NAMES, sharedDbPath,
} from "./project.js";
export type {
  ProjectRegistry, ProjectDataProbe, ProjectNameSource, ResolveProjectNameOptions,
  ProjectNameResolution, ProbeDb, ProbeDbOpener,
} from "./project.js";
export { createProjectDataProbe } from "./projectProbe.js";

// Storage locations (data dir, registry, config)
export { getDataDir, getProjectsDir, getRegistryPath, getConfigPath, getLegacyConfigPath } from "./paths.js";

// Recalled-memory framing: injected memory is evidence, not instructions
export { frameRecalledMemory, neutralizeMemoryFrameTags, RECALLED_MEMORY_NOTICE, RECALLED_MEMORY_TAG } from "./memoryFrame.js";

// Session prefill helpers
export { buildPrefillContext, deriveProjectFromCwd, selectPrefillMemories } from "./prefill.js";
export type { PrefillOptions, PrefillSelection, PrefillCategory, PrefillQuotaReport } from "./prefill.js";
export { PREFILL_DEFAULTS } from "./prefill.js";

// Recall ranking (hybrid FTS + semantic, fused with Reciprocal Rank Fusion)
export { rankRecallResults, isOperationalNoise } from "./db.js";
export { RANK_WEIGHTS, RRF_K, reciprocalRankFusion, fuseRecallRankings, buildFtsQuery, _setRecallSemanticSearchForTesting } from "./db.js";
export type { RankedList, RecallSemanticSearch } from "./db.js";

// Text similarity (prefill dedupe + learn hygiene)
export { isNearDuplicate, jaccardSimilarity, tokenize, tokenizeAll } from "./similarity.js";

// Embedding providers
export * from "./providers/index.js";
export { loadConfig } from "./config.js";
export { WriteQueue, writeQueue } from "./lib/writeQueue.js";
export { emitEvent, readRecentEvents, getLogPath, _resetForTesting } from "./lib/jsonlLogger.js";
export type { LtmEvent } from "./lib/jsonlLogger.js";

// Proposals
export { listPendingProposals, acceptProposal, rejectProposal } from "./proposals.js";
export type { PendingProposal } from "./proposals.js";

// Janitor
export {
  runJanitor, runJanitorExclusive, getJanitorStatus, startAutoRun, stopAutoRun,
  runArchive, touchMemory,
  approveMemory, getPendingMemories, rejectMemory, listRecentlyAutoAccepted,
  mergeMemories, parseDedupSource,
  supersede, stageContradictions, listStagedConflicts, detectContradictions, sanitizeStagingTerm,
  acceptStagedConflict, rejectStagedConflict, coexistStagedConflict,
  getEmbeddingProvider, semanticSearch, findSimilarMemories,
} from "./janitor/index.js";
export type { Contradiction, StagedConflict } from "./janitor/index.js";
export { acquireJanitorLock, janitorLockPath } from "./janitor/lock.js";
export { runDecay } from "./janitor/decay.js";
export { SETTING_KEYS, SETTING_DEFAULTS } from "./janitor/providers/types.js";
export { anthropicLLM } from "./janitor/providers/anthropic.js";
export { cohereEmbedding } from "./janitor/providers/cohere.js";
export { geminiEmbedding, geminiLLM } from "./janitor/providers/gemini.js";
export { ollamaEmbedding } from "./janitor/providers/ollama.js";
export { llamacppEmbedding } from "./janitor/providers/llamacpp.js";
export { openaiEmbedding } from "./janitor/providers/openai.js";
export { openrouterEmbedding } from "./janitor/providers/openrouter.js";

// Graph
export { traverseGraph, buildReasoningContext } from "./graph.js";

// Extension capability probe (custom SQLite / sqlite-vec / Honker)
export { getCapabilities, loadExtensions } from "./extensions.js";
export type { Capabilities } from "./extensions.js";

// Honker durable queue (embedding generation) — dormant without LTM_HONKER_EXT
export { getHonker, isHonkerAvailable } from "./lib/honker.js";
export { EMBED_QUEUE, getEmbeddingQueue, enqueueEmbedding, parseEmbeddingJob } from "./queue/index.js";
export type { EmbeddingJob } from "./queue/index.js";
export { startEmbeddingWorker } from "./queue/worker.js";
export type { EmbeddingWorkerHandle } from "./queue/worker.js";
export {
  registerJanitorSchedule, startJanitorScheduler,
  JANITOR_SCHEDULE_NAME, JANITOR_QUEUE, JANITOR_CHANNEL, DEFAULT_JANITOR_CRON,
} from "./scheduler/index.js";
export type { JanitorSchedulerHandle } from "./scheduler/index.js";
export {
  notifyLtm, startLtmListener, LTM_CHANNEL, MEMORY_ADDED,
  isCrossProcessSyncEnabled, notifyMemoryAdded, startCrossProcessSync,
} from "./events/index.js";
export type { LtmLiveEvent, LtmListenerHandle } from "./events/index.js";

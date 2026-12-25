// MongoDB Index Performance Service
// Executes COLLSCAN vs IXSCAN query comparisons using either live MongoDB
// explain('executionStats') or a deterministic in-process indexed benchmark
// when MongoDB is not configured locally.

import { performance } from 'node:perf_hooks';
import {
  MONGO_INDEX_DEFINITIONS,
  getMongoDb,
  ensureMongoIndexes
} from '../db/mongo.js';

const STATUSES = ['todo', 'in_progress', 'completed'];
const TAG_POOL = ['backend', 'frontend', 'database', 'streaming', 'performance', 'security'];
const PROJECT_COUNT = 20;

const cachedDatasets = new Map();

function buildCompoundKey(projectId, status) {
  return `${projectId}::${status}`;
}

/**
 * Generate a deterministic task collection plus an equivalent compound index
 * keyed by (projectId, status) with buckets pre-sorted by createdAt DESC
 * (matching the MongoDB index { projectId: 1, status: 1, createdAt: -1 }).
 */
function getOrCreateDataset(docCount) {
  if (cachedDatasets.has(docCount)) {
    return cachedDatasets.get(docCount);
  }

  const docs = new Array(docCount);
  const compoundIndex = new Map(); // (projectId, status) -> Task[] sorted by createdAt desc
  const baseTime = Date.UTC(2026, 0, 1);

  for (let i = 0; i < docCount; i++) {
    const projectId = `proj_${(i % PROJECT_COUNT) + 1}`;
    const status = STATUSES[i % STATUSES.length];
    const createdAt = baseTime + i * 60_000;
    const tag = TAG_POOL[i % TAG_POOL.length];

    const doc = {
      _id: `task_${i + 1}`,
      title: `Task ${i + 1}: Optimize ${tag} workflow`,
      projectId,
      status,
      tags: [tag],
      priority: (i % 3) + 1,
      createdAt
    };

    docs[i] = doc;

    const key = buildCompoundKey(projectId, status);
    let bucket = compoundIndex.get(key);
    if (!bucket) {
      bucket = [];
      compoundIndex.set(key, bucket);
    }
    bucket.push(doc);
  }

  // Sort each index bucket by createdAt descending to mirror { createdAt: -1 }
  for (const bucket of compoundIndex.values()) {
    bucket.sort((a, b) => b.createdAt - a.createdAt);
  }

  const dataset = { docs, compoundIndex };
  cachedDatasets.set(docCount, dataset);
  return dataset;
}

function summarizeExplainPlan(explainResult, indexName = null) {
  const exec = explainResult.executionStats || {};
  const winningPlan = explainResult.queryPlanner?.winningPlan || {};
  const stage = winningPlan.stage || 'UNKNOWN';
  const inputStage = winningPlan.inputStage?.stage || null;

  return {
    winningStage: inputStage ? `${stage} -> ${inputStage}` : stage,
    indexName,
    nReturned: exec.nReturned ?? 0,
    totalDocsExamined: exec.totalDocsExamined ?? 0,
    totalKeysExamined: exec.totalKeysExamined ?? 0,
    executionTimeMs: Number((exec.executionTimeMillis ?? 0).toFixed(4))
  };
}

class MongoIndexService {
  getIndexDefinitions() {
    return MONGO_INDEX_DEFINITIONS;
  }

  async ensureIndexes() {
    const db = await getMongoDb();
    if (!db) {
      const error = new Error(
        'MongoDB is not configured or reachable. Set MONGODB_URI and ensure MongoDB is running.'
      );
      error.statusCode = 503;
      throw error;
    }

    const created = await ensureMongoIndexes(db);
    return {
      source: 'mongodb',
      count: created.length,
      indexes: created
    };
  }

  async runQueryBenchmark({ projectId = 'proj_1', status = 'in_progress', docCount = 15000, limit = 25 }) {
    const safeDocCount = Math.min(Math.max(parseInt(docCount, 10) || 15000, 500), 100000);
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
    const filter = { projectId, status };

    const db = await getMongoDb();

    if (db) {
      try {
        await ensureMongoIndexes(db);
        const collection = db.collection('tasks');

        const collscanExplain = await collection
          .find(filter)
          .sort({ createdAt: -1 })
          .limit(safeLimit)
          .hint({ $natural: 1 })
          .explain('executionStats');

        const ixscanExplain = await collection
          .find(filter)
          .sort({ createdAt: -1 })
          .limit(safeLimit)
          .hint('idx_tasks_project_status_created')
          .explain('executionStats');

        const collscan = summarizeExplainPlan(collscanExplain, null);
        const ixscan = summarizeExplainPlan(ixscanExplain, 'idx_tasks_project_status_created');

        const sampleResults = await collection
          .find(filter)
          .sort({ createdAt: -1 })
          .limit(5)
          .toArray();

        return this._formatBenchmarkResponse({
          source: 'mongodb-live',
          collectionSize: await collection.estimatedDocumentCount(),
          filter,
          limit: safeLimit,
          collscan,
          ixscan,
          sampleResults
        });
      } catch (error) {
        console.warn(`Live MongoDB benchmark failed (${error.message}); using in-process fallback.`);
      }
    }

    // In-process benchmark mirroring COLLSCAN vs compound IXSCAN { projectId: 1, status: 1, createdAt: -1 }
    const { docs, compoundIndex } = getOrCreateDataset(safeDocCount);
    const iterations = 25;

    // 1. Unindexed COLLSCAN + in-memory sort
    let collscanDocsExamined = 0;
    let collscanMatches = [];
    const collStart = performance.now();
    for (let run = 0; run < iterations; run++) {
      const matched = [];
      for (let i = 0; i < docs.length; i++) {
        collscanDocsExamined += 1;
        const doc = docs[i];
        if (doc.projectId === projectId && doc.status === status) {
          matched.push(doc);
        }
      }
      matched.sort((a, b) => b.createdAt - a.createdAt);
      collscanMatches = matched.slice(0, safeLimit);
    }
    const collTotalMs = performance.now() - collStart;

    // 2. Indexed IXSCAN via compound index bucket (already ordered by createdAt DESC)
    const indexKey = buildCompoundKey(projectId, status);
    let ixscanDocsExamined = 0;
    let ixscanKeysExamined = 0;
    let ixscanMatches = [];
    const ixStart = performance.now();
    for (let run = 0; run < iterations; run++) {
      const bucket = compoundIndex.get(indexKey) || [];
      const take = Math.min(bucket.length, safeLimit);
      ixscanKeysExamined += take;
      ixscanDocsExamined += take;
      ixscanMatches = bucket.slice(0, take);
    }
    const ixTotalMs = performance.now() - ixStart;

    const collscan = {
      winningStage: 'SORT -> COLLSCAN',
      indexName: null,
      nReturned: collscanMatches.length,
      totalDocsExamined: Math.round(collscanDocsExamined / iterations),
      totalKeysExamined: 0,
      executionTimeMs: Number((collTotalMs / iterations).toFixed(4))
    };

    const ixscan = {
      winningStage: 'LIMIT -> FETCH -> IXSCAN',
      indexName: 'idx_tasks_project_status_created',
      nReturned: ixscanMatches.length,
      totalDocsExamined: Math.round(ixscanDocsExamined / iterations),
      totalKeysExamined: Math.round(ixscanKeysExamined / iterations),
      executionTimeMs: Number((ixTotalMs / iterations).toFixed(4))
    };

    return this._formatBenchmarkResponse({
      source: 'in-process-simulation',
      collectionSize: safeDocCount,
      filter,
      limit: safeLimit,
      collscan,
      ixscan,
      sampleResults: ixscanMatches.slice(0, 5).map(doc => ({
        ...doc,
        createdAt: new Date(doc.createdAt).toISOString()
      }))
    });
  }

  _formatBenchmarkResponse({ source, collectionSize, filter, limit, collscan, ixscan, sampleResults }) {
    const docsReductionPct = collscan.totalDocsExamined > 0
      ? Number(((1 - ixscan.totalDocsExamined / collscan.totalDocsExamined) * 100).toFixed(2))
      : 0;

    const speedupFactor = ixscan.executionTimeMs > 0
      ? Number((collscan.executionTimeMs / ixscan.executionTimeMs).toFixed(1))
      : null;

    return {
      source,
      note:
        source === 'mongodb-live'
          ? 'Results collected directly from MongoDB explain("executionStats").'
          : 'MONGODB_URI not connected; benchmark ran in-process over a generated collection mirroring COLLSCAN vs compound IXSCAN.',
      query: {
        collection: 'tasks',
        filter,
        sort: { createdAt: -1 },
        limit,
        collectionSize
      },
      collscan,
      ixscan,
      improvement: {
        docsExaminedReductionPercent: docsReductionPct,
        speedupFactor,
        sortStageEliminated: !ixscan.winningStage.includes('SORT')
      },
      sampleResults
    };
  }
}

export default new MongoIndexService();


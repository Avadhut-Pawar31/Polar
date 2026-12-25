// MongoDB Connection & Index Management Module
// Provides optional live MongoDB integration using the official mongodb driver
// alongside declarative index definitions for query performance optimization.

import config from '../config/env.js';

export const MONGO_INDEX_DEFINITIONS = [
  {
    collection: 'users',
    name: 'idx_users_email_unique',
    type: 'Single-Field (Unique)',
    keys: { email: 1 },
    options: { unique: true },
    queryPattern: 'db.users.findOne({ email })',
    rationale: 'Guarantees unique emails and turns O(N) user lookups into O(log N) B-tree lookups.'
  },
  {
    collection: 'projects',
    name: 'idx_projects_owner_created',
    type: 'Compound',
    keys: { ownerId: 1, createdAt: -1 },
    options: {},
    queryPattern: 'db.projects.find({ ownerId }).sort({ createdAt: -1 })',
    rationale: 'Supports filtering by owner and returning newest projects first without an in-memory sort.'
  },
  {
    collection: 'tasks',
    name: 'idx_tasks_project_status_created',
    type: 'Compound (ESR)',
    keys: { projectId: 1, status: 1, createdAt: -1 },
    options: {},
    queryPattern: 'db.tasks.find({ projectId, status }).sort({ createdAt: -1 })',
    rationale: 'Follows the Equality-Sort-Range rule: narrows by project and status, then reads pre-sorted by createdAt.'
  },
  {
    collection: 'tasks',
    name: 'idx_tasks_tags_multikey',
    type: 'Multikey (Array)',
    keys: { tags: 1 },
    options: {},
    queryPattern: 'db.tasks.find({ tags: "backend" })',
    rationale: 'Indexes each element inside the tags array so tag filtering avoids scanning every document.'
  },
  {
    collection: 'tasks',
    name: 'idx_tasks_title_description_text',
    type: 'Text (Weighted)',
    keys: { title: 'text', description: 'text' },
    options: { weights: { title: 10, description: 3 } },
    queryPattern: 'db.tasks.find({ $text: { $search: "streaming" } })',
    rationale: 'Enables tokenized full-text search with higher relevance weight on task titles.'
  },
  {
    collection: 'tasks',
    name: 'idx_tasks_active_due_date_partial',
    type: 'Partial',
    keys: { dueDate: 1 },
    options: {
      partialFilterExpression: {
        status: { $in: ['todo', 'in_progress'] },
        dueDate: { $exists: true }
      }
    },
    queryPattern: 'db.tasks.find({ status: { $in: ["todo", "in_progress"] }, dueDate: { $lt: now } })',
    rationale: 'Reduces index size and write overhead by excluding completed tasks from the due-date index.'
  },
  {
    collection: 'activity_logs',
    name: 'idx_activity_logs_created_ttl',
    type: 'TTL',
    keys: { createdAt: 1 },
    options: { expireAfterSeconds: 2592000 },
    queryPattern: 'Automatic background cleanup after 30 days',
    rationale: 'Prevents unbounded log collection growth by automatically expiring documents older than 30 days.'
  }
];

let cachedClient = null;
let cachedDb = null;

/**
 * Connect lazily to MongoDB when MONGODB_URI is configured and the driver is installed.
 * Returns null instead of throwing so the app can still operate in PostgreSQL-only environments.
 */
export async function getMongoDb() {
  if (!config.mongoUri) {
    return null;
  }

  if (cachedDb) {
    return cachedDb;
  }

  let mongodb;
  try {
    mongodb = await import('mongodb');
  } catch (error) {
    console.warn('MongoDB driver not installed; falling back to in-memory index benchmark.');
    return null;
  }

  try {
    const { MongoClient } = mongodb;
    cachedClient = new MongoClient(config.mongoUri, {
      serverSelectionTimeoutMS: 2000
    });
    await cachedClient.connect();
    cachedDb = cachedClient.db(config.mongoDbName || 'hexa');
    return cachedDb;
  } catch (error) {
    console.warn(`MongoDB unavailable (${error.message}); falling back to in-memory index benchmark.`);
    cachedClient = null;
    cachedDb = null;
    return null;
  }
}

/**
 * Apply all declarative indexes to a live MongoDB database instance.
 */
export async function ensureMongoIndexes(db) {
  const created = [];

  for (const def of MONGO_INDEX_DEFINITIONS) {
    const indexName = await db.collection(def.collection).createIndex(def.keys, {
      name: def.name,
      ...def.options
    });
    created.push({
      collection: def.collection,
      indexName,
      type: def.type
    });
  }

  return created;
}

/**
 * Gracefully close the cached MongoDB client on shutdown.
 */
export async function closeMongoConnection() {
  if (cachedClient) {
    await cachedClient.close();
    cachedClient = null;
    cachedDb = null;
  }
}

export default {
  MONGO_INDEX_DEFINITIONS,
  getMongoDb,
  ensureMongoIndexes,
  closeMongoConnection
};


// MongoDB Index Definitions and explain('executionStats') Examples
// Run with: mongosh "mongodb://localhost:27017/hexa" database/mongo-indexes.js
//
// Demonstrates indexing strategies for query performance in MongoDB:
//   1. Unique single-field index (email lookup)
//   2. Compound index following the ESR rule (Equality, Sort, Range)
//   3. Multikey index (array field: tags)
//   4. Text index (full-text search on title and description)
//   5. Partial index (only index incomplete tasks with due dates)
//   6. TTL index (automatic expiration of old activity logs)

// 1. Unique single-field index for fast user lookup by email
db.users.createIndex(
  { email: 1 },
  { name: 'idx_users_email_unique', unique: true }
);

// 2. Single-field index for projects by owner
db.projects.createIndex(
  { ownerId: 1, createdAt: -1 },
  { name: 'idx_projects_owner_created' }
);

// 3. Compound index on tasks following the ESR (Equality, Sort, Range) rule
// Supports queries like:
//   db.tasks.find({ projectId: 'proj_1', status: 'in_progress' }).sort({ createdAt: -1 })
db.tasks.createIndex(
  { projectId: 1, status: 1, createdAt: -1 },
  { name: 'idx_tasks_project_status_created' }
);

// 4. Multikey index on array field for tag filtering
// Supports: db.tasks.find({ tags: 'backend' })
db.tasks.createIndex(
  { tags: 1 },
  { name: 'idx_tasks_tags_multikey' }
);

// 5. Text index for keyword search across title and description
// Supports: db.tasks.find({ $text: { $search: 'streaming index' } })
db.tasks.createIndex(
  { title: 'text', description: 'text' },
  { name: 'idx_tasks_title_description_text', weights: { title: 10, description: 3 } }
);

// 6. Partial index - smaller index footprint for active overdue queries
// Only indexes tasks where status != 'completed' and dueDate exists
db.tasks.createIndex(
  { dueDate: 1 },
  {
    name: 'idx_tasks_active_due_date_partial',
    partialFilterExpression: {
      status: { $in: ['todo', 'in_progress'] },
      dueDate: { $exists: true }
    }
  }
);

// 7. TTL index - automatically purge activity logs after 30 days (2,592,000 seconds)
db.activity_logs.createIndex(
  { createdAt: 1 },
  { name: 'idx_activity_logs_created_ttl', expireAfterSeconds: 2592000 }
);

// ---------------------------------------------------------------------------
// Query Plan Verification: COLLSCAN vs IXSCAN
// ---------------------------------------------------------------------------
// Inspect execution stats without an index (forces full collection scan):
const collscanPlan = db.tasks
  .find({ projectId: 'proj_1', status: 'in_progress' })
  .sort({ createdAt: -1 })
  .hint({ $natural: 1 })
  .explain('executionStats');

// Inspect execution stats with the compound index (uses IXSCAN):
const ixscanPlan = db.tasks
  .find({ projectId: 'proj_1', status: 'in_progress' })
  .sort({ createdAt: -1 })
  .hint('idx_tasks_project_status_created')
  .explain('executionStats');

printjson({
  collscan: {
    winningStage: collscanPlan.queryPlanner.winningPlan.stage,
    nReturned: collscanPlan.executionStats.nReturned,
    totalDocsExamined: collscanPlan.executionStats.totalDocsExamined,
    totalKeysExamined: collscanPlan.executionStats.totalKeysExamined,
    executionTimeMillis: collscanPlan.executionStats.executionTimeMillis
  },
  ixscan: {
    winningStage: ixscanPlan.queryPlanner.winningPlan.stage,
    indexName: 'idx_tasks_project_status_created',
    nReturned: ixscanPlan.executionStats.nReturned,
    totalDocsExamined: ixscanPlan.executionStats.totalDocsExamined,
    totalKeysExamined: ixscanPlan.executionStats.totalKeysExamined,
    executionTimeMillis: ixscanPlan.executionStats.executionTimeMillis
  }
});


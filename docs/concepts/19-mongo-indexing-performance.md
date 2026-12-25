# Indexing for Query Performance (MongoDB)

## Overview
Without indexes, MongoDB must perform a **collection scan (`COLLSCAN`)**, reading every document in a collection to evaluate a query filter. Indexes store a compact B-tree mapping field values to document locations, turning `O(N)` scans into `O(log N)` **index scans (`IXSCAN`)** and eliminating expensive in-memory `SORT` stages.

## Index Types Implemented in Hexa

Defined in `database/mongo-indexes.js` and `server/src/db/mongo.js`:

| Collection | Index Name | Type | Keys / Options | Query Pattern |
|---|---|---|---|---|
| `users` | `idx_users_email_unique` | Single-field (unique) | `{ email: 1 }`, `{ unique: true }` | Fast login/signup lookup + uniqueness |
| `projects` | `idx_projects_owner_created` | Compound | `{ ownerId: 1, createdAt: -1 }` | Owner's newest projects first |
| `tasks` | `idx_tasks_project_status_created` | Compound (ESR) | `{ projectId: 1, status: 1, createdAt: -1 }` | Filtered task board sorted by recency |
| `tasks` | `idx_tasks_tags_multikey` | Multikey | `{ tags: 1 }` | Queries matching values inside array field |
| `tasks` | `idx_tasks_title_description_text` | Text (weighted) | `{ title: 'text', description: 'text' }` | Full-text keyword search |
| `tasks` | `idx_tasks_active_due_date_partial` | Partial | `{ dueDate: 1 }`, active statuses only | Smaller index for overdue active tasks |
| `activity_logs` | `idx_activity_logs_created_ttl` | TTL | `{ createdAt: 1 }`, `expireAfterSeconds: 2592000` | Auto-expires logs after 30 days |

## Compound Index ESR Rule
Order fields in compound indexes using **Equality → Sort → Range**:
1. **Equality (`E`)**: exact matches (`projectId`, `status`) narrow the key range first.
2. **Sort (`S`)**: sort fields (`createdAt: -1`) return documents in order with no in-memory `SORT` stage.
3. **Range (`R`)**: inequalities (`dueDate: { $lt: now }`) go last so they don't break index-ordered sorting.

## Verifying Query Performance with `explain('executionStats')`
Key metrics to inspect:
- `queryPlanner.winningPlan.stage`: `IXSCAN` (good) vs `COLLSCAN` (bad)
- `executionStats.totalDocsExamined`: should stay close to `nReturned`
- `executionStats.totalKeysExamined`: verifies index selectivity
- `executionStats.executionTimeMillis`: end-to-end query latency

## Write Trade-offs
Every index speeds up reads but adds overhead to `insert`, `update`, and `delete` operations plus memory/disk usage. Hexa uses **partial** and **TTL** indexes to limit index footprint.

## File Trace
- MongoDB index definitions & `explain` script: `database/mongo-indexes.js`
- Driver connection & `ensureMongoIndexes()`: `server/src/db/mongo.js`
- Benchmark service (`COLLSCAN` vs `IXSCAN`): `server/src/services/mongoIndexService.js`
- Controller & routes: `server/src/controllers/mongoIndexController.js`, `server/src/routes/mongoIndexRoutes.js`
- API client & React demo: `client/src/api/mongoIndexApi.js`, `client/src/pages/MongoIndexingDemo.jsx`
- Docker service: `docker-compose.yml` (`mongo` service)

## API Endpoints
- `GET /api/mongo-indexes/definitions` — list all declared MongoDB indexes and ESR guidance
- `GET /api/mongo-indexes/benchmark?projectId=proj_1&status=in_progress&docs=15000` — run `COLLSCAN` vs `IXSCAN` comparison (uses live MongoDB `explain('executionStats')` when `MONGODB_URI` is connected, otherwise an in-process indexed benchmark)
- `POST /api/mongo-indexes/ensure` — create all declared indexes on a connected MongoDB instance (returns `503` if MongoDB is unreachable)


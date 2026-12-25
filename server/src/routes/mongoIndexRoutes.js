// MongoDB Indexing Routes
// Exposes index definitions, query performance benchmarks, and index provisioning.

import express from 'express';
import mongoIndexController from '../controllers/mongoIndexController.js';

const router = express.Router();

// GET /api/mongo-indexes/definitions - List declarative MongoDB index definitions
router.get('/definitions', mongoIndexController.getDefinitions);

// GET /api/mongo-indexes/benchmark - Compare COLLSCAN vs IXSCAN executionStats
router.get('/benchmark', mongoIndexController.runBenchmark);

// POST /api/mongo-indexes/ensure - Create declared indexes on a connected MongoDB instance
router.post('/ensure', mongoIndexController.ensureIndexes);

export default router;


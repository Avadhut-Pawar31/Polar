// MongoDB Index Performance Controller
// Handles HTTP requests for index definitions, live index creation, and query benchmarks.

import mongoIndexService from '../services/mongoIndexService.js';

const mongoIndexController = {
  // GET /api/mongo-indexes/definitions
  getDefinitions(req, res) {
    const indexes = mongoIndexService.getIndexDefinitions();
    res.status(200).json({
      count: indexes.length,
      esrRule: {
        E: 'Equality fields first (e.g., projectId, status)',
        S: 'Sort fields next (e.g., createdAt: -1)',
        R: 'Range fields last (e.g., dueDate: { $lt: now })'
      },
      indexes
    });
  },

  // GET /api/mongo-indexes/benchmark?projectId=proj_1&status=in_progress&docs=15000&limit=25
  async runBenchmark(req, res, next) {
    try {
      const {
        projectId = 'proj_1',
        status = 'in_progress',
        docs = 15000,
        limit = 25
      } = req.query;

      const allowedStatuses = ['todo', 'in_progress', 'completed'];
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          error: `Invalid status "${status}". Allowed values: ${allowedStatuses.join(', ')}`
        });
      }

      const result = await mongoIndexService.runQueryBenchmark({
        projectId: String(projectId),
        status: String(status),
        docCount: docs,
        limit
      });

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  },

  // POST /api/mongo-indexes/ensure
  async ensureIndexes(req, res, next) {
    try {
      const result = await mongoIndexService.ensureIndexes();
      res.status(200).json(result);
    } catch (error) {
      if (error.statusCode === 503) {
        return res.status(503).json({ error: error.message });
      }
      next(error);
    }
  }
};

export default mongoIndexController;


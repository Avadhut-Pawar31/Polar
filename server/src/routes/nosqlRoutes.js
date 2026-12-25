// NoSQL Express Routes for Mongo Embedding vs Referencing Demonstrations
import express from 'express';
import EmbeddedPost from '../nosql/models/EmbeddedPost.js';
import ReferencedPost from '../nosql/models/ReferencedPost.js';
import User from '../nosql/models/User.js';

const router = express.Router();

// GET /api/nosql/embedding - Demonstrates NoSQL Document Embedding
router.get('/embedding', async (req, res, next) => {
  try {
    const sampleEmbedded = {
      concept: 'Embedding Relationship (NoSQL Mongo)',
      description: 'Related comments stored inside single parent Post document for fast single-query reads.',
      model: 'EmbeddedPost',
      sampleDocument: {
        _id: '65c8f12a3b4c5d6e7f8a9b0c',
        title: 'Building Scalable Apps',
        content: 'Overview of MongoDB schema modeling',
        comments: [
          { author: 'Alice', content: 'Great article on embedding!', createdAt: new Date() },
          { author: 'Bob', content: 'Very helpful comparison.', createdAt: new Date() }
        ]
      }
    };
    res.status(200).json(sampleEmbedded);
  } catch (err) {
    next(err);
  }
});

// GET /api/nosql/referencing - Demonstrates NoSQL Document Referencing
router.get('/referencing', async (req, res, next) => {
  try {
    const sampleReferenced = {
      concept: 'Referencing Relationship (NoSQL Mongo)',
      description: 'Documents maintain ObjectId references to target documents to prevent duplication and scaling bottlenecks.',
      model: 'ReferencedPost',
      sampleDocument: {
        _id: '65c8f99a3b4c5d6e7f8a9b99',
        title: 'Advanced Database Architecture',
        author: '65c8f12a3b4c5d6e7f8a9b00', // ObjectId reference pointing to User model
        authorRef: {
          _id: '65c8f12a3b4c5d6e7f8a9b00',
          name: 'Jane Smith',
          email: 'jane@example.com'
        }
      }
    };
    res.status(200).json(sampleReferenced);
  } catch (err) {
    next(err);
  }
});

// GET /api/nosql/indexes - Returns Mongoose schema indexes for query performance
router.get('/indexes', (req, res) => {
  res.status(200).json({
    concept: 'Indexing for Query Performance (Mongo)',
    models: {
      User: User.schema.indexes(),
      EmbeddedPost: EmbeddedPost.schema.indexes(),
      ReferencedPost: ReferencedPost.schema.indexes()
    },
    benchmarkEndpoint: '/api/mongo-indexes/benchmark'
  });
});

// GET /api/nosql/explain - Runs Mongoose explain('executionStats') when connected
router.get('/explain', async (req, res, next) => {
  try {
    const category = String(req.query.category || 'General');
    const explainStats = await EmbeddedPost.find({ category })
      .sort({ createdAt: -1 })
      .limit(20)
      .explain('executionStats');

    res.status(200).json({
      concept: 'MongoDB Indexing explain("executionStats")',
      filter: { category },
      executionStats: explainStats
    });
  } catch (err) {
    res.status(503).json({
      error: 'MongoDB not connected; see /api/mongo-indexes/benchmark for index comparison.',
      details: err.message
    });
  }
});

// POST /api/nosql/indexes/sync - Ensures Mongoose indexes exist on MongoDB collections
router.post('/indexes/sync', async (req, res) => {
  try {
    await Promise.all([
      User.createIndexes(),
      EmbeddedPost.createIndexes(),
      ReferencedPost.createIndexes()
    ]);
    res.status(200).json({ message: 'Mongoose indexes synchronized successfully.' });
  } catch (err) {
    res.status(503).json({ error: 'MongoDB not connected.', details: err.message });
  }
});

export default router;

// Streaming Responses Routes
// Demonstrates Server-Sent Events (SSE), chunked NDJSON, and Node.js Readable pipeline streams.

import express from 'express';
import streamController from '../controllers/streamController.js';

const router = express.Router();

// GET /api/stream/sse - Server-Sent Events token/progress stream
router.get('/sse', streamController.streamSSE);

// GET /api/stream/ndjson - Chunked newline-delimited JSON record stream
router.get('/ndjson', streamController.streamNDJSON);

// GET /api/stream/report - Backpressure-aware Readable.from() + pipeline() CSV/text stream
router.get('/report', streamController.streamReport);

export default router;


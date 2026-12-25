// Streaming Responses Controller
// Demonstrates three production HTTP streaming patterns in Node.js / Express:
//   1. Server-Sent Events (SSE) - text/event-stream with named events and flushHeaders()
//   2. Chunked NDJSON stream  - application/x-ndjson with backpressure handling
//   3. Node.js Readable + pipeline() - streaming text/CSV directly to HTTP response

import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return resolve();
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function clampInt(value, fallback, min, max) {
  const parsed = parseInt(value, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

/**
 * Write a chunk while respecting Node.js stream backpressure.
 */
function writeWithBackpressure(res, chunk, signal) {
  if (res.writableEnded || res.destroyed || signal?.aborted) {
    return Promise.resolve(false);
  }

  const canContinue = res.write(chunk);
  if (canContinue) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    const cleanup = () => {
      res.removeListener('drain', onDrain);
      signal?.removeEventListener('abort', onAbort);
    };
    const onDrain = () => {
      cleanup();
      resolve(true);
    };
    const onAbort = () => {
      cleanup();
      resolve(false);
    };
    res.once('drain', onDrain);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function buildSampleTasks(count) {
  const statuses = ['todo', 'in_progress', 'completed'];
  const projects = ['Core API', 'Web Dashboard', 'Search Engine', 'Analytics Pipeline'];
  const items = [];

  for (let i = 1; i <= count; i++) {
    items.push({
      id: i,
      title: `Task #${i}: ${projects[i % projects.length]} optimization`,
      project: projects[i % projects.length],
      status: statuses[i % statuses.length],
      priority: (i % 3) + 1,
      timestamp: new Date().toISOString()
    });
  }

  return items;
}

const STREAM_SUMMARY_TOKENS = [
  'Hexa', 'query', 'profiler', 'completed:',
  'compound', 'index', '{', 'projectId:', '1,', 'status:', '1,', 'createdAt:', '-1', '}',
  'eliminated', 'full', 'collection', 'scans', '(COLLSCAN)',
  'and', 'in-memory', 'SORT', 'stages,',
  'reducing', 'examined', 'documents', 'by', 'over', '99%',
  'while', 'streaming', 'results', 'incrementally',
  'with', 'low', 'time-to-first-byte', '(TTFB).'
];

const streamController = {
  /**
   * GET /api/stream/sse?delay=80
   * Streams Server-Sent Events (text/event-stream) token-by-token.
   */
  async streamSSE(req, res) {
    const delayMs = clampInt(req.query.delay, 80, 10, 500);
    const abortController = new AbortController();

    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const sendEvent = async (event, data, id) => {
      const lines = [];
      if (id !== undefined) lines.push(`id: ${id}`);
      lines.push(`event: ${event}`);
      lines.push(`data: ${JSON.stringify(data)}`);
      return writeWithBackpressure(res, `${lines.join('\n')}\n\n`, abortController.signal);
    };

    const startedAt = Date.now();
    await sendEvent('status', {
      message: 'SSE stream opened',
      totalTokens: STREAM_SUMMARY_TOKENS.length,
      delayMs,
      startedAt: new Date(startedAt).toISOString()
    }, 0);

    for (let i = 0; i < STREAM_SUMMARY_TOKENS.length; i++) {
      if (abortController.signal.aborted || res.writableEnded) break;

      await delay(delayMs, abortController.signal);
      if (abortController.signal.aborted || res.writableEnded) break;

      const token = STREAM_SUMMARY_TOKENS[i];
      await sendEvent('token', {
        index: i + 1,
        token,
        progress: Math.round(((i + 1) / STREAM_SUMMARY_TOKENS.length) * 100),
        elapsedMs: Date.now() - startedAt
      }, i + 1);
    }

    if (!abortController.signal.aborted && !res.writableEnded) {
      await sendEvent('done', {
        message: 'SSE stream completed',
        totalTokens: STREAM_SUMMARY_TOKENS.length,
        durationMs: Date.now() - startedAt
      }, STREAM_SUMMARY_TOKENS.length + 1);
      res.end();
    }
  },

  /**
   * GET /api/stream/ndjson?count=12&delay=120
   * Streams newline-delimited JSON objects over HTTP chunked transfer encoding.
   */
  async streamNDJSON(req, res) {
    const count = clampInt(req.query.count, 12, 1, 100);
    const delayMs = clampInt(req.query.delay, 120, 10, 500);
    const abortController = new AbortController();

    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const tasks = buildSampleTasks(count);
    const startedAt = Date.now();

    for (let i = 0; i < tasks.length; i++) {
      if (abortController.signal.aborted || res.writableEnded) break;

      await delay(delayMs, abortController.signal);
      if (abortController.signal.aborted || res.writableEnded) break;

      const payload = {
        seq: i + 1,
        total: tasks.length,
        elapsedMs: Date.now() - startedAt,
        item: tasks[i]
      };

      const ok = await writeWithBackpressure(res, `${JSON.stringify(payload)}\n`, abortController.signal);
      if (!ok) break;
    }

    if (!res.writableEnded) {
      res.end();
    }
  },

  /**
   * GET /api/stream/report?format=csv&count=15&delay=60
   * Streams a generated report using Node.js Readable.from() and stream/promises pipeline().
   */
  async streamReport(req, res, next) {
    const format = req.query.format === 'text' ? 'text' : 'csv';
    const count = clampInt(req.query.count, 15, 1, 200);
    const delayMs = clampInt(req.query.delay, 60, 0, 300);
    const abortController = new AbortController();

    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'inline; filename="hexa-tasks-stream.csv"');
    } else {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    }
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const tasks = buildSampleTasks(count);

    async function* generateReportChunks() {
      if (format === 'csv') {
        yield 'id,title,project,status,priority,timestamp\n';
      } else {
        yield `=== Hexa Streaming Report (${count} records) ===\n`;
      }

      for (const task of tasks) {
        if (abortController.signal.aborted) break;
        if (delayMs > 0) {
          await delay(delayMs, abortController.signal);
        }
        if (abortController.signal.aborted) break;

        if (format === 'csv') {
          const escapedTitle = `"${task.title.replace(/"/g, '""')}"`;
          yield `${task.id},${escapedTitle},${task.project},${task.status},${task.priority},${task.timestamp}\n`;
        } else {
          yield `[${String(task.id).padStart(2, '0')}] ${task.title} | ${task.status} | P${task.priority}\n`;
        }
      }

      if (format === 'text' && !abortController.signal.aborted) {
        yield '=== End of Stream ===\n';
      }
    }

    try {
      const readable = Readable.from(generateReportChunks());
      await pipeline(readable, res, { signal: abortController.signal });
    } catch (error) {
      // Client disconnects abort the pipeline intentionally; ignore abort noise.
      if (error.name === 'AbortError' || error.code === 'ERR_STREAM_PREMATURE_CLOSE') {
        return;
      }
      if (!res.headersSent) {
        return next(error);
      }
      if (!res.writableEnded) {
        res.end();
      }
    }
  }
};

export default streamController;


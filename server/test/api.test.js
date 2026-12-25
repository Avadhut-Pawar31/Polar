// Server API Unit & Integration Tests
import test from 'node:test';
import assert from 'node:assert';

// Set dummy test environment variables prior to dynamic module imports
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/hexatest';
process.env.PORT = '5000';
process.env.JWT_SECRET = 'test_jwt_secret_key_12345';
process.env.JWT_REFRESH_SECRET = 'test_jwt_refresh_secret_key_12345';

test('JWT Utility - generate and verify token', async () => {
  const { generateToken, verifyToken } = await import('../src/utils/jwt.js');
  const dummyUser = { id: 1, name: 'Test User', email: 'test@example.com' };
  const token = generateToken(dummyUser);
  
  assert.ok(token, 'Token should be generated');
  assert.strictEqual(typeof token, 'string', 'Token should be a string');

  const decoded = verifyToken(token);
  assert.strictEqual(decoded.userId, dummyUser.id);
});

test('Environment Config Loader', async () => {
  const { default: config } = await import('../src/config/env.js');
  assert.ok(config.port, 'Port should be defined');
  assert.ok(config.nodeEnv, 'Node environment should be defined');
});

test('Streaming Responses - SSE emits status, token, and done events', async () => {
  const { PassThrough } = await import('stream');
  const { default: streamController } = await import('../src/controllers/streamController.js');

  const res = new PassThrough();
  const headers = {};
  const chunks = [];
  let flushed = false;
  res.on('data', (c) => chunks.push(c.toString('utf8')));
  res.setHeader = (k, v) => { headers[k.toLowerCase()] = v; };
  res.flushHeaders = () => { flushed = true; };

  await streamController.streamSSE({ query: { delay: '10' } }, res);
  const body = chunks.join('');
  assert.strictEqual(headers['content-type'], 'text/event-stream');
  assert.strictEqual(flushed, true);
  assert.ok(body.includes('event: status'));
  assert.ok(body.includes('event: token'));
  assert.ok(body.includes('event: done'));
});

test('Streaming Responses - NDJSON and Readable pipeline CSV stream', async () => {
  const { PassThrough } = await import('stream');
  const { default: streamController } = await import('../src/controllers/streamController.js');

  const ndjsonRes = new PassThrough();
  const ndjsonHeaders = {};
  const ndjsonChunks = [];
  ndjsonRes.on('data', (c) => ndjsonChunks.push(c.toString('utf8')));
  ndjsonRes.setHeader = (k, v) => { ndjsonHeaders[k.toLowerCase()] = v; };
  ndjsonRes.flushHeaders = () => {};

  await streamController.streamNDJSON({ query: { count: '3', delay: '10' } }, ndjsonRes);
  const records = ndjsonChunks.join('').trim().split('\n').map((l) => JSON.parse(l));
  assert.strictEqual(ndjsonHeaders['content-type'], 'application/x-ndjson');
  assert.strictEqual(records.length, 3);

  const reportRes = new PassThrough();
  const reportHeaders = {};
  const reportChunks = [];
  reportRes.on('data', (c) => reportChunks.push(c.toString('utf8')));
  reportRes.setHeader = (k, v) => { reportHeaders[k.toLowerCase()] = v; };
  reportRes.flushHeaders = () => {};

  await streamController.streamReport(
    { query: { format: 'csv', count: '3', delay: '10' } },
    reportRes,
    (err) => { throw err; }
  );
  const csvLines = reportChunks.join('').trim().split('\n');
  assert.ok(reportHeaders['content-type'].startsWith('text/csv'));
  assert.strictEqual(csvLines.length, 4);
});

test('MongoDB Index Service - definitions and COLLSCAN vs IXSCAN benchmark', async () => {
  const { default: mongoIndexService } = await import('../src/services/mongoIndexService.js');
  const defs = mongoIndexService.getIndexDefinitions();
  assert.ok(defs.length >= 6, 'Should define MongoDB indexes');

  const bench = await mongoIndexService.runQueryBenchmark({
    projectId: 'proj_1',
    status: 'in_progress',
    docCount: 5000,
    limit: 20
  });
  assert.ok(bench.ixscan.totalDocsExamined < bench.collscan.totalDocsExamined);
  assert.strictEqual(bench.improvement.sortStageEliminated, true);
});

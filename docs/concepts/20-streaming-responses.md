# Streaming Responses

## Overview
Traditional REST endpoints buffer the entire payload in memory and send it in one response once processing completes. **Streaming responses** flush headers immediately and deliver data incrementally as chunks are produced, lowering **Time to First Byte (TTFB)**, keeping server memory usage flat, and enabling live UI updates and cancellation.

## Patterns Implemented in Hexa

### 1. Server-Sent Events (SSE) — `GET /api/stream/sse`
- Sets `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, and `X-Accel-Buffering: no`.
- Calls `res.flushHeaders()` to open the stream immediately.
- Emits named events (`status`, `token`, `done`) formatted as `id:` / `event:` / `data:` blocks.
- Consumed in the browser via native `EventSource` (`subscribeToSSE`).

### 2. Chunked NDJSON Stream — `GET /api/stream/ndjson`
- Streams newline-delimited JSON objects (`application/x-ndjson`) over HTTP chunked transfer encoding.
- Respects backpressure: checks the boolean return value of `res.write(chunk)` and awaits `'drain'` when the socket buffer is full.
- Consumed in the browser via `fetch()` + `response.body.getReader()` + `TextDecoder('utf-8', { stream: true })`, with line buffering to handle split chunks safely and `AbortController` cancellation.

### 3. Node.js `Readable.from()` + `pipeline()` — `GET /api/stream/report`
- Produces CSV or plain-text rows lazily inside an `async function*` generator wrapped in `Readable.from()`.
- Uses `pipeline(readable, res, { signal })` from `node:stream/promises` for automatic backpressure, error propagation, and stream cleanup on client disconnect.

## Client Disconnect & Leak Prevention
Each handler listens on `res.on('close', ...)` and aborts work whenever `!res.writableEnded`, preventing orphaned timers or unnecessary database/generator work after a client cancels or closes the tab.

## When to Use Streaming vs Buffered JSON vs WebSockets
- **Buffered JSON**: small, fast, cacheable responses.
- **SSE / Chunked HTTP Streaming**: one-way server → client delivery (LLM tokens, progress updates, large CSV/NDJSON exports). Works over standard HTTP/1.1 & HTTP/2 with minimal overhead.
- **WebSockets** (`server/src/websocket.js`): full-duplex bidirectional communication (chat, collaborative editing).

## File Trace
- Server controller: `server/src/controllers/streamController.js`
- Server routes: `server/src/routes/streamRoutes.js` (mounted at `/api/stream` in `server/src/app.js`)
- Client streaming helpers: `client/src/api/streamApi.js`
- Interactive UI demo: `client/src/pages/StreamingDemo.jsx` (route `/concepts/streaming`)


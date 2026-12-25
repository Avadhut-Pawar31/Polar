// Streaming Responses Demo Page
// Demonstrates live Server-Sent Events (SSE), chunked NDJSON streaming via
// fetch() + ReadableStream.getReader(), and Node.js Readable.from() + pipeline().

import { useEffect, useRef, useState } from 'react';
import PageContainer from '../components/PageContainer.jsx';
import {
  subscribeToSSE,
  streamNDJSON,
  streamTextReport
} from '../api/streamApi.js';
import './StreamingDemo.css';

function StreamingDemo() {
  const [activeMode, setActiveMode] = useState('sse');
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [ttfbMs, setTtfbMs] = useState(null);
  const [durationMs, setDurationMs] = useState(null);

  // SSE state
  const [sseText, setSseText] = useState('');
  const [sseProgress, setSseProgress] = useState(0);
  const [sseEvents, setSseEvents] = useState([]);

  // NDJSON state
  const [ndjsonRecords, setNdjsonRecords] = useState([]);

  // Report stream state
  const [reportFormat, setReportFormat] = useState('csv');
  const [reportText, setReportText] = useState('');
  const [reportChunks, setReportChunks] = useState(0);

  const abortRef = useRef(null);
  const sseCleanupRef = useRef(null);

  function stopActiveStream() {
    if (sseCleanupRef.current) {
      sseCleanupRef.current();
      sseCleanupRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setStatus((prev) => (prev === 'streaming' ? 'cancelled' : prev));
  }

  useEffect(() => () => stopActiveStream(), []);

  function resetMetrics() {
    setError('');
    setTtfbMs(null);
    setDurationMs(null);
  }

  function startSSE() {
    stopActiveStream();
    resetMetrics();
    setSseText('');
    setSseProgress(0);
    setSseEvents([]);
    setStatus('streaming');

    const startedAt = performance.now();
    let sawFirst = false;

    sseCleanupRef.current = subscribeToSSE('/api/stream/sse?delay=70', {
      onStatus: (data) => {
        if (!sawFirst) {
          sawFirst = true;
          setTtfbMs(Math.round(performance.now() - startedAt));
        }
        setSseEvents((prev) => [...prev, `[status] ${data.message} (${data.totalTokens} tokens)`]);
      },
      onToken: (data) => {
        if (!sawFirst) {
          sawFirst = true;
          setTtfbMs(Math.round(performance.now() - startedAt));
        }
        setSseText((prev) => (prev ? `${prev} ${data.token}` : data.token));
        setSseProgress(data.progress);
      },
      onDone: (data) => {
        setDurationMs(data.durationMs);
        setSseEvents((prev) => [...prev, `[done] ${data.message} in ${data.durationMs}ms`]);
        setStatus('completed');
        sseCleanupRef.current = null;
      },
      onError: () => {
        setError('SSE connection interrupted.');
        setStatus('error');
        sseCleanupRef.current = null;
      }
    });
  }

  async function startNDJSON() {
    stopActiveStream();
    resetMetrics();
    setNdjsonRecords([]);
    setStatus('streaming');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamNDJSON('/api/stream/ndjson?count=12&delay=110', {
        signal: controller.signal,
        onFirstByte: (ms) => setTtfbMs(ms),
        onRecord: (record) => {
          setNdjsonRecords((prev) => [...prev, record]);
        },
        onComplete: ({ durationMs: total }) => {
          setDurationMs(total);
          setStatus('completed');
        }
      });
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message);
        setStatus('error');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }

  async function startReportStream() {
    stopActiveStream();
    resetMetrics();
    setReportText('');
    setReportChunks(0);
    setStatus('streaming');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamTextReport(`/api/stream/report?format=${reportFormat}&count=15&delay=60`, {
        signal: controller.signal,
        onFirstByte: (ms) => setTtfbMs(ms),
        onChunk: (chunk, count) => {
          setReportText((prev) => prev + chunk);
          setReportChunks(count);
        },
        onComplete: ({ durationMs: total }) => {
          setDurationMs(total);
          setStatus('completed');
        }
      });
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message);
        setStatus('error');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }

  return (
    <PageContainer
      title="Streaming Responses Demo"
      subtitle="Incremental delivery via SSE, chunked NDJSON, and Node.js Readable pipeline()"
    >
      <div className="streaming-page">
        <div className="stream-tabs">
          <button
            className={activeMode === 'sse' ? 'active' : ''}
            onClick={() => { stopActiveStream(); setActiveMode('sse'); }}
          >
            Server-Sent Events (SSE)
          </button>
          <button
            className={activeMode === 'ndjson' ? 'active' : ''}
            onClick={() => { stopActiveStream(); setActiveMode('ndjson'); }}
          >
            Chunked NDJSON (ReadableStream)
          </button>
          <button
            className={activeMode === 'report' ? 'active' : ''}
            onClick={() => { stopActiveStream(); setActiveMode('report'); }}
          >
            Node.js Pipeline (CSV/Text)
          </button>
        </div>

        <div className="stream-status-bar">
          <span><strong>Status:</strong> <span className={`status-pill ${status}`}>{status}</span></span>
          <span><strong>TTFB:</strong> {ttfbMs !== null ? `${ttfbMs} ms` : '—'}</span>
          <span><strong>Total Time:</strong> {durationMs !== null ? `${durationMs} ms` : '—'}</span>
        </div>

        {error && <div className="stream-error">{error}</div>}

        {activeMode === 'sse' && (
          <section className="stream-card">
            <h2>GET /api/stream/sse (text/event-stream)</h2>
            <p className="stream-desc">
              Uses <code>EventSource</code> on the client and <code>res.flushHeaders()</code> +{' '}
              <code>res.write()</code> with named events (<code>status</code>, <code>token</code>, <code>done</code>) on Express.
            </p>
            <div className="stream-actions">
              <button className="stream-btn primary" onClick={startSSE} disabled={status === 'streaming'}>
                Start SSE Stream
              </button>
              <button className="stream-btn danger" onClick={stopActiveStream} disabled={status !== 'streaming'}>
                Cancel
              </button>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${sseProgress}%` }} />
            </div>
            <div className="stream-output token-output">
              {sseText || 'Click "Start SSE Stream" to receive tokens incrementally...'}
            </div>
            {sseEvents.length > 0 && (
              <ul className="event-log">
                {sseEvents.map((evt, idx) => (
                  <li key={idx}><code>{evt}</code></li>
                ))}
              </ul>
            )}
          </section>
        )}

        {activeMode === 'ndjson' && (
          <section className="stream-card">
            <h2>GET /api/stream/ndjson (application/x-ndjson)</h2>
            <p className="stream-desc">
              Consumed via <code>fetch()</code> + <code>response.body.getReader()</code> +{' '}
              <code>TextDecoder(&#123; stream: true &#125;)</code> with line buffering and <code>AbortController</code> cancellation.
            </p>
            <div className="stream-actions">
              <button className="stream-btn primary" onClick={startNDJSON} disabled={status === 'streaming'}>
                Start NDJSON Stream
              </button>
              <button className="stream-btn danger" onClick={stopActiveStream} disabled={status !== 'streaming'}>
                Abort Stream
              </button>
            </div>
            <div className="ndjson-list">
              {ndjsonRecords.length === 0 ? (
                <p className="stream-desc">No records streamed yet.</p>
              ) : (
                ndjsonRecords.map((rec) => (
                  <div key={rec.seq} className="ndjson-row">
                    <span><strong>#{rec.seq}/{rec.total}</strong> {rec.item.title}</span>
                    <span className="ndjson-meta">{rec.item.status} · +{rec.elapsedMs}ms</span>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {activeMode === 'report' && (
          <section className="stream-card">
            <h2>GET /api/stream/report (Readable.from + pipeline)</h2>
            <p className="stream-desc">
              Generates rows lazily via an async generator wrapped in <code>Readable.from()</code> and piped
              directly into the Express response with <code>stream/promises</code> <code>pipeline()</code> for automatic backpressure.
            </p>
            <div className="stream-actions">
              <select value={reportFormat} onChange={(e) => setReportFormat(e.target.value)}>
                <option value="csv">CSV</option>
                <option value="text">Plain Text</option>
              </select>
              <button className="stream-btn primary" onClick={startReportStream} disabled={status === 'streaming'}>
                Stream Report
              </button>
              <button className="stream-btn danger" onClick={stopActiveStream} disabled={status !== 'streaming'}>
                Abort Stream
              </button>
              <span className="chunk-badge">Chunks received: {reportChunks}</span>
            </div>
            <pre className="stream-output">
              {reportText || 'Click "Stream Report" to pipe chunks live...'}
            </pre>
          </section>
        )}
      </div>
    </PageContainer>
  );
}

export default StreamingDemo;


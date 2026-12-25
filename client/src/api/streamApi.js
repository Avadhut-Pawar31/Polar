// Streaming Responses API Client
// Demonstrates real browser streaming with EventSource (SSE) and
// fetch() + ReadableStream.getReader() + TextDecoder({ stream: true }).

/**
 * Subscribe to a Server-Sent Events (text/event-stream) endpoint.
 * Returns a cleanup function that closes the EventSource immediately.
 */
export function subscribeToSSE(url, { onStatus, onToken, onDone, onError }) {
  const source = new EventSource(url);

  source.addEventListener('status', (event) => {
    onStatus?.(JSON.parse(event.data));
  });

  source.addEventListener('token', (event) => {
    onToken?.(JSON.parse(event.data));
  });

  source.addEventListener('done', (event) => {
    onDone?.(JSON.parse(event.data));
    source.close();
  });

  source.onerror = (err) => {
    if (source.readyState === EventSource.CLOSED) {
      return;
    }
    source.close();
    onError?.(err);
  };

  return () => source.close();
}

/**
 * Consume a chunked NDJSON HTTP response incrementally using the Web Streams API.
 * Handles partial UTF-8 characters and split JSON lines across chunk boundaries.
 */
export async function streamNDJSON(url, { onFirstByte, onRecord, onComplete, signal }) {
  const startedAt = performance.now();
  const response = await fetch(url, { signal });

  if (!response.ok) {
    throw new Error(`Streaming request failed (${response.status})`);
  }
  if (!response.body) {
    throw new Error('ReadableStream is not supported in this browser.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let sawFirstByte = false;
  let recordCount = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      if (!sawFirstByte) {
        sawFirstByte = true;
        onFirstByte?.(Math.round(performance.now() - startedAt));
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        recordCount += 1;
        onRecord?.(JSON.parse(trimmed), recordCount);
      }
    }

    const tail = (buffer + decoder.decode()).trim();
    if (tail) {
      recordCount += 1;
      onRecord?.(JSON.parse(tail), recordCount);
    }

    onComplete?.({
      recordCount,
      durationMs: Math.round(performance.now() - startedAt)
    });
  } finally {
    reader.releaseLock();
  }
}

/**
 * Consume a chunked text/CSV HTTP stream incrementally using getReader().
 */
export async function streamTextReport(url, { onFirstByte, onChunk, onComplete, signal }) {
  const startedAt = performance.now();
  const response = await fetch(url, { signal });

  if (!response.ok) {
    throw new Error(`Report stream failed (${response.status})`);
  }
  if (!response.body) {
    throw new Error('ReadableStream is not supported in this browser.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let sawFirstByte = false;
  let chunkCount = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      if (!sawFirstByte) {
        sawFirstByte = true;
        onFirstByte?.(Math.round(performance.now() - startedAt));
      }

      const text = decoder.decode(value, { stream: true });
      if (text) {
        chunkCount += 1;
        onChunk?.(text, chunkCount);
      }
    }

    const remainder = decoder.decode();
    if (remainder) {
      chunkCount += 1;
      onChunk?.(remainder, chunkCount);
    }

    onComplete?.({
      chunkCount,
      durationMs: Math.round(performance.now() - startedAt)
    });
  } finally {
    reader.releaseLock();
  }
}


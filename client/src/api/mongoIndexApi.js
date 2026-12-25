// MongoDB Index Performance API Client
// Calls backend endpoints for index definitions and COLLSCAN vs IXSCAN benchmarks.

const API_BASE = '/api/mongo-indexes';

export async function fetchMongoIndexDefinitions() {
  const response = await fetch(`${API_BASE}/definitions`);
  if (!response.ok) {
    throw new Error(`Failed to load index definitions (${response.status})`);
  }
  return response.json();
}

export async function runMongoIndexBenchmark({
  projectId = 'proj_1',
  status = 'in_progress',
  docs = 15000,
  limit = 25
} = {}) {
  const params = new URLSearchParams({
    projectId,
    status,
    docs: String(docs),
    limit: String(limit)
  });

  const response = await fetch(`${API_BASE}/benchmark?${params.toString()}`);
  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(errBody.error || `Benchmark request failed (${response.status})`);
  }
  return response.json();
}


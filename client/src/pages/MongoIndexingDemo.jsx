// MongoDB Indexing & Query Performance Demo Page
// Demonstrates single-field, compound (ESR), multikey, text, partial, and TTL indexes
// with an interactive COLLSCAN vs IXSCAN executionStats benchmark.

import { useEffect, useState } from 'react';
import PageContainer from '../components/PageContainer.jsx';
import {
  fetchMongoIndexDefinitions,
  runMongoIndexBenchmark
} from '../api/mongoIndexApi.js';
import './MongoIndexingDemo.css';

function MongoIndexingDemo() {
  const [definitions, setDefinitions] = useState([]);
  const [esrRule, setEsrRule] = useState(null);
  const [benchmark, setBenchmark] = useState(null);
  const [loadingDefs, setLoadingDefs] = useState(true);
  const [loadingBench, setLoadingBench] = useState(false);
  const [error, setError] = useState('');

  const [projectId, setProjectId] = useState('proj_1');
  const [status, setStatus] = useState('in_progress');
  const [docs, setDocs] = useState(15000);

  useEffect(() => {
    let active = true;
    fetchMongoIndexDefinitions()
      .then((data) => {
        if (!active) return;
        setDefinitions(data.indexes || []);
        setEsrRule(data.esrRule || null);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoadingDefs(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleRunBenchmark(e) {
    e.preventDefault();
    setError('');
    setLoadingBench(true);
    try {
      const result = await runMongoIndexBenchmark({ projectId, status, docs });
      setBenchmark(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingBench(false);
    }
  }

  return (
    <PageContainer
      title="MongoDB Indexing & Query Performance"
      subtitle="Compare COLLSCAN vs IXSCAN executionStats and explore ESR compound indexing"
    >
      <div className="mongo-index-page">
        {error && <div className="mongo-error">{error}</div>}

        <section className="mongo-card">
          <h2>Interactive Query Benchmark: COLLSCAN vs IXSCAN</h2>
          <p className="mongo-muted">
            Executes <code>db.tasks.find(&#123; projectId, status &#125;).sort(&#123; createdAt: -1 &#125;).limit(25)</code>{' '}
            with and without the compound index <code>&#123; projectId: 1, status: 1, createdAt: -1 &#125;</code>.
          </p>

          <form className="mongo-form" onSubmit={handleRunBenchmark}>
            <label>
              Project ID
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                {Array.from({ length: 10 }, (_, idx) => {
                  const id = `proj_${idx + 1}`;
                  return (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  );
                })}
              </select>
            </label>

            <label>
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="todo">todo</option>
                <option value="in_progress">in_progress</option>
                <option value="completed">completed</option>
              </select>
            </label>

            <label>
              Collection Size
              <select value={docs} onChange={(e) => setDocs(Number(e.target.value))}>
                <option value={5000}>5,000 docs</option>
                <option value={15000}>15,000 docs</option>
                <option value={50000}>50,000 docs</option>
              </select>
            </label>

            <button type="submit" className="mongo-btn" disabled={loadingBench}>
              {loadingBench ? 'Running...' : 'Run Benchmark'}
            </button>
          </form>

          {benchmark && (
            <div className="benchmark-results">
              <div className="benchmark-meta">
                <span><strong>Source:</strong> {benchmark.source}</span>
                <span><strong>Docs examined reduction:</strong> {benchmark.improvement.docsExaminedReductionPercent}%</span>
                {benchmark.improvement.speedupFactor !== null && (
                  <span><strong>Speedup:</strong> {benchmark.improvement.speedupFactor}x faster</span>
                )}
              </div>
              <p className="mongo-note">{benchmark.note}</p>

              <div className="plan-grid">
                <div className="plan-card collscan">
                  <h3>Without Index (COLLSCAN)</h3>
                  <dl>
                    <dt>Winning Stage</dt>
                    <dd><code>{benchmark.collscan.winningStage}</code></dd>
                    <dt>Documents Examined</dt>
                    <dd>{benchmark.collscan.totalDocsExamined.toLocaleString()}</dd>
                    <dt>Keys Examined</dt>
                    <dd>{benchmark.collscan.totalKeysExamined.toLocaleString()}</dd>
                    <dt>Returned</dt>
                    <dd>{benchmark.collscan.nReturned}</dd>
                    <dt>Execution Time</dt>
                    <dd>{benchmark.collscan.executionTimeMs} ms</dd>
                  </dl>
                </div>

                <div className="plan-card ixscan">
                  <h3>With Compound Index (IXSCAN)</h3>
                  <dl>
                    <dt>Winning Stage</dt>
                    <dd><code>{benchmark.ixscan.winningStage}</code></dd>
                    <dt>Index Name</dt>
                    <dd><code>{benchmark.ixscan.indexName}</code></dd>
                    <dt>Documents Examined</dt>
                    <dd>{benchmark.ixscan.totalDocsExamined.toLocaleString()}</dd>
                    <dt>Keys Examined</dt>
                    <dd>{benchmark.ixscan.totalKeysExamined.toLocaleString()}</dd>
                    <dt>Returned</dt>
                    <dd>{benchmark.ixscan.nReturned}</dd>
                    <dt>Execution Time</dt>
                    <dd>{benchmark.ixscan.executionTimeMs} ms</dd>
                  </dl>
                </div>
              </div>
            </div>
          )}
        </section>

        {esrRule && (
          <section className="mongo-card">
            <h2>Compound Index ESR Rule</h2>
            <div className="esr-grid">
              <div className="esr-item">
                <strong>E — Equality</strong>
                <p>{esrRule.E}</p>
              </div>
              <div className="esr-item">
                <strong>S — Sort</strong>
                <p>{esrRule.S}</p>
              </div>
              <div className="esr-item">
                <strong>R — Range</strong>
                <p>{esrRule.R}</p>
              </div>
            </div>
          </section>
        )}

        <section className="mongo-card">
          <h2>Declared MongoDB Indexes (database/mongo-indexes.js)</h2>
          {loadingDefs ? (
            <p className="mongo-muted">Loading index definitions...</p>
          ) : (
            <div className="index-table-wrap">
              <table className="index-table">
                <thead>
                  <tr>
                    <th>Collection</th>
                    <th>Index Name</th>
                    <th>Type</th>
                    <th>Keys</th>
                    <th>Query Pattern & Rationale</th>
                  </tr>
                </thead>
                <tbody>
                  {definitions.map((def) => (
                    <tr key={def.name}>
                      <td><code>{def.collection}</code></td>
                      <td><code>{def.name}</code></td>
                      <td>{def.type}</td>
                      <td><code>{JSON.stringify(def.keys)}</code></td>
                      <td>
                        <div className="query-pattern"><code>{def.queryPattern}</code></div>
                        <div className="rationale">{def.rationale}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </PageContainer>
  );
}

export default MongoIndexingDemo;


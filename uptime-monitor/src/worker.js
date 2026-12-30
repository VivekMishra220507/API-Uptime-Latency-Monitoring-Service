import axios from 'axios';
import { pool, query } from './db.js';
import { sendAlert } from './services/webhook.js';

const TICK = Number(process.env.POLL_TICK_MS) || 5000;
const TIMEOUT = Number(process.env.PROBE_TIMEOUT_MS) || 5000;
const THRESHOLD = Number(process.env.FAILURE_THRESHOLD) || 3;
const inFlight = new Map(); // monitor id -> promise; prevents overlapping probes
let timer;
let ticking = false;

async function probe(url) {
  const start = performance.now();
  const elapsed = () => Number((performance.now() - start).toFixed(2));
  try {
    const res = await axios.get(url, {
      timeout: TIMEOUT, signal: AbortSignal.timeout(TIMEOUT),
      responseType: 'stream', validateStatus: () => true,
    });
    const latency = elapsed(); // time to response headers
    res.data.destroy();
    const error = res.status >= 500 ? 'HTTP_5XX' : res.status >= 400 ? 'HTTP_4XX' : 'NONE';
    return { isUp: error === 'NONE', code: res.status, latency, error };
  } catch (err) {
    const timedOut = ['ECONNABORTED', 'ETIMEDOUT', 'ERR_CANCELED'].includes(err.code);
    return { isUp: false, code: null, latency: elapsed(), error: timedOut ? 'TIMEOUT' : 'NETWORK' };
  }
}

// One transaction: check row, monitor state and incident change together.
async function record(id, r) {
  const client = await pool.connect();
  let alert;
  try {
    await client.query('BEGIN');
    const { rows: [m] } = await client.query('SELECT * FROM monitors WHERE id = $1 FOR UPDATE', [id]);
    if (!m) { await client.query('ROLLBACK'); return; } // deleted mid-probe
    await client.query(
      `INSERT INTO checks (monitor_id, is_up, status_code, latency_ms, error_type)
       VALUES ($1, $2, $3, $4, $5)`, [id, r.isUp, r.code, r.latency, r.error]);
    const failures = r.isUp ? 0 : m.consecutive_failures + 1;
    const status = r.isUp ? 'UP' : failures >= THRESHOLD ? 'DOWN' : m.status;
    const detail = r.code ? `HTTP ${r.code}` : r.error;
    if (status === 'DOWN' && m.status !== 'DOWN') {
      await client.query('INSERT INTO incidents (monitor_id, cause) VALUES ($1, $2)', [id, detail]);
      alert = [m, status, detail];
    } else if (status === 'UP' && m.status === 'DOWN') {
      await client.query(
        'UPDATE incidents SET is_open = FALSE, resolved_at = NOW() WHERE monitor_id = $1 AND is_open', [id]);
      alert = [m, status, detail];
    }
    await client.query('UPDATE monitors SET status = $1, consecutive_failures = $2 WHERE id = $3',
      [status, failures, id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  if (alert) await sendAlert(...alert); // only after commit
}

async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const { rows } = await query(
      `SELECT id, url FROM monitors WHERE is_active AND (last_checked_at IS NULL
       OR last_checked_at <= NOW() - make_interval(secs => interval_sec))
       ORDER BY last_checked_at NULLS FIRST LIMIT 50`);
    for (const m of rows) {
      if (inFlight.has(m.id)) continue;
      const job = (async () => {
        await query('UPDATE monitors SET last_checked_at = NOW() WHERE id = $1', [m.id]);
        await record(m.id, await probe(m.url));
      })()
        .catch((err) => console.error(`Probe ${m.id} failed: ${err.message}`))
        .finally(() => inFlight.delete(m.id));
      inFlight.set(m.id, job); // not awaited: slow targets do not block others
    }
  } catch (err) {
    console.error('Worker tick failed:', err.message);
  } finally {
    ticking = false;
  }
}

export function startWorker() { timer = setInterval(tick, TICK); tick(); }
export async function stopWorker() {
  clearInterval(timer);
  await Promise.allSettled(inFlight.values());
}

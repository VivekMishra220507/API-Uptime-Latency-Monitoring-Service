import { Router } from 'express';
import { query } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const isHttpUrl = (value) => {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
};
const parseId = (v) => (/^[1-9]\d{0,8}$/.test(v) ? Number(v) : null);

router.post('/', async (req, res) => {
  const { name, url, interval_sec = 30, webhook_url } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || name.length > 100)
    return res.status(400).json({ error: 'Name is required (max 100 characters)' });
  if (!isHttpUrl(url)) return res.status(400).json({ error: 'URL must be http or https' });
  if (!Number.isInteger(interval_sec) || interval_sec < 10 || interval_sec > 86400)
    return res.status(400).json({ error: 'Interval must be a whole number from 10 to 86400' });
  if (webhook_url && !isHttpUrl(webhook_url))
    return res.status(400).json({ error: 'Webhook URL must be http or https' });
  const { rows } = await query(
    `INSERT INTO monitors (user_id, name, url, interval_sec, webhook_url)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [req.user.id, name.trim(), url, interval_sec, webhook_url || null]);
  res.status(201).json(rows[0]);
});

router.get('/', async (req, res) => {
  const { rows } = await query('SELECT * FROM monitors WHERE user_id = $1 ORDER BY id', [req.user.id]);
  res.json(rows);
});

router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const result = id && await query('DELETE FROM monitors WHERE id = $1 AND user_id = $2', [id, req.user.id]);
  if (!result?.rowCount) return res.status(404).json({ error: 'Monitor not found' });
  res.status(204).end();
});

router.get('/:id/stats', async (req, res) => {
  const id = parseId(req.params.id);
  const owned = id && await query('SELECT * FROM monitors WHERE id = $1 AND user_id = $2', [id, req.user.id]);
  if (!owned?.rowCount) return res.status(404).json({ error: 'Monitor not found' });
  const [summary, recent, incidents] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total_checks,
        ROUND(100.0 * COUNT(*) FILTER (WHERE is_up) / NULLIF(COUNT(*), 0), 2)::float AS uptime_pct,
        ROUND(AVG(latency_ms) FILTER (WHERE is_up), 2)::float AS avg_latency_ms,
        percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) FILTER (WHERE is_up) AS p95_latency_ms
      FROM checks WHERE monitor_id = $1 AND checked_at >= NOW() - INTERVAL '24 hours'`, [id]),
    query(`SELECT is_up, status_code, latency_ms::float, error_type, checked_at
      FROM checks WHERE monitor_id = $1 ORDER BY checked_at DESC LIMIT 40`, [id]),
    query('SELECT * FROM incidents WHERE monitor_id = $1 ORDER BY started_at DESC LIMIT 10', [id]),
  ]);
  res.json({ monitor: owned.rows[0], window: '24h', ...summary.rows[0],
    recent_checks: recent.rows, incidents: incidents.rows });
});

export default router;

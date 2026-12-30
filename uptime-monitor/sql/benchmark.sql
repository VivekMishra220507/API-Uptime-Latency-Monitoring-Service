-- Run after schema.sql. Seeds 500k checks over 100 inactive monitors.
DELETE FROM users WHERE email = 'bench@local.test';
INSERT INTO users (email, password_hash) VALUES ('bench@local.test', 'x');
INSERT INTO monitors (user_id, name, url, is_active)
  SELECT u.id, 'bench-' || g, 'http://localhost', FALSE
  FROM users u, generate_series(1,100) g WHERE u.email = 'bench@local.test';
INSERT INTO checks (monitor_id, is_up, status_code, latency_ms, error_type, checked_at)
  SELECT m.id, TRUE, 200, random()*500, 'NONE', NOW() - g * INTERVAL '30 seconds'
  FROM monitors m, generate_series(1,5000) g WHERE m.name LIKE 'bench-%';
ANALYZE checks;

\echo '--- WITH composite index ---'
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM checks WHERE monitor_id = (SELECT MIN(id) FROM monitors WHERE name LIKE 'bench-%')
ORDER BY checked_at DESC LIMIT 50;

\echo '--- WITHOUT composite index (rolled back) ---'
BEGIN;
DROP INDEX idx_checks_monitor_checked_at;
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM checks WHERE monitor_id = (SELECT MIN(id) FROM monitors WHERE name LIKE 'bench-%')
ORDER BY checked_at DESC LIMIT 50;
ROLLBACK;
-- Cleanup: DELETE FROM users WHERE email = 'bench@local.test';

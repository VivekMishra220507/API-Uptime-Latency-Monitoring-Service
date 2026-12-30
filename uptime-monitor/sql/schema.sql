CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS monitors (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  interval_sec INT NOT NULL DEFAULT 30 CHECK (interval_sec >= 10),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','UP','DOWN')),
  consecutive_failures INT NOT NULL DEFAULT 0,
  webhook_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS checks (
  id BIGSERIAL PRIMARY KEY,
  monitor_id INT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  is_up BOOLEAN NOT NULL,
  status_code INT,
  latency_ms NUMERIC(10,2),
  error_type TEXT NOT NULL CHECK (error_type IN ('NONE','HTTP_4XX','HTTP_5XX','TIMEOUT','NETWORK')),
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_checks_monitor_checked_at ON checks (monitor_id, checked_at DESC);
CREATE TABLE IF NOT EXISTS incidents (
  id SERIAL PRIMARY KEY,
  monitor_id INT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  cause TEXT NOT NULL,
  is_open BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_incidents_monitor_started ON incidents (monitor_id, started_at DESC);

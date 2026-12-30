# API uptime and latency monitor

## Architecture
```
Browser UI -> Express (/auth, /monitors) -> PostgreSQL
                                              ^
worker tick -> due monitors -> Axios probe ---+-> on UP/DOWN change -> webhook
```

## API
- `POST /auth/register`, `POST /auth/login`: body `{email, password}`, returns `{token}`
- `POST /monitors`: `{name, url, interval_sec?, webhook_url?}` (Bearer token)
- `GET /monitors`: list your monitors
- `DELETE /monitors/:id`: delete a monitor
- `GET /monitors/:id/stats`: 24h uptime, average and p95 latency, recent checks, incidents

## Setup (Git Bash)
```bash
export PATH="$PATH:/c/Program Files/PostgreSQL/16/bin"   # change 16 to your version
createdb -U postgres uptime
psql -U postgres -d uptime -f sql/schema.sql
cp .env.example .env      # set DATABASE_URL and JWT_SECRET
npm install
npm run mock              # terminal 1
npm run dev               # terminal 2, open http://localhost:3000
```
If a password prompt hangs in Git Bash, prefix the command with `winpty`.

## Sample env
See `.env.example`. A DOWN alert needs `FAILURE_THRESHOLD` failures in a row.

## Test the transitions
1. Add `http://localhost:4001/flaky` with a 10 s interval.
2. Open `http://localhost:4001/flaky/toggle`. After 3 failed checks it shows DOWN.
3. Toggle again. The next good check shows UP and resolves the incident.

`/fail` returns 500, and `/slow` exceeds the default 5 s timeout.

## Benchmark
`psql -U postgres -d uptime -f sql/benchmark.sql`

EXPLAIN ANALYZE results: _paste local numbers here (with index: ___ ms, without: ___ ms)_

## Before deploying publicly
Users can probe any URL, including internal ones (SSRF). Add private-IP blocking and rate limiting first.

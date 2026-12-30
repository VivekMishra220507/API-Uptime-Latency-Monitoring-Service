import 'dotenv/config';
import pg from 'pg';

for (const key of ['DATABASE_URL', 'JWT_SECRET']) {
  if (!process.env[key]) throw new Error(`Missing ${key} in .env`);
}
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
pool.on('error', (err) => console.error('Idle PG client error:', err.message));
export const query = (text, params) => pool.query(text, params);

import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
import authRoutes from './routes/auth.js';
import monitorRoutes from './routes/monitors.js';
import { startWorker, stopWorker } from './worker.js';

const app = express();
const dir = path.dirname(fileURLToPath(import.meta.url));
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(dir, '..', 'public')));
app.use('/auth', authRoutes);
app.use('/monitors', monitorRoutes);
app.use((err, req, res, next) => {
  if (err.status && err.status < 500) return res.status(err.status).json({ error: 'Bad request' });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

const port = process.env.PORT || 3000;
const server = app.listen(port, () => {
  console.log(`http://localhost:${port}`);
  startWorker();
});

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  console.log('Shutting down...');
  setTimeout(() => process.exit(1), 10000).unref();
  server.close();
  server.closeAllConnections();
  await stopWorker();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

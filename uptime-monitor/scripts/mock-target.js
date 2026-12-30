import express from 'express';

const app = express();
let healthy = true;
app.get('/ok', (req, res) => res.send('ok'));
app.get('/slow', (req, res) => setTimeout(() => res.send('slow'), Number(req.query.ms) || 8000));
app.get('/fail', (req, res) => res.status(500).send('fail'));
app.get('/flaky', (req, res) => res.status(healthy ? 200 : 503).send(healthy ? 'up' : 'down'));
app.get('/flaky/toggle', (req, res) => { healthy = !healthy; res.json({ healthy }); });
app.listen(4001, () => console.log('Mock target on http://localhost:4001'));

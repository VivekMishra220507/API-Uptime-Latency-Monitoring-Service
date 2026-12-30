import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../db.js';

const router = Router();
const sign = (u) => jwt.sign({ sub: u.id, email: u.email }, process.env.JWT_SECRET,
  { expiresIn: process.env.JWT_EXPIRES_IN || '1d' });

function read(body = {}) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    && password.length >= 8 && Buffer.byteLength(password) <= 72; // bcrypt limit
  return { email, password, valid };
}
const invalid = { error: 'Enter a valid email and a password of 8 to 72 characters' };

router.post('/register', async (req, res) => {
  const { email, password, valid } = read(req.body);
  if (!valid) return res.status(400).json(invalid);
  try {
    const { rows } = await query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email',
      [email, await bcrypt.hash(password, 10)]);
    res.status(201).json({ token: sign(rows[0]) });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Email already registered' });
    throw err;
  }
});

router.post('/login', async (req, res) => {
  const { email, password, valid } = read(req.body);
  if (!valid) return res.status(400).json(invalid);
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
  if (!rows[0] || !(await bcrypt.compare(password, rows[0].password_hash))) {
    return res.status(401).json({ error: 'Wrong email or password' });
  }
  res.json({ token: sign(rows[0]) });
});

export default router;

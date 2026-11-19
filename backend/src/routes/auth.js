import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { receiveAvatar, replaceAvatar, serveAvatar } from '../avatars.js';
import { query } from '../db.js';
import { authRequired } from '../middleware/auth.js';

const router = Router();

router.post(
  '/check-username',
  body('username').trim().isLength({ min: 2, max: 20 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    const { username } = req.body;
    const rows = await query('SELECT id FROM users WHERE username = ?', [username]);
    return res.json({ available: rows.length === 0 });
  }
);

router.post(
  '/register',
  body('username').trim().isLength({ min: 2, max: 20 }),
  body('password').isLength({ min: 6, max: 64 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    const { username, password } = req.body;
    const exists = await query('SELECT id FROM users WHERE username = ?', [username]);
    if (exists.length) return res.status(409).json({ message: '用户名已存在' });
    const hash = await bcrypt.hash(password, 10);
    const result = await query(
      'INSERT INTO users (username, password_hash, avatar_url, signature, role) VALUES (?, ?, ?, ?, ?)',
      [username, hash, '', '', 'user']
    );
    const id = result.insertId;
    const token = jwt.sign({ id, username, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '7d' });
    return res.json({ token, user: { id, username, role: 'user', avatarUrl: '', signature: '' } });
  }
);

router.post(
  '/login',
  body('username').trim().notEmpty(),
  body('password').notEmpty(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    const { username, password } = req.body;
    const rows = await query('SELECT * FROM users WHERE username = ?', [username]);
    if (!rows.length) return res.status(401).json({ message: '用户名或密码错误' });
    const user = rows[0];
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ message: '用户名或密码错误' });
    const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, process.env.JWT_SECRET, {
      expiresIn: '7d'
    });
    return res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        avatarUrl: user.avatar_url,
        signature: user.signature,
        role: user.role
      }
    });
  }
);

router.get('/me', authRequired, async (req, res) => {
  const rows = await query('SELECT id, username, avatar_url AS avatarUrl, signature, role FROM users WHERE id = ?', [
    req.user.id
  ]);
  return res.json(rows[0] || null);
});

router.put(
  '/me',
  authRequired,
  body('username').optional().trim().isLength({ min: 2, max: 20 }),
  body('avatarUrl').optional().isString(),
  body('signature').optional().isString(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    const { username, avatarUrl, signature } = req.body;
    if (username) {
      const dup = await query('SELECT id FROM users WHERE username = ? AND id <> ?', [username, req.user.id]);
      if (dup.length) return res.status(409).json({ message: '用户名已存在' });
    }
    await query(
      'UPDATE users SET username = COALESCE(?, username), avatar_url = COALESCE(?, avatar_url), signature = COALESCE(?, signature) WHERE id = ?',
      [username ?? null, avatarUrl ?? null, signature ?? null, req.user.id]
    );
    const rows = await query('SELECT id, username, avatar_url AS avatarUrl, signature FROM users WHERE id = ?', [
      req.user.id
    ]);
    return res.json({ message: '已更新', user: rows[0] });
  }
);

router.post('/avatar', authRequired, receiveAvatar, replaceAvatar);
router.get('/avatars/:filename', serveAvatar);

export default router;



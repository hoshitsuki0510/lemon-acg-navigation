import { route, checked } from '../http.js';
import { Router } from 'express';
import { body } from 'express-validator';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { receiveAvatar, replaceAvatar, serveAvatar } from '../avatars.js';
import { query } from '../db.js';
import { authRequired } from '../middleware/auth.js';

const router = Router();

router.post(
  '/check-username',
  body('username').isString().bail().trim().isLength({ min: 2, max: 20 }),
  checked,
  route(async (req, res) => {
    const { username } = req.body;
    const rows = await query('SELECT id FROM users WHERE username = ?', [username]);
    return res.json({ available: rows.length === 0 });
  })
);

router.post(
  '/register',
  body('username').isString().bail().trim().isLength({ min: 2, max: 20 }),
  body('password').isString().bail().isLength({ min: 6, max: 64 }).bail().custom(s => Buffer.byteLength(s) <= 72),
  checked,
  route(async (req, res) => {
    const { username, password } = req.body;
    const hash = await bcrypt.hash(password, 10);
    const result = await query(
      'INSERT INTO users (username, password_hash, avatar_url, signature, role) VALUES (?, ?, ?, ?, ?)',
      [username, hash, '', '', 'user']
    );
    const id = result.insertId;
    const token = jwt.sign({ id, username, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '7d' });
    return res.json({ token, user: { id, username, role: 'user', avatarUrl: '', signature: '' } });
  })
);

router.post(
  '/login',
  body('username').isString().bail().trim().notEmpty(),
  body('password').isString().bail().notEmpty(),
  checked,
  route(async (req, res) => {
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
  })
);

router.get('/me', authRequired, (req, res) => res.json(req.user));

router.put(
  '/me',
  authRequired,
  body('username').optional().isString().bail().trim().isLength({ min: 2, max: 20 }),
  body('avatarUrl').optional().isString().bail().isLength({ max: 255 }),
  body('signature').optional().isString().bail().isLength({ max: 255 }),
  checked,
  route(async (req, res) => {
    const { username, avatarUrl, signature } = req.body;
    await query(
      'UPDATE users SET username = COALESCE(?, username), avatar_url = COALESCE(?, avatar_url), signature = COALESCE(?, signature) WHERE id = ?',
      [username ?? null, avatarUrl ?? null, signature ?? null, req.user.id]
    );
    const rows = await query('SELECT id, username, avatar_url AS avatarUrl, signature FROM users WHERE id = ?', [
      req.user.id
    ]);
    return res.json({ message: '已更新', user: rows[0] });
  })
);

router.post('/avatar', authRequired, receiveAvatar, replaceAvatar);
router.get('/avatars/:filename', serveAvatar);

export default router;



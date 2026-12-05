import jwt from 'jsonwebtoken';
import { query } from '../db.js';

export async function authRequired(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ message: '未登录' });
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: '登录已过期' });
  }
  try {
    const rows = await query('SELECT id, username, role, avatar_url AS avatarUrl, signature FROM users WHERE id = ?', [
      payload.id
    ]);
    if (!rows.length) {
      return res.status(401).json({ message: '账号不存在或已被删除' });
    }
    const user = rows[0];
    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

export function adminRequired(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ message: '需要管理员权限' });
  }
  return next();
}


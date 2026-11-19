import sharp from 'sharp';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { getConnection, query } from './db.js';

const inputLimit = 2 * 1024 * 1024;
const formats = new Set(['png', 'jpeg', 'webp', 'gif', 'svg']);
const receive = multer({ storage: multer.memoryStorage(),
  limits: { fileSize: inputLimit, files: 1, fields: 0 } }).single('avatar');

export function receiveAvatar(req, res, next) {
  receive(req, res, err => err ? res.status(400).json({ message: '上传失败' }) : next());
}

async function encode(buffer) {
  const image = sharp(buffer, { animated: true, limitInputPixels: 16_777_216, failOn: 'warning' });
  const meta = await image.metadata();
  if (!formats.has(meta.format) || (meta.pages || 1) > 256) throw new Error('Unsupported image');
  // Preserve animation for GIF/WebP. SVG is served only as rendered pixels.
  const format = meta.format === 'svg' ? 'png' : meta.format;
  if ((meta.pages || 1) === 1) image.autoOrient();
  const data = await image.toFormat(format).timeout({ seconds: 5 }).toBuffer();
  if (data.length > 8 * inputLimit - 1) throw new Error('Encoded image too large');
  return { data, filename: `${randomUUID()}.${format}` };
}

export async function replaceAvatar(req, res, next) {
  if (!req.file) return res.status(400).json({ message: '未收到文件' });
  let avatar;
  try { avatar = await encode(req.file.buffer); }
  catch { return res.status(400).json({ message: '不支持的文件类型或图片无效' }); }

  let conn;
  try {
    conn = await getConnection();
    await conn.beginTransaction();
    const [users] = await conn.execute('SELECT id, username, signature FROM users WHERE id = ? FOR UPDATE', [req.user.id]);
    if (!users.length) {
      await conn.rollback();
      return res.status(404).json({ message: '用户不存在' });
    }
    const url = `/api/auth/avatars/${avatar.filename}`;
    await conn.execute('DELETE FROM user_avatars WHERE user_id = ?', [req.user.id]);
    await conn.execute('INSERT INTO user_avatars (user_id, filename, image) VALUES (?, ?, ?)',
      [req.user.id, avatar.filename, avatar.data]);
    await conn.execute('UPDATE users SET avatar_url = ? WHERE id = ?', [url, req.user.id]);
    await conn.commit();
    return res.json({ url, message: '上传成功', user: { ...users[0], avatarUrl: url } });
  } catch (err) {
    if (conn) {
      try { await conn.rollback(); } catch { conn.destroy(); conn = null; }
    }
    return next(err);
  } finally { conn?.release(); }
}

export async function serveAvatar(req, res, next) {
  try {
    const name = req.params.filename;
    if (!/^[a-f0-9-]{36}\.(png|jpeg|gif|webp)$/.test(name)) return res.sendStatus(404);
    const rows = await query('SELECT image FROM user_avatars WHERE filename = ?', [name]);
    if (!rows.length) return res.sendStatus(404);
    return res.set('X-Content-Type-Options', 'nosniff').type(name.split('.').pop()).send(rows[0].image);
  } catch (err) { return next(err); }
}

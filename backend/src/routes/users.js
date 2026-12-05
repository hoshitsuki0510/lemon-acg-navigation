import { route, validateId } from '../http.js';
import { Router } from 'express';
import { query } from '../db.js';

const router = Router();
router.param('id', validateId);

// 获取公开用户资料
router.get('/:id', route(async (req, res) => {
  const userId = Number(req.params.id);
  const rows = await query(
    'SELECT id, username, avatar_url AS avatarUrl, signature, role, created_at AS createdAt FROM users WHERE id = ?',
    [userId]
  );
  if (!rows.length) {
    return res.status(404).json({ message: '用户不存在' });
  }

  const topics = await query(
    `SELECT t.id, t.title, t.created_at AS createdAt,
            (SELECT COUNT(*) FROM topic_replies r WHERE r.topic_id = t.id) AS replyCount
     FROM topics t
     WHERE t.user_id = ?
     ORDER BY t.id DESC
     LIMIT 20`,
    [userId]
  );

  return res.json({
    ...rows[0],
    topics
  });
}));

export default router;



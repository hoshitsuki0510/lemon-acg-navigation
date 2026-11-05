import { Router } from 'express';
import { query } from '../db.js';

const router = Router();

// 获取公开用户资料
router.get('/:id', async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ message: '无效的用户ID' });
  }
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
});

export default router;



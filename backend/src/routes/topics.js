import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import { query } from '../db.js';
import { authRequired, adminRequired } from '../middleware/auth.js';

const router = Router();

function mapUser(row) {
  return {
    id: row.user_id,
    username: row.username,
    avatarUrl: row.avatar_url,
    signature: row.signature,
    role: row.role
  };
}

function buildReplyTree(rows = []) {
  const byId = new Map();
  rows.forEach((r) => {
    byId.set(r.id, {
      id: r.id,
      content: r.content,
      createdAt: r.created_at,
      parentId: r.parent_reply_id || null,
      user: mapUser(r),
      children: []
    });
  });

  const roots = [];
  byId.forEach((reply) => {
    if (reply.parentId && byId.has(reply.parentId)) {
      byId.get(reply.parentId).children.push(reply);
    } else {
      roots.push(reply);
    }
  });
  return roots;
}

// 话题列表
router.get('/', async (_req, res) => {
  const rows = await query(
    `SELECT t.id, t.title, t.content, t.created_at, u.id AS user_id, u.username, u.avatar_url, u.signature, u.role,
            (SELECT COUNT(*) FROM topic_replies r WHERE r.topic_id = t.id) AS replyCount
     FROM topics t
     JOIN users u ON u.id = t.user_id
     ORDER BY t.id DESC
     LIMIT 50`
  );
  const data = rows.map((row) => ({
    id: row.id,
    title: row.title,
    content: row.content,
    createdAt: row.created_at,
    replyCount: row.replyCount,
    user: mapUser(row)
  }));
  return res.json(data);
});

// 创建话题
router.post(
  '/',
  authRequired,
  body('title').trim().isLength({ min: 2, max: 200 }),
  body('content').trim().isLength({ min: 1 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    const { title, content } = req.body;
    const result = await query('INSERT INTO topics (user_id, title, content) VALUES (?, ?, ?)', [
      req.user.id,
      title,
      content
    ]);
    const id = result.insertId;
    const rows = await query(
      `SELECT t.id, t.title, t.content, t.created_at, u.id AS user_id, u.username, u.avatar_url, u.signature, u.role
       FROM topics t JOIN users u ON u.id = t.user_id WHERE t.id = ?`,
      [id]
    );
    const row = rows[0];
    return res.status(201).json({
      id: row.id,
      title: row.title,
      content: row.content,
      createdAt: row.created_at,
      replyCount: 0,
      user: mapUser(row)
    });
  }
);

// 话题详情 + 回复
router.get('/:id', async (req, res) => {
  const topicId = Number(req.params.id);
  if (!Number.isInteger(topicId) || topicId <= 0) {
    return res.status(400).json({ message: '无效的ID' });
  }
  const topics = await query(
    `SELECT t.id, t.title, t.content, t.created_at, u.id AS user_id, u.username, u.avatar_url, u.signature, u.role
     FROM topics t JOIN users u ON u.id = t.user_id WHERE t.id = ?`,
    [topicId]
  );
  if (!topics.length) return res.status(404).json({ message: '话题不存在' });
  const replies = await query(
    `SELECT r.id, r.content, r.created_at, r.parent_reply_id, u.id AS user_id, u.username, u.avatar_url, u.signature, u.role
     FROM topic_replies r
     JOIN users u ON u.id = r.user_id
     WHERE r.topic_id = ?
     ORDER BY r.id ASC`,
    [topicId]
  );
  return res.json({
    id: topics[0].id,
    title: topics[0].title,
    content: topics[0].content,
    createdAt: topics[0].created_at,
    user: mapUser(topics[0]),
    replies: buildReplyTree(replies)
  });
});

// 删除话题（仅管理员）
router.delete('/:id', authRequired, adminRequired, async (req, res) => {
  const topicId = Number(req.params.id);
  if (!Number.isInteger(topicId) || topicId <= 0) {
    return res.status(400).json({ message: '无效的ID' });
  }
  const result = await query('DELETE FROM topics WHERE id = ?', [topicId]);
  if (!result.affectedRows) {
    return res.status(404).json({ message: '话题不存在' });
  }
  return res.json({ message: '已删除' });
});

// 回复
router.post(
  '/:id/replies',
  authRequired,
  body('content').trim().isLength({ min: 1 }),
  body('parentId').optional({ checkFalsy: true }).isInt({ min: 1 }),
  async (req, res) => {
    const topicId = Number(req.params.id);
    if (!Number.isInteger(topicId) || topicId <= 0) {
      return res.status(400).json({ message: '无效的ID' });
    }
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const topicRows = await query('SELECT id FROM topics WHERE id = ?', [topicId]);
    if (!topicRows.length) return res.status(404).json({ message: '话题不存在' });

    const { content } = req.body;
    const parentIdRaw = req.body.parentId;
    const parentId = parentIdRaw ? Number(parentIdRaw) : null;
    if (parentId) {
      const parentRows = await query('SELECT id, topic_id FROM topic_replies WHERE id = ?', [parentId]);
      if (!parentRows.length || parentRows[0].topic_id !== topicId) {
        return res.status(400).json({ message: '父回复不存在或不属于该话题' });
      }
    }

    const result = await query(
      'INSERT INTO topic_replies (topic_id, user_id, parent_reply_id, content) VALUES (?, ?, ?, ?)',
      [topicId, req.user.id, parentId, content]
    );
    const id = result.insertId;
    const rows = await query(
      `SELECT r.id, r.content, r.created_at, r.parent_reply_id, u.id AS user_id, u.username, u.avatar_url, u.signature, u.role
       FROM topic_replies r JOIN users u ON u.id = r.user_id WHERE r.id = ?`,
      [id]
    );
    const row = rows[0];
    return res.status(201).json({
      id: row.id,
      content: row.content,
      createdAt: row.created_at,
      parentId: row.parent_reply_id,
      user: mapUser(row)
    });
  }
);

// 删除回复（管理员或本人）
router.delete('/:topicId/replies/:replyId', authRequired, async (req, res) => {
  const topicId = Number(req.params.topicId);
  const replyId = Number(req.params.replyId);
  if (!Number.isInteger(topicId) || !Number.isInteger(replyId)) {
    return res.status(400).json({ message: '无效的ID' });
  }
  const rows = await query('SELECT id, user_id FROM topic_replies WHERE id = ? AND topic_id = ?', [replyId, topicId]);
  if (!rows.length) return res.status(404).json({ message: '回复不存在' });
  const ownerId = rows[0].user_id;
  if (req.user.role !== 'admin' && ownerId !== req.user.id) {
    return res.status(403).json({ message: '无权限删除' });
  }
  await query('DELETE FROM topic_replies WHERE id = ?', [replyId]);
  return res.json({ message: '已删除' });
});

export default router;



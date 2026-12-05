import { route, checked, validateId, contentField, parentField, validId } from '../http.js';
import { Router } from 'express';
import { body } from 'express-validator';
import { query } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { buildTree, mapUser } from '../discussion.js';

const router = Router();
router.param('id', validateId);
router.param('siteId', validateId);
router.param('reviewId', validateId);

function mapSite(row) {
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    alias: row.alias,
    url: row.url,
    logoUrl: row.logoUrl,
    description: row.description,
    avgRating: row.avgRating ? Number(row.avgRating) : 0,
    reviewCount: row.reviewCount ? Number(row.reviewCount) : 0
  };
}

// 获取站点列表（可选分类）
router.get('/', route(async (req, res) => {
  const category = req.query.category || null;
  if (category !== null && typeof category !== 'string') return res.status(400).json({ message: '分类格式错误' });
  const rows = await query(
    `SELECT s.id, s.category, s.name, s.alias, s.url, s.logo_url AS logoUrl, s.description,
            COALESCE(AVG(r.rating), 0) AS avgRating,
            COUNT(r.id) AS reviewCount
     FROM sites s
     LEFT JOIN site_reviews r ON r.site_id = s.id
     ${category ? 'WHERE s.category = ?' : ''}
     GROUP BY s.id
     ORDER BY s.id ASC`,
    category ? [category] : []
  );
  res.json(rows.map(mapSite));
}));

// 收藏夹
router.get('/favorites', authRequired, route(async (req, res) => {
  const rows = await query(
    `SELECT s.id, s.category, s.name, s.alias, s.url, s.logo_url AS logoUrl, s.description
     FROM user_favorites f
     JOIN sites s ON s.id = f.site_id
     WHERE f.user_id = ?
     ORDER BY f.id DESC`,
    [req.user.id]
  );
  res.json(rows);
}));

router.post('/favorites', authRequired, route(async (req, res) => {
  const { siteId } = req.body;
  if (!validId(siteId)) return res.status(400).json({ message: '无效的站点 ID' });
  await query('INSERT INTO user_favorites (user_id, site_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE id = id', [req.user.id, siteId]);
  res.json({ message: '已加入收藏' });
}));

router.delete('/favorites/:siteId', authRequired, route(async (req, res) => {
  const siteId = Number(req.params.siteId);
  await query('DELETE FROM user_favorites WHERE user_id = ? AND site_id = ?', [req.user.id, siteId]);
  res.json({ message: '已移除' });
}));

// 站点详情
router.get('/:id', route(async (req, res) => {
  const siteId = Number(req.params.id);
  const rows = await query(
    `SELECT s.id, s.category, s.name, s.alias, s.url, s.logo_url AS logoUrl, s.description,
            COALESCE(AVG(r.rating), 0) AS avgRating,
            COUNT(r.id) AS reviewCount
     FROM sites s
     LEFT JOIN site_reviews r ON r.site_id = s.id
     WHERE s.id = ?
     GROUP BY s.id`,
    [siteId]
  );
  if (!rows.length) return res.status(404).json({ message: '站点不存在' });
  return res.json(mapSite(rows[0]));
}));

// 站点评论列表
router.get('/:id/reviews', route(async (req, res) => {
  const siteId = Number(req.params.id);
  const reviews = await query(
    `SELECT r.id, r.rating, r.content, r.created_at, r.parent_review_id, u.id AS user_id, u.username, u.avatar_url, u.signature, u.role
     FROM site_reviews r
     JOIN users u ON u.id = r.user_id
     WHERE r.site_id = ?
     ORDER BY r.id ASC`,
    [siteId]
  );
  return res.json(buildTree(reviews, row => ({ parentId: row.parent_review_id, rating: row.rating })));
}));

// 提交评论/回复
router.post(
  '/:id/reviews',
  authRequired,
  body('rating').optional({ nullable: true }).custom(v => validId(v) && Number(v) <= 5),
  contentField(),
  parentField(),
  checked,
  route(async (req, res) => {
    const siteId = Number(req.params.id);

    const siteRows = await query('SELECT id FROM sites WHERE id = ?', [siteId]);
    if (!siteRows.length) return res.status(404).json({ message: '站点不存在' });

    const { content } = req.body;
    const parentIdRaw = req.body.parentId;
    const parentId = parentIdRaw ? Number(parentIdRaw) : null;
    const rating = req.body.rating != null ? Number(req.body.rating) : null;

    if (!parentId && (rating == null || Number.isNaN(rating))) {
      return res.status(400).json({ message: '顶层评论需要评分 1-5' });
    }
    if (parentId) {
      const parentRows = await query('SELECT id, site_id FROM site_reviews WHERE id = ?', [parentId]);
      if (!parentRows.length || parentRows[0].site_id !== siteId) {
        return res.status(400).json({ message: '父评论不存在或不属于该站点' });
      }
    }

    const result = await query(
      `INSERT INTO site_reviews (site_id, user_id, parent_review_id, rating, content)
       VALUES (?, ?, ?, ?, ?)`,
      [siteId, req.user.id, parentId, parentId ? null : rating, content]
    );
    const rows = await query(
      `SELECT r.id, r.rating, r.content, r.created_at, r.parent_review_id, u.id AS user_id, u.username, u.avatar_url, u.signature, u.role
       FROM site_reviews r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = ?`,
      [result.insertId]
    );
    const row = rows[0];
    if (!row) return res.status(409).json({ message: '记录已变更，请刷新' });
    return res.status(201).json({
      id: row.id,
      rating: row.rating,
      content: row.content,
      createdAt: row.created_at,
      parentId: row.parent_review_id,
      user: mapUser(row)
    });
  })
);

// 删除评论（管理员或本人）
router.delete('/:siteId/reviews/:reviewId', authRequired, route(async (req, res) => {
  const siteId = Number(req.params.siteId);
  const reviewId = Number(req.params.reviewId);
  const rows = await query('SELECT id, user_id FROM site_reviews WHERE id = ? AND site_id = ?', [reviewId, siteId]);
  if (!rows.length) return res.status(404).json({ message: '评论不存在' });
  const ownerId = rows[0].user_id;
  if (req.user.role !== 'admin' && ownerId !== req.user.id) {
    return res.status(403).json({ message: '无权限删除' });
  }
  await query('DELETE FROM site_reviews WHERE id = ?', [reviewId]);
  return res.json({ message: '已删除' });
}));

export default router;



import { validationResult, body } from 'express-validator';

// Express 4 does not forward rejected handler promises.
export const route = handler => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

export const validId = value =>
  (typeof value === 'number' || typeof value === 'string') &&
  /^[1-9]\d*$/.test(String(value)) && Number(value) <= 2147483647;

export function validateId(_req, res, next, value) {
  if (!validId(value)) return res.status(400).json({ message: '无效的 ID' });
  return next();
}

export const contentField = () => body('content').isString().bail().trim().notEmpty()
  .bail().custom(s => Buffer.byteLength(s, 'utf8') <= 65535);
export const parentField = () => body('parentId').optional({ values: 'null' }).custom(validId);

export function checked(req, res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return next();
  return res.status(400).json({ message: '输入格式或长度不正确',
    errors: errors.array({ onlyFirstError: true }).map(({ path, msg }) => ({ path, msg })) });
}

export function apiError(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'JSON 格式错误' });
  if (err.type === 'entity.too.large') return res.status(413).json({ message: '请求内容过大' });
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ message: '无效的请求' });
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: '记录已存在' });
  if (err.code === 'ER_NO_REFERENCED_ROW_2') return res.status(404).json({ message: '关联记录不存在或已删除' });
  if (['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST'].includes(err.code))
    return res.status(503).json({ message: '数据库暂时不可用' });
  console.error('API request failed:', req.method, err.code || err.name);
  return res.status(500).json({ message: '服务暂时不可用，请稍后再试' });
}

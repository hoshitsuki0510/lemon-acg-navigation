// Explicit opt-in: run against a disposable local instance, not the deployed app.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

const base = process.env.LEMON_TEST_URL;
assert(base && new URL(base).hostname === '127.0.0.1', 'Set LEMON_TEST_URL to the isolated local test server.');
let token;
async function api(path, method = 'GET', body, status = 200) {
  const form = body instanceof FormData;
  const response = await fetch(base + path, { method, headers: {
    ...(token && { Authorization: `Bearer ${token}` }), ...(!form && { 'Content-Type': 'application/json' })
  }, body: form ? body : JSON.stringify(body) });
  assert.equal(response.status, status, `${method} ${path}`);
  return status >= 500 ? null : response.json();
}
const avatar = (bytes, status = 200) => {
  const form = new FormData();
  form.append('avatar', new Blob([bytes], { type: 'application/octet-stream' }), 'photo.bin');
  return api('/api/auth/avatar', 'POST', form, status);
};
assert.equal((await api('/api/health')).ok, true);
const [site] = await api('/api/sites');
const review = `/api/sites/${site.id}/reviews`;
const user = { username: `qa${randomUUID().slice(0, 12)}`, password: randomUUID() };
const competing = await Promise.all([0, 1].map(() => fetch(base + '/api/auth/register', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(user)
})));
assert.deepEqual(competing.map(r => r.status).sort(), [200, 409]);
const invalid = await api('/api/auth/register', 'POST', { username: user.username, password: 'tiny' }, 400);
assert(!JSON.stringify(invalid).includes('tiny'));
await api('/api/auth/check-username', 'POST', { username: ['invalid'] }, 400);
await api('/api/auth/register', 'POST', { username: user.username, password: '汉'.repeat(25) }, 400);
const broken = await fetch(base + '/api/topics', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{'
});
assert.equal(broken.status, 400);
assert.equal(typeof (await broken.json()).message, 'string');
token = (await api('/api/auth/login', 'POST', user)).token;
await api('/api/auth/me', 'PUT', { signature: '甲'.repeat(256) }, 400);
await api('/api/sites/favorites', 'POST', { siteId: [] }, 400);
await api('/api/sites/favorites', 'POST', { siteId: 2147483647 }, 404);
await api('/api/sites/1.5', 'GET', undefined, 400);
await api(review, 'POST', { rating: [5], content: 'review' }, 400);
await api(review, 'POST', { rating: 5, content: '界'.repeat(21846) }, 400);
await api('/api/topics', 'POST', { title: 'QA topic', content: {} }, 400);
await api('/api/sites/favorites', 'POST', { siteId: site.id });
await api('/api/sites/favorites', 'POST', { siteId: site.id });
assert.equal((await api('/api/sites/favorites')).filter(s => s.id === site.id).length, 1);
assert((await api('/api/sites/favorites')).some(s => s.id === site.id));
await api('/api/sites/favorites/' + site.id, 'DELETE');

const root = await api(review, 'POST', { content: 'root', rating: 5 }, 201);
const children = await Promise.all(Array.from({ length: 12 }, (_, i) => api(review, 'POST', {
  content: `parallel-${i}`, parentId: root.id
}, 201)));
assert.equal(new Set(children.map(c => c.id)).size, children.length);
children.forEach((c, i) => assert.equal(c.content, `parallel-${i}`));
const thread = (await api(review)).find(c => c.id === root.id);
assert.equal(thread.children.length, 12);
assert.equal(thread.rating, 5);
assert.equal(thread.user.username, user.username);
await api(`${review}/${root.id}`, 'DELETE');
assert(!(await api(review)).some(c => c.id === root.id));
const topic = await api('/api/topics', 'POST', { title: 'QA topic', content: 'topic' }, 201);
const replies = `/api/topics/${topic.id}/replies`;
const parent = await api(replies, 'POST', { content: 'reply' }, 201);
const child = await api(replies, 'POST', { content: 'nested', parentId: parent.id }, 201);
const tree = (await api(`/api/topics/${topic.id}`)).replies;
assert.equal(tree[0].children[0].id, child.id);
assert(!('rating' in tree[0]));

let previous;
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="red"/></svg>');
const staticAsset = '/src/uploads/1.png';
await api('/api/auth/me', 'PUT', { avatarUrl: staticAsset });
for (const format of ['svg', 'jpeg', 'gif', 'webp', 'png']) {
  const bytes = format === 'svg' ? svg : await sharp(svg).toFormat(format).toBuffer();
  const { url, user: profile } = await avatar(bytes);
  assert.equal(profile.avatarUrl, url);
  const image = await fetch(base + url);
  const expected = format === 'svg' ? 'png' : format;
  assert.equal(image.headers.get('content-type'), 'image/' + expected);
  assert.equal((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).format, expected);
  if (previous) assert.equal((await fetch(base + previous)).status, 404);
  previous = url;
}
assert.equal((await fetch(base + staticAsset)).status, 200);
const frames = Buffer.from([255, 0, 0, 0, 0, 255]);
for (const format of ['gif', 'webp']) {
  const bytes = await sharp(frames, { raw: { width: 1, height: 2, channels: 3, pageHeight: 1 } })
    .toFormat(format, { delay: [100, 200], loop: 0 }).toBuffer();
  const { url } = await avatar(bytes);
  const output = Buffer.from(await (await fetch(base + url)).arrayBuffer());
  const info = await sharp(output, { animated: true }).metadata();
  assert.equal(info.pages, 2);
  assert.deepEqual(info.delay, [100, 200]);
  previous = url;
}
await avatar(Buffer.from('not an image'), 400);
await avatar(Buffer.alloc(2 * 1024 * 1024 + 1), 400);
assert.equal((await api('/api/auth/me')).avatarUrl, previous);
const pair = await Promise.all([avatar(svg), avatar(svg)]);
const current = (await api('/api/auth/me')).avatarUrl;
assert(pair.some(p => p.url === current));
for (const { url } of pair) assert.equal((await fetch(base + url)).status, url === current ? 200 : 404);
const originalBytes = Buffer.from(await (await fetch(base + current)).arrayBuffer());
const firstToken = token;
const second = await api('/api/auth/register', 'POST', {
  username: `qa${randomUUID().slice(0, 12)}`, password: randomUUID()
});
token = second.token;
await api('/api/auth/me', 'PUT', { avatarUrl: current });
const { url: secondUrl } = await avatar(svg);
token = firstToken;
assert.equal((await api('/api/auth/me')).avatarUrl, current);
assert.deepEqual(Buffer.from(await (await fetch(base + current)).arrayBuffer()), originalBytes);
assert.equal((await fetch(base + secondUrl)).status, 200);

// Optional fault injection, restricted to a disposable local schema and this test user.
if (process.env.LEMON_QA_MYSQL_PORT) {
  const { createConnection } = await import('mysql2/promise');
  const db = await createConnection({ host: '127.0.0.1', port: Number(process.env.LEMON_QA_MYSQL_PORT),
    database: 'lemon_qa', user: process.env.LEMON_QA_MYSQL_USER, password: process.env.LEMON_QA_MYSQL_PASSWORD });
  const constraint = `qa_avatar_${randomUUID().replaceAll('-', '')}`;
  try {
    const [{ id }] = (await db.execute('SELECT id FROM users WHERE username = ?', [user.username]))[0];
    const owned = async () => (await db.execute('SELECT filename, image FROM user_avatars WHERE user_id = ?', [id]))[0];
    const before = await owned();
    assert.equal(before.length, 1);
    assert.equal(before[0].filename, current.split('/').pop());
    await db.query(`ALTER TABLE users ADD CONSTRAINT ${constraint}
      CHECK (username <> ${db.escape(user.username)} OR avatar_url = ${db.escape(current)})`);
    try {
      await avatar(svg, 500);
      assert.deepEqual(await owned(), before);
      assert.equal((await api('/api/auth/me')).avatarUrl, current);
      assert.deepEqual(Buffer.from(await (await fetch(base + current)).arrayBuffer()), originalBytes);
    } finally { await db.query(`ALTER TABLE users DROP CHECK ${constraint}`); }
    console.log('PASS: failed profile update rolls back avatar row, bytes and URL');
  } finally { await db.end(); }
}
console.log('PASS: HTTP/MySQL workflows, concurrent writes, avatar formats and account isolation');

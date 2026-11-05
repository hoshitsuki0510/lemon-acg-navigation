import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPage, plain } from './browser-harness.mjs';

for (const page of ['index.html', 'site.html', 'topics.html']) {
  test(`${page}: restore auth, handle malformed user data, keep request headers`, () => {
    const p = loadPage(page, { local: { token: 'local', user: '{broken' }, session: { token: 'session' } });
    assert.equal(p.app.state.token, 'local');
    assert.deepEqual(plain(p.app.state.user), {});
    assert.deepEqual(plain(p.evaluate('auth()')), { headers: { Authorization: 'Bearer local' } });
    p.evaluate('clearStoredAuth()');
    assert.deepEqual(plain(p.evaluate('auth()')), { headers: {} });
  });
  test(`${page}: switching persistence clears the other storage; logout preserves theme`, () => {
    const p = loadPage(page, { local: { theme: 'dark' } });
    p.evaluate('storeAuth("persistent", {id: 1}, true)');
    assert.equal(p.context.localStorage.getItem('token'), 'persistent');
    p.evaluate('storeAuth("temporary", {id: 2}, false)');
    assert.equal(p.context.localStorage.getItem('token'), null);
    assert.equal(p.context.localStorage.getItem('user'), null);
    assert.equal(p.context.sessionStorage.getItem('token'), 'temporary');
    p.evaluate('storeAuth("persistent-again", {}, true)');
    assert.equal(p.context.sessionStorage.getItem('token'), null);
    assert.equal(p.context.sessionStorage.getItem('user'), null);
    assert.equal(p.context.localStorage.getItem('user'), null);
    p.app.logout();
    assert.deepEqual(p.context.localStorage.snapshot(), { theme: 'dark' });
    assert.deepEqual(p.context.sessionStorage.snapshot(), {});
    assert.equal(p.app.state.token, '');
  });
  test(`${page}: theme switching preserves the existing HTML attribute behavior`, () => {
    const p = loadPage(page, { local: { theme: 'dark' } });
    assert.equal(p.app.theme, 'dark');
    assert.equal(p.context.document.documentElement.attributes['data-theme'], 'dark');
    p.app.toggleTheme();
    assert.equal(p.context.localStorage.getItem('theme'), 'light');
    assert.equal(p.context.document.documentElement.attributes['data-theme'], undefined);
    p.app.toggleTheme();
    assert.equal(p.context.document.documentElement.attributes['data-theme'], 'dark');
  });
  test(`${page}: only 401 clears auth and redirects once to the original destination`, async () => {
    const p = loadPage(page, { session: { token: 'expired', user: '{"id":1}' } });
    assert.equal(p.interceptors.length, 1);
    const handler = p.interceptors[0];
    const response = { data: 'ok' };
    assert.equal(handler.ok(response), response);
    for (const status of [403, 500, undefined]) {
      const error = { response: { status } };
      await assert.rejects(handler.fail(error), e => e === error);
      assert.equal(p.context.sessionStorage.getItem('token'), 'expired');
    }
    const error = { response: { status: 401 } };
    await assert.rejects(handler.fail(error), e => e === error);
    await assert.rejects(handler.fail(error), e => e === error);
    assert.deepEqual(p.navigations, [page === 'topics.html' ? 'login.html#login' : 'login.html']);
    assert.deepEqual(p.context.sessionStorage.snapshot(), {});
  });
  test(`${page}: nested replies preserve parents, object identity, and deletion behavior`, () => {
    const { app } = loadPage(page);
    const original = [{ id: 1, user: { id: 10 }, children: [
      { id: 2, user: { id: 20 }, children: [{ id: 3 }] }
    ] }, { id: 4 }];
    const before = structuredClone(original);
    const tree = app.normalizeReplies(original);
    assert.deepEqual(original, before);
    assert.deepEqual(plain(tree[0].children[0].parentUser), { id: 10 });
    assert.deepEqual(plain(tree[0].children[0].children[0].parentUser), { id: 20 });
    assert.equal(app.findReplyById(tree, 3), tree[0].children[0].children[0]);
    assert.equal(app.findReplyById(tree, '3'), null);
    assert.equal(app.removeReplyById(tree, 2), true);
    assert.equal(tree[0].children.length, 0);
    assert.equal(app.findReplyById(tree, 3), null);
    assert.equal(app.removeReplyById(tree, 999), false);
    assert.equal(tree.length, 2);
    assert.deepEqual(plain(app.normalizeReplies(null)), []);
    assert.equal(app.findReplyById(null, 1), null);
    assert.equal(app.removeReplyById(null, 1), false);
  });
  test(`${page}: dates and authenticated API calls retain their existing contract`, async () => {
    const p = loadPage(page, { session: { token: 'session-token' } });
    assert.equal(p.app.formatDate(null), '--');
    assert.equal(p.app.formatDate('invalid date'), '--');
    assert.equal(p.app.formatDate(new Date(2026, 0, 2, 3, 4)), '2026-01-02 03:04');
    await p.evaluate('API.userProfile(7)');
    assert.deepEqual(plain(p.calls.pop()), { method: 'get', args: ['/api/users/7'] });
    if (page === 'topics.html') {
      await p.evaluate('API.topics()');
      assert.deepEqual(plain(p.calls.pop()), { method: 'get', args: ['/api/topics', { headers: { Authorization: 'Bearer session-token' } }] });
    } else {
      await p.evaluate('API.addReview(1, { rating: 5, content: "review" })');
      assert.deepEqual(plain(p.calls.pop()), { method: 'post', args: ['/api/sites/1/reviews', { rating: 5, content: 'review' }, { headers: { Authorization: 'Bearer session-token' } }] });
    }
  });
}

for (const page of ['index.html', 'site.html']) {
  test(`${page}: profile updates preserve temporary sessions`, () => {
    const p = loadPage(page, { session: { token: 'temporary' } });
    p.evaluate('updateStoredUser({id: 1, signature: "updated"})');
    assert.equal(p.context.localStorage.getItem('token'), null);
    assert.deepEqual(JSON.parse(p.context.sessionStorage.getItem('user')), { id: 1, signature: 'updated' });
    assert.deepEqual(plain(p.evaluate('buildProfileFromUser({username: 123, avatarUrl: null, signature: false, role: "admin"})')),
      { username: '123', avatarUrl: '', signature: 'false', ...(page === 'site.html' ? { role: 'admin' } : {}) });
  });
  test(`${page}: the login-page 401 safeguard still reloads`, async () => {
    const p = loadPage(page, { pathname: '/login.html' });
    await assert.rejects(p.interceptors[0].fail({ response: { status: 401 } }));
    assert.deepEqual(p.navigations, ['reload']);
  });
}

for (const temporary of [false, true]) {
  test(`login.html: successful login uses ${temporary ? 'sessionStorage' : 'localStorage'}`, async () => {
    const p = loadPage('login.html', { local: { token: 'old' }, session: { token: 'old' } });
    p.context.responseData = { token: 'new', user: { id: 8 } };
    p.nodes.remember.checked = temporary;
    await p.nodes['login-form'].events.submit({ preventDefault() {} });
    const primary = temporary ? p.context.sessionStorage : p.context.localStorage;
    const secondary = temporary ? p.context.localStorage : p.context.sessionStorage;
    assert.equal(primary.getItem('token'), 'new');
    assert.equal(secondary.getItem('token'), null);
    assert.deepEqual(JSON.parse(primary.getItem('user')), { id: 8 });
    assert.equal(p.context.location.href, '/index.html');
    assert.equal(p.nodes['login-form'].submit.disabled, false);
    assert.equal(p.interceptors.length, 0);
  });
}

test('login.html: error responses stay on the form with their message', async () => {
  const p = loadPage('login.html');
  p.context.axios.post = async () => { throw { response: { status: 401, data: { message: '用户名或密码错误' } } }; };
  await p.nodes['login-form'].events.submit({ preventDefault() {} });
  assert.equal(p.messages.login.textContent, '用户名或密码错误');
  assert.equal(p.context.location.href, '');
  assert.equal(p.nodes['login-form'].submit.disabled, false);
});

test('login.html: missing tokens and non-object user data retain the original guards', async () => {
  const p = loadPage('login.html', { local: { token: 'existing', user: '{"id":9}' } });
  p.context.responseData = {};
  await p.nodes['login-form'].events.submit({ preventDefault() {} });
  assert.equal(p.context.localStorage.getItem('token'), 'existing');
  p.context.responseData = { token: 'new', user: 'invalid' };
  await p.nodes['login-form'].events.submit({ preventDefault() {} });
  assert.equal(p.context.localStorage.getItem('user'), null);
});

test('login.html: registration retains validation and persistent login', async () => {
  const p = loadPage('login.html');
  p.nodes['register-username'].value = 'tester';
  p.nodes['register-password'].value = 'password123';
  p.nodes['register-confirm'].value = 'different';
  await p.nodes['register-form'].events.submit({ preventDefault() {} });
  assert.equal(p.calls.length, 0);
  p.nodes['register-confirm'].value = 'password123';
  p.context.responseData = { token: 'registered', user: { id: 10 } };
  await p.nodes['register-form'].events.submit({ preventDefault() {} });
  assert.equal(p.context.localStorage.getItem('token'), 'registered');
  assert.equal(p.context.sessionStorage.getItem('token'), null);
  assert.equal(p.context.location.href, '/index.html');
});

test('login.html: theme button retains its original icons', () => {
  const p = loadPage('login.html');
  assert.equal(p.nodes['theme-icon'].textContent, '🌙');
  p.nodes['theme-toggle'].events.click();
  assert.equal(p.nodes['theme-icon'].textContent, '☀️');
  assert.equal(p.context.document.documentElement.attributes['data-theme'], 'dark');
});

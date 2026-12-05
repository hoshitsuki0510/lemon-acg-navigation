import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPage, plain } from './browser-harness.mjs';

test('failed inline login and late 401 cannot clear a newer session', async () => {
  const p = loadPage('index.html', { local: { token: 'new' } });
  for (const config of [{ url: '/api/auth/login' },
    { url: '/api/auth/me', headers: { Authorization: 'Bearer old' } }]) {
    await assert.rejects(p.interceptors[0].fail({ config, response: { status: 401 } }));
    assert.equal(p.context.localStorage.getItem('token'), 'new');
    assert.deepEqual(p.navigations, []);
  }
});

test('session token never restores a profile from inactive storage', () => {
  const { app } = loadPage('index.html', { local: { user: '{"id":7}' }, session: { token: 'session' } });
  assert.deepEqual(plain(app.state.user), {});
});

test('missing token in a login response leaves the user on the form', async () => {
  const p = loadPage('login.html');
  await p.nodes['login-form'].events.submit({ preventDefault() {} });
  assert.equal(p.messages.login.attributes['data-state'], 'error');
  assert.deepEqual(p.navigations, []);
});

test('editing the username invalidates the pending availability check', async () => {
  const p = loadPage('login.html');
  let complete;
  p.context.axios.post = () => new Promise(resolve => { complete = resolve; });
  p.nodes['register-username'].events.blur({ target: { value: 'old-name' } });
  p.nodes['register-username'].events.input();
  complete({ data: { available: true } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(p.messages.username.textContent, '');
});

test('home loads the directory without an unused topics list', () => {
  const p = loadPage('index.html');
  p.context.options.created.call(p.app);
  assert.deepEqual(p.calls.map(c => c.args[0]), ['/api/sites']);
});

test('profile and favorites arriving after logout do not repopulate the page', async () => {
  const p = loadPage('index.html', { session: { token: 't' } });
  p.context.responseData = { id: 3 };
  const me = p.app.fetchMe();
  p.context.responseData = [{ id: 4 }];
  const favorites = p.app.fetchFavorites();
  p.app.logout();
  await Promise.all([me, favorites]);
  assert.deepEqual(plain(p.app.state.user), {});
  assert.deepEqual(plain(p.app.favorites), []);
});

test('favorites failure is handled and existing data is retained', async () => {
  const p = loadPage('index.html', { session: { token: 't' } });
  p.app.favorites = [{ id: 5 }];
  p.context.axios.get = () => Promise.reject(new Error('offline'));
  await p.app.fetchFavorites();
  assert.deepEqual(plain(p.app.favorites), [{ id: 5 }]);
  assert.equal(p.app.ui.toast.type, 'error');
});

test('all three directory views only open absolute HTTP(S) links', () => {
  for (const page of ['index.html', 'site.html', 'topics.html']) {
    const p = loadPage(page);
    const calls = [];
    p.context.open = (...args) => calls.push(args);
    const open = p.app.openExternal || p.app.openSiteExternal;
    open('file:///invalid');
    open('/relative');
    open('https://example.org/');
    assert.deepEqual(calls, [['https://example.org/', '_blank', 'noopener,noreferrer']]);
  }
});

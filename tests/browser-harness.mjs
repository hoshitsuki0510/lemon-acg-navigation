import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export function source(file) {
  const ref = process.env.LEMON_SOURCE_REF;
  return ref
    ? execFileSync('git', ['show', `${ref}:${file}`], { cwd: root, encoding: 'utf8' })
    : fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
}
export const plain = value => JSON.parse(JSON.stringify(value));
function storage(initial) {
  const values = new Map(Object.entries(initial || {}));
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
    snapshot: () => Object.fromEntries(values)
  };
}
function element() {
  return {
    events: {}, attributes: {}, textContent: '', value: '', checked: false,
    addEventListener(name, handler) { this.events[name] = handler; },
    setAttribute(key, value) { this.attributes[key] = value; },
    removeAttribute(key) { delete this.attributes[key]; },
    focus() {},
    querySelector() { return this.submit; }
  };
}
export function loadPage(page, { local = {}, session = {}, pathname = `/${page}` } = {}) {
  const nodes = Object.fromEntries([
    'theme-icon', 'theme-text', 'theme-toggle', 'login-form', 'register-form',
    'remember', 'footer-year', 'register-username', 'register-password', 'register-confirm'
  ].map(key => [key, element()]));
  nodes['login-form'].username = { value: 'tester' };
  nodes['login-form'].password = { value: 'password123' };
  nodes['login-form'].submit = element();
  nodes['register-form'].submit = element();
  const messages = Object.fromEntries(['login', 'register', 'username'].map(key => [key, element()]));
  const documentEvents = {};
  const calls = [];
  const interceptors = [];
  const navigations = [];
  let href = '';
  const location = {
    pathname, hash: '', search: '',
    get href() { return href; },
    set href(value) { href = value; navigations.push(value); },
    reload() { navigations.push('reload'); }
  };
  const context = vm.createContext({
    console, URL, URLSearchParams, setTimeout: () => 0, clearTimeout() {},
    localStorage: storage(local), sessionStorage: storage(session), location,
    history: { replaceState() {} }, addEventListener() {},
    document: {
      documentElement: element(),
      getElementById: key => nodes[key] || null,
      querySelector(selector) {
        if (selector.startsWith('#')) return nodes[selector.slice(1)] || null;
        return messages[selector.match(/="([^"]+)"/)?.[1]] || null;
      },
      querySelectorAll: () => [],
      addEventListener(name, handler) { documentEvents[name] = handler; }
    },
    axios: {
      interceptors: { response: { use(ok, fail) { interceptors.push({ ok, fail }); } } },
      ...Object.fromEntries(['get', 'post', 'put', 'delete'].map(method => [method, (...args) => {
        calls.push({ method, args });
        return Promise.resolve({ data: context.responseData || {} });
      }]))
    },
    Vue: function (options) {
      context.options = options;
      const app = { ...options.data, $set: (object, key, value) => { object[key] = value; } };
      for (const [name, method] of Object.entries(options.methods)) app[name] = method.bind(app);
      for (const [name, getter] of Object.entries(options.computed || {})) {
        Object.defineProperty(app, name, { get: () => getter.call(app) });
      }
      context.app = app;
    }
  });
  context.window = context;
  const html = source(`frontend/${page}`);
  for (const [, path] of html.matchAll(/<script\s+src="\.\/([^"]+)"[^>]*><\/script>/g)) {
    vm.runInContext(source(`frontend/${path}`), context, { filename: path });
  }
  documentEvents.DOMContentLoaded?.();
  return { context, nodes, messages, calls, interceptors, navigations,
    app: context.app, evaluate: code => vm.runInContext(code, context) };
}

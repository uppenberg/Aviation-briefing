const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('active release serves its cached page and version while an update is waiting', async () => {
  const handlers = {};
  const cached = new Map([['./index.html', 'old page'], ['https://example.test/version.js', 'old version']]);
  const cache = { match: async key => cached.get(typeof key === 'string' ? key : key.url), put: async () => {} };
  const context = { URL, console, Response, importScripts() {}, self: { AVIATION_BRIEFING_VERSION: 'old', location: { origin: 'https://example.test' }, registration: { scope: 'https://example.test/' }, addEventListener: (type, handler) => { handlers[type] = handler; } }, caches: { open: async () => cache, match: async key => cache.match(key) }, fetch: async () => ({ ok: true, clone() { return this; }, value: 'new release' }) };
  vm.runInNewContext(fs.readFileSync('sw.js', 'utf8'), context);
  for (const [url, mode, expected] of [['https://example.test/', 'navigate', 'old page'], ['https://example.test/version.js', 'no-cors', 'old version']]) {
    let result;
    handlers.fetch({ request: { method: 'GET', url, mode }, respondWith: promise => { result = promise; } });
    assert.equal(await result, expected);
  }
});

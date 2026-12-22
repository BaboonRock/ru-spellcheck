import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.browser = { storage: { local: { get: async () => ({}), set: async () => {} } } };
const { normalizeSite, siteMatches } = await import('../src/settings.js');

test('нормализация адресов', () => {
  assert.equal(normalizeSite('https://www.Example.com/a/b'), 'example.com');
  assert.equal(normalizeSite(' docs.google.com '), 'docs.google.com');
  assert.equal(normalizeSite('localhost:3000'), 'localhost');
});
test('совпадение с поддоменами', () => {
  assert.ok(siteMatches('docs.google.com', ['google.com']));
  assert.ok(siteMatches('www.vk.com', ['vk.com']));
  assert.ok(!siteMatches('notgoogle.com', ['google.com']));
});

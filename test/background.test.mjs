import test from 'node:test';
import assert from 'node:assert/strict';
import { startBackground } from './harness.mjs';

test('check: верные и неверные слова, шум отсеивается', async () => {
  const bg = await startBackground();
  const r = await bg.send({ type: 'check', text: 'Привет, превет! ВУЗ 123 hello' });
  assert.deepEqual(r.results.map((x) => [x.raw, x.ok]), [['Привет', true], ['превет', false]]);
  assert.equal(r.total, 2);
});

test('suggest: возвращает варианты и кэширует', async () => {
  const bg = await startBackground();
  const a = await bg.send({ type: 'suggest', word: 'превет' });
  assert.equal(a.suggestions[0], 'привет');
  const t = performance.now();
  const b = await bg.send({ type: 'suggest', word: 'превет' });
  assert.ok(performance.now() - t < 20);
  assert.deepEqual(a, b);
});

test('личный словарь: addWord делает слово верным', async () => {
  const bg = await startBackground();
  assert.equal((await bg.send({ type: 'check', text: 'вжухнуть' })).results[0].ok, false);
  await bg.send({ type: 'addWord', word: 'Вжухнуть' });
  assert.deepEqual(bg.store.personal, ['вжухнуть']);
  assert.equal((await bg.send({ type: 'check', text: 'вжухнуть' })).results[0].ok, true);
});

test('настройки применяются сразу: мат вкл/выкл, глобальное выключение, лимит слов', async () => {
  const bg = await startBackground();
  assert.equal((await bg.send({ type: 'check', text: 'хуй' })).results[0].ok, true);
  await globalThis.browser.storage.local.set({ settings: { profanity: false } });
  assert.equal((await bg.send({ type: 'check', text: 'хуй' })).results[0].ok, false);
  await globalThis.browser.storage.local.set({ settings: { enabled: false } });
  assert.deepEqual(await bg.send({ type: 'check', text: 'превет' }), { disabled: true });
  await globalThis.browser.storage.local.set({ settings: { maxWords: 2 } });
  const r = await bg.send({ type: 'check', text: 'мама папа дочка сын' });
  assert.equal(r.shown, 2); assert.equal(r.total, 4);
});

test('чужие и неизвестные сообщения игнорируются', async () => {
  const bg = await startBackground();
  assert.equal(await bg.send({ type: 'что-то' }), undefined);
  assert.equal(await bg.send(null), undefined);
});

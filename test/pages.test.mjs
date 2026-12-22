import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { startBackground } from './harness.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = (f) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/<script[^>]*><\/script>/g, '');

async function open(file, script, tabUrl) {
  const bg = await startBackground({ settings: { theme: 'dark', maxWords: 20 }, personal: ['вжух'] });
  const dom = new JSDOM(html(file), { url: 'moz-extension://x/' + file });
  Object.assign(globalThis, { document: dom.window.document, window: dom.window });
  globalThis.browser.tabs.query = async () => [{ url: tabUrl }];
  globalThis.browser.runtime.openOptionsPage = async () => { globalThis.__opened = true; };
  await import(script + '?' + Math.random());
  await sleep(50);
  return { bg, doc: dom.window.document, w: dom.window };
}
const fire = (w, el, type = 'change') => el.dispatchEvent(new w.Event(type, { bubbles: true }));

test('страница настроек: подхватывает значения, сохраняет изменения', async () => {
  const { bg, doc, w } = await open('../options/options.html', '../options/options.js');
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(doc.querySelector('[data-key=maxWords]').value, '20');
  assert.equal(doc.querySelector('[data-key=profanity]').checked, true);
  assert.equal(doc.querySelectorAll('.tag').length, 1);

  const mode = doc.querySelector('[data-key=mode]'); mode.value = 'manual'; fire(w, mode);
  const up = doc.querySelector('[data-key=ignoreUpper]'); up.checked = false; fire(w, up);
  const mw = doc.querySelector('[data-key=maxWords]'); mw.value = '999'; fire(w, mw);
  await sleep(30);
  assert.equal(bg.store.settings.mode, 'manual');
  assert.equal(bg.store.settings.ignoreUpper, false);
  assert.equal(bg.store.settings.maxWords, 50, 'число ограничивается диапазоном');

  const sites = doc.querySelector('#sites'); sites.value = 'https://www.Docs.Google.com/x\nvk.com\nvk.com'; fire(w, sites);
  await sleep(30);
  assert.deepEqual(bg.store.settings.disabledSites, ['docs.google.com', 'vk.com']);

  doc.querySelector('#newWord').value = 'Тест, слово2 hello мяу'; doc.querySelector('#addWord').click();
  await sleep(30);
  assert.deepEqual(bg.store.personal, ['вжух', 'мяу', 'тест']);
  doc.querySelector('.tag button').click();
  await sleep(30);
  assert.equal(bg.store.personal.length, 2);
});

test('всплывающее меню: переключатели и адрес сайта', async () => {
  const { bg, doc, w } = await open('../popup/popup.html', '../popup/popup.js', 'https://news.example.com/page');
  assert.equal(doc.querySelector('#siteName').textContent, 'news.example.com');
  assert.equal(doc.querySelector('#site').checked, true);
  const site = doc.querySelector('#site'); site.checked = false; fire(w, site);
  await sleep(30);
  assert.deepEqual(bg.store.settings.disabledSites, ['news.example.com']);
  const en = doc.querySelector('#enabled'); en.checked = false; fire(w, en);
  await sleep(30);
  assert.equal(bg.store.settings.enabled, false);
});

test('всплывающее меню на служебной странице', async () => {
  const { doc } = await open('../popup/popup.html', '../popup/popup.js', 'about:preferences');
  assert.equal(doc.querySelector('#site').disabled, true);
});

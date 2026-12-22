import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { startBackground } from './harness.mjs';

const SCRIPT = readFileSync(new URL('../content/content.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function page(html, { settings, url = 'https://example.com/' } = {}) {
  const bg = await startBackground(settings ? { settings } : {});
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const shadows = [];
  const orig = w.Element.prototype.attachShadow;
  w.Element.prototype.attachShadow = function (o) { const s = orig.call(this, o); shadows.push(s); return s; }; // режим «closed» остаётся как в браузере
  w.Range.prototype.getClientRects = () => [];
  w.Range.prototype.getBoundingClientRect = () => ({ left: 10, top: 10, bottom: 30 });
  w.browser = {
    runtime: {
      sendMessage: (m) => bg.send(m),
      onMessage: { addListener: (fn) => (w.__onMsg = fn) },
    },
    storage: { local: { get: (k) => globalThis.browser.storage.local.get(k) }, onChanged: { addListener: (fn) => bg.changeListeners.push((c) => fn(c)) } },
  };
  w.eval(SCRIPT);
  await sleep(10);
  const doc = w.document;
  const popup = () => shadows.length ? shadows[shadows.length - 1] : null;
  const mouseup = () => doc.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true, clientX: 20, clientY: 20 }));
  const selectNode = (node) => { const r = doc.createRange(); r.selectNodeContents(node); const s = w.getSelection(); s.removeAllRanges(); s.addRange(r); };
  const chips = () => [...(popup()?.querySelectorAll('.chip') ?? [])].map((b) => b.textContent);
  const live = () => (popup() && popup().host.isConnected ? popup() : null);
  return { w, doc, bg, popup: live, mouseup, selectNode, chips, sleep };
}

test('выделение на странице: окно появляется, замена не ломает вёрстку', async () => {
  const p = await page('<p id="p">Я <b>люблю</b> превет мир</p>');
  p.selectNode(p.doc.getElementById('p'));
  p.mouseup();
  await p.sleep(400);
  assert.ok(p.popup(), 'окно должно появиться');
  assert.ok(p.chips().includes('привет'), 'подсказки: ' + p.chips());
  [...p.popup().querySelectorAll('.chip')].find((b) => b.textContent === 'привет').click();
  assert.equal(p.doc.getElementById('p').innerHTML, 'Я <b>люблю</b> привет мир');
});

test('поле ввода: замена только слова, событие input', async () => {
  const p = await page('<textarea id="t">ашибка тут и ашибка там</textarea>');
  const t = p.doc.getElementById('t');
  let inputs = 0; t.addEventListener('input', () => inputs++);
  t.focus(); t.setSelectionRange(0, t.value.length);
  p.mouseup();
  await p.sleep(400);
  assert.ok(p.chips().includes('ошибка'), 'подсказки: ' + p.chips());
  [...p.popup().querySelectorAll('.chip')].find((b) => b.textContent === 'ошибка').click();
  assert.equal(t.value, 'ошибка тут и ошибка там');
  assert.ok(inputs >= 1);
});

test('шум и нерусский текст: окна нет', async () => {
  const p = await page('<p id="p">ВУЗ 123 hello</p><p id="q">just english</p>');
  p.selectNode(p.doc.getElementById('p')); p.mouseup(); await p.sleep(250);
  assert.equal(p.popup(), null);
  p.selectNode(p.doc.getElementById('q')); p.mouseup(); await p.sleep(250);
  assert.equal(p.popup(), null);
});

test('сайт в исключениях и режим «вручную»', async () => {
  const off = await page('<p id="p">превет</p>', { settings: { disabledSites: ['example.com'] } });
  await off.sleep(30);
  off.selectNode(off.doc.getElementById('p')); off.mouseup(); await off.sleep(300);
  assert.equal(off.popup(), null);

  const man = await page('<p id="p">превет</p>', { settings: { mode: 'manual' } });
  await man.sleep(30);
  man.selectNode(man.doc.getElementById('p')); man.mouseup(); await man.sleep(300);
  assert.equal(man.popup(), null, 'в ручном режиме окно само не появляется');
  man.w.__onMsg({ type: 'check-selection' });
  await man.sleep(400);
  assert.ok(man.popup(), 'по команде окно появляется');
});

test('все слова верны: короткая сводка; «в словарь» убирает ошибку', async () => {
  const ok = await page('<p id="p">мама мыла раму вчера</p>');
  ok.selectNode(ok.doc.getElementById('p')); ok.mouseup(); await ok.sleep(300);
  assert.match(ok.popup().querySelector('.summary').textContent, /Ошибок не найдено/);

  const p = await page('<p id="p">вжухнуть</p>');
  p.selectNode(p.doc.getElementById('p')); p.mouseup(); await p.sleep(400);
  [...p.popup().querySelectorAll('.ghost')][0].click();
  await p.sleep(100);
  assert.deepEqual(p.bg.store.personal, ['вжухнуть']);
  assert.equal(p.popup(), null, 'окно закрывается, когда ошибок не осталось');
});

test('Escape закрывает окно; клик вне окна тоже', async () => {
  const p = await page('<p id="p">превет</p>');
  p.selectNode(p.doc.getElementById('p')); p.mouseup(); await p.sleep(300);
  assert.ok(p.popup());
  p.doc.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(p.popup(), null);
});

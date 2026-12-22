import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSpeller } from './helpers.mjs';

const sp = makeSpeller();
const opts = { ignoreYo: true };
const ok = (w) => assert.equal(sp.checkToken(w, opts), true, `«${w}» должно быть верным`);
const bad = (w) => assert.equal(sp.checkToken(w, opts), false, `«${w}» должно быть ошибкой`);

test('обычные слова и регистр', () => {
  ['привет', 'Привет', 'ПРИВЕТ', 'мама', 'Москва', 'МОСКВА', 'ёлка', 'потихоньку', 'здравствуйте'].forEach(ok);
  ['привед', 'здраствуйте', 'москва', 'ПриВет', 'карова'].forEach(bad);
});

test('слова через дефис', () => {
  ['кто-то', 'что-нибудь', 'какой-то', 'где-либо', 'кое-что', 'скажи-ка', 'всё-таки', 'по-русски', 'по-моему',
    'по-человечески', 'по-новому', 'во-первых', 'в-третьих', 'из-за', 'диван-кровать', 'северо-запад',
    'юго-восточный', 'Санкт-Петербург', 'Ростов-на-Дону', 'давным-давно', 'чуть-чуть'].forEach(ok);
  ['по-русский', 'кто-нибуть', 'какойто-то'].forEach(bad);
});

test('«е» вместо «ё»', () => {
  ok('елка');
  const strict = sp.checkToken('елка', { ignoreYo: false });
  assert.equal(typeof strict, 'boolean');
});

test('личный словарь', () => {
  const s = makeSpeller();
  assert.equal(s.checkToken('Вжухнуть'), false);
  s.setPersonal(['вжухнуть']);
  assert.equal(s.checkToken('Вжухнуть'), true);
  assert.equal(s.checkToken('ВЖУХНУТЬ'), true);
});

test('нецензурная лексика: включается и выключается', () => {
  const words = ['хуй', 'хуя', 'пизда', 'пиздец', 'ебать', 'ебёт', 'заебись', 'уебан', 'мудак', 'пидорас', 'блять', 'охуенно',
    'проебал', 'выебывается', 'доебался', 'нахуй', 'срёт', 'обосрался', 'ссышь', 'дрочит', 'хуярит', 'съебался', 'пиздить'];
  for (const w of words) ok(w);
  const off = makeSpeller({ extra: false });
  for (const w of ['хуй', 'пизда', 'заебись', 'ебать']) assert.equal(off.checkToken(w, opts), false, w);
  const toggled = makeSpeller();
  toggled.useExtra = false;
  assert.equal(toggled.checkToken('хуй', opts), false);
  toggled.useExtra = true;
  assert.equal(toggled.checkToken('хуй', opts), true);
});

test('загрузка быстрая', () => {
  const t = performance.now();
  makeSpeller();
  assert.ok(performance.now() - t < 1500, 'словарь должен грузиться быстрее 1,5 с');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { extractWords, classify } from '../src/tokens.js';

const all = { ignoreUpper: true, ignoreDigits: true, ignoreStretched: true };
const none = { ignoreUpper: false, ignoreDigits: false, ignoreStretched: false };
const words = (t, o = all, max = 50) => extractWords(t, o, max).words.map((w) => w.raw);

test('отсев «шума»', () => {
  assert.deepEqual(words('Привет world 123 ВУЗ 5-летний ааааа ф'), ['Привет']);
  assert.deepEqual(words('привет@mail.ru https://сайт.рф/путь www.пример.рф слово'), ['слово']);
});

test('настройки выключают отсев', () => {
  assert.deepEqual(words('ВУЗ 5-летний ааааа', none), ['ВУЗ', '5-летний', 'ааааа']);
});

test('слова с дефисом целиком, юникод-нормализация', () => {
  assert.deepEqual(words('кто-нибудь по-русски'), ['кто-нибудь', 'по-русски']);
  assert.equal(extractWords('сло\u0301во', all, 5).words[0].word, 'слово');
});

test('уникальные слова и лимит', () => {
  const r = extractWords('мама мама папа дочка сын', all, 3);
  assert.deepEqual(r.words.map((w) => w.raw), ['мама', 'папа', 'дочка']);
  assert.equal(r.total, 4);
});

test('смешанные латиница+кириллица пропускаются', () => {
  assert.equal(classify('приветhello', all), 'latin');
});

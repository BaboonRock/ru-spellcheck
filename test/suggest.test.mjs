import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSpeller } from './helpers.mjs';
import { suggestToken } from '../src/suggest.js';

const sp = makeSpeller();
const sug = (w, o = {}) => suggestToken(sp, w, { max: 5, check: { ignoreYo: true }, ...o });
const first = (w, expected, n = 1) => {
  const s = sug(w);
  assert.ok(s.slice(0, n).includes(expected), `«${w}» → ${expected}; получили: ${s.join(', ')}`);
};

test('частые опечатки', () => {
  first('превет', 'привет');
  first('карова', 'корова');
  first('ашибка', 'ошибка');
  first('здраствуйте', 'здравствуйте');
  first('пожалуста', 'пожалуйста');
  first('калбаса', 'колбаса');
  first('сабака', 'собака');
  first('харашо', 'хорошо');
  first('спосибо', 'спасибо');
  first('дарогой', 'дорогой');
  first('сдесь', 'здесь');
  first('чуствую', 'чувствую', 2);
  first('коммандировка', 'командировка');
});

test('слипшиеся слова и просторечия', () => {
  first('незнаю', 'не знаю');
  first('потомучто', 'потому что');
  first('вобщем', 'в общем');
  first('тоесть', 'то есть');
  first('какойто', 'какой-то');
  first('щас', 'сейчас');
  first('ваще', 'вообще');
  first('исчо', 'ещё');
});

test('регистр сохраняется', () => {
  assert.equal(sug('Превет')[0], 'Привет');
  assert.equal(sug('ПРЕВЕТ')[0], 'ПРИВЕТ');
  assert.ok(sug('москва').includes('Москва'));
});

test('слова через дефис', () => {
  first('кто-нибуть', 'кто-нибудь');
  first('по-русский', 'по-русски');
});

test('мат в подсказках: есть при включённой настройке и нет при выключенной', () => {
  assert.ok(sug('хуёвв').some((x) => /^ху[её]в/.test(x)) || sug('заебис').includes('заебись'));
  const clean = makeSpeller({ extra: false });
  const s = suggestToken(clean, 'заебис', { max: 5 });
  assert.ok(!s.includes('заебись'));
});

test('быстро', () => {
  for (const w of ['превет', 'здраствуйте', 'коммандировка', 'прекрастный']) {
    const t = performance.now();
    sug(w);
    assert.ok(performance.now() - t < 700, `${w}: ${Math.round(performance.now() - t)} мс`);
  }
});

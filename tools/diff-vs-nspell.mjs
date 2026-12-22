// Дифференциальный тест: мой Speller против nspell на реальном словаре.
import nspell from 'nspell';
import { readFileSync } from 'node:fs';
import { Speller } from '../src/speller.js';

const D = new URL('../node_modules/dictionary-ru/', import.meta.url).pathname;
const aff = readFileSync(D + 'index.aff', 'utf8');
const dic = readFileSync(D + 'index.dic', 'utf8');

let t = performance.now();
const mine = new Speller().loadAff(aff).loadDic(dic);
console.log('мой движок: загрузка', Math.round(performance.now() - t), 'мс, rss', Math.round(process.memoryUsage().rss / 1e6), 'МБ');
const ns = nspell(aff, dic);

// образцы: основы, их формы, и искажённые формы
const stems = [...mine.stems.entries()];
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const sample = [];
for (let i = 0; i < 6000; i++) {
  const [s, f] = stems[Math.floor(rnd() * stems.length)];
  const forms = mine.expand(s, f);
  sample.push(forms[Math.floor(rnd() * forms.length)]);
}
const alpha = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя';
const mutated = sample.map((w) => {
  const i = Math.floor(rnd() * w.length);
  const c = alpha[Math.floor(rnd() * alpha.length)];
  const k = Math.floor(rnd() * 3);
  return k === 0 ? w.slice(0, i) + c + w.slice(i + 1) : k === 1 ? w.slice(0, i) + w.slice(i + 1) : w.slice(0, i) + c + w.slice(i);
});
const extra = ['Москва','москва','МОСКВА','Привет','ПРИВЕТ','привет','Я','я','ЧП','чп','вуз','ВУЗ','Вуз','йод','Йод','нету','щас'];
const all = [...sample, ...mutated, ...extra];
let diff = 0, trueN = 0;
for (const w of all) {
  const a = mine.correctWord(w), b = ns.correct(w);
  if (b) trueN++;
  if (a !== b) { diff++; if (diff <= 15) console.log('РАЗНИЦА', w, 'мой=', a, 'nspell=', b); }
}
console.log(`проверено ${all.length} слов (верных по nspell: ${trueN}), расхождений: ${diff}`);
let nForms = 0; for (const [s, f] of stems.slice(0, 20000)) nForms += mine.expand(s, f).length;
console.log('в среднем форм на основу:', (nForms / 20000).toFixed(1));
process.exit(diff ? 1 : 0);

import { readFileSync } from 'node:fs';
import { Speller } from '../src/speller.js';
import { suggestToken } from '../src/suggest.js';
const D = new URL('../node_modules/dictionary-ru/', import.meta.url).pathname;
const sp = new Speller().loadAff(readFileSync(D + 'index.aff', 'utf8')).loadDic(readFileSync(D + 'index.dic', 'utf8'));
const tests = ['превет','карова','ашибка','здраствуйте','щас','пожалуста','вобщем','тоесть','калбаса','малако','сабака','харашо','спосибо','дарогой','сдесь','незнаю','потомучто','какойто','москва','Превет','ПРЕВЕТ','исчо','ихний','скажыте','вечерам','магазинн','приедеть','делатся','делаеться','жизнь','чуствую','тепер','вобщем-то','кто-нибуть','по-русский','ресторан','коммандировка','аппартамент','прийдёт','ложить'];
for (const w of tests) { const t = performance.now(); const r = suggestToken(sp, w, { max: 5, check: { ignoreYo: true } }); console.log(w.padEnd(14), String(Math.round(performance.now() - t)).padStart(4) + 'мс ', r.join(' | ')); }

// Отладка: node tools/probe.mjs слово1 слово2 ... — флаги основы и её формы
import { readFileSync } from 'node:fs';
import { Speller } from '../src/speller.js';
const D = new URL('../dict/', import.meta.url);
const sp = new Speller().loadAff(readFileSync(new URL('ru.aff', D), 'utf8')).loadDic(readFileSync(new URL('ru.dic', D), 'utf8'));
for (const w of process.argv.slice(2)) {
  const f = sp.stems.get(w);
  console.log(w.padEnd(12), f === undefined ? '— нет в словаре' : `флаги=${f}  формы: ${sp.expand(w, f).join(' ')}`);
}

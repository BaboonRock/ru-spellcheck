import { readFileSync } from 'node:fs';
import { Speller } from '../src/speller.js';
const D = new URL('../dict/', import.meta.url);
const read = (f) => readFileSync(new URL(f, D), 'utf8');
export function makeSpeller({ extra = true } = {}) {
  const sp = new Speller().loadAff(read('ru.aff')).loadDic(read('ru.dic'));
  if (extra) sp.loadExtra(read('profanity.dic'));
  return sp;
}

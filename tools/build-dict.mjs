// npm run build: копирует словарь из node_modules и собирает dict/profanity.dic из data/profanity.txt
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Speller } from '../src/speller.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'dictionary-ru');
mkdirSync(join(root, 'dict'), { recursive: true });
copyFileSync(join(src, 'index.aff'), join(root, 'dict/ru.aff'));
copyFileSync(join(src, 'index.dic'), join(root, 'dict/ru.dic'));
copyFileSync(join(src, 'license'), join(root, 'dict/LICENSE-dictionary-ru.txt'));

const sp = new Speller().loadAff(readFileSync(join(root, 'dict/ru.aff'), 'utf8')).loadDic(readFileSync(join(root, 'dict/ru.dic'), 'utf8'));
const out = new Map(); // слово -> флаги
const problems = [];
const warnings = [];
const modelOf = new Map();
// спряжение «ебать»-типа (корень на согласную: ебу, ебёшь, ебут), с приставками
const conjugate = (inf) => {
  const refl = inf.endsWith('ться');
  const root = inf.slice(0, inf.length - (refl ? 5 : 3)); // «еб» из «ебать»/«ебаться»
  const R = refl ? 'ся' : '';
  const F = refl
    ? ['аться', 'усь', 'ёшься', 'ешься', 'ётся', 'ется', 'ёмся', 'емся', 'ётесь', 'етесь', 'утся', 'ись', 'итесь', 'ался', 'алась', 'алось', 'ались', 'аясь', 'авшись']
    : ['ать', 'у', 'ёшь', 'ешь', 'ёт', 'ет', 'ём', 'ем', 'ёте', 'ете', 'ут', 'и', 'ите', 'ал', 'ала', 'ало', 'али', 'ая', 'ав', 'авший', 'авшая', 'авшие', 'ающий', 'ающая'];
  return F.map((x) => root + x);
};
const addEntry = (entry, prefix = '') => {
  const [w, model] = entry.split('/');
  const word = prefix + w;
  if (!model) { if (!out.has(word)) out.set(word, ''); return; }
  const flags = sp.stems.get(model);
  if (flags === undefined) { problems.push(`нет образца «${model}» для «${word}»`); return; }
  out.set(word, (out.get(word) ?? '') + flags);
  modelOf.set(word, model);
};
for (const rawLine of readFileSync(join(root, 'data/profanity.txt'), 'utf8').split(/\r?\n/)) {
  const line = rawLine.replace(/#.*$/, '').trim();
  if (!line) continue;
  if (line.startsWith('@verb')) {
    const m = line.match(/^@verb\s+([^:]*):\s*(.*)$/);
    const prefixes = m[1].trim().split(/\s+/).map((p) => (p === '-' ? '' : p));
    for (const p of prefixes) for (const inf of m[2].trim().split(/\s+/)) for (const f of conjugate(inf)) addEntry(f, p);
    continue;
  }
  if (line.startsWith('@pref')) {
    const m = line.match(/^@pref\s+([^:]*):\s*(.*)$/);
    if (!m) { problems.push('плохая строка: ' + line); continue; }
    const prefixes = m[1].trim().split(/\s+/);
    for (const p of prefixes) for (const e of m[2].trim().split(/\s+/)) addEntry(e, p);
    continue;
  }
  for (const e of line.split(/\s+/)) addEntry(e);
}
for (const [w, f] of out) { // предупреждение: образец «не подошёл» (форм заметно меньше, чем у образца)
  if (!f) continue;
  const model = modelOf.get(w);
  const mf = model ? sp.expand(model, sp.stems.get(model)).length : 0;
  const nf = sp.expand(w, f).length;
  if (model && nf < mf * 0.7) warnings.push(`${w}/${model}: форм ${nf} из ${mf}`);
}
const lines = [...out.entries()].filter(([w]) => !sp.stems.has(w)).map(([w, f]) => (f ? `${w}/${[...new Set(f)].join('')}` : w));
writeFileSync(join(root, 'dict/profanity.dic'), lines.length + '\n' + lines.join('\n') + '\n');
console.log(`profanity.dic: ${lines.length} основ`);
if (warnings.length) console.warn('Образец подошёл не полностью:\n  ' + warnings.join('\n  '));
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

// Подсказки: перебор правок, где «похожие» ошибки (а/о, е/и, ь/ъ, удвоение) дешевле обычных.
import { lower, title, isAllUpper, isTitle } from './speller.js';
import { MISSPELLINGS } from './misspellings.js';

const ALPHA = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя';
const CHEAP_SUB = {
  а: 'о', о: 'а', е: 'иёэя', и: 'еыйя', ы: 'и', э: 'е', ё: 'ео', я: 'еи', ю: 'у', у: 'ю',
  з: 'с', с: 'зц', д: 'т', т: 'д', б: 'п', п: 'б', г: 'к', к: 'г', в: 'ф', ф: 'в',
  ж: 'ш', ш: 'жщ', щ: 'шч', ч: 'щ', ц: 'с', й: 'и', ь: 'ъ', ъ: 'ь',
};
const COST = { sub: 1, del: 1, ins: 1, swap: 0.8, cheapSub: 0.45, soft: 0.4, dup: 0.4, yo: 0.3 };
const SINGLE_OK = new Set(['в', 'к', 'с', 'у', 'о', 'а', 'и', 'я']);
const SHORT_OK = new Set(['не', 'ни', 'то', 'на', 'по', 'за', 'от', 'до', 'из', 'во', 'об', 'но', 'ли', 'же', 'бы', 'ну', 'ко', 'со']);
const JOIN_HYPHEN = new Set(['то', 'либо', 'нибудь', 'таки']);

// все правки одного шага: [кандидат, цена]
function* edits(w, cheapOnly) {
  const n = w.length;
  for (let i = 0; i < n; i++) {
    const c = w[i];
    const cheap = CHEAP_SUB[c];
    if (cheap) for (const r of cheap) yield [w.slice(0, i) + r + w.slice(i + 1), r === 'ё' || c === 'ё' ? COST.yo : COST.cheapSub];
    if (c === 'ь' || c === 'ъ') yield [w.slice(0, i) + w.slice(i + 1), COST.soft];
    if (i > 0 && w[i - 1] === c) yield [w.slice(0, i) + w.slice(i + 1), COST.dup]; // убрать удвоение
  }
  for (let i = 0; i <= n; i++) { // вставки «ь», «ъ», дубль буквы
    yield [w.slice(0, i) + 'ь' + w.slice(i), COST.soft];
    yield [w.slice(0, i) + 'ъ' + w.slice(i), COST.soft];
    if (i > 0) yield [w.slice(0, i) + w[i - 1] + w.slice(i), COST.dup];
  }
  if (cheapOnly) return;
  for (let i = 0; i < n; i++) {
    yield [w.slice(0, i) + w.slice(i + 1), COST.del];
    for (const r of ALPHA) if (r !== w[i]) yield [w.slice(0, i) + r + w.slice(i + 1), COST.sub];
    if (i < n - 1 && w[i] !== w[i + 1]) yield [w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2), COST.swap];
  }
  for (let i = 0; i <= n; i++) for (const r of ALPHA) yield [w.slice(0, i) + r + w.slice(i), COST.ins];
}

function applyCase(cand, input) {
  if (input.length > 1 && isAllUpper(input)) return cand.toUpperCase();
  if (isTitle(input) || (input.length === 1 && input !== input.toLowerCase())) return title(cand);
  return cand;
}

export function suggest(speller, input, { max = 5, budgetMs = 250, profanityPenalty = 0.6, extraWords } = {}) {
  const t0 = performance.now();
  const lw = lower(input);
  const found = new Map(); // кандидат -> цена
  const memo = new Map();
  const isExtra = (c) => speller.useExtra && speller.extra.has(c) && !speller.stems.has(c);
  const add = (cand, cost) => {
    const prev = found.get(cand);
    if (prev === undefined || cost < prev) found.set(cand, cost);
  };
  // кандидат допустим, если верен как есть или с заглавной (Москва)
  const valid = (c) => {
    let v = memo.get(c);
    if (v === undefined) {
      v = speller.hasForm(c) ? c : speller.hasForm(title(c)) ? title(c) : null;
      memo.set(c, v);
    }
    return v;
  };
  const consider = (c, cost) => {
    if (c === lw || c.length < 2) return;
    const v = valid(c);
    if (!v) return;
    let k = cost;
    if (c[0] !== lw[0]) k += 0.3;
    if (v !== c) k += 0.5; // подсказка только с заглавной (имя, город) — реже нужна
    if (isExtra(v) || isExtra(lower(v))) k += profanityPenalty;
    add(v, k);
  };

  // 0. слово верно, но нужна заглавная: «москва» -> «Москва»
  const v0 = valid(lw);
  if (v0 && v0 !== lw) add(v0, -0.5);

  // 1. известные ошибки
  const known = MISSPELLINGS[lw];
  if (known) known.forEach((k, i) => { if (k !== lw) add(k, -1 + i * 0.01); });

  // 2. «е» -> «ё»
  // (входит в cheap-правки)

  // 3. одна правка (любая), затем вторая «дешёвая»
  const level1 = new Map();
  for (const [c, cost] of edits(lw, false)) {
    if (!level1.has(c) || level1.get(c) > cost) level1.set(c, cost);
  }
  for (const [c, cost] of level1) consider(c, cost);
  for (const [c1, cost1] of level1) {
    if (performance.now() - t0 > budgetMs) break;
    if (cost1 > 1) continue;
    for (const [c2, cost2] of edits(c1, true)) consider(c2, cost1 + cost2);
  }

  // 4. слипшиеся слова: «потомучто» -> «потому что», «какойто» -> «какой-то»
  const partOk = (x) => (x.length === 1 ? SINGLE_OK.has(x) : x.length === 2 ? SHORT_OK.has(x) : !!valid(x));
  for (let k = 1; k < lw.length; k++) {
    const a = lw.slice(0, k), b = lw.slice(k);
    if (!partOk(a) || !partOk(b)) continue;
    const pen = a.length === 1 || b.length === 1 ? 0.55 : a.length === 2 || b.length === 2 ? 0.1 : 0;
    if (JOIN_HYPHEN.has(b)) add(`${a}-${b}`, 0.5 + pen);
    if (b !== 'либо' && b !== 'нибудь') add(`${a} ${b}`, 0.55 + pen);
  }

  // 5. если мало — полный перебор двух правок (только для коротких слов)
  if (found.size < 2 && lw.length <= 9) {
    outer: for (const [c1] of level1) {
      for (const [c2, cost2] of edits(c1, false)) {
        if (performance.now() - t0 > budgetMs) break outer;
        consider(c2, 2 + cost2 * 0.01);
      }
    }
  }

  const out = [...found.entries()]
    .sort((x, y) => x[1] - y[1] || Math.abs(x[0].length - lw.length) - Math.abs(y[0].length - lw.length) || x[0].localeCompare(y[0], 'ru'))
    .slice(0, max)
    .map(([c]) => applyCase(c, input));
  return [...new Set(out)];
}

// Для слов через дефис: правим только неверные части
export function suggestToken(speller, token, opts) {
  if (!token.includes('-')) return suggest(speller, token, opts);
  const parts = token.split('-');
  const bad = parts.map((p, i) => [p, i]).filter(([p]) => !speller._plain(p, opts?.check));
  const result = [];
  if (bad.length && bad.length <= 2) {
    const per = bad.map(([p]) => suggest(speller, p, { ...opts, max: 3 }));
    if (per.every((l) => l.length)) {
      const combos = bad.length === 1 ? per[0].map((s) => [s]) : per[0].flatMap((a) => per[1].map((b) => [a, b]));
      for (const c of combos) {
        const copy = [...parts];
        bad.forEach(([, i], j) => (copy[i] = c[j]));
        result.push(copy.join('-'));
      }
    }
  }
  if (lower(parts[0]) === 'по' && /[ыи]й$/i.test(parts.slice(1).join('-'))) { // по-русский -> по-русски
    const adv = 'по-' + parts.slice(1).join('-').replace(/[ыи]й$/i, 'и');
    if (speller.checkToken(adv, opts?.check)) result.unshift(adv);
  }
  const glued = parts.join('');
  if (speller.correctWord(glued)) result.unshift(glued);
  const spaced = parts.join(' ');
  if (parts.every((p) => speller.correctWord(p) || speller.correctWord(lower(p)))) result.push(spaced);
  return [...new Set(result)].slice(0, opts?.max ?? 5);
}

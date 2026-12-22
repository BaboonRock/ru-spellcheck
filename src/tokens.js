// Разбор выделенного текста на слова и отсев «шума».

export const TOKEN_RE = /[\p{L}\p{M}\d]+(?:[-\u2010\u2011][\p{L}\p{M}\d]+)*/gu;
const CYR = /[А-Яа-яЁё]/;
const LAT = /[A-Za-z]/;

export function normalize(raw) {
  return raw.normalize('NFC').replace(/[\u0301\u00AD]/g, '').replace(/[\u2010\u2011]/g, '-');
}

// 'check' — проверяем, иначе причина пропуска
export function classify(raw, o) {
  const w = normalize(raw);
  if (!CYR.test(w)) return 'nocyr';
  if (LAT.test(w)) return 'latin';
  if (/\d/.test(w) && o.ignoreDigits) return 'digits';
  const letters = w.replace(/[^А-Яа-яЁё]/g, '');
  if (letters.length < 2) return 'short';
  if (o.ignoreUpper && letters.length >= 2 && letters === letters.toUpperCase()) return 'upper';
  if (o.ignoreStretched && /(.)\1{2,}/iu.test(w)) return 'stretched';
  return 'check';
}

// Возвращает {words:[{raw, word}], total, skipped}; уникальные слова, не более max
const LINK_RE = /\S+@\S+|\b(?:https?|ftp):\/\/\S+|\bwww\.\S+/giu;

export function extractWords(text, o, max) {
  text = text.replace(LINK_RE, ' '); // адреса и почту не проверяем
  const seen = new Set();
  const words = [];
  let total = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    const raw = m[0];
    if (classify(raw, o) !== 'check') continue;
    if (seen.has(raw)) continue;
    seen.add(raw);
    total++;
    if (words.length < max) words.push({ raw, word: normalize(raw) });
  }
  return { words, total };
}

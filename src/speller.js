// Лёгкий проверяльщик орфографии для hunspell-словаря (только суффиксные правила).
// Даёт те же вердикты, что и nspell, но грузится за доли секунды и почти не занимает память:
// слова не раскрываются заранее, а проверяются «обратным» отсечением суффиксов.

const YO_LIMIT = 6; // максимум букв «е», которые пробуем заменить на «ё»

export const lower = (s) => s.toLowerCase();
export const title = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);
export const isAllUpper = (s) => s === s.toUpperCase() && s !== s.toLowerCase();
export const isTitle = (s) => s.length > 0 && s === title(s) && s !== s.toLowerCase();

// ---- явные исключения для слов через дефис ---------------------------------
const HYPHEN_WORDS = new Set([
  'из-за', 'из-под', 'по-над', 'давным-давно', 'как-никак', 'тем-не-менее',
  'будто-бы', 'вроде-бы', 'ни-ни', 'так-сяк', 'шиворот-навыворот',
  'кое-где', 'кое-как', 'кое-что', 'кое-кто', 'кое-куда', 'кое-откуда',
]);
const PARTICLES = new Set(['то', 'либо', 'нибудь', 'ка', 'таки', 'с', 'де', 'тка', 'кась', 'ста']);
const COMBINING = new Set([
  'юго', 'северо', 'восточно', 'западно', 'южно', 'русско', 'англо', 'франко', 'немецко',
  'польско', 'японо', 'китайско', 'турецко', 'греко', 'испано', 'итало', 'индо', 'америко',
]);
const ADJ_ENDINGS = ['ый', 'ий', 'ой', 'ный', 'ский', 'овый', 'евый', 'ной', 'ний', 'ская', 'ная'];
const ORDINAL_RE =
  /^(?:в|во)-(?:первых|вторых|третьих|четв[её]ртых|пятых|шестых|седьмых|восьмых|девятых|десятых)$/i;

export class Speller {
  constructor() {
    this.stems = new Map(); // основа -> строка флагов
    this.extra = new Map(); // дополнительная лексика (нецензурная)
    this.useExtra = true;
    this.rules = new Map(); // добавляемый суффикс -> [{flag, strip, cond}]
    this.maxAdd = 0;
    this.personal = new Set(); // личный словарь (в нижнем регистре)
    this._yoCache = new Map();
  }

  // ---------- загрузка ----------
  loadAff(text) {
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith('SFX')) continue;
      const p = line.trim().split(/\s+/);
      if (p.length === 4 && (p[2] === 'Y' || p[2] === 'N') && /^\d+$/.test(p[3])) continue; // заголовок
      if (p.length < 4) continue;
      const flag = p[1];
      const strip = p[2] === '0' ? '' : p[2];
      let add = p[3].split('/')[0];
      if (add === '0') add = '';
      const cond = p[4] && p[4] !== '.' ? new RegExp(p[4] + '$') : null;
      let list = this.rules.get(add);
      if (!list) this.rules.set(add, (list = []));
      list.push({ flag, strip, cond });
      if (add.length > this.maxAdd) this.maxAdd = add.length;
    }
    return this;
  }

  static parseDic(text, into) {
    const lines = text.split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) { // первая строка — количество слов
      const line = lines[i];
      if (!line) continue;
      const sp = line.search(/\s/);
      const entry = sp === -1 ? line : line.slice(0, sp);
      const slash = entry.indexOf('/');
      const word = slash === -1 ? entry : entry.slice(0, slash);
      const flags = slash === -1 ? '' : entry.slice(slash + 1);
      const prev = into.get(word);
      into.set(word, prev === undefined ? flags : prev + flags);
    }
    return into;
  }

  loadDic(text) { Speller.parseDic(text, this.stems); return this; }
  loadExtra(text) { this.extra.clear(); Speller.parseDic(text, this.extra); return this; }

  setPersonal(words) {
    this.personal = new Set(words.map((w) => lower(w)));
    this._yoCache.clear();
  }
  addPersonal(word) { this.personal.add(lower(word)); this._yoCache.clear(); }

  // ---------- проверка ----------
  _flagsOf(stem) {
    const f = this.stems.get(stem);
    if (f !== undefined) return f;
    return this.useExtra ? this.extra.get(stem) : undefined;
  }

  // слово (в точной форме) есть в словаре — как основа или как образованная форма
  hasForm(w) {
    if (!w) return false;
    if (this._flagsOf(w) !== undefined) return true;
    const min = Math.max(0, w.length - this.maxAdd);
    for (let i = w.length; i >= min; i--) {
      const rules = this.rules.get(w.slice(i));
      if (!rules) continue;
      const head = w.slice(0, i);
      for (const r of rules) {
        const stem = head + r.strip;
        if (!stem) continue;
        const flags = this._flagsOf(stem);
        if (flags === undefined || !flags.includes(r.flag)) continue;
        if (r.cond && !r.cond.test(stem)) continue;
        return true;
      }
    }
    return false;
  }

  // с учётом регистра, как в hunspell
  correctWord(w) {
    if (this.hasForm(w)) return true;
    const lw = lower(w);
    if (w === lw) return false;
    if (isAllUpper(w)) return this.hasForm(lw) || this.hasForm(title(lw));
    if (isTitle(w)) return this.hasForm(lw);
    return false;
  }

  // «ё» вместо «е»: «елка» -> «ёлка»
  _yo(w) {
    const idx = [];
    for (let i = 0; i < w.length; i++) if (w[i] === 'е' || w[i] === 'Е') idx.push(i);
    if (!idx.length || idx.length > YO_LIMIT) return false;
    const total = 1 << idx.length;
    for (let mask = 1; mask < total; mask++) {
      const chars = w.split('');
      for (let b = 0; b < idx.length; b++) {
        if (mask & (1 << b)) chars[idx[b]] = chars[idx[b]] === 'Е' ? 'Ё' : 'ё';
      }
      if (this.correctWord(chars.join(''))) return true;
    }
    return false;
  }

  _plain(w, opts) {
    if (this.personal.has(lower(w))) return true;
    if (this.correctWord(w)) return true;
    return !!(opts && opts.ignoreYo && this._yo(w));
  }

  // слово или слово через дефис
  checkToken(tok, opts = {}) {
    if (this._plain(tok, opts)) return true;
    if (!tok.includes('-')) return false;
    return this._hyphen(tok, opts);
  }

  _hyphen(tok, opts) {
    const lt = lower(tok);
    if (HYPHEN_WORDS.has(lt) || ORDINAL_RE.test(tok)) return true;
    const parts = tok.split('-').filter(Boolean);
    if (parts.length < 2) return parts.length === 1 && this._plain(parts[0], opts);

    // 1) все части — обычные слова (диван-кровать, чуть-чуть)
    if (lower(parts[0]) !== 'по' && parts.every((p) => this._plain(p, opts))) return true;

    const last = lower(parts[parts.length - 1]);
    const first = lower(parts[0]);
    const rest = parts.slice(1).join('-');
    const head = parts.slice(0, -1).join('-');

    // 2) частицы: кто-то, какой-нибудь, скажи-ка, всё-таки
    if (PARTICLES.has(last) && this.checkToken(head, opts)) return true;

    // 3) кое-/кой-: кое-кто
    if ((first === 'кое' || first === 'кой') && this.checkToken(rest, opts)) return true;

    // 4) по-: по-русски, по-человечески, по-новому (но не «по-русский»)
    if (first === 'по' && parts.length >= 2) {
      if (/(?:ому|ему|чьи|ьи|ии)$/i.test(rest) && this._plain(rest, opts)) return true;
      if (/(?:ски|цки|зки)$/i.test(rest) && this._plain(rest + 'й', opts)) return true;
    }

    // 5) сложные слова: северо-запад, научно-технический
    if (COMBINING.has(first) && this.checkToken(rest, opts)) return true;
    if (/[ое]$/i.test(first) && first.length >= 4) {
      const stem = first.slice(0, -1);
      if (ADJ_ENDINGS.some((e) => this.hasForm(stem + e)) && this.checkToken(rest, opts)) return true;
    }

    // 6) имена и названия: Санкт-Петербург, Ростов-на-Дону
    if (parts.every((p) => /^[А-ЯЁ]/.test(p) || /^(на|над|под|при|по|де|ле|ля|эль|ан)$/i.test(p))) {
      if (parts.some((p) => this._plain(p, opts) && /^[А-ЯЁ]/.test(p))) return true;
    }
    return false;
  }

  // ---------- вспомогательное: развернуть основу во все формы (для тестов и отладки) ----------
  expand(stem, flags) {
    const out = new Set([stem]);
    for (const [add, list] of this.rules) {
      for (const r of list) {
        if (!flags.includes(r.flag)) continue;
        if (r.cond && !r.cond.test(stem)) continue;
        if (!stem.endsWith(r.strip)) continue;
        out.add(stem.slice(0, stem.length - r.strip.length) + add);
      }
    }
    return [...out];
  }
}

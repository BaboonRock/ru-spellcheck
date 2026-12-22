// Настройки и личный словарь (хранятся в browser.storage.local).
export const DEFAULTS = Object.freeze({
  enabled: true,
  mode: 'auto', // 'auto' — окно сразу при выделении; 'manual' — только по горячей клавише / из меню
  theme: 'auto', // 'auto' | 'light' | 'dark'
  disabledSites: [],
  ignoreUpper: true, // ВУЗ, ФСБ, ПРИВЕТ
  ignoreDigits: true, // слова с цифрами: 5-летний, 2й
  ignoreStretched: true, // «ааааа», «даааа», «хахаха»
  ignoreYo: true, // «елка» вместо «ёлка» не считать ошибкой
  profanity: true, // нецензурная лексика — правильные слова, попадает в подсказки
  maxWords: 15,
  maxSuggestions: 5,
});

const api = globalThis.browser ?? globalThis.chrome;

export async function loadSettings() {
  const { settings } = await api.storage.local.get('settings');
  return { ...DEFAULTS, ...(settings || {}) };
}

// Все записи идут строго по очереди, иначе две быстрые правки могут затереть друг друга.
let queue = Promise.resolve();
const serial = (job) => {
  const run = queue.then(job);
  queue = run.catch(() => {});
  return run;
};

export function saveSettings(patch) {
  return serial(async () => {
    const next = { ...(await loadSettings()), ...patch };
    await api.storage.local.set({ settings: next });
    return next;
  });
}

export async function loadPersonal() {
  const { personal } = await api.storage.local.get('personal');
  return Array.isArray(personal) ? personal : [];
}

const cleanList = (list) => [...new Set(list.map((w) => w.trim().toLowerCase()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));

// Изменить личный словарь: fn получает текущий список и возвращает новый
export function updatePersonal(fn) {
  return serial(async () => {
    const clean = cleanList(fn(await loadPersonal()));
    await api.storage.local.set({ personal: clean });
    return clean;
  });
}

// «https://www.example.com/a» -> «example.com»
export function normalizeSite(input) {
  let s = String(input).trim().toLowerCase();
  if (!s) return '';
  try { if (/^[a-z]+:\/\//.test(s)) s = new URL(s).hostname; } catch { /* оставим как есть */ }
  return s.replace(/^www\./, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
}

export function siteMatches(hostname, list) {
  const h = normalizeSite(hostname);
  return list.some((d) => h === d || h.endsWith('.' + d));
}

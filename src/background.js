// Фоновая страница: хранит словарь, проверяет слова, подбирает подсказки.
import { Speller } from './speller.js';
import { suggestToken } from './suggest.js';
import { extractWords } from './tokens.js';
import { loadSettings, loadPersonal, updatePersonal } from './settings.js';

const api = globalThis.browser ?? globalThis.chrome;

// ---- словарь ----
let spellerPromise = null;
function getSpeller() {
  spellerPromise ??= (async () => {
    const get = async (f) => (await fetch(api.runtime.getURL('dict/' + f))).text();
    const [aff, dic, extra] = await Promise.all([get('ru.aff'), get('ru.dic'), get('profanity.dic')]);
    return new Speller().loadAff(aff).loadDic(dic).loadExtra(extra);
  })().catch((e) => { spellerPromise = null; throw e; });
  return spellerPromise;
}

async function prepared() {
  const [speller, settings, personal] = await Promise.all([getSpeller(), loadSettings(), loadPersonal()]);
  speller.useExtra = settings.profanity;
  speller.setPersonal(personal);
  return { speller, settings };
}

// ---- кэш подсказок (LRU) ----
const CACHE_MAX = 500;
const cache = new Map();
const cacheGet = (k) => { const v = cache.get(k); if (v) { cache.delete(k); cache.set(k, v); } return v; };
const cacheSet = (k, v) => { cache.set(k, v); if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value); };
api.storage.onChanged.addListener(() => cache.clear());

// ---- обработчики сообщений ----
async function handleCheck(text) {
  const { speller, settings } = await prepared();
  if (!settings.enabled) return { disabled: true };
  const { words, total } = extractWords(String(text).slice(0, 20000), settings, settings.maxWords);
  const opts = { ignoreYo: settings.ignoreYo };
  return {
    total,
    shown: words.length,
    results: words.map(({ raw, word }) => ({ raw, word, ok: speller.checkToken(word, opts) })),
  };
}

async function handleSuggest(word) {
  const { speller, settings } = await prepared();
  const key = `${word}|${settings.profanity}|${settings.maxSuggestions}|${settings.ignoreYo}`;
  let list = cacheGet(key);
  if (!list) {
    list = suggestToken(speller, String(word).slice(0, 60), {
      max: settings.maxSuggestions,
      check: { ignoreYo: settings.ignoreYo },
    });
    cacheSet(key, list);
  }
  return { suggestions: list };
}

async function handleAddWord(word) {
  const w = String(word).trim().toLowerCase().slice(0, 60);
  if (!w) return { ok: false };
  await updatePersonal((list) => [...list, w]);
  return { ok: true };
}

api.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== api.runtime.id || !msg || typeof msg.type !== 'string') return undefined;
  switch (msg.type) {
    case 'check': return handleCheck(msg.text);
    case 'suggest': return handleSuggest(msg.word);
    case 'addWord': return handleAddWord(msg.word);
    case 'openOptions': return api.runtime.openOptionsPage().then(() => ({ ok: true }));
    default: return undefined;
  }
});

// ---- пункт меню и горячая клавиша ----
api.runtime.onInstalled.addListener(() => {
  api.contextMenus.removeAll().then(() =>
    api.contextMenus.create({ id: 'check-selection', title: 'Проверить правописание', contexts: ['selection'] }),
  );
});

api.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'check-selection' || !tab) return;
  api.tabs.sendMessage(tab.id, { type: 'check-selection' }, { frameId: info.frameId ?? 0 }).catch(() => {});
});

api.commands.onCommand.addListener(async (name) => {
  if (name !== 'check-selection') return;
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (tab) api.tabs.sendMessage(tab.id, { type: 'check-selection' }).catch(() => {});
});

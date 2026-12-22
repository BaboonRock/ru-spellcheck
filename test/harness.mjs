// Мини-«браузер» для тестов: настоящий background.js + имитация browser.* API.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);

const store = {};
const changeListeners = [];
let onMessage = null;
let installed = false;

function install() {
  globalThis.fetch = async (url) => ({ text: async () => readFileSync(fileURLToPath(url), 'utf8') });
  globalThis.browser = {
    runtime: {
      id: 'test@ext',
      getURL: (p) => new URL(p, ROOT).href,
      onMessage: { addListener: (fn) => (onMessage = fn) },
      onInstalled: { addListener() {} },
      openOptionsPage: async () => {},
    },
    storage: {
      local: {
        get: async (k) => (typeof k === 'string' ? (k in store ? { [k]: structuredClone(store[k]) } : {}) : { ...store }),
        set: async (o) => {
          const changes = {};
          for (const [k, v] of Object.entries(o)) { changes[k] = { oldValue: store[k], newValue: v }; store[k] = structuredClone(v); }
          changeListeners.slice().forEach((fn) => fn(changes, 'local'));
        },
      },
      onChanged: { addListener: (fn) => changeListeners.push(fn) },
    },
    contextMenus: { removeAll: async () => {}, create() {}, onClicked: { addListener() {} } },
    commands: { onCommand: { addListener() {} } },
    tabs: { query: async () => [], sendMessage: async () => {} },
  };
  installed = true;
}

export async function startBackground(initialStorage = {}) {
  if (!installed) install();
  for (const k of Object.keys(store)) delete store[k];
  Object.assign(store, structuredClone(initialStorage));
  changeListeners.length = 0;
  await import('../src/background.js?' + Math.random());
  return { store, changeListeners, send: (msg) => onMessage(msg, { id: 'test@ext' }) };
}

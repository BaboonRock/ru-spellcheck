import { DEFAULTS, loadSettings, saveSettings, loadPersonal, updatePersonal, normalizeSite } from '../src/settings.js';

const $ = (s) => document.querySelector(s);
const api = globalThis.browser ?? globalThis.chrome;
let settings = await loadSettings();
let personal = await loadPersonal();

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 1600);
}

function paint() {
  document.documentElement.dataset.theme = settings.theme;
  for (const el of document.querySelectorAll('[data-key]')) {
    const v = settings[el.dataset.key];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  }
  $('#sites').value = settings.disabledSites.join('\n');
  renderWords();
}

function renderWords() {
  const box = $('#words');
  box.textContent = '';
  if (!personal.length) { const p = document.createElement('div'); p.className = 'note'; p.textContent = 'Пока пусто.'; box.append(p); return; }
  for (const w of personal) {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.append(document.createTextNode(w));
    const b = document.createElement('button');
    b.textContent = '×'; b.title = 'Удалить'; b.setAttribute('aria-label', 'Удалить ' + w);
    b.onclick = async () => { personal = await updatePersonal((l) => l.filter((x) => x !== w)); renderWords(); };
    tag.append(b);
    box.append(tag);
  }
}

for (const el of document.querySelectorAll('[data-key]')) {
  el.addEventListener('change', async () => {
    const key = el.dataset.key;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'number') {
      const min = +el.min, max = +el.max;
      v = Math.min(max, Math.max(min, Math.round(+el.value) || DEFAULTS[key]));
      el.value = v;
    } else v = el.value;
    settings = await saveSettings({ [key]: v });
    if (key === 'theme') document.documentElement.dataset.theme = v;
    toast('Сохранено');
  });
}

$('#sites').addEventListener('change', async () => {
  const list = [...new Set($('#sites').value.split(/\r?\n/).map(normalizeSite).filter(Boolean))];
  settings = await saveSettings({ disabledSites: list });
  $('#sites').value = list.join('\n');
  toast('Сохранено');
});

async function addWords(text) {
  const words = text.split(/[\s,;]+/).map((w) => w.trim()).filter((w) => /^[А-Яа-яЁё]+(?:-[А-Яа-яЁё]+)*$/.test(w) && w.length <= 60);
  if (!words.length) return 0;
  const before = personal.length;
  personal = await updatePersonal((l) => [...l, ...words]);
  renderWords();
  return personal.length - before;
}
$('#addWord').onclick = async () => {
  const n = await addWords($('#newWord').value);
  $('#newWord').value = '';
  toast(n ? 'Добавлено' : 'Такое слово уже есть или оно не русское');
};
$('#newWord').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#addWord').click(); });

$('#export').onclick = () => {
  const url = URL.createObjectURL(new Blob([personal.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'ru-spellcheck-dictionary.txt' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('#import').onclick = () => $('#file').click();
$('#file').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const n = await addWords(await f.text());
  e.target.value = '';
  toast(`Загружено слов: ${n}`);
};
$('#clear').onclick = async () => {
  if (!personal.length) return;
  if (!$('#clear').dataset.sure) { $('#clear').dataset.sure = '1'; $('#clear').textContent = 'Точно очистить?'; setTimeout(() => { delete $('#clear').dataset.sure; $('#clear').textContent = 'Очистить'; }, 3000); return; }
  personal = await updatePersonal(() => []);
  delete $('#clear').dataset.sure; $('#clear').textContent = 'Очистить';
  renderWords(); toast('Словарь очищен');
};
$('#reset').onclick = async () => {
  if (!$('#reset').dataset.sure) { $('#reset').dataset.sure = '1'; $('#reset').textContent = 'Точно сбросить?'; setTimeout(() => { delete $('#reset').dataset.sure; $('#reset').textContent = 'Сбросить'; }, 3000); return; }
  settings = await saveSettings({ ...DEFAULTS });
  delete $('#reset').dataset.sure; $('#reset').textContent = 'Сбросить';
  paint(); toast('Настройки сброшены');
};

api.storage.onChanged.addListener(async (c) => {
  if (c.settings) { settings = await loadSettings(); }
  if (c.personal) { personal = await loadPersonal(); renderWords(); }
});

paint();

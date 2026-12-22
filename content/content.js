// Контентный скрипт: следит за выделением, показывает окно с результатом и подставляет исправления.
// Вся логика проверки живёт в фоновой странице; здесь только интерфейс.
(() => {
  'use strict';
  if (window.__ruSpellcheck) return;
  window.__ruSpellcheck = true;

  const api = typeof browser !== 'undefined' ? browser : chrome;
  const CYR = /[А-Яа-яЁё]/;
  const TOKEN_RE = /[\p{L}\p{M}\d]+(?:[-\u2010\u2011][\p{L}\p{M}\d]+)*/gu;
  const MAX_TEXT = 3000;

  let settings = { enabled: true, mode: 'auto', theme: 'auto', disabledSites: [] };
  let host = null; // элемент с окном
  let ui = null; // { card, list, foot } — части окна (shadowRoot закрыт, через host до них не добраться)
  let state = null; // { info, sig, runId }
  let runCounter = 0;
  let timer = 0;
  let pointer = null; // где отпустили мышь

  // ---------- настройки ----------
  api.storage.local.get('settings').then((r) => { settings = { ...settings, ...(r.settings || {}) }; applyTheme(); }).catch(() => {});
  api.storage.onChanged.addListener((changes) => {
    if (changes.settings) { settings = { ...settings, ...(changes.settings.newValue || {}) }; applyTheme(); }
  });

  function siteDisabled() {
    const h = location.hostname.replace(/^www\./, '').toLowerCase();
    return (settings.disabledSites || []).some((d) => h === d || h.endsWith('.' + d));
  }
  const autoActive = () => settings.enabled && settings.mode === 'auto' && !siteDisabled();

  // ---------- связь с фоном ----------
  async function send(msg, tries = 4) {
    for (let i = 0; i < tries; i++) {
      try {
        const r = await api.runtime.sendMessage(msg);
        if (r !== undefined) return r;
      } catch (e) {
        if (i === tries - 1) return undefined;
      }
      await new Promise((res) => setTimeout(res, 150 * (i + 1)));
    }
    return undefined;
  }

  // ---------- что выделено ----------
  function fieldInfo(el) {
    if (!el || !el.tagName) return null;
    const tag = el.tagName;
    if (tag !== 'TEXTAREA' && !(tag === 'INPUT' && /^(text|search)$/i.test(el.type))) return null;
    let s, e;
    try { s = el.selectionStart; e = el.selectionEnd; } catch (_) { return null; }
    if (s == null || s === e) return null;
    return { kind: 'field', el, start: s, end: e, text: el.value.slice(s, e) };
  }

  function pageInfo() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0).cloneRange(); // «живой» диапазон: сам следит за правками DOM
    const text = sel.toString();
    if (!text.trim()) return null;
    const node = range.commonAncestorContainer;
    const el = node.nodeType === 1 ? node : node.parentElement;
    return { kind: el && el.isContentEditable ? 'editable' : 'page', range, text, el };
  }

  function getInfo() {
    const info = fieldInfo(document.activeElement) || pageInfo();
    if (!info || !CYR.test(info.text)) return null;
    info.text = info.text.slice(0, MAX_TEXT);
    return info;
  }

  const sigOf = (i) => i.kind + '|' + i.text + '|' + (i.kind === 'field' ? i.start : '');

  // ---------- замена ----------
  const replaceTokens = (str, raw, to) => str.replace(TOKEN_RE, (m) => (m === raw ? to : m));

  function wordHits(range, raw) {
    const hits = [];
    const root = range.commonAncestorContainer;
    const nodes = [];
    if (root.nodeType === 3) nodes.push(root);
    else {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) if (range.intersectsNode(n)) nodes.push(n);
    }
    for (const node of nodes) {
      const s = node === range.startContainer ? range.startOffset : 0;
      const e = node === range.endContainer ? range.endOffset : node.data.length;
      for (const m of node.data.slice(s, e).matchAll(TOKEN_RE)) {
        if (m[0] === raw) hits.push({ node, start: s + m.index, end: s + m.index + raw.length });
      }
    }
    return hits;
  }

  function replaceInField(info, raw, to) {
    const el = info.el;
    let { start, end } = info;
    if (el.value.slice(start, end) !== info.text) { // текст успели поменять — ищем выделенный кусок заново
      const i = el.value.indexOf(info.text);
      if (i < 0) return false;
      start = i; end = i + info.text.length;
    }
    const next = replaceTokens(info.text, raw, to);
    el.focus();
    el.setSelectionRange(start, end);
    let done = false;
    try { done = document.execCommand('insertText', false, next); } catch (_) { /* запасной путь ниже */ }
    if (!done || el.value.slice(start, start + next.length) !== next) {
      el.setRangeText(next, start, end, 'select');
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: next }));
    }
    info.start = start; info.end = start + next.length; info.text = next;
    el.setSelectionRange(info.start, info.end);
    return true;
  }

  function replaceInRange(info, raw, to) {
    const hits = wordHits(info.range, raw);
    if (!hits.length) return false;
    const sel = window.getSelection();
    for (const h of hits.reverse()) {
      if (info.kind === 'editable') {
        const r = document.createRange();
        r.setStart(h.node, h.start); r.setEnd(h.node, h.end);
        sel.removeAllRanges(); sel.addRange(r);
        let done = false;
        try { done = document.execCommand('insertText', false, to); } catch (_) { /* ниже */ }
        if (!done) h.node.replaceData(h.start, raw.length, to);
      } else {
        h.node.replaceData(h.start, raw.length, to); // правим только текст, разметка страницы остаётся
      }
    }
    if (info.kind === 'editable') { try { sel.removeAllRanges(); sel.addRange(info.range); } catch (_) { /* не критично */ } }
    return true;
  }

  async function applyReplacement(row, to) {
    const info = state && state.info;
    if (!info) return;
    let ok = false;
    try { ok = info.kind === 'field' ? replaceInField(info, row.raw, to) : replaceInRange(info, row.raw, to); } catch (_) { ok = false; }
    if (!ok) {
      try { await navigator.clipboard.writeText(to); flash('Не удалось заменить на странице — слово скопировано'); } catch (_) { flash('Не удалось заменить слово'); }
      return;
    }
    if (info.kind !== 'field') info.text = info.range.toString().slice(0, MAX_TEXT);
    state.sig = sigOf(info);
    dropRow(row);
  }

  // ---------- окно ----------
  const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",Arial,sans-serif}
.card{--bg:#fff;--fg:#1c2128;--muted:#667085;--line:#e4e7ec;--ok:#15803d;--bad:#c62828;--chip:#eef2ff;--chip-h:#dbe4ff;--chip-fg:#1e3a8a;--ghost-h:#f2f4f7;--shadow:0 10px 30px rgba(16,24,40,.22);
  min-width:190px;max-width:min(360px,92vw);background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);font-size:14px;line-height:1.4;padding:4px;user-select:none;-webkit-user-select:none}
.card[data-theme=dark]{--bg:#1f2430;--fg:#e8eaf0;--muted:#9aa3b2;--line:#323a4a;--ok:#4ade80;--bad:#ff7b72;--chip:#2c3a63;--chip-h:#3a4b80;--chip-fg:#d6e0ff;--ghost-h:#2a3142;--shadow:0 10px 30px rgba(0,0,0,.55)}
@media (prefers-color-scheme:dark){.card[data-theme=auto]{--bg:#1f2430;--fg:#e8eaf0;--muted:#9aa3b2;--line:#323a4a;--ok:#4ade80;--bad:#ff7b72;--chip:#2c3a63;--chip-h:#3a4b80;--chip-fg:#d6e0ff;--ghost-h:#2a3142;--shadow:0 10px 30px rgba(0,0,0,.55)}}
.list{max-height:290px;overflow:auto}
.row{padding:7px 8px}
.row+.row{border-top:1px solid var(--line)}
.head{display:flex;align-items:baseline;gap:7px}
.mark{font-weight:700;flex:none}
.mark.ok{color:var(--ok)}.mark.bad{color:var(--bad)}
.word{font-weight:600;overflow-wrap:anywhere}
.row.bad .word{text-decoration:underline wavy var(--bad);text-underline-offset:3px;text-decoration-thickness:1px}
.sugs{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px;align-items:center}
.chip,.ghost{all:unset;cursor:pointer;border-radius:8px;padding:3px 10px;font-size:13.5px;line-height:1.5;font-family:inherit}
.chip{background:var(--chip);color:var(--chip-fg);font-weight:600}
.chip:hover{background:var(--chip-h)}
.ghost{color:var(--muted);padding:3px 8px;font-size:12.5px}
.ghost:hover{background:var(--ghost-h);color:var(--fg)}
.hint{color:var(--muted);font-size:12.5px}
.foot{padding:5px 8px 4px;color:var(--muted);font-size:12px;border-top:1px solid var(--line)}
.foot:empty{display:none}
.summary{padding:8px;display:flex;gap:7px;align-items:baseline}
`;

  function applyStyles(shadow) {
    try { // стили «конструктором» не блокируются CSP страницы
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      shadow.adoptedStyleSheets = [sheet];
      if (shadow.adoptedStyleSheets.length) return;
    } catch (_) { /* пробуем обычный <style> */ }
    const st = document.createElement('style');
    st.textContent = CSS;
    shadow.appendChild(st);
  }

  function applyTheme() {
    if (ui) ui.card.dataset.theme = settings.theme || 'auto';
  }

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function removePopup() {
    runCounter++; // устаревшие ответы больше не нужны
    if (host) { try { host.hidePopover(); } catch (_) { /* не popover */ } host.remove(); host = null; }
    ui = null;
    state = null;
  }

  function createHost() {
    host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;inset:auto;margin:0;padding:0;border:0;background:none;overflow:visible;z-index:2147483647;left:0;top:0';
    try { host.popover = 'manual'; } catch (_) { /* старый движок */ }
    const shadow = host.attachShadow({ mode: 'closed' });
    applyStyles(shadow);
    const card = el('div', 'card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Проверка правописания');
    card.dataset.theme = settings.theme || 'auto';
    card.append(el('div', 'list'), el('div', 'foot'));
    shadow.appendChild(card);
    host.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); }); // не терять выделение
    document.documentElement.appendChild(host);
    try { host.showPopover(); } catch (_) { /* без верхнего слоя */ }
    ui = { card, list: card.firstChild, foot: card.lastChild };
    return ui;
  }

  const parts = () => ui;

  function place(anchor) {
    const { card } = parts();
    const m = 8;
    const w = card.offsetWidth, h = card.offsetHeight;
    let left = Math.min(Math.max(m, anchor.left), Math.max(m, innerWidth - w - m));
    let top = anchor.bottom + 6;
    if (top + h > innerHeight - m) top = Math.max(m, anchor.top - h - 6);
    host.style.left = left + 'px';
    host.style.top = top + 'px';
  }

  function anchorFor(info) {
    if (pointer) return { left: pointer.x - 20, top: pointer.y - 8, bottom: pointer.y + 14 };
    let r;
    if (info.kind === 'field') r = info.el.getBoundingClientRect();
    else {
      const rects = info.range.getClientRects();
      r = rects.length ? rects[rects.length - 1] : info.range.getBoundingClientRect();
    }
    return { left: r.left, top: r.top, bottom: r.bottom };
  }

  function flash(msg) {
    if (!host) return;
    const { foot } = parts();
    foot.textContent = msg;
  }

  function dropRow(row) {
    row.node.remove();
    state.rows = state.rows.filter((r) => r !== row);
    if (!state.rows.length) {
      const { list, foot } = parts();
      if (!list.children.length) removePopup();
      else foot.textContent = '';
    } else place(state.anchor);
  }

  function renderRow(res) {
    const row = { raw: res.raw, word: res.word, ok: res.ok, node: el('div', 'row ' + (res.ok ? 'ok' : 'bad')) };
    const head = el('div', 'head');
    head.append(el('span', 'mark ' + (res.ok ? 'ok' : 'bad'), res.ok ? '✓' : '✗'), el('span', 'word', res.raw));
    row.node.appendChild(head);
    if (!res.ok) {
      row.sugs = el('div', 'sugs');
      row.sugs.appendChild(el('span', 'hint', 'подбираю варианты…'));
      row.node.appendChild(row.sugs);
    }
    return row;
  }

  function fillSuggestions(row, list) {
    row.sugs.textContent = '';
    if (!list.length) row.sugs.appendChild(el('span', 'hint', 'вариантов нет'));
    for (const s of list) {
      const b = el('button', 'chip', s);
      b.type = 'button';
      b.addEventListener('click', () => applyReplacement(row, s));
      row.sugs.appendChild(b);
    }
    const add = el('button', 'ghost', '＋ в словарь');
    add.type = 'button';
    add.title = 'Больше не считать ошибкой';
    add.addEventListener('click', async () => {
      await send({ type: 'addWord', word: row.word });
      dropRow(row);
      flash('Добавлено в личный словарь');
    });
    row.sugs.appendChild(add);
  }

  async function run(info) {
    try { await runInner(info); } catch (e) {
      console.error('[ru-spellcheck]', e);
      if (ui) ui.foot.textContent = 'Ошибка: ' + (e && e.message ? e.message : e);
    }
  }

  async function runInner(info) {
    const sig = sigOf(info);
    if (host && state && state.sig === sig) return; // то же выделение — окно не трогаем
    const runId = ++runCounter;
    const res = await send({ type: 'check', text: info.text });
    if (runId !== runCounter || !res || res.disabled || !res.results || !res.results.length) return;

    if (host) { host.remove(); host = null; ui = null; }
    createHost();
    state = { info, sig, runId, rows: [], anchor: null };
    const bad = res.results.filter((r) => !r.ok);
    const okCount = res.results.length - bad.length;

    if (!bad.length) {
      if (res.results.length <= 3) {
        for (const r of res.results) { const row = renderRow(r); state.rows.push(row); ui.list.appendChild(row.node); }
      } else {
        const s = el('div', 'summary');
        s.append(el('span', 'mark ok', '✓'), el('span', '', `Ошибок не найдено (слов: ${res.total})`));
        ui.list.appendChild(s);
      }
    } else {
      for (const r of bad) { const row = renderRow(r); state.rows.push(row); ui.list.appendChild(row.node); }
      const parts_ = [];
      if (okCount) parts_.push(`верно: ${okCount}`);
      if (res.total > res.shown) parts_.push(`проверено ${res.shown} из ${res.total} слов`);
      ui.foot.textContent = parts_.join(' · ');
    }
    state.anchor = anchorFor(info);
    place(state.anchor);

    for (const row of [...state.rows]) { // подсказки подтягиваем по очереди
      if (row.ok) continue;
      const r = await send({ type: 'suggest', word: row.word });
      if (runId !== runCounter) return;
      if (row.node.isConnected) fillSuggestions(row, (r && r.suggestions) || []);
      place(state.anchor);
    }
  }

  // ---------- запуск ----------
  function onSelect() {
    if (!autoActive()) return;
    const info = getInfo();
    if (!info) { if (host) removePopup(); return; }
    run(info);
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(onSelect, 20); };
  const inPopup = (e) => host && e.composedPath && e.composedPath().includes(host);

  document.addEventListener('mouseup', (e) => {
    if (inPopup(e)) return;
    pointer = { x: e.clientX, y: e.clientY };
    schedule();
  }, true);

  document.addEventListener('keyup', (e) => {
    const nav = /^(Shift|Arrow\w+|Home|End|PageUp|PageDown)$/.test(e.key) || ((e.ctrlKey || e.metaKey) && e.code === 'KeyA');
    if (!nav) return;
    pointer = null;
    schedule();
  }, true);

  document.addEventListener('mousedown', (e) => { if (host && !inPopup(e)) removePopup(); }, true);
  document.addEventListener('keydown', (e) => {
    if (!host) return;
    if (e.key === 'Escape') { removePopup(); return; }
    if (!/^(Shift|Control|Alt|Meta|Arrow\w+|Home|End|PageUp|PageDown)$/.test(e.key) && !((e.ctrlKey || e.metaKey) && e.code === 'KeyA')) removePopup();
  }, true);
  window.addEventListener('scroll', (e) => { if (host && e.target !== host) removePopup(); }, { capture: true, passive: true });
  window.addEventListener('resize', () => { if (host) removePopup(); });
  window.addEventListener('pagehide', removePopup);

  // ручная проверка: горячая клавиша или пункт контекстного меню
  api.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== 'check-selection' || !settings.enabled) return;
    const info = getInfo();
    if (!info) return;
    pointer = null;
    run(info);
  });
})();

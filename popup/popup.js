import { loadSettings, saveSettings, normalizeSite, siteMatches } from '../src/settings.js';

const api = globalThis.browser ?? globalThis.chrome;
const $ = (s) => document.querySelector(s);
let settings = await loadSettings();
document.documentElement.dataset.theme = settings.theme;
$('#enabled').checked = settings.enabled;
$('#enabled').onchange = async (e) => { settings = await saveSettings({ enabled: e.target.checked }); };

let host = '';
try {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  const u = new URL(tab.url);
  if (/^https?:$/.test(u.protocol)) host = normalizeSite(u.hostname);
} catch { /* служебная страница */ }

if (!host) {
  $('#siteName').textContent = 'недоступно на этой странице';
  $('#site').disabled = true;
} else {
  $('#siteName').textContent = host;
  $('#site').checked = !siteMatches(host, settings.disabledSites);
  $('#site').onchange = async (e) => {
    const rest = settings.disabledSites.filter((d) => d !== host && !host.endsWith('.' + d));
    settings = await saveSettings({ disabledSites: e.target.checked ? rest : [...rest, host] });
  };
}
$('#options').onclick = () => { api.runtime.openOptionsPage(); window.close(); };

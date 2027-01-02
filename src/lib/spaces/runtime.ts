import { buildSpaceCsp } from './security';
import type { SpaceFiles, SpaceManifest } from './types';

export interface SpaceThemePalette {
  bg: string;
  surface: string;
  elevated: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  accentInk: string;
  success: string;
  mode: 'dark' | 'light';
}

export function readActiveThemePalette(): SpaceThemePalette {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      bg: '#0D1117',
      surface: '#161B22',
      elevated: '#1F2937',
      text: '#F0F6FC',
      muted: '#8B949E',
      border: 'rgba(240, 246, 252, 0.1)',
      accent: '#00F2FE',
      accentInk: '#0D1117',
      success: '#10B981',
      mode: 'dark',
    };
  }
  const styles = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  const isDark = document.documentElement.classList.contains('dark');
  return {
    bg: pick('--bg-canvas', '#0D1117'),
    surface: pick('--bg-surface', '#161B22'),
    elevated: pick('--bg-elevated', '#1F2937'),
    text: pick('--text-primary', '#F0F6FC'),
    muted: pick('--text-secondary', '#8B949E'),
    border: pick('--border-subtle', 'rgba(240, 246, 252, 0.1)'),
    accent: pick('--accent-primary', '#00F2FE'),
    accentInk: pick('--accent-primary-ink', '#0D1117'),
    success: pick('--accent-secondary', '#10B981'),
    mode: isDark ? 'dark' : 'light',
  };
}

function escapeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export function stripUnsafeOuterTags(html: string): string {
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let body = bodyMatch ? bodyMatch[1] : html;
  body = body
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<\/?(?:html|head|body)[^>]*>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<link[^>]*>/gi, '')
    .replace(/<meta[^>]*>/gi, '');
  return body.trim();
}

export function buildSandboxedSpaceSrcDoc(input: {
  files: SpaceFiles;
  manifest: SpaceManifest;
  sessionToken: string;
  theme: SpaceThemePalette;
}): string {
  const { files, manifest, sessionToken, theme } = input;
  const csp = buildSpaceCsp();
  const safeBody = stripUnsafeOuterTags(files['index.html']);
  const safeCss = (files['style.css'] || '').replace(/<\/style>/gi, '');
  const safeJs = (files['app.js'] || '').replace(/<\/script>/gi, '<\\/script>');
  const metaJson = escapeJsonForScript({
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    permissions: manifest.permissions,
  });
  const tokenJson = escapeJsonForScript(sessionToken);

  return `<!DOCTYPE html>
<html lang="en" data-mode="${theme.mode}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<title>${manifest.name.replace(/[<>&"']/g, '')}</title>
<style>
:root {
  --bg: ${theme.bg};
  --surface: ${theme.surface};
  --elevated: ${theme.elevated};
  --text: ${theme.text};
  --muted: ${theme.muted};
  --border: ${theme.border};
  --accent: ${theme.accent};
  --accent-ink: ${theme.accentInk};
  --success: ${theme.success};
  color-scheme: ${theme.mode};
}
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  min-height: 100%;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
button, input, textarea, select {
  font-family: inherit;
  color: inherit;
}
.gvone-runtime-error {
  margin: 16px;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.35);
  color: #f87171;
  font-size: 13px;
}
</style>
<style>
${safeCss}
</style>
</head>
<body>
${safeBody}
<script>
(function () {
  var TOKEN = ${tokenJson};
  var META = ${metaJson};
  var pending = new Map();
  var seq = 0;

  function send(action, payload) {
    return new Promise(function (resolve, reject) {
      var id = 'req_' + (++seq) + '_' + Date.now();
      var timer = setTimeout(function () {
        if (pending.has(id)) {
          pending.delete(id);
          reject(new Error('Storage request timed out'));
        }
      }, 8000);
      pending.set(id, { resolve: resolve, reject: reject, timer: timer });
      try {
        parent.postMessage({
          channel: 'gvone-space-bridge',
          token: TOKEN,
          requestId: id,
          action: action,
          payload: payload || {}
        }, '*');
      } catch (err) {
        clearTimeout(timer);
        pending.delete(id);
        reject(err);
      }
    });
  }

  window.addEventListener('message', function (event) {
    var msg = event && event.data;
    if (!msg || msg.channel !== 'gvone-space-bridge-reply' || msg.token !== TOKEN) return;
    if (msg.type === 'theme' && msg.theme) {
      var root = document.documentElement;
      root.setAttribute('data-mode', msg.theme.mode || 'dark');
      root.style.setProperty('--bg', msg.theme.bg);
      root.style.setProperty('--surface', msg.theme.surface);
      root.style.setProperty('--elevated', msg.theme.elevated);
      root.style.setProperty('--text', msg.theme.text);
      root.style.setProperty('--muted', msg.theme.muted);
      root.style.setProperty('--border', msg.theme.border);
      root.style.setProperty('--accent', msg.theme.accent);
      root.style.setProperty('--accent-ink', msg.theme.accentInk);
      root.style.setProperty('--success', msg.theme.success);
      return;
    }
    var entry = pending.get(msg.requestId);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(msg.requestId);
    if (msg.ok) {
      entry.resolve(msg.result);
    } else {
      entry.reject(new Error(msg.error || 'Bridge request failed'));
    }
  });

  window.gvone = Object.freeze({
    meta: Object.freeze(META),
    storage: Object.freeze({
      get: function (key) { return send('storage:get', { key: String(key) }); },
      set: function (key, value) { return send('storage:set', { key: String(key), value: value }); },
      remove: function (key) { return send('storage:remove', { key: String(key) }); },
      list: function () { return send('storage:list', {}); },
      clear: function () { return send('storage:clear', {}); }
    }),
    toast: function (message) {
      try {
        parent.postMessage({
          channel: 'gvone-space-bridge',
          token: TOKEN,
          requestId: 'toast_' + Date.now(),
          action: 'ui:toast',
          payload: { message: String(message || '').slice(0, 160) }
        }, '*');
      } catch (_err) {}
    }
  });

  window.addEventListener('error', function (ev) {
    try {
      parent.postMessage({
        channel: 'gvone-space-bridge',
        token: TOKEN,
        requestId: 'err_' + Date.now(),
        action: 'runtime:error',
        payload: { message: String((ev && ev.message) || 'Runtime error').slice(0, 260) }
      }, '*');
    } catch (_err) {}
  });
})();
</script>
<script>
try {
${safeJs}
} catch (err) {
  var box = document.createElement('div');
  box.className = 'gvone-runtime-error';
  box.textContent = 'Space error: ' + (err && err.message ? err.message : String(err));
  document.body.prepend(box);
  try { window.gvone.toast('Runtime error in Space'); } catch (_e) {}
}
</script>
</body>
</html>`;
}

import type { SpaceCategory, SpaceFiles, SpaceManifest, SpaceMetadataFile } from './types';

export interface SpaceStarterTemplate {
  id: string;
  name: string;
  description: string;
  category: SpaceCategory;
  tags: string[];
  buildFiles: (spaceId: string, customName?: string) => SpaceFiles;
}

function makeManifestJson(
  spaceId: string,
  name: string,
  description: string,
  category: SpaceCategory
): string {
  const manifest: SpaceManifest = {
    id: spaceId,
    name,
    version: '1.0.0',
    entry: 'index.html',
    permissions: ['storage'],
    storage: { type: 'indexeddb' },
    runtime: 'gvone-spaces',
    category,
    description,
  };
  return JSON.stringify(manifest, null, 2);
}

function makeMetadataJson(
  name: string,
  description: string,
  category: SpaceCategory,
  tags: string[]
): string {
  const now = new Date().toISOString();
  const meta: SpaceMetadataFile = {
    title: name,
    description,
    category,
    author: 'GVONE Spaces',
    tags,
    createdAt: now,
    updatedAt: now,
  };
  return JSON.stringify(meta, null, 2);
}

export const SPACE_STARTER_TEMPLATES: SpaceStarterTemplate[] = [
  {
    id: 'notes-workspace',
    name: 'My Notes',
    description: 'Clean notes workspace with folders, tags, instant search, and offline persistence.',
    category: 'notes',
    tags: ['notes', 'folders', 'search'],
    buildFiles(spaceId, customName) {
      const name = customName?.trim() || 'My Notes';
      const desc = 'Notes workspace with folders, tags, and instant search.';
      return {
        'manifest.json': makeManifestJson(spaceId, name, desc, 'notes'),
        'data-schema.json': JSON.stringify(
          {
            keys: {
              notes: 'Array<{ id, title, folder, tags: string[], body, updatedAt }>',
            },
          },
          null,
          2
        ),
        'metadata.json': makeMetadataJson(name, desc, 'notes', ['notes', 'folders', 'search']),
        'index.html': `<div class="shell">
  <aside class="sidebar">
    <div class="brand">
      <h1>${escapeHtml(name)}</h1>
      <button id="newBtn" class="btn-primary" type="button">+ New</button>
    </div>
    <input id="search" class="input" type="search" placeholder="Search notes..." />
    <div id="folders" class="folder-list"></div>
    <div id="noteList" class="note-list"></div>
  </aside>
  <main class="editor">
    <div class="editor-top">
      <input id="noteTitle" class="title-input" placeholder="Untitled note" />
      <button id="deleteBtn" class="btn-danger" type="button">Delete</button>
    </div>
    <div class="meta-row">
      <input id="noteFolder" class="input small" placeholder="Folder (e.g. Study)" />
      <input id="noteTags" class="input small" placeholder="Tags (comma separated)" />
      <span id="saveState" class="save-state">Saved</span>
    </div>
    <textarea id="noteBody" class="body-input" placeholder="Write your thoughts here..."></textarea>
  </main>
</div>`,
        'style.css': `.shell {
  display: grid;
  grid-template-columns: 270px 1fr;
  min-height: 100vh;
}
.sidebar {
  background: var(--surface);
  border-right: 1px solid var(--border);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.brand h1 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}
.input {
  width: 100%;
  background: var(--elevated);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 13px;
  outline: none;
}
.input:focus { border-color: var(--accent); }
.input.small { padding: 6px 9px; font-size: 12px; }
.btn-primary {
  background: var(--accent);
  color: var(--accent-ink);
  border: none;
  border-radius: 8px;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.btn-danger {
  background: transparent;
  color: #f87171;
  border: 1px solid rgba(248, 113, 113, 0.35);
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 12px;
  cursor: pointer;
}
.folder-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.folder-btn {
  background: transparent;
  border: 1px solid var(--border);
  color: var(--muted);
  border-radius: 7px;
  padding: 4px 8px;
  font-size: 11px;
  cursor: pointer;
}
.folder-btn.active {
  background: var(--elevated);
  color: var(--text);
  border-color: var(--accent);
}
.note-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
}
.note-item {
  width: 100%;
  text-align: left;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 9px;
  padding: 9px 10px;
  cursor: pointer;
}
.note-item:hover { background: var(--elevated); }
.note-item.active {
  background: var(--elevated);
  border-color: var(--border);
}
.note-item-title { font-size: 13px; font-weight: 600; margin-bottom: 2px; }
.note-item-meta { font-size: 11px; color: var(--muted); }
.editor {
  display: flex;
  flex-direction: column;
  padding: 20px 24px;
  gap: 12px;
}
.editor-top {
  display: flex;
  align-items: center;
  gap: 12px;
}
.title-input {
  flex: 1;
  background: transparent;
  border: none;
  font-size: 22px;
  font-weight: 700;
  outline: none;
}
.meta-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.meta-row .input.small { max-width: 190px; }
.save-state { font-size: 11px; color: var(--success); margin-left: auto; }
.body-input {
  flex: 1;
  min-height: 360px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px;
  font-size: 14px;
  line-height: 1.65;
  resize: none;
  outline: none;
}
.body-input:focus { border-color: var(--accent); }
@media (max-width: 720px) {
  .shell { grid-template-columns: 1fr; }
  .sidebar { border-right: none; border-bottom: 1px solid var(--border); }
  .note-list { max-height: 180px; }
}`,
        'app.js': `const STORE_KEY = 'notes';
const SEED = [
  {
    id: 'n1',
    title: 'Anatomy revision',
    folder: 'Important Notes',
    tags: ['study', 'exam'],
    body: 'Focus on cranial nerves, brachial plexus branches, and cardiac cycle pressure curves.',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'n2',
    title: 'Product ideas',
    folder: 'Personal',
    tags: ['ideas'],
    body: '1. Offline study flashcards\n2. Weekly habit streaks\n3. Monthly expense summary',
    updatedAt: new Date(Date.now() - 86400000).toISOString()
  }
];

let notes = [];
let activeId = null;
let folderFilter = 'All';
let searchQuery = '';
let saveTimer = null;

const el = (id) => document.getElementById(id);

function formatDate(iso) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function getFiltered() {
  const q = searchQuery.toLowerCase();
  return notes
    .filter((n) => folderFilter === 'All' || (n.folder || 'General') === folderFilter)
    .filter((n) => !q || (n.title + ' ' + n.body + ' ' + (n.tags || []).join(' ')).toLowerCase().includes(q))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function renderFolders() {
  const set = new Set(['All']);
  notes.forEach((n) => set.add(n.folder || 'General'));
  const box = el('folders');
  box.innerHTML = '';
  Array.from(set).forEach((name) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'folder-btn' + (folderFilter === name ? ' active' : '');
    b.textContent = name;
    b.onclick = () => { folderFilter = name; render(); };
    box.appendChild(b);
  });
}

function renderList() {
  const list = getFiltered();
  const box = el('noteList');
  box.innerHTML = '';
  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'note-item-meta';
    empty.style.padding = '8px 2px';
    empty.textContent = 'No matching notes.';
    box.appendChild(empty);
    return;
  }
  list.forEach((note) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'note-item' + (note.id === activeId ? ' active' : '');
    btn.innerHTML = '';
    const t = document.createElement('div');
    t.className = 'note-item-title';
    t.textContent = note.title || 'Untitled note';
    const m = document.createElement('div');
    m.className = 'note-item-meta';
    m.textContent = (note.folder || 'General') + ' · ' + formatDate(note.updatedAt);
    btn.appendChild(t);
    btn.appendChild(m);
    btn.onclick = () => { activeId = note.id; syncEditor(); renderList(); };
    box.appendChild(btn);
  });
}

function syncEditor() {
  const note = notes.find((n) => n.id === activeId);
  el('noteTitle').value = note ? note.title : '';
  el('noteFolder').value = note ? note.folder || '' : '';
  el('noteTags').value = note ? (note.tags || []).join(', ') : '';
  el('noteBody').value = note ? note.body : '';
  el('deleteBtn').disabled = !note;
}

function render() {
  renderFolders();
  renderList();
  syncEditor();
}

async function persist() {
  el('saveState').textContent = 'Saving...';
  await window.gvone.storage.set(STORE_KEY, notes);
  el('saveState').textContent = 'Saved';
}

function scheduleSave() {
  const note = notes.find((n) => n.id === activeId);
  if (!note) return;
  note.title = el('noteTitle').value;
  note.folder = el('noteFolder').value.trim() || 'General';
  note.tags = el('noteTags').value.split(',').map((s) => s.trim()).filter(Boolean);
  note.body = el('noteBody').value;
  note.updatedAt = new Date().toISOString();
  renderFolders();
  renderList();
  el('saveState').textContent = 'Saving...';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 260);
}

el('search').addEventListener('input', (e) => {
  searchQuery = e.target.value;
  renderList();
});

['noteTitle', 'noteFolder', 'noteTags', 'noteBody'].forEach((id) => {
  el(id).addEventListener('input', scheduleSave);
});

el('newBtn').addEventListener('click', async () => {
  const note = {
    id: 'n_' + Date.now(),
    title: 'New note',
    folder: folderFilter === 'All' ? 'General' : folderFilter,
    tags: [],
    body: '',
    updatedAt: new Date().toISOString()
  };
  notes.unshift(note);
  activeId = note.id;
  render();
  await persist();
  el('noteTitle').focus();
});

el('deleteBtn').addEventListener('click', async () => {
  if (!activeId) return;
  notes = notes.filter((n) => n.id !== activeId);
  activeId = notes[0] ? notes[0].id : null;
  render();
  await persist();
  window.gvone.toast('Note deleted');
});

(async () => {
  const saved = await window.gvone.storage.get(STORE_KEY);
  notes = Array.isArray(saved) && saved.length ? saved : SEED;
  if (!saved) await window.gvone.storage.set(STORE_KEY, notes);
  activeId = notes[0] ? notes[0].id : null;
  render();
})();`,
      };
    },
  },
  {
    id: 'habit-tracker',
    name: 'Habit Tracker',
    description: 'Daily habits with streak counts, check-ins, and weekly progress saved locally.',
    category: 'productivity',
    tags: ['habits', 'streaks', 'daily'],
    buildFiles(spaceId, customName) {
      const name = customName?.trim() || 'Habit Tracker';
      const desc = 'Daily habits with streaks and check-ins.';
      return {
        'manifest.json': makeManifestJson(spaceId, name, desc, 'productivity'),
        'data-schema.json': JSON.stringify(
          { keys: { habits: 'Array<{ id, title, category, logs: Record<YYYY-MM-DD, boolean> }>' } },
          null,
          2
        ),
        'metadata.json': makeMetadataJson(name, desc, 'productivity', ['habits', 'streaks']),
        'index.html': `<div class="wrap">
  <header class="head">
    <div>
      <h1>${escapeHtml(name)}</h1>
      <p id="summary" class="sub">Loading habits...</p>
    </div>
    <div id="todayLabel" class="today"></div>
  </header>
  <form id="addForm" class="add-row">
    <input id="habitInput" class="input" placeholder="Add a daily habit (e.g. Read 20 mins)" required />
    <button class="btn-primary" type="submit">Add</button>
  </form>
  <div id="habitList" class="list"></div>
</div>`,
        'style.css': `.wrap { max-width: 720px; margin: 0 auto; padding: 20px 16px; display: flex; flex-direction: column; gap: 16px; }
.head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
h1 { margin: 0; font-size: 22px; }
.sub { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
.today { font-size: 12px; color: var(--accent); font-weight: 600; }
.add-row { display: flex; gap: 8px; }
.input { flex: 1; background: var(--surface); border: 1px solid var(--border); border-radius: 9px; padding: 10px 12px; font-size: 13px; outline: none; }
.input:focus { border-color: var(--accent); }
.btn-primary { background: var(--accent); color: var(--accent-ink); border: none; border-radius: 9px; padding: 0 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
.list { display: flex; flex-direction: column; gap: 10px; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px; display: flex; align-items: center; gap: 12px; }
.check { width: 28px; height: 28px; border-radius: 8px; border: 1px solid var(--border); background: var(--elevated); color: var(--accent-ink); font-weight: 700; cursor: pointer; flex-shrink: 0; }
.check.done { background: var(--success); border-color: var(--success); color: #052e16; }
.info { flex: 1; min-width: 0; }
.title { font-size: 14px; font-weight: 600; }
.days { display: flex; gap: 4px; margin-top: 6px; }
.day-dot { width: 22px; height: 22px; border-radius: 6px; font-size: 10px; display: flex; align-items: center; justify-content: center; background: var(--elevated); color: var(--muted); }
.day-dot.on { background: var(--success); color: #052e16; font-weight: 700; }
.streak { font-size: 12px; color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.del { background: transparent; border: none; color: var(--muted); cursor: pointer; font-size: 16px; padding: 4px 6px; }`,
        'app.js': `const KEY = 'habits';
const todayKey = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return d.toISOString().slice(0, 10);
};
const SEED = [
  { id: 'h1', title: 'Morning hydration', logs: { [todayKey(0)]: true, [todayKey(1)]: true } },
  { id: 'h2', title: '30 min deep study', logs: { [todayKey(1)]: true, [todayKey(2)]: true } },
  { id: 'h3', title: 'Evening walk', logs: {} }
];
let habits = [];

function calcStreak(logs) {
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    if (logs && logs[todayKey(i)]) streak++;
    else if (i === 0) continue;
    else break;
  }
  return streak;
}

async function save() {
  await window.gvone.storage.set(KEY, habits);
}

function render() {
  const t = todayKey(0);
  document.getElementById('todayLabel').textContent = new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const doneCount = habits.filter((h) => h.logs && h.logs[t]).length;
  document.getElementById('summary').textContent = doneCount + ' of ' + habits.length + ' completed today';
  const list = document.getElementById('habitList');
  list.innerHTML = '';
  habits.forEach((h) => {
    const done = Boolean(h.logs && h.logs[t]);
    const card = document.createElement('div');
    card.className = 'card';
    const chk = document.createElement('button');
    chk.type = 'button';
    chk.className = 'check' + (done ? ' done' : '');
    chk.textContent = done ? '✓' : '';
    chk.onclick = async () => {
      h.logs = h.logs || {};
      h.logs[t] = !done;
      render();
      await save();
    };
    const info = document.createElement('div');
    info.className = 'info';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = h.title;
    const days = document.createElement('div');
    days.className = 'days';
    for (let i = 6; i >= 0; i--) {
      const k = todayKey(i);
      const d = document.createElement('span');
      d.className = 'day-dot' + (h.logs && h.logs[k] ? ' on' : '');
      d.textContent = new Date(k + 'T00:00:00').toLocaleDateString([], { weekday: 'narrow' });
      days.appendChild(d);
    }
    info.appendChild(title);
    info.appendChild(days);
    const streak = document.createElement('span');
    streak.className = 'streak';
    streak.textContent = calcStreak(h.logs) + 'd streak';
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'del';
    del.textContent = '×';
    del.onclick = async () => {
      habits = habits.filter((x) => x.id !== h.id);
      render();
      await save();
    };
    card.append(chk, info, streak, del);
    list.appendChild(card);
  });
}

document.getElementById('addForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('habitInput');
  const title = input.value.trim();
  if (!title) return;
  habits.push({ id: 'h_' + Date.now(), title, logs: {} });
  input.value = '';
  render();
  await save();
  window.gvone.toast('Habit added');
});

(async () => {
  const saved = await window.gvone.storage.get(KEY);
  habits = Array.isArray(saved) && saved.length ? saved : SEED;
  if (!saved) await save();
  render();
})();`,
      };
    },
  },
  {
    id: 'expense-ledger',
    name: 'Expense Ledger',
    description: 'Track income and expenses by category with instant balance totals.',
    category: 'finance',
    tags: ['finance', 'budget', 'ledger'],
    buildFiles(spaceId, customName) {
      const name = customName?.trim() || 'Expense Ledger';
      const desc = 'Income and expense ledger with category totals.';
      return {
        'manifest.json': makeManifestJson(spaceId, name, desc, 'finance'),
        'data-schema.json': JSON.stringify(
          { keys: { entries: 'Array<{ id, title, amount, kind: "income"|"expense", category, date }>' } },
          null,
          2
        ),
        'metadata.json': makeMetadataJson(name, desc, 'finance', ['finance', 'expenses', 'budget']),
        'index.html': `<div class="wrap">
  <h1>${escapeHtml(name)}</h1>
  <div class="stats">
    <div class="stat"><span class="label">Balance</span><strong id="balance">$0.00</strong></div>
    <div class="stat"><span class="label">Income</span><strong id="income" class="pos">$0.00</strong></div>
    <div class="stat"><span class="label">Spent</span><strong id="spent" class="neg">$0.00</strong></div>
  </div>
  <form id="entryForm" class="form">
    <input id="title" class="input" placeholder="Description" required />
    <input id="amount" class="input" type="number" step="0.01" min="0.01" placeholder="Amount" required />
    <select id="kind" class="input">
      <option value="expense">Expense</option>
      <option value="income">Income</option>
    </select>
    <input id="category" class="input" placeholder="Category (Food, Bills)" />
    <button class="btn-primary" type="submit">Add</button>
  </form>
  <div id="rows" class="rows"></div>
</div>`,
        'style.css': `.wrap { max-width: 780px; margin: 0 auto; padding: 20px 16px; display: flex; flex-direction: column; gap: 16px; }
h1 { margin: 0; font-size: 22px; }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.stat { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 4px; }
.label { font-size: 11px; color: var(--muted); }
.stat strong { font-size: 20px; font-variant-numeric: tabular-nums; }
.pos { color: var(--success); }
.neg { color: #f87171; }
.form { display: grid; grid-template-columns: 2fr 1fr 1fr 1.2fr auto; gap: 8px; }
.input { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 9px 10px; font-size: 13px; outline: none; }
.btn-primary { background: var(--accent); color: var(--accent-ink); border: none; border-radius: 8px; padding: 0 16px; font-weight: 600; cursor: pointer; }
.rows { display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: var(--surface); }
.row { display: flex; align-items: center; justify-content: space-between; padding: 11px 14px; border-bottom: 1px solid var(--border); gap: 12px; }
.row:last-child { border-bottom: none; }
.row-meta { font-size: 11px; color: var(--muted); }
.row-right { display: flex; align-items: center; gap: 10px; font-variant-numeric: tabular-nums; font-weight: 600; }
.del { background: transparent; border: none; color: var(--muted); cursor: pointer; font-size: 15px; }
@media (max-width: 680px) {
  .stats { grid-template-columns: 1fr; }
  .form { grid-template-columns: 1fr 1fr; }
  .btn-primary { grid-column: span 2; height: 38px; }
}`,
        'app.js': `const KEY = 'entries';
const SEED = [
  { id: 'e1', title: 'Freelance milestone', amount: 1200, kind: 'income', category: 'Work', date: new Date().toISOString().slice(0, 10) },
  { id: 'e2', title: 'Groceries', amount: 84.5, kind: 'expense', category: 'Food', date: new Date().toISOString().slice(0, 10) }
];
let entries = [];
const fmt = (n) => '$' + Math.abs(n).toFixed(2);

async function save() { await window.gvone.storage.set(KEY, entries); }

function render() {
  const income = entries.filter((e) => e.kind === 'income').reduce((a, b) => a + b.amount, 0);
  const spent = entries.filter((e) => e.kind === 'expense').reduce((a, b) => a + b.amount, 0);
  const bal = income - spent;
  document.getElementById('balance').textContent = (bal < 0 ? '-' : '') + fmt(bal);
  document.getElementById('income').textContent = '+' + fmt(income);
  document.getElementById('spent').textContent = '-' + fmt(spent);

  const box = document.getElementById('rows');
  box.innerHTML = '';
  if (!entries.length) {
    box.innerHTML = '<div class="row"><span class="row-meta">No entries yet. Add your first transaction above.</span></div>';
    return;
  }
  entries.forEach((e) => {
    const row = document.createElement('div');
    row.className = 'row';
    const left = document.createElement('div');
    const title = document.createElement('div');
    title.textContent = e.title;
    const meta = document.createElement('div');
    meta.className = 'row-meta';
    meta.textContent = (e.category || 'General') + ' · ' + e.date;
    left.append(title, meta);
    const right = document.createElement('div');
    right.className = 'row-right';
    const amt = document.createElement('span');
    amt.className = e.kind === 'income' ? 'pos' : 'neg';
    amt.textContent = (e.kind === 'income' ? '+' : '-') + fmt(e.amount);
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'del';
    del.textContent = '×';
    del.onclick = async () => { entries = entries.filter((x) => x.id !== e.id); render(); await save(); };
    right.append(amt, del);
    row.append(left, right);
    box.appendChild(row);
  });
}

document.getElementById('entryForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const title = document.getElementById('title').value.trim();
  const amount = parseFloat(document.getElementById('amount').value);
  if (!title || !Number.isFinite(amount) || amount <= 0) return;
  entries.unshift({
    id: 'e_' + Date.now(),
    title,
    amount,
    kind: document.getElementById('kind').value,
    category: document.getElementById('category').value.trim() || 'General',
    date: new Date().toISOString().slice(0, 10)
  });
  document.getElementById('title').value = '';
  document.getElementById('amount').value = '';
  render();
  await save();
  window.gvone.toast('Entry added');
});

(async () => {
  const saved = await window.gvone.storage.get(KEY);
  entries = Array.isArray(saved) && saved.length ? saved : SEED;
  if (!saved) await save();
  render();
})();`,
      };
    },
  },
  {
    id: 'study-flashcards',
    name: 'Study Flashcards',
    description: 'Active-recall flashcard deck with flip animation and custom card creation.',
    category: 'study',
    tags: ['study', 'flashcards', 'revision'],
    buildFiles(spaceId, customName) {
      const name = customName?.trim() || 'Study Flashcards';
      const desc = 'Active-recall flashcard deck with offline storage.';
      return {
        'manifest.json': makeManifestJson(spaceId, name, desc, 'study'),
        'data-schema.json': JSON.stringify(
          { keys: { cards: 'Array<{ id, front, back, deck }>' } },
          null,
          2
        ),
        'metadata.json': makeMetadataJson(name, desc, 'study', ['study', 'flashcards']),
        'index.html': `<div class="wrap">
  <header class="head">
    <h1>${escapeHtml(name)}</h1>
    <span id="counter" class="counter">0 / 0</span>
  </header>
  <button id="card" class="card" type="button">
    <span id="sideLabel" class="side">Question</span>
    <div id="cardText" class="card-text">Tap to flip</div>
  </button>
  <div class="controls">
    <button id="prevBtn" class="btn" type="button">Previous</button>
    <button id="flipBtn" class="btn-primary" type="button">Flip</button>
    <button id="nextBtn" class="btn" type="button">Next</button>
  </div>
  <form id="addForm" class="add-box">
    <input id="frontInput" class="input" placeholder="Question / Front" required />
    <input id="backInput" class="input" placeholder="Answer / Back" required />
    <button class="btn" type="submit">Add card</button>
  </form>
</div>`,
        'style.css': `.wrap { max-width: 640px; margin: 0 auto; padding: 20px 16px; display: flex; flex-direction: column; gap: 14px; }
.head { display: flex; justify-content: space-between; align-items: center; }
h1 { margin: 0; font-size: 20px; }
.counter { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
.card { min-height: 220px; width: 100%; background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 28px; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 12px; cursor: pointer; text-align: center; }
.card:hover { border-color: var(--accent); }
.side { font-size: 11px; color: var(--accent); font-weight: 600; }
.card-text { font-size: 19px; font-weight: 600; line-height: 1.45; }
.controls { display: grid; grid-template-columns: 1fr 1.2fr 1fr; gap: 8px; }
.btn, .btn-primary { height: 40px; border-radius: 9px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid var(--border); background: var(--elevated); }
.btn-primary { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
.add-box { display: grid; grid-template-columns: 1fr 1fr auto; gap: 8px; margin-top: 8px; }
.input { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 9px 10px; font-size: 13px; outline: none; }
@media (max-width: 600px) { .add-box { grid-template-columns: 1fr; } }`,
        'app.js': `const KEY = 'cards';
const SEED = [
  { id: 'c1', front: 'What is the primary pacemaker of the heart?', back: 'The Sinoatrial (SA) node in the right atrium.' },
  { id: 'c2', front: 'What does REST stand for?', back: 'Representational State Transfer.' }
];
let cards = [];
let idx = 0;
let flipped = false;

function render() {
  const c = cards[idx];
  document.getElementById('counter').textContent = cards.length ? (idx + 1) + ' / ' + cards.length : '0 / 0';
  document.getElementById('sideLabel').textContent = flipped ? 'Answer' : 'Question';
  document.getElementById('cardText').textContent = c ? (flipped ? c.back : c.front) : 'Add your first flashcard below.';
}

const toggleFlip = () => { flipped = !flipped; render(); };
document.getElementById('card').onclick = toggleFlip;
document.getElementById('flipBtn').onclick = toggleFlip;
document.getElementById('prevBtn').onclick = () => { if (!cards.length) return; idx = (idx - 1 + cards.length) % cards.length; flipped = false; render(); };
document.getElementById('nextBtn').onclick = () => { if (!cards.length) return; idx = (idx + 1) % cards.length; flipped = false; render(); };

document.getElementById('addForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const front = document.getElementById('frontInput').value.trim();
  const back = document.getElementById('backInput').value.trim();
  if (!front || !back) return;
  cards.push({ id: 'c_' + Date.now(), front, back });
  idx = cards.length - 1;
  flipped = false;
  document.getElementById('frontInput').value = '';
  document.getElementById('backInput').value = '';
  await window.gvone.storage.set(KEY, cards);
  render();
  window.gvone.toast('Card added');
});

(async () => {
  const saved = await window.gvone.storage.get(KEY);
  cards = Array.isArray(saved) && saved.length ? saved : SEED;
  if (!saved) await window.gvone.storage.set(KEY, cards);
  render();
})();`,
      };
    },
  },
];

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => {
    if (ch === '&') return '&amp;';
    if (ch === '<') return '&lt;';
    if (ch === '>') return '&gt;';
    if (ch === '"') return '&quot;';
    return '&#39;';
  });
}

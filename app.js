// Minimal vanilla JS client: no framework, no template, no build step.
'use strict';

// Backend origin comes from config.js (empty = same origin as this page).
const BASE = ((window.APP_CONFIG && window.APP_CONFIG.API_BASE_URL) || '').replace(/\/$/, '');
const API = `${BASE}/api/v1`;
const S = `${API}/secured`;
const state = { access: null, refresh: null, me: null, pages: {} };
const $ = (sel) => document.querySelector(sel);

// ------------------------------------------------------------------ helpers
function showMessage(text, ok = false) {
  const el = $('#message');
  el.textContent = text;
  el.className = ok ? 'ok' : '';
  clearTimeout(showMessage.t);
  showMessage.t = setTimeout(() => el.classList.add('hidden'), 4000);
}

function saveTokens(token) {
  state.access = token.access;
  state.refresh = token.refresh;
  sessionStorage.setItem('refresh', token.refresh);
}

/** fetch wrapper: JSON, bearer token, one automatic refresh on 401, uniform errors. */
async function api(path, { method = 'GET', body, retry = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.access) headers.Authorization = `Bearer ${state.access}`;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });

  if (res.status === 401 && retry && state.refresh && !path.startsWith(`${API}/auth/`)) {
    if (await tryRefresh()) return api(path, { method, body, retry: false });
    logoutLocal();
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.errors || [data.message || res.statusText]).join(', '));
  return data;
}

async function tryRefresh() {
  try {
    const data = await api(`${API}/auth/refresh`, { method: 'POST', body: { refreshToken: state.refresh }, retry: false });
    saveTokens(data.token);
    return true;
  } catch {
    return false;
  }
}

const text = (v) => document.createTextNode(v == null ? '' : String(v));
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  children.flat().forEach((c) => node.append(c instanceof Node ? c : text(c)));
  return node;
}

/** Renders a Spring-style page as a table with prev/next buttons. */
function renderPage(container, page, columns, reload) {
  const rows = page.content.map((item) => el('tr', {}, columns.map((c) => el('td', {}, c.render(item)))));
  container.replaceChildren(
    el('table', {}, el('tr', {}, columns.map((c) => el('th', {}, c.title))), rows),
    el(
      'div',
      { class: 'pager' },
      el('button', { onclick: () => reload(page.number - 1), ...(page.first ? { disabled: '' } : {}) }, 'Prev'),
      `Page ${page.number + 1} of ${Math.max(page.totalPages, 1)} (${page.totalElements} total)`,
      el('button', { onclick: () => reload(page.number + 1), ...(page.last ? { disabled: '' } : {}) }, 'Next'),
    ),
  );
}

const formData = (form) => Object.fromEntries(new FormData(form).entries());
const splitInterests = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);
const short = (s, n = 80) => (s && s.length > n ? `${s.slice(0, n)}...` : s);
const isAdmin = () => state.me && state.me.role === 'admin';
const guard = (fn) => (...args) => fn(...args).catch((e) => showMessage(e.message));

// ------------------------------------------------------------------ session
async function onLoggedIn(data) {
  saveTokens(data.token);
  state.me = data.user;
  $('#whoami').textContent = `${state.me.name} (${state.me.role})`;
  $('#auth-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');
  $('#logout-btn').classList.remove('hidden');
  document.querySelectorAll('.admin-only').forEach((b) => b.classList.toggle('hidden', !isAdmin()));
  openTab('notes');
}

function logoutLocal() {
  Object.assign(state, { access: null, refresh: null, me: null });
  sessionStorage.removeItem('refresh');
  $('#auth-view').classList.remove('hidden');
  $('#app-view').classList.add('hidden');
  $('#logout-btn').classList.add('hidden');
  $('#whoami').textContent = '';
}

$('#login-form').addEventListener('submit', guard(async (e) => {
  e.preventDefault();
  await onLoggedIn(await api(`${API}/auth/login`, { method: 'POST', body: formData(e.target) }));
}));

$('#register-form').addEventListener('submit', guard(async (e) => {
  e.preventDefault();
  const f = formData(e.target);
  await onLoggedIn(await api(`${API}/auth/register`, { method: 'POST', body: { ...f, interests: splitInterests(f.interests) } }));
}));

$('#logout-btn').addEventListener('click', async () => {
  await api(`${S}/auth/logout`, { method: 'POST' }).catch(() => null);
  logoutLocal();
});

// ------------------------------------------------------------------ tabs
const loaders = {
  notes: (p = 0) => loadMyNotes(p),
  posts: (p = 0) => loadPosts(p),
  explore: (p = 0) => loadGroups(p),
  profile: () => loadProfile(),
  'admin-users': (p = 0) => loadUsers(p),
  'admin-notes': (p = 0) => loadAllNotes(p),
};

function openTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('hidden', t.id !== `tab-${name}`));
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  guard(async () => loaders[name]())();
}
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));

// ------------------------------------------------------------------ my notes
async function loadMyNotes(page = 0) {
  const data = await api(`${S}/notes?page=${page}&size=10`);
  renderPage($('#notes-list'), data, [
    { title: 'Title', render: (n) => n.title },
    { title: 'Content', render: (n) => short(n.content) },
    { title: 'Updated', render: (n) => new Date(n.updatedAt).toLocaleString() },
    {
      title: '',
      render: (n) => [
        el('button', { onclick: () => fillNoteForm(n) }, 'Edit'),
        el('button', { onclick: guard(async () => { await api(`${S}/notes/${n.id}`, { method: 'DELETE' }); loadMyNotes(page); }) }, 'Delete'),
      ],
    },
  ], guard(loadMyNotes));
}

function fillNoteForm(n) {
  const f = $('#note-form');
  f.id.value = n.id;
  f.title.value = n.title;
  f.content.value = n.content;
}

$('#note-form').addEventListener('submit', guard(async (e) => {
  e.preventDefault();
  const { id, title, content } = formData(e.target);
  await api(id ? `${S}/notes/${id}` : `${S}/notes`, { method: id ? 'PATCH' : 'POST', body: { title, content } });
  e.target.reset();
  e.target.id.value = '';
  showMessage('Note saved', true);
  loadMyNotes();
}));
$('#note-form').addEventListener('reset', (e) => { e.target.id.value = ''; });

// ------------------------------------------------------------------ posts
async function loadPosts(page = 0) {
  const data = await api(`${S}/posts?page=${page}&size=10`);
  renderPage($('#posts-list'), data, [
    { title: 'Title', render: (p) => p.title },
    { title: 'Body', render: (p) => short(p.body) },
    { title: 'Author', render: (p) => el('button', { onclick: () => guard(loadUserPosts)(p.author) }, 'View author') },
    {
      title: '',
      render: (p) => (p.author === state.me.id
        ? el('button', { onclick: guard(async () => { await api(`${S}/posts/${p.id}`, { method: 'DELETE' }); loadPosts(page); }) }, 'Delete')
        : ''),
    },
  ], guard(loadPosts));
}

$('#post-form').addEventListener('submit', guard(async (e) => {
  e.preventDefault();
  await api(`${S}/posts`, { method: 'POST', body: formData(e.target) });
  e.target.reset();
  showMessage('Post published', true);
  loadPosts();
}));


async function loadGroups(page = 0) {
  const f = $('#group-filter');
  const interest = f.interest.value.trim();
  const membersLimit = f.membersLimit.value || 10;
  const q = `page=${page}&size=10&membersLimit=${membersLimit}${interest ? `&interest=${encodeURIComponent(interest)}` : ''}`;
  const data = await api(`${S}/users/interests/groups?${q}`);
  renderPage($('#groups-list'), data, [
    { title: 'Interest', render: (g) => g.interest },
    { title: 'Users', render: (g) => g.userCount },
    { title: 'Members (preview)', render: (g) => g.users.map((u) => el('button', { onclick: () => { openTab('posts'); guard(loadUserPosts)(u.id); } }, u.name)) },
  ], guard(loadGroups));
}

$('#group-filter').addEventListener('submit', (e) => { e.preventDefault(); guard(loadGroups)(0); });

async function loadUserPosts(userId, page = 0) {
  const data = await api(`${S}/users/${userId}/posts?page=${page}&size=5`);
  const box = $('#user-posts');
  const list = el('div');
  box.replaceChildren(
    el('h3', {}, data.user.name),
    el('p', {}, `Interests: ${data.user.interests.join(', ') || '-'}`),
    el('h4', {}, `Posts (${data.posts.totalElements})`),
    list,
  );
  renderPage(list, data.posts, [
    { title: 'Title', render: (p) => p.title },
    { title: 'Body', render: (p) => short(p.body) },
    { title: 'Created', render: (p) => new Date(p.createdAt).toLocaleString() },
  ], (p) => guard(loadUserPosts)(userId, p));
}

// ------------------------------------------------------------------ profile
async function loadProfile() {
  const me = await api(`${S}/users/me`);
  const f = $('#profile-form');
  f.name.value = me.name;
  f.interests.value = me.interests.join(', ');
}

$('#profile-form').addEventListener('submit', guard(async (e) => {
  e.preventDefault();
  const f = formData(e.target);
  state.me = await api(`${S}/users/me`, { method: 'PATCH', body: { name: f.name, interests: splitInterests(f.interests) } });
  $('#whoami').textContent = `${state.me.name} (${state.me.role})`;
  showMessage('Profile saved', true);
}));

$('#password-form').addEventListener('submit', guard(async (e) => {
  e.preventDefault();
  const data = await api(`${S}/auth/change-password`, { method: 'POST', body: formData(e.target) });
  saveTokens(data.token);
  e.target.reset();
  showMessage('Password changed, other sessions were logged out', true);
}));

// ------------------------------------------------------------------ admin
async function loadUsers(page = 0) {
  // Optional email "starts with" filter; an empty box is left out (the API rejects empty values).
  const f = $('#user-search');
  const params = new URLSearchParams({ page, size: 10 });
  if (f.email.value.trim()) params.set('email', f.email.value.trim());
  const data = await api(`${S}/admin/users?${params}`);
  renderPage($('#users-list'), data, [
    { title: 'Name', render: (u) => u.name },
    { title: 'Email', render: (u) => u.email },
    { title: 'Role', render: (u) => u.role },
    { title: 'Active', render: (u) => (u.active ? 'yes' : 'no') },
    {
      title: '',
      render: (u) => [
        el('button', { onclick: () => fillUserForm(u) }, 'Edit'),
        el('button', { onclick: () => guard(loadUserNotes)(u) }, 'Notes'),
        el('button', {
          onclick: guard(async () => {
            if (!confirm(`Delete ${u.email} and all their notes and posts?`)) return;
            await api(`${S}/admin/users/${u.id}`, { method: 'DELETE' });
            loadUsers(page);
          }),
        }, 'Delete'),
      ],
    },
  ], guard(loadUsers));
}

function fillUserForm(u) {
  const f = $('#admin-user-form');
  f.id.value = u.id;
  f.name.value = u.name;
  f.email.value = u.email;
  f.password.value = '';
  f.role.value = u.role;
  f.active.checked = u.active;
}

$('#admin-user-form').addEventListener('submit', guard(async (e) => {
  e.preventDefault();
  const f = e.target;
  const body = { name: f.name.value, email: f.email.value, role: f.role.value };
  if (f.password.value) body.password = f.password.value;
  if (f.id.value) {
    body.active = f.active.checked;
    await api(`${S}/admin/users/${f.id.value}`, { method: 'PATCH', body });
  } else {
    await api(`${S}/admin/users`, { method: 'POST', body });
  }
  f.reset();
  f.id.value = '';
  showMessage('User saved', true);
  loadUsers();
}));
$('#admin-user-form').addEventListener('reset', (e) => { e.target.id.value = ''; });

$('#user-search').addEventListener('submit', (e) => { e.preventDefault(); guard(loadUsers)(0); });
// 'reset' fires before the boxes are cleared, so reload on the next tick.
$('#user-search').addEventListener('reset', () => setTimeout(() => guard(loadUsers)(0)));

async function loadUserNotes(user, page = 0) {
  const data = await api(`${S}/admin/users/${user.id}/notes?page=${page}&size=5`);
  const list = el('div');
  $('#user-notes').replaceChildren(el('h3', {}, `Notes of ${user.email}`), list);
  renderPage(list, data, [
    { title: 'Title', render: (n) => n.title },
    { title: 'Content', render: (n) => short(n.content) },
  ], (p) => guard(loadUserNotes)(user, p));
}

async function loadAllNotes(page = 0) {
  const data = await api(`${S}/admin/notes?page=${page}&size=10`);
  renderPage($('#all-notes-list'), data, [
    { title: 'Owner id', render: (n) => n.owner },
    { title: 'Title', render: (n) => n.title },
    { title: 'Content', render: (n) => short(n.content) },
  ], guard(loadAllNotes));
}

// ------------------------------------------------------------------ boot: resume session after reload
(async () => {
  state.refresh = sessionStorage.getItem('refresh');
  if (state.refresh && (await tryRefresh())) {
    const me = await api(`${S}/users/me`).catch(() => null);
    if (me) return onLoggedIn({ token: { access: state.access, refresh: state.refresh }, user: me });
  }
  logoutLocal();
})();

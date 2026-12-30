const $ = (id) => document.getElementById(id);
let token = localStorage.getItem('token');

async function api(path, method = 'GET', body) {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (res.status === 401 && path.startsWith('/monitors')) setToken(null);
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

// textContent only, so monitor names and URLs cannot inject HTML
function el(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function setToken(value) {
  token = value;
  value ? localStorage.setItem('token', value) : localStorage.removeItem('token');
  $('auth').hidden = !!value;
  $('app').hidden = $('logout').hidden = !value;
  if (!value) $('list').replaceChildren();
}

const run = (fn) => async (...args) => {
  try { $('msg').textContent = ''; await fn(...args); } catch (err) { $('msg').textContent = err.message; }
};

async function refresh() {
  if (!token) return;
  const monitors = await api('/monitors');
  const stats = await Promise.all(monitors.map((m) => api(`/monitors/${m.id}/stats`)));
  const items = stats.map((s) => {
    const m = s.monitor;
    const li = el('li', '', m.status);
    const beats = el('div', '', 'beats');
    for (const c of [...s.recent_checks].reverse()) {
      const bar = el('i', '', c.is_up ? '' : 'bad');
      bar.title = `${c.status_code ?? c.error_type}, ${c.latency_ms} ms`;
      beats.append(bar);
    }
    const ms = (v) => (v == null ? 'n/a' : `${Math.round(v)} ms`);
    const del = el('button', 'Delete monitor');
    del.onclick = run(async () => { await api(`/monitors/${m.id}`, 'DELETE'); await refresh(); });
    li.append(el('strong', `${m.name}: ${m.status}`), el('p', m.url), beats,
      el('p', `24h uptime ${s.uptime_pct ?? 'n/a'}%, average ${ms(s.avg_latency_ms)}, p95 ${ms(s.p95_latency_ms)}`));
    const last = s.incidents[0];
    if (last) li.append(el('p', `Last incident: ${last.cause}, ${new Date(last.started_at).toLocaleString()} (${last.is_open ? 'open' : 'resolved'})`));
    li.append(del);
    return li;
  });
  $('list').replaceChildren(...(items.length ? items : [el('li', 'No monitors yet. Add one above.')]));
}

$('auth').onsubmit = run(async (e) => {
  e.preventDefault();
  const action = e.submitter?.value || 'login';
  const body = Object.fromEntries(new FormData(e.target));
  setToken((await api(`/auth/${action}`, 'POST', body)).token);
  e.target.reset();
  await refresh();
});

$('add').onsubmit = run(async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target));
  body.interval_sec = Number(body.interval_sec);
  await api('/monitors', 'POST', body);
  e.target.reset();
  await refresh();
});

$('logout').onclick = () => setToken(null);
setToken(token);
run(refresh)();
setInterval(run(refresh), 5000);

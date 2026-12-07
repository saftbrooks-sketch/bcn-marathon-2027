'use strict';
/* BCN Marathon 2027 — daily training.
   Every view reads plan.json at runtime, merged with any local overrides from the Edit screen. */

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const K = { done: 'bcn.done', notes: 'bcn.notes', over: 'bcn.overrides', seen: 'bcn.seen' };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

/* ---------- dates: 'YYYY-MM-DD' strings, arithmetic in whole UTC days (no DST surprises) ---------- */
const DAY = 864e5;
const toN = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY;
const fromN = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && fromN(toN(s)) === s;
const add = (s, n) => fromN(toN(s) + n);
const between = (a, b) => toN(b) - toN(a);
const fmt = (s, o) => new Date(toN(s) * DAY).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const localISO = () => { const d = new Date(); return fromN(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };

const forced = new URLSearchParams(location.search).get('date'); // ?date=YYYY-MM-DD pretends "today" is that date
const getToday = () => (isDate(forced) ? forced : localISO());

/* ---------- paces ---------- */
const ZONE = { easy: 'easy', 'medium-long': 'easy', long: 'easy', recovery: 'recovery', threshold: 'threshold', interval: 'interval', intervals: 'interval', fartlek: 'fartlek_on', mp: 'mp' };
const LABEL = { recovery: 'Recovery', easy: 'Easy', mp: 'Marathon pace (MP)', threshold: 'Threshold (T)', interval: 'Interval (I)', fartlek_on: 'Fartlek on' };
const TYPES = ['rest', 'easy', 'recovery', 'long', 'medium-long', 'threshold', 'intervals', 'fartlek', 'mp', 'race', 'bike'];
const MARATHON_MI = 26.2188;
const clock = (sec) => {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};
const secs = (mmss) => { const [m, s] = mmss.split(':'); return +m * 60 + +s; };
// "6:45-7:05/mi, float ~8:30" -> "4:12-4:24/km" (only the part before /mi is converted)
const kmPace = (p) => { const i = p.indexOf('/mi'); return i < 0 ? '' : p.slice(0, i).replace(/\d+:\d\d/g, (t) => clock(secs(t) / 1.609344)) + '/km'; };
const finishAt = (p) => { const m = p.match(/\d+:\d\d/); return m ? clock(secs(m[0]) * MARATHON_MI) : ''; };

function zonesFor(d) {
  const z = new Set(ZONE[d.type] ? [ZONE[d.type]] : []);
  const text = `${d.title} ${d.details}`;
  if (/\bMP\b/.test(text) || (d.type === 'race' && d.date === plan.race.date)) z.add('mp');
  if (/@ T\b/.test(text)) z.add('threshold');
  if (/@ I\b/.test(text)) z.add('interval');
  return [...z].filter((k) => plan.paces[k]);
}

/* ---------- plan + overrides ---------- */
let base = null, plan = null, byDate = {}, view = null, baseKey = '';
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i); return (h >>> 0).toString(36); };

function setPlan() {
  const o = load(K.over, {});
  plan = structuredClone(base);
  Object.assign(plan.paces, o.paces || {});
  for (const d of plan.days) if (o.days?.[d.date]) Object.assign(d, o.days[d.date]);
  byDate = Object.fromEntries(plan.days.map((d) => [d.date, d]));
}
const first = () => plan.days[0].date;
const last = () => plan.days[plan.days.length - 1].date;
const clamp = (s) => (s < first() ? first() : s > last() ? last() : s);
const weekOf = (n) => plan.weeks.find((w) => w.week === n) || {};
const daysOfWeek = (n) => plan.days.filter((d) => d.week === n);
const miles = (n) => +n.toFixed(1);
const km = (mi) => (mi * 1.609344).toFixed(1);

async function loadPlan() {
  const res = await fetch('plan.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`plan.json: HTTP ${res.status}`);
  const text = await res.text();
  const key = hash(text);
  if (key === baseKey) return false;
  const seen = localStorage.getItem(K.seen);
  base = JSON.parse(text);
  const changed = baseKey ? true : seen && seen !== key;
  baseKey = key;
  localStorage.setItem(K.seen, key);
  setPlan();
  if (changed) toast('Updated plan loaded');
  return true;
}

/* ---------- done / notes / stats ---------- */
const isDone = (date) => !!load(K.done, {})[date];
function toggleDone(date) { const d = load(K.done, {}); d[date] ? delete d[date] : (d[date] = true); save(K.done, d); render(); }

function weekTotals(n) {
  const done = load(K.done, {});
  const days = daysOfWeek(n);
  return { planned: miles(days.reduce((a, d) => a + d.miles, 0)), done: miles(days.reduce((a, d) => a + (done[d.date] ? d.miles : 0), 0)) };
}
function stats(today) {
  const done = load(K.done, {});
  const past = plan.days.filter((d) => d.date <= today);
  let streak = 0;
  for (let i = past.length - 1; i >= 0; i--) {
    const d = past[i];
    if (done[d.date]) streak++;
    else if (d.miles === 0 || d.date === today) continue; // rest days and an unfinished today don't break it
    else break;
  }
  return {
    streak,
    completed: past.filter((d) => done[d.date]).length,
    due: past.filter((d) => d.miles > 0 || done[d.date]).length,
    doneMiles: miles(plan.days.reduce((a, d) => a + (done[d.date] ? d.miles : 0), 0)),
  };
}

/* ---------- views ---------- */
function dayView() {
  const today = getToday();
  if (today > last() && view === today) return finishView(today);
  const d = byDate[clamp(view)];
  const w = weekOf(d.week);
  const race = plan.race.date;
  const toRace = between(today, race);
  const notes = load(K.notes, {});
  const done = isDone(d.date);
  let notice = '';
  if (today < first()) notice = `Starts ${fmt(first(), { weekday: 'long', day: 'numeric', month: 'short' })} — here's day 1`;
  else if (d.date !== today) notice = `Viewing ${d.date < today ? 'a past' : 'an upcoming'} day · <a href="#">back to today</a>`;

  const zones = zonesFor(d).map((k) => {
    const p = plan.paces[k];
    const extra = k === 'mp' ? ` · even-paced finish ${finishAt(p)}` : '';
    return `<div class="zone"><b>${esc(LABEL[k] || k)}</b><span>${esc(p)}</span> <small>≈ ${esc(kmPace(p))}${extra}</small></div>`;
  }).join('');

  const wt = weekTotals(d.week);
  const st = stats(today);
  const prev = d.date > first() ? add(d.date, -1) : null;
  const next = d.date < last() ? add(d.date, 1) : null;
  const countdown = toRace > 0 ? `<b>${toRace}</b><span>days to Barcelona · ${Math.floor(toRace / 7)}w ${toRace % 7}d</span>`
    : toRace === 0 ? '<b>Today!</b><span>Race day in Barcelona</span>' : '<b>Done</b><span>Race complete</span>';

  return `
  ${notice ? `<p class="notice">${notice}</p>` : ''}
  <article class="day t-${esc(d.type)}">
    <div class="meta">${fmt(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
    <div class="meta">Week ${d.week} of ${plan.weeks.length} · ${esc(d.phase)} · ${esc(w.focus)}</div>
    <h1 class="title">${esc(d.title)}</h1>
    <div><span class="tag">${esc(d.type)}</span> ${d.miles ? `<span class="miles">${d.miles} mi <small>· ${km(d.miles)} km</small></span>` : ''}</div>
    <p class="details">${esc(d.details)}</p>
    ${zones ? `<div class="zones">${zones}</div>` : ''}
    <div class="done-row">
      <button class="btn ${done ? 'is-done' : 'primary'}" id="done">${done ? '✓ Done' : 'Mark done'}</button>
      ${done ? '<span class="muted">Nice work.</span>' : ''}
    </div>
    <textarea class="note" id="note" rows="2" placeholder="Note: how it felt, splits, HR…">${esc(notes[d.date] || '')}</textarea>
  </article>
  <nav class="daynav">
    <a class="btn" href="#day=${prev}" aria-disabled="${!prev}">← ${prev ? fmt(prev, { weekday: 'short' }) : ''}</a>
    <a class="btn" href="#">Today</a>
    <a class="btn" href="#day=${next}" aria-disabled="${!next}">${next ? fmt(next, { weekday: 'short' }) : ''} →</a>
  </nav>
  <section class="stats">
    <div class="stat">${countdown}</div>
    <div class="stat"><b>${st.streak}</b><span>day streak · ${st.completed}/${st.due} done</span></div>
    <div class="stat wide"><b>${wt.done} / ${wt.planned} mi</b><span>Week ${d.week} mileage, done vs planned</span>
      <div class="bar-track"><div class="bar-fill" style="width:${wt.planned ? Math.min(100, (wt.done / wt.planned) * 100) : 0}%"></div></div></div>
  </section>`;
}

function finishView(today) {
  const st = stats(today);
  return `<section class="finish">
    <div class="big">🏁</div><h1>You ran Barcelona.</h1>
    <p class="muted">${esc(plan.race.name)} · ${fmt(plan.race.date, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
    <section class="stats">
      <div class="stat"><b>${st.completed}</b><span>of ${plan.days.length} days done</span></div>
      <div class="stat"><b>${st.doneMiles}</b><span>miles logged</span></div>
    </section>
    <p><a class="btn" href="#day=${plan.race.date}">Race day</a> <a class="btn" href="#plan">The whole plan</a></p>
  </section>`;
}

function weekView() {
  const today = getToday();
  const d = byDate[clamp(view)];
  const w = weekOf(d.week);
  const wt = weekTotals(d.week);
  const notes = load(K.notes, {});
  const cards = daysOfWeek(d.week).map((x) => `
    <a class="card t-${esc(x.type)} ${x.date === today ? 'today' : ''}" href="#day=${x.date}">
      <div class="dow">${fmt(x.date, { weekday: 'short' })}<b>${fmt(x.date, { day: 'numeric' })}</b></div>
      <div><div class="ct">${esc(x.title)}</div><div class="cd">${esc(notes[x.date] || x.details)}</div></div>
      <div class="cm">${x.miles ? x.miles : '–'}${isDone(x.date) ? '<small>✓</small>' : ''}</div>
    </a>`).join('');
  const pw = plan.weeks.find((x) => x.week === d.week - 1), nw = plan.weeks.find((x) => x.week === d.week + 1);
  return `
  <div class="wk-head">
    <a class="btn" href="#week=${pw ? pw.start : ''}" aria-disabled="${!pw}" ${pw ? '' : 'style="visibility:hidden"'}>←</a>
    <div class="center"><h2>Week ${d.week} · ${esc(d.phase)}</h2><div class="muted">${esc(w.focus)}</div></div>
    <a class="btn" href="#week=${nw ? nw.start : ''}" ${nw ? '' : 'style="visibility:hidden"'}>→</a>
  </div>
  <section class="stats"><div class="stat wide"><b>${wt.done} / ${wt.planned} mi</b><span>done vs planned · ${km(wt.planned)} km planned</span>
    <div class="bar-track"><div class="bar-fill" style="width:${wt.planned ? Math.min(100, (wt.done / wt.planned) * 100) : 0}%"></div></div></div></section>
  <div class="cards">${cards}</div>`;
}

function planView() {
  const today = getToday();
  const done = load(K.done, {});
  const cur = byDate[clamp(today)].week;
  const rows = plan.weeks.map((w) => {
    const days = daysOfWeek(w.week);
    const t = weekTotals(w.week);
    const dots = days.map((d) => `<i class="dot t-${esc(d.type)} ${done[d.date] ? 'ok' : ''} ${d.date === today ? 'td' : ''}" title="${esc(d.date + ' ' + d.title)}"></i>`).join('');
    return `<a class="prow ${w.week === cur && today >= first() && today <= last() ? 'now' : ''} ${w.week < cur ? 'past' : ''}" href="#week=${w.start}" ${w.week === cur ? 'id="now"' : ''}>
      <div class="wn">${w.week}</div>
      <div><div class="pf"><b>${esc(w.phase)}</b> · ${esc(w.focus)} · ${fmt(w.start, { day: 'numeric', month: 'short' })}</div><div class="dots">${dots}</div></div>
      <div class="pm">${t.planned}<small>${t.done ? t.done + ' done' : 'mi'}</small></div></a>`;
  }).join('');
  const legend = TYPES.map((t) => `<span class="t-${t}"><i></i>${t}</span>`).join('');
  return `<h2>${esc(plan.race.name)}</h2>
    <p class="muted">${fmt(plan.race.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · goal ${esc(plan.race.goal)}</p>
    <div class="legend">${legend}</div><div class="plan">${rows}</div>`;
}

function editView() {
  const d = byDate[clamp(view)];
  const o = load(K.over, {});
  const nOver = Object.keys(o.days || {}).length + Object.keys(o.paces || {}).length;
  const repo = location.hostname.endsWith('github.io')
    ? `https://github.com/${location.hostname.split('.')[0]}/${location.pathname.split('/')[1]}/edit/main/plan.json` : '';
  const types = [...new Set([...TYPES, d.type])].map((t) => `<option ${t === d.type ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const paces = Object.keys(plan.paces).map((k) => `<label>${esc(LABEL[k] || k)}<input data-pace="${esc(k)}" value="${esc(plan.paces[k])}"></label>`).join('');
  return `
  <section class="panel">
    <h2>Edit a day</h2>
    <label>Date<input type="date" id="e-date" min="${first()}" max="${last()}" value="${d.date}"></label>
    <label>Type<select id="e-type">${types}</select></label>
    <label>Title<input id="e-title" value="${esc(d.title)}"></label>
    <label>Miles<input id="e-miles" type="number" inputmode="decimal" step="0.1" min="0" value="${d.miles}"></label>
    <label>Details<textarea id="e-details" rows="4">${esc(d.details)}</textarea></label>
    <div class="row"><button class="btn primary" id="e-save">Save day</button><button class="btn ghost" id="e-reset">Reset to plan.json</button></div>
  </section>
  <section class="panel">
    <h2>Paces</h2>
    <p class="muted">Recalibrate after the 5K (22 Dec) and 10K (31 Jan). Format like <code>7:00-7:10/mi</code>; km is worked out for you.</p>
    ${paces}
    <div class="row"><button class="btn primary" id="p-save">Save paces</button></div>
  </section>
  <section class="panel">
    <h2>Make it permanent</h2>
    <p class="muted">${nOver} local edit${nOver === 1 ? '' : 's'} on this device only. To update the page, widgets and calendar everywhere,
      export the merged plan and paste it over <code>plan.json</code> on GitHub${repo ? ` (<a href="${repo}" target="_blank" rel="noopener">open editor</a>)` : ''}.</p>
    <div class="row"><button class="btn primary" id="x-export">Export plan.json</button><button class="btn ghost" id="x-clear">Clear local edits</button></div>
    <textarea class="out" id="x-out" hidden readonly></textarea>
  </section>`;
}

/* Same layout as scripts/build-ics.py fmt(): one week/day per line. */
function formatPlan(p) {
  const j = (x) => JSON.stringify(x);
  return '{\n' + Object.entries(p).map(([k, v]) => Array.isArray(v)
    ? `  ${j(k)}: [\n${v.map((x) => '    ' + j(x)).join(',\n')}\n  ]`
    : v && typeof v === 'object' ? `  ${j(k)}: {\n${Object.entries(v).map(([a, b]) => `    ${j(a)}: ${j(b)}`).join(',\n')}\n  }`
      : `  ${j(k)}: ${j(v)}`).join(',\n') + '\n}\n';
}

function wireEdit() {
  const pick = $('#e-date');
  pick.onchange = () => { if (byDate[pick.value]) { location.hash = 'edit=' + pick.value; } };
  $('#e-save').onclick = () => {
    const date = pick.value, b = base.days.find((x) => x.date === date);
    const vals = { type: $('#e-type').value, title: $('#e-title').value.trim(), miles: Math.max(0, +$('#e-miles').value || 0), details: $('#e-details').value.trim() };
    const o = load(K.over, {}); o.days ??= {};
    const diff = Object.fromEntries(Object.entries(vals).filter(([k, v]) => v !== b[k]));
    if (Object.keys(diff).length) o.days[date] = diff; else delete o.days[date];
    save(K.over, o); setPlan(); render(); toast('Day saved on this device');
  };
  $('#e-reset').onclick = () => { const o = load(K.over, {}); delete o.days?.[pick.value]; save(K.over, o); setPlan(); render(); toast('Reset to plan.json'); };
  $('#p-save').onclick = () => {
    const o = load(K.over, {}); o.paces = {};
    document.querySelectorAll('[data-pace]').forEach((i) => { const v = i.value.trim(); if (v && v !== base.paces[i.dataset.pace]) o.paces[i.dataset.pace] = v; });
    save(K.over, o); setPlan(); render(); toast('Paces saved on this device');
  };
  $('#x-export').onclick = async () => {
    const out = $('#x-out'); out.value = formatPlan(plan); out.hidden = false;
    try { await navigator.clipboard.writeText(out.value); toast('plan.json copied — paste it into GitHub'); }
    catch { out.select(); toast('Select all and copy the text below'); }
  };
  $('#x-clear').onclick = () => { if (confirm('Discard all local edits on this device?')) { localStorage.removeItem(K.over); setPlan(); render(); toast('Local edits cleared'); } };
}

/* ---------- router ---------- */
function route() {
  const [name, arg] = location.hash.slice(1).split('=');
  const today = getToday();
  view = isDate(arg) ? arg : name === 'day' || name === '' ? today : view || today;
  return ['week', 'plan', 'edit'].includes(name) ? name : 'day';
}

function render() {
  if (!plan) return;
  const v = route();
  $('#app').innerHTML = { day: dayView, week: weekView, plan: planView, edit: editView }[v]();
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.v === v));
  document.title = `BCN Marathon · ${v === 'day' ? 'Today' : v[0].toUpperCase() + v.slice(1)}`;
  if (v === 'day' && $('#done')) {
    const date = byDate[clamp(view)].date;
    $('#done').onclick = () => toggleDone(date);
    $('#note').oninput = (e) => { const n = load(K.notes, {}); e.target.value.trim() ? (n[date] = e.target.value) : delete n[date]; save(K.notes, n); };
  }
  if (v === 'plan') $('#now')?.scrollIntoView({ block: 'center' });
  if (v === 'edit') wireEdit();
  const nOver = Object.keys(load(K.over, {}).days || {}).length + Object.keys(load(K.over, {}).paces || {}).length;
  $('#foot').innerHTML = `Plan updated ${esc(plan.updated || 'locally')}${nOver ? ` · ${nOver} local edit${nOver > 1 ? 's' : ''}` : ''}`
    + `${isDate(forced) ? ` · testing as ${esc(forced)}` : ''} · <a href="training.ics">calendar feed</a>`;
}

let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600); }

window.addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select') || route() !== 'day') return;
  const d = clamp(view);
  if (e.key === 'ArrowLeft' && d > first()) location.hash = 'day=' + add(d, -1);
  if (e.key === 'ArrowRight' && d < last()) location.hash = 'day=' + add(d, 1);
});
// Coming back to the app (e.g. next morning): pick up a new day and any plan.json changes.
let lastToday = getToday();
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  const dayChanged = getToday() !== lastToday; lastToday = getToday();
  try { if ((await loadPlan()) || dayChanged) render(); } catch { if (dayChanged) render(); }
});

if ('serviceWorker' in navigator) {
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); hadController = true; });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

loadPlan().then(render).catch((e) => {
  $('#app').innerHTML = `<p class="notice">Couldn't load plan.json (${esc(e.message)}). If you're offline, open the app once while online so it can cache the plan.</p>`;
});

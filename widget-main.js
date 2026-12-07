// BCN_WIDGET — the real Scriptable widget. Loaded and run by widgets/bcn-today.js as an async
// function body with `ctx` = { BASE_URL, PLAN_URL, fm, dir }. Edit + push to change the widget everywhere.
const { BASE_URL, PLAN_URL, fm, dir } = ctx;
const planPath = fm.joinPath(dir, 'plan.json');
const syncPath = fm.joinPath(dir, 'synced.txt');

const COLORS = { rest: '#9aa0aa', easy: '#4cc27d', recovery: '#4cc5c1', long: '#6b9cf2', 'medium-long': '#82aaf3', threshold: '#f29a4a',
  interval: '#f06b6b', intervals: '#f06b6b', fartlek: '#ae86ec', mp: '#e6bd3c', race: '#ff4d6a', bike: '#86a6c4' };
const ZONE = { easy: 'easy', 'medium-long': 'easy', long: 'easy', recovery: 'recovery', threshold: 'threshold', interval: 'interval', intervals: 'interval', fartlek: 'fartlek_on', mp: 'mp' };
const SHORT = { easy: 'E', recovery: 'Rec', threshold: 'T', interval: 'I', fartlek_on: 'On', mp: 'MP' };

async function readCached(p) {
  if (!fm.fileExists(p)) return null;
  if (fm.isFileStoredIniCloud(p) && !fm.isFileDownloaded(p)) await fm.downloadFileFromiCloud(p);
  return fm.readString(p);
}

// ---- data: always try the network first (cache-busted), fall back to the iCloud copy ----
let plan, offline = false, synced = new Date();
try {
  const req = new Request(PLAN_URL + '?t=' + Date.now());
  req.timeoutInterval = 15;
  plan = await req.loadJSON();
  if (!plan || !Array.isArray(plan.days)) throw new Error('bad plan');
  fm.writeString(planPath, JSON.stringify(plan));
  fm.writeString(syncPath, synced.toISOString());
} catch (e) {
  const cached = await readCached(planPath);
  if (!cached) {
    const w = new ListWidget();
    w.addText('BCN: no connection and no cached plan yet. Open once while online.').font = Font.systemFont(12);
    Script.setWidget(w); return;
  }
  plan = JSON.parse(cached);
  offline = true;
  synced = new Date((await readCached(syncPath)) || 0);
}

// ---- dates (local calendar days) ----
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayN = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
const now = new Date();
const today = iso(now);
const tomorrow = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
const byDate = Object.fromEntries(plan.days.map((d) => [d.date, d]));
const first = plan.days[0], lastDay = plan.days[plan.days.length - 1];
const toRace = dayN(plan.race.date) - dayN(today);
const before = today < first.date, after = today > lastDay.date;
const td = byDate[today] || (before ? first : null);
const tm = byDate[tomorrow] || (before && tomorrow === first.date ? first : null);

const miles = (d) => (d.miles ? `${d.miles} mi` : '');
const zone = (d) => { const k = ZONE[d.type] || (d.type === 'race' && d.date === plan.race.date ? 'mp' : null); return k && plan.paces[k] ? `${SHORT[k]} ${plan.paces[k].split('/mi')[0]}` : ''; };
const noRun = (d) => (d.type === 'bike' ? 'Optional spin' : 'Rest day');
const summary = (d) => [d.title, miles(d)].filter(Boolean).join(' · ');
const raceLine = toRace > 0 ? `${toRace}d to BCN` : toRace === 0 ? 'RACE DAY' : 'Finished 🏁';
const syncNote = offline ? `offline · synced ${synced.toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : '';
const dow = (s) => new Date(dayN(s) * 864e5).toLocaleDateString([], { weekday: 'short', timeZone: 'UTC' });

// ---- render ----
const family = config.widgetFamily || 'medium';
const w = new ListWidget();
w.url = BASE_URL; // the app always opens on today
const BG = Color.dynamic(new Color('#ffffff'), new Color('#15181d'));
const INK = Color.dynamic(new Color('#16181c'), new Color('#eef0f3'));
const MUTED = Color.dynamic(new Color('#6b6f78'), new Color('#9aa0ab'));
const text = (stack, s, size, opts = {}) => {
  const t = stack.addText(s);
  t.font = opts.bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = opts.color || INK;
  if (opts.lines) t.lineLimit = opts.lines;
  t.minimumScaleFactor = 0.6;
  return t;
};
const color = (d) => new Color(COLORS[d.type] || '#888888');

function dayBlock(stack, d, label, big) {
  const s = stack.addStack(); s.layoutVertically();
  text(s, `${label}${d.type ? ' · ' + d.type.toUpperCase() : ''}`, 10, { bold: true, color: color(d) });
  s.addSpacer(2);
  text(s, d.title, big ? 17 : 14, { bold: true, lines: 3 });
  s.addSpacer(2);
  const z = zone(d);
  text(s, [miles(d), z].filter(Boolean).join(' · ') || noRun(d), 12, { color: MUTED, lines: 1 });
}

if (family === 'accessoryInline') {
  w.addText(after ? 'BCN 🏁 Finished' : td ? `${before ? 'From Mon: ' : ''}${summary(td)}` : 'BCN training');
} else if (family === 'accessoryCircular') {
  const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
  text(s, toRace > 0 ? String(toRace) : '🏁', 20, { bold: true, color: Color.white() }).centerAlignText();
  text(s, toRace > 0 ? 'days' : '', 10, { color: Color.white() }).centerAlignText();
} else if (family === 'accessoryRectangular') {
  const white = { color: Color.white() };
  if (after || !td) {
    text(w, 'BCN Marathon', 13, { bold: true, ...white }); text(w, 'Finished 🏁', 13, white);
  } else {
    text(w, `W${td.week} ${td.phase.toUpperCase()} · ${raceLine}${offline ? ' ⚠︎' : ''}`, 11, white);
    text(w, td.title, 14, { bold: true, lines: 1, ...white });
    text(w, [miles(td), zone(td)].filter(Boolean).join(' · ') || noRun(td), 12, { lines: 1, ...white });
  }
} else {
  w.backgroundColor = BG;
  w.setPadding(12, 14, 10, 14);
  if (after || !td) {
    text(w, '🏁', 28); text(w, 'Barcelona done.', 16, { bold: true }); text(w, plan.race.name, 11, { color: MUTED });
  } else if (family === 'small') {
    dayBlock(w, td, before ? `STARTS ${dow(td.date).toUpperCase()}` : `W${td.week}`, true);
    w.addSpacer();
    text(w, raceLine, 11, { bold: true, color: new Color('#c8102e') });
  } else {
    const row = w.addStack(); row.layoutHorizontally(); row.topAlignContent();
    dayBlock(row, td, before ? `STARTS ${dow(td.date).toUpperCase()}` : `TODAY · W${td.week}`, true);
    row.addSpacer(12);
    if (tm) dayBlock(row, tm, `TOMORROW`, false);
    row.addSpacer();
    if (family === 'large' || family === 'extraLarge') {
      w.addSpacer(10);
      for (let i = 2; i < 7; i++) {
        const d = byDate[iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i))];
        if (!d) break;
        const r = w.addStack(); r.layoutHorizontally(); r.spacing = 6;
        text(r, dow(d.date), 12, { bold: true, color: color(d) });
        text(r, summary(d), 12, { lines: 1 });
        w.addSpacer(3);
      }
    }
    w.addSpacer();
    const foot = w.addStack(); foot.layoutHorizontally();
    text(foot, toRace > 0 ? `${toRace} days to Barcelona` : toRace === 0 ? 'RACE DAY — go get it' : '', 11, { bold: true, color: new Color('#c8102e') });
    foot.addSpacer();
    if (syncNote) text(foot, syncNote, 9, { color: MUTED });
  }
  if (family === 'small' && syncNote) text(w, syncNote, 8, { color: MUTED });
}

// Refresh just after midnight, and every ~90 min in between to pick up plan edits.
const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 2);
const soon = new Date(Date.now() + 90 * 60e3);
w.refreshAfterDate = midnight < soon ? midnight : soon;

if (config.runsInWidget || config.runsInAccessoryWidget) Script.setWidget(w);
else await w.presentMedium();

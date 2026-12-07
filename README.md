# BCN Marathon 2027: daily training

Your training for the **Zurich Marató de Barcelona (Sun 14 March 2027)**, shown three ways from one file, `plan.json`:

- **Web app** (PWA): <https://saftbrooks-sketch.github.io/bcn-marathon-2027/>. It has four screens: Today, Week, Plan and Edit.
- **iPhone widgets** (Scriptable): home screen (small, medium, large) and lock screen (rectangular, inline, circular).
- **Calendar feed**: <https://saftbrooks-sketch.github.io/bcn-marathon-2027/training.ics>, with one all-day event per day.

No frameworks, no build step, no trackers and no external fonts.

## Files

| File | What it is |
|---|---|
| `plan.json` | **The single source of truth**: race, paces, 14 weeks, 98 days. One day per line. |
| `index.html`, `app.js`, `style.css` | The web app. Reads `plan.json` at runtime. |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA: offline cache, home screen icon. |
| `widgets/bcn-today.js` | Tiny Scriptable **loader**. You paste this into Scriptable once. |
| `widget-main.js` | The actual widget. It is downloaded by the loader on every refresh. |
| `scripts/build-ics.py` | Validates `plan.json` and writes `training.ics`. |
| `.github/workflows/deploy.yml` | On every push: validate → stamp version → rebuild ICS → commit → deploy Pages. |

---

## How to edit the plan or paces

Everything reads `plan.json`, so **one edit, committed on GitHub, updates the page, the widgets and the calendar**. You never reinstall anything.

### Edit a workout from your phone
1. Open the **GitHub** iPhone app (or github.com in Safari) → this repo → `plan.json` → **⋯ → Edit file**.
   *Shortcut:* in the web app, go to **Edit**. The **open editor** link goes straight there.
2. Find the day. Every day is one line starting with its `"date"`. Change `title`, `miles`, `details` or `type`.
   - Allowed `type`s: `rest easy recovery long medium-long threshold intervals fartlek mp race bike`.
3. **Commit changes** to `main`.

Or use the app's **Edit** screen. Change the day and tap **Save day**, which takes effect instantly on that device. Then tap **Export plan.json**, which copies the whole merged plan, and paste it over `plan.json` in the GitHub editor so it reaches everywhere.

### Change paces after a time trial (5K on 19 Dec, 10K on 31 Jan)
Edit the `"paces"` block at the top of `plan.json`:
```json
"paces": {
  "recovery": "9:15-9:45/mi",
  "easy": "8:40-9:20/mi",
  "mp": "7:35/mi (7:26 if 10K <= 40:30)",
  "threshold": "7:00-7:10/mi",
  ...
```
Keep the `m:ss-m:ss/mi` shape. The app works out km paces and the even-paced marathon finish time from it. Anything after `/mi` is just a note. You can also change paces on the **Edit** screen, then use **Export**.

### Add or move days
- **Move a workout:** swap the `title`/`type`/`miles`/`details` of two lines, and leave the `date`, `week` and `phase` where they are.
- **Add a day:** copy a line, change the `date`, and keep the lines in date order. Each day needs `date, type, miles, title, details, week, phase`, and the date must fall inside its week (`weeks[].start` to +6 days).
- If you break something (a bad date, a missing comma, an unknown type), the GitHub Action **fails with a list of every problem**. You'll get an email, and the live site keeps the last good version. Fix it and commit again.

### How long until I see it?
| Where | When |
|---|---|
| Web app | About **1–2 min** after the commit (Action + Pages deploy). Next time you open the app, it fetches fresh (network-first) and shows **"Updated plan loaded"**. The footer shows the new `updated` stamp. |
| Widgets | At the **next widget refresh**. The widget asks for one every ~90 min and just after midnight, and iOS decides exactly when. To force it now, open Scriptable and run *BCN Today*. |
| Calendar | When iOS next refreshes the subscription, on its own schedule (often a few hours). Set **Settings → Calendar → Accounts → Fetch New Data → Fetch → Hourly** to make it hourly. |
| Edit screen (local) | Instantly, on that device only, until you export and commit. |

Changing the widget's **design** works the same way. Edit `widget-main.js`, push, and every widget picks it up on its next refresh. The loader in Scriptable never changes.

---

## How to install the widgets

1. Install **Scriptable** (free) from the App Store.
2. Open `widgets/bcn-today.js` on GitHub → **Raw** → select all → copy.
3. In Scriptable, tap **+**, paste, and tap the title to rename it **BCN Today**. Check that `BASE_URL` at the top is your Pages URL. Tap **Done**.
4. Tap the script once to run it. It shows a medium preview and caches the plan and widget code in iCloud for offline use.

**Home screen widget**
1. Long-press an empty spot on the home screen → **Edit** → **Add Widget**.
2. Search **Scriptable** → choose **Small** (workout + miles), **Medium** (today + tomorrow + days to race) or **Large** (adds the rest of the week) → **Add Widget**.
3. Long-press the new widget → **Edit Widget** → **Script: BCN Today**. Leave *When Interacting* as it is. Tapping the widget always opens the web app on today.

**Lock screen widget**
1. Unlock with Face ID, then long-press the lock screen → **Customize** → **Lock Screen**.
2. Tap the widget box under the clock → **Scriptable** → pick the **rectangular** one (3 lines: week, workout, miles + pace). The circular one is a race countdown.
3. Tap the placed widget → **Script: BCN Today**.
4. For the **one-line inline** version, tap the date line *above* the clock → **Scriptable** → tap it → **Script: BCN Today**.
5. Tap **Done**.

When the widget couldn't reach the internet, it shows the cached plan and a small **"offline · synced …"** note (⚠︎ on the lock screen).

**Calendar feed (optional)**
On iPhone, go to **Settings → Calendar → Accounts → Add Account → Other → Add Subscribed Calendar**. Paste `https://saftbrooks-sketch.github.io/bcn-marathon-2027/training.ics` and tap **Save**. Workouts then appear in Calendar and its widgets.

---

## How to set the 6 AM auto-open

**iPhone (Shortcuts Personal Automation)**
1. Open **Shortcuts** → **Automation** tab → **+** (or **New Automation**).
2. Choose **Time of Day** → set **6:00 AM** → **Repeat: Daily**.
3. Select **Run Immediately** (not "Run After Confirmation"). Optionally turn **Notify When Run** off. Tap **Next**.
4. Tap **New Blank Automation** → **Add Action** → search **Open URLs** → add it.
5. Tap the **URL** field and enter `https://saftbrooks-sketch.github.io/bcn-marathon-2027/` → **Done**.

At 6:00 it opens today's workout in Safari with no confirmation prompt. If the phone is locked, you'll see it when you unlock.

**Desktop browser startup page**
- **Chrome:** Settings → *On startup* → **Open a specific page or set of pages** → add the URL.
- **Edge:** Settings → *Start, home, and new tabs* → *When Edge starts* → **Open these pages** → add the URL.
- **Safari (Mac):** Settings → General → *Safari opens with: A new window*, *New windows open with: Homepage*, and **Homepage:** the URL.
- **Firefox:** Settings → Home → *Homepage and new windows* → **Custom URLs** → the URL.

---

## Developing / testing locally

```sh
python -m http.server 8000        # then open http://localhost:8000/
python scripts/build-ics.py       # validate plan.json + rebuild training.ics
python scripts/build-ics.py --fmt # also normalise plan.json's layout
```
- `?date=YYYY-MM-DD` pretends today is that date, for example `http://localhost:8000/?date=2026-12-19`. Within the app, `#day=…`, `#week=…`, `#plan` and `#edit=…` link to any view.
- Locally the service worker is in `dev` mode, which is network-first for everything, so edits show on reload. On deploy, the Action swaps in the commit SHA. Static files then come cache-first from a versioned cache, and each deploy replaces it.
- Done ticks, notes and local edits live in `localStorage` on each device. They are not synced.

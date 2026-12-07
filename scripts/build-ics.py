#!/usr/bin/env python3
"""Validate plan.json and generate training.ics from it.

    python scripts/build-ics.py                 # validate + write training.ics
    python scripts/build-ics.py --fmt           # also rewrite plan.json in the house format
    python scripts/build-ics.py --stamp abc1234 # also set plan["updated"] (used by the GitHub Action)
    python scripts/build-ics.py --url https://you.github.io/bcn-marathon-2027/

Exits non-zero with a list of every problem if plan.json is invalid.
"""
import argparse
import datetime as dt
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLAN = ROOT / "plan.json"
ICS = ROOT / "training.ics"

TYPES = {"rest", "easy", "recovery", "long", "medium-long", "threshold", "interval",
         "intervals", "fartlek", "mp", "race", "bike"}
PACE_KEYS = ["recovery", "easy", "mp", "threshold", "interval", "fartlek_on"]
ZONE = {"easy": "easy", "medium-long": "easy", "long": "easy", "recovery": "recovery",
        "threshold": "threshold", "interval": "interval", "intervals": "interval",
        "fartlek": "fartlek_on", "mp": "mp"}
LABEL = {"easy": "Easy", "recovery": "Recovery", "threshold": "Threshold (T)",
         "interval": "Interval (I)", "fartlek_on": "Fartlek on", "mp": "Marathon pace (MP)"}


# ---------- validation ----------
def validate(plan):
    errs = []

    def date(v, where):
        if not isinstance(v, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
            errs.append(f"{where}: date must be 'YYYY-MM-DD', got {v!r}")
            return None
        try:
            return dt.date.fromisoformat(v)
        except ValueError:
            errs.append(f"{where}: {v!r} is not a real date")
            return None

    def need(obj, key, typ, where):
        v = obj.get(key) if isinstance(obj, dict) else None
        ok = isinstance(v, typ) and not isinstance(v, bool)
        if not ok:
            name = typ.__name__ if isinstance(typ, type) else "number"
            errs.append(f"{where}: '{key}' must be a {name}, got {v!r}")
        return v if ok else None

    if not isinstance(plan, dict):
        return ["plan.json must be a JSON object"]

    race = plan.get("race")
    if not isinstance(race, dict):
        errs.append("'race' must be an object with name, date, goal")
        race = {}
    need(race, "name", str, "race")
    race_date = date(race.get("date"), "race.date")

    paces = plan.get("paces")
    if not isinstance(paces, dict):
        errs.append("'paces' must be an object")
        paces = {}
    for k in PACE_KEYS:
        if not isinstance(paces.get(k), str) or not paces[k].strip():
            errs.append(f"paces.{k}: missing or not a non-empty string")

    weeks = plan.get("weeks")
    if not isinstance(weeks, list) or not weeks:
        errs.append("'weeks' must be a non-empty list")
        weeks = []
    week_start = {}
    for i, w in enumerate(weeks):
        where = f"weeks[{i}]"
        n = need(w, "week", int, where)
        s = date(w.get("start") if isinstance(w, dict) else None, f"{where}.start")
        need(w, "phase", str, where)
        need(w, "focus", str, where)
        need(w, "miles", (int, float), where)
        if n is not None and s is not None:
            if n in week_start:
                errs.append(f"{where}: duplicate week number {n}")
            week_start[n] = s
            if s.weekday() != 0:
                errs.append(f"{where}: start {s} is a {s:%A}, expected a Monday")

    days = plan.get("days")
    if not isinstance(days, list) or not days:
        errs.append("'days' must be a non-empty list")
        days = []
    seen, prev = set(), None
    for i, d in enumerate(days):
        where = f"days[{i}]" + (f" ({d.get('date')})" if isinstance(d, dict) else "")
        if not isinstance(d, dict):
            errs.append(f"{where}: must be an object")
            continue
        day = date(d.get("date"), where)
        t = need(d, "type", str, where)
        if t is not None and t not in TYPES:
            errs.append(f"{where}: unknown type {t!r} (allowed: {', '.join(sorted(TYPES))})")
        m = need(d, "miles", (int, float), where)
        if m is not None and m < 0:
            errs.append(f"{where}: miles must be >= 0")
        need(d, "title", str, where)
        need(d, "details", str, where)
        n = need(d, "week", int, where)
        need(d, "phase", str, where)
        if day is None:
            continue
        if day in seen:
            errs.append(f"{where}: duplicate date")
        seen.add(day)
        if prev and day <= prev:
            errs.append(f"{where}: days must be in date order (comes after {prev})")
        prev = day
        if n is not None:
            if n not in week_start:
                errs.append(f"{where}: week {n} is not defined in 'weeks'")
            elif not (week_start[n] <= day <= week_start[n] + dt.timedelta(days=6)):
                errs.append(f"{where}: date is not inside week {n} (starts {week_start[n]})")
    if race_date and seen and race_date not in seen:
        errs.append(f"race.date {race_date} has no matching entry in 'days'")
    return errs


# ---------- formatting (one week/day per line: easy to edit on a phone) ----------
def fmt(plan):
    j = lambda o: json.dumps(o, ensure_ascii=False)
    parts = []
    for k, v in plan.items():
        if isinstance(v, list):
            parts.append(f"  {j(k)}: [\n" + ",\n".join("    " + j(x) for x in v) + "\n  ]")
        elif isinstance(v, dict):
            parts.append(f"  {j(k)}: {{\n" + ",\n".join(f"    {j(a)}: {j(b)}" for a, b in v.items()) + "\n  }")
        else:
            parts.append(f"  {j(k)}: {j(v)}")
    return "{\n" + ",\n".join(parts) + "\n}\n"


# ---------- iCalendar ----------
def esc(s):
    return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def fold(line):
    out, cur = [], b""
    for ch in line:
        b = ch.encode("utf-8")
        if len(cur) + len(b) > (75 if not out else 74):
            out.append(cur.decode("utf-8"))
            cur = b""
        cur += b
    out.append(cur.decode("utf-8"))
    return "\r\n ".join(out)


def zones(d, paces, race_date):
    z = [ZONE[d["type"]]] if d["type"] in ZONE else []
    text = d["title"] + " " + d["details"]
    if re.search(r"\bMP\b", text) or (d["type"] == "race" and d["date"] == race_date):
        z.append("mp")
    if re.search(r"@ T\b", text):
        z.append("threshold")
    if re.search(r"@ I\b", text):
        z.append("interval")
    return [k for k in dict.fromkeys(z) if paces.get(k)]


def build_ics(plan, url):
    stamp = re.match(r"(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})", plan.get("updated", ""))
    dtstamp = ("{}{}{}T{}{}00Z".format(*stamp.groups()) if stamp
               else dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ"))
    weeks = {w["week"]: w for w in plan["weeks"]}
    race = plan["race"]
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//bcn-marathon-2027//training//EN",
             "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:BCN Marathon training",
             "X-WR-CALDESC:" + esc(f"{race['name']} {race['date']}, goal {race.get('goal', '')}"),
             "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"]
    for d in plan["days"]:
        day = dt.date.fromisoformat(d["date"])
        w = weeks.get(d["week"], {})
        summary = d["title"] + (f" · {d['miles']:g} mi" if d["miles"] else "")
        desc = [d["details"]]
        desc += [f"{LABEL[k]}: {plan['paces'][k]}" for k in zones(d, plan["paces"], race["date"])]
        desc.append(f"Week {d['week']} · {d['phase']} · {w.get('focus', '')}")
        if url:
            desc.append(f"{url}#day={d['date']}")
        lines += ["BEGIN:VEVENT", f"UID:{d['date']}@bcn-marathon-2027", f"DTSTAMP:{dtstamp}",
                  f"DTSTART;VALUE=DATE:{day:%Y%m%d}",
                  f"DTEND;VALUE=DATE:{day + dt.timedelta(days=1):%Y%m%d}",
                  "SUMMARY:" + esc(summary), "DESCRIPTION:" + esc("\n".join(desc)),
                  "CATEGORIES:" + esc(d["type"]), "TRANSP:TRANSPARENT"]
        if url:
            lines.append(f"URL:{url}#day={d['date']}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return "\r\n".join(fold(l) for l in lines) + "\r\n"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stamp", help="short commit SHA; sets plan['updated']")
    ap.add_argument("--fmt", action="store_true", help="rewrite plan.json in the house format")
    ap.add_argument("--url", default="", help="site URL, used for links in calendar events")
    a = ap.parse_args()

    try:
        plan = json.loads(PLAN.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        sys.exit(f"::error file=plan.json,line={e.lineno},col={e.colno}::plan.json is not valid JSON: {e.msg}")
    errs = validate(plan)
    if errs:
        for e in errs:
            print(f"::error file=plan.json::{e}")
        sys.exit(f"\nplan.json has {len(errs)} problem(s). Nothing was built.")

    if a.stamp:
        now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        plan = {"updated": f"{now} · {a.stamp}", **{k: v for k, v in plan.items() if k != "updated"}}
    if a.stamp or a.fmt:
        PLAN.write_text(fmt(plan), encoding="utf-8", newline="\n")
    ICS.write_bytes(build_ics(plan, a.url).encode("utf-8"))
    print(f"OK: {len(plan['days'])} days, {len(plan['weeks'])} weeks -> {ICS.name}"
          + (f" (updated {plan['updated']})" if plan.get("updated") else ""))


if __name__ == "__main__":
    main()

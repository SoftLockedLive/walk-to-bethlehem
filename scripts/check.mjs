// Tests the mileage math, dates, Luke links and Journey Mode plans. Run: node scripts/check.mjs
// Pass --links to also ask churchofjesuschrist.org that all 24 chapters (and Luke 2:1–20) open.
import assert from "node:assert/strict";
import * as L from "../site/logic.js";

let n = 0;
const round = (x) => Math.round(x * 100) / 100;
const t = (name, fn) => { fn(); n++; };

t("24 chapters with themes and correct links", () => {
  assert.equal(L.CHAPTERS.length, 24);
  for (let c = 1; c <= 24; c++)
    assert.equal(L.lukeUrl(c), `https://www.churchofjesuschrist.org/study/scriptures/nt/luke/${c}?lang=eng`);
  assert.match(L.CHRISTMAS_URL, /luke\/2\?lang=eng&id=p1-p20#p1$/);
});

t("phases", () => {
  assert.deepEqual(L.phaseOf(new Date(2026, 11, 1)), { phase: "during", day: 1, year: 2026 });
  assert.deepEqual(L.phaseOf(new Date(2026, 11, 24, 23, 59)), { phase: "during", day: 24, year: 2026 });
  assert.equal(L.phaseOf(new Date(2026, 11, 25)).phase, "christmas");
  assert.equal(L.phaseOf(new Date(2027, 0, 3)).year, 2026);
  assert.equal(L.phaseOf(new Date(2026, 10, 30)).phase, "before");
});

t("totals, remaining, percent, needed per day", () => {
  const s = L.blankState();
  let st = L.stats(s, 1);
  assert.equal(st.todayTarget, 3.75);
  assert.equal(st.remaining, 90);
  s.days[1].miles = 5; s.days[2].miles = 2.5;
  st = L.stats(s, 3);
  assert.equal(st.done, 7.5);
  assert.equal(st.remaining, 82.5);
  assert.equal(st.pct, 8); // 7.5/90 = 8.33
  assert.equal(st.daysLeft, 22);
  assert.equal(st.todayTarget, 3.75); // 82.5 / 22
  s.days[3].miles = 4;
  st = L.stats(s, 3);
  assert.equal(st.todayTarget, 3.75, "today's own miles don't move today's target");
  assert.equal(st.perDay, round(78.5 / 22));
  // Floating point: 0.1 * 30 days must not show 2.9999
  const f = L.blankState();
  for (let i = 1; i <= 24; i++) f.days[i].miles = 3.75;
  assert.equal(L.totalMiles(f), 90);
  assert.equal(L.stats(f, 24).pct, 100);
  assert.equal(L.stats(f, 24).remaining, 0);
  f.days[25].miles = 2;
  assert.equal(L.totalMiles(f), 92, "Christmas walk counts");
  assert.equal(L.stats(f, 25).pct, 100, "percent caps at 100");
});

t("custom goal", () => {
  const s = L.normalize({ goal: "50" });
  assert.equal(s.goal, 50);
  assert.equal(L.stats(s, 1).todayTarget, round(50 / 24));
  assert.equal(L.normalize({ goal: "abc" }).goal, 90);
  assert.equal(L.normalize({ goal: 0 }).goal, 90);
});

t("parseMiles", () => {
  assert.equal(L.parseMiles("3,5"), 3.5);
  assert.equal(L.parseMiles("-2"), 0);
  assert.equal(L.parseMiles("abc"), 0);
  assert.equal(L.parseMiles("3.756"), 3.76);
  assert.equal(L.fmt(3.5), "3.5");
  assert.equal(L.fmt(4), "4");
  assert.equal(L.fmt(3.75), "3.75");
  assert.equal(L.fmt(0.1 + 0.2), "0.3");
});

t("streak never punishes an unfinished today", () => {
  const s = L.blankState();
  s.days[1].miles = 3; s.days[2].done = true;
  assert.equal(L.streak(s, 3), 2, "today empty still counts back from yesterday");
  s.days[3].miles = 1;
  assert.equal(L.streak(s, 3), 3);
  assert.equal(L.streak(s, 5), 0, "a missed day ends the run, nothing worse");
});

t("milestones", () => {
  const m90 = L.milestones(90).map((m) => m.mile);
  assert.deepEqual(m90, [10, 20, 23, 30, 40, 45, 50, 60, 68, 70, 80, 90]);
  const s = L.blankState();
  s.days[1].miles = 24;
  assert.deepEqual(L.newMilestones(s).map((m) => m.mile), [10, 20, 23]);
  s.celebrated = [10, 20, 23];
  assert.deepEqual(L.newMilestones(s), []);
});

t("normalize repairs bad saves", () => {
  const s = L.normalize({ days: { 3: { miles: "2.5", notes: "x" } }, celebrated: "nope" });
  assert.equal(s.days[3].miles, 2.5);
  assert.equal(s.days[3].notes, "x");
  assert.equal(s.days[25].miles, 0);
  assert.deepEqual(s.celebrated, []);
  assert.equal(L.normalize(null).goal, 90);
});

t("journey plan is proportional and covers the distance", () => {
  for (const d of [0.5, 1, 3.75, 5, 13.1]) {
    for (const diff of Object.keys(L.DIFFICULTY)) {
      const p = L.buildPlan(d, diff, 4);
      assert.equal(p.length, 6);
      assert.equal(p[0].start, 0);
      assert.equal(p[p.length - 1].end, d);
      for (let i = 1; i < p.length; i++) assert.equal(p[i].start, p[i - 1].end);
      for (const s of p) assert.ok(s.end > s.start, `${d} ${diff} ${s.name}`);
    }
  }
  const p = L.buildPlan(3.75, "moderate", 7);
  assert.equal(L.inclineText(p[2].incline), "3–4%");
  assert.equal(L.inclineText(p[3].incline), "5–6%");
  assert.equal(L.inclineText(p[4].incline), "0%");
  assert.equal(L.inclineText(p[4].incline, -2), "0%", "never below 0");
  assert.match(p[0].prompt, /Luke 7/);
});

t("session distance, pause, speed change, manual legs", () => {
  const s = { plan: L.buildPlan(3, "moderate"), distance: 3, speed: 3, gps: false,
    elapsedMs: 0, runningSince: 0, distBase: 0, distAt: 0, minSeg: 0 };
  const H = 3_600_000;
  assert.equal(round(L.sessionDistance(s, H / 2)), 1.5); // 30 min at 3 mph
  // pause at 30 min, wait 10 min: no distance added
  s.elapsedMs = H / 2; s.runningSince = null;
  assert.equal(round(L.sessionDistance(s, H / 2 + H / 6)), 1.5);
  // resume, change to 4 mph
  s.runningSince = 10 * H; s.distBase = 1.5; s.distAt = H / 2; s.speed = 4;
  assert.equal(round(L.sessionDistance(s, 10 * H + H / 4)), 2.5);
  assert.equal(L.segmentIndex(s, 0), 0);
  assert.equal(L.segmentIndex(s, 2.99), 5);
  assert.equal(L.segmentIndex(s, 5), 5);
  s.minSeg = 3;
  assert.equal(L.segmentIndex(s, 0.1), 3, "manual skip holds");
  assert.equal(L.clock(3_725_000), "1:02:05");
  assert.equal(L.clock(65_000), "1:05");
});

t("haversine", () => {
  // One degree of latitude ≈ 69.09 miles
  assert.equal(Math.round(L.haversineMiles({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) * 10) / 10, 69.1);
});

console.log(`${n} checks passed`);

if (process.argv.includes("--links")) {
  const urls = [...Array.from({ length: 24 }, (_, i) => L.lukeUrl(i + 1)), L.CHRISTMAS_URL];
  let bad = 0;
  for (const u of urls) {
    const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0" } });
    const html = await r.text();
    const ch = u.match(/luke\/(\d+)/)[1];
    const ok = r.ok && new RegExp(`Luke ${ch}\\b`).test(html);
    if (!ok) bad++;
    console.log(`${ok ? "ok " : "BAD"} ${r.status} Luke ${ch}`);
  }
  if (bad) { console.error(`${bad} links failed`); process.exit(1); }
}

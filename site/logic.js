// Pure logic for Walk to Bethlehem: dates, mileage, Luke links, terrain plans.
// No DOM here so scripts/check.mjs can test it under node.

export const DAYS = 24;
export const DEFAULT_GOAL = 90;
export const CHRISTMAS = 25; // stored like a day; a celebration walk counts toward the total

export const CHAPTERS = [
  "Gabriel comes to Zacharias and to Mary",
  "Jesus is born in Bethlehem",
  "John the Baptist prepares the way",
  "Tempted in the wilderness; rejected at Nazareth",
  "A miraculous catch of fish; a man let down through the roof",
  "The sermon on the plain",
  "The widow of Nain; a woman anoints His feet",
  "The sower; the storm; Jairus's daughter",
  "Five thousand fed; the Transfiguration",
  "The good Samaritan; Mary and Martha",
  "Jesus teaches His disciples to pray",
  "Consider the lilies",
  "A woman bowed for eighteen years is healed",
  "The great supper",
  "The lost sheep, the lost coin, the lost son",
  "The rich man and Lazarus",
  "Ten lepers healed; one comes back",
  "The Pharisee and the publican; little children",
  "Zacchaeus; the triumphal entry",
  "Render unto Caesar",
  "The widow's two mites",
  "The Last Supper; praying on the Mount of Olives",
  "The Crucifixion",
  "He is risen; the road to Emmaus",
];

export function lukeUrl(chapter) {
  return `https://www.churchofjesuschrist.org/study/scriptures/nt/luke/${chapter}?lang=eng`;
}
export const CHRISTMAS_URL =
  "https://www.churchofjesuschrist.org/study/scriptures/nt/luke/2?lang=eng&id=p1-p20#p1";

export const round2 = (n) => Math.round(n * 100) / 100;

/** Formats miles without trailing zeros: 3.75, 4, 0.5 */
export function fmt(n) {
  const r = round2(n);
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, "");
}

export function parseMiles(text) {
  const n = parseFloat(String(text).replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return 0;
  return round2(Math.min(n, 99));
}

/** Where a date falls in the challenge. day is 1–24 during, 25 on Christmas. */
export function phaseOf(date) {
  const m = date.getMonth(); // 0-based
  const d = date.getDate();
  if (m === 11 && d <= DAYS) return { phase: "during", day: d, year: date.getFullYear() };
  if (m === 11) return { phase: "christmas", day: CHRISTMAS, year: date.getFullYear() };
  if (m === 0) return { phase: "christmas", day: CHRISTMAS, year: date.getFullYear() - 1 };
  return { phase: "before", day: 0, year: date.getFullYear() };
}

export function blankDay() {
  return { miles: 0, done: false, read: false, stood: "", learned: "", apply: "", notes: "" };
}

export function blankState() {
  const days = {};
  for (let i = 1; i <= CHRISTMAS; i++) days[i] = blankDay();
  return {
    v: 1,
    name: "",
    goal: DEFAULT_GOAL,
    days,
    celebrated: [],
    journey: { mode: "treadmill", difficulty: "moderate", speed: 3, distance: 3.75, gps: false, sound: true },
    session: null,
  };
}

/** Fills in anything missing from older or hand-edited saves. */
export function normalize(raw) {
  const base = blankState();
  if (!raw || typeof raw !== "object") return base;
  const s = { ...base, ...raw };
  s.goal = clampGoal(s.goal);
  s.days = {};
  for (let i = 1; i <= CHRISTMAS; i++) {
    const d = { ...blankDay(), ...(raw.days && raw.days[i]) };
    d.miles = parseMiles(d.miles);
    s.days[i] = d;
  }
  s.journey = { ...base.journey, ...(raw.journey || {}) };
  s.celebrated = Array.isArray(raw.celebrated) ? raw.celebrated : [];
  return s;
}

export function clampGoal(g) {
  const n = Math.round(Number(g));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_GOAL;
  return Math.min(n, 300);
}

export function totalMiles(state) {
  let t = 0;
  for (let i = 1; i <= CHRISTMAS; i++) t += state.days[i].miles;
  return round2(t);
}

const participated = (d) => d.miles > 0 || d.done;

/**
 * The numbers on the dashboard. `today` is 1–24 during the challenge,
 * 0 before it and 25 after Christmas Eve.
 */
export function stats(state, today) {
  const goal = state.goal;
  const done = totalMiles(state);
  const remaining = round2(Math.max(0, goal - done));
  const pct = Math.min(100, Math.floor((done / goal) * 100));

  let beforeToday = 0;
  for (let i = 1; i < Math.min(today, CHRISTMAS); i++) beforeToday += state.days[i].miles;
  const daysLeft = today === 0 ? DAYS : Math.max(0, DAYS - today + 1); // includes today
  const firstDay = today === 0 ? 1 : today;
  // What today needs so the rest of the days share the remainder evenly.
  const todayTarget = daysLeft > 0 ? round2(Math.max(0, goal - beforeToday) / daysLeft) : 0;
  // Per day from tomorrow on if today's miles are already in.
  const perDay = daysLeft > 0 ? round2(remaining / daysLeft) : 0;

  let read = 0, walked = 0;
  for (let i = 1; i <= DAYS; i++) {
    if (state.days[i].read) read++;
    if (participated(state.days[i])) walked++;
  }
  return { goal, done, remaining, pct, daysLeft, todayTarget, perDay, read, walked, firstDay, streak: streak(state, today), best: bestRun(state, today) };
}

/**
 * Days in a row with a walk or a checked box, ending today. An empty today does not
 * break the run: it still counts back from yesterday, since today isn't over.
 */
export function streak(state, today) {
  const last = Math.min(today, DAYS);
  if (last < 1) return 0;
  let i = participated(state.days[last]) ? last : last - 1;
  let n = 0;
  while (i >= 1 && participated(state.days[i])) { n++; i--; }
  return n;
}

/** Longest run of days walked so far. */
export function bestRun(state, today) {
  let best = 0, run = 0;
  for (let i = 1; i <= Math.min(today || 0, DAYS); i++) {
    run = participated(state.days[i]) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Miles the gold circles and celebrations sit on: every 10, plus the quarter marks of the goal. */
export function milestones(goal) {
  const set = new Map();
  for (let m = 10; m <= goal; m += 10) set.set(m, null);
  const q = [[0.25, "quarter"], [0.5, "half"], [0.75, "three"], [1, "goal"]];
  for (const [f, kind] of q) {
    const m = Math.round(goal * f);
    if (m >= 1) set.set(m, kind);
  }
  return [...set.entries()].sort((a, b) => a[0] - b[0]).map(([mile, kind]) => ({ mile, kind }));
}

/** Milestones reached and not yet celebrated. */
export function newMilestones(state) {
  const t = totalMiles(state);
  return milestones(state.goal).filter((m) => m.mile <= t && !state.celebrated.includes(m.mile));
}

// ---------- Journey Mode ----------

export const DIFFICULTY = {
  gentle: "Gentle",
  moderate: "Moderate",
  steeper: "Steeper",
};

// Share of the walk, inclines per difficulty [low, high], and the outdoor effort cue.
const LEGS = [
  { name: "Setting out", terrain: "Flat road", share: 0.15, inc: { gentle: [0, 0], moderate: [0, 0], steeper: [1, 1] }, cue: "Easy pace",
    prompt: (ch) => `Think back on Luke ${ch}. What stood out?` },
  { name: "Rolling countryside", terrain: "Gentle uphill", share: 0.2, inc: { gentle: [1, 1], moderate: [2, 2], steeper: [3, 3] }, cue: "Steady pace",
    prompt: () => "Pray for someone by name." },
  { name: "Into the hills", terrain: "Rolling hills", share: 0.2, inc: { gentle: [2, 2], moderate: [3, 4], steeper: [5, 5] }, cue: "Brisk pace",
    prompt: () => "Name three things you're thankful for." },
  { name: "The long climb", terrain: "Steeper uphill", share: 0.15, inc: { gentle: [3, 3], moderate: [5, 6], steeper: [7, 8] }, cue: "Your strongest pace",
    prompt: () => "What's heavy right now? Give it to Him." },
  { name: "Down into the valley", terrain: "Downhill (recovery)", share: 0.12, inc: { gentle: [0, 0], moderate: [0, 0], steeper: [0, 0] }, cue: "Slow down and breathe",
    prompt: () => "Walk quietly for a few minutes." },
  { name: "The road to Bethlehem", terrain: "Gentle uphill", share: 0.18, inc: { gentle: [1, 1], moderate: [2, 2], steeper: [3, 3] }, cue: "Steady to the finish",
    prompt: (ch) => (ch ? `What can you apply from Luke ${ch} today?` : "What do you want to carry into Christmas?") },
];

/** Splits a walk into terrain legs, proportional to its distance. */
export function buildPlan(distance, difficulty = "moderate", chapter = 0) {
  const d = Math.max(0.1, Number(distance) || 3.75);
  let start = 0;
  return LEGS.map((leg, i) => {
    const end = i === LEGS.length - 1 ? d : round2(start + d * leg.share);
    const seg = {
      name: leg.name,
      terrain: leg.terrain,
      incline: leg.inc[difficulty] || leg.inc.moderate,
      cue: leg.cue,
      prompt: leg.prompt(chapter),
      start,
      end,
    };
    start = end;
    return seg;
  });
}

export function inclineText([lo, hi], offset = 0) {
  const a = Math.max(0, lo + offset), b = Math.max(0, hi + offset);
  return a === b ? `${a}%` : `${a}–${b}%`;
}

/** Elapsed ms of a session at time `now`. */
export function elapsed(s, now) {
  return s.elapsedMs + (s.runningSince != null ? now - s.runningSince : 0);
}

/** Distance walked so far: GPS total, or speed × time since the last correction. */
export function sessionDistance(s, now) {
  if (s.gps) return s.distBase;
  const ms = elapsed(s, now) - s.distAt;
  return Math.max(0, s.distBase + (s.speed * ms) / 3_600_000);
}

export function segmentIndex(s, dist) {
  let i = s.plan.findIndex((seg) => dist < seg.end);
  if (i === -1) i = s.plan.length - 1;
  return Math.max(i, Math.min(s.minSeg || 0, s.plan.length - 1));
}

/** Great-circle distance in miles between two GPS fixes. */
export function haversineMiles(a, b) {
  const R = 3958.8;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function clock(ms) {
  const t = Math.floor(ms / 1000);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0"), ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

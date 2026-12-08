import {
  DAYS, CHRISTMAS, CHAPTERS, CHRISTMAS_URL, lukeUrl, fmt, parseMiles, round2,
  phaseOf, normalize, blankState, clampGoal, totalMiles, stats, milestones, newMilestones,
} from "./logic.js";
import { openJourney, resumeJourney } from "./journey.js";

const KEY = "walk-to-bethlehem";
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const icon = (id, cls = "") => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// A button that was just pressed ignores more presses for a moment.
function settling(b, ms = 450) {
  const t = performance.now();
  if (b._lastPress && t - b._lastPress < ms) return true;
  b._lastPress = t;
  return false;
}
// Wrong input: a short sideways shake (a gentle glow instead when motion is reduced).
function shake(el) {
  if (!el) return;
  el.classList.remove("shake");
  void el.offsetWidth;
  el.classList.add("shake");
  setTimeout(() => el.classList.remove("shake"), 420);
}

// ---------- State ----------
let state = load();
function load() {
  try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return blankState(); }
}
let unsaved = false; // a reflection still waiting on its short typing pause
function save() {
  unsaved = false;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { toast("Couldn't save", "Your browser's storage is full or turned off."); }
}

// ?today=2026-12-25 previews another date without touching saved progress.
const override = new URLSearchParams(location.search).get("today");
const now = () => (override ? new Date(`${override}T12:00:00`) : new Date());
let when = phaseOf(now());

const dayDate = (n) => new Date(when.year, 11, n);
const short = (n) => dayDate(n).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const isFuture = (n) => when.phase === "before" || (when.phase === "during" && n > when.day);

const longDate = (n) => dayDate(n).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

// ---------- Day panel (used by Today on the map and by the day sheet) ----------
const panels = new Set();

function dayPanel(n, { today = false, sheet = false } = {}) {
  const el = document.createElement("div");
  el.className = "panel";
  const d = () => state.days[n];
  const xmas = n === CHRISTMAS;
  const future = isFuture(n);
  const fields = xmas
    ? [["stood", "What will you remember from this December?"], ["learned", "How do you know Him better now?"], ["notes", "Notes"]]
    : [["stood", "What stood out to me?"], ["learned", "What did I learn about Jesus Christ?"], ["apply", "What can I apply today?"], ["notes", "Notes"]];

  const close = sheet ? `<button type="submit" class="icon-btn" aria-label="Close">${icon("i-x")}</button>` : "";
  const head = xmas
    ? `<div class="panel-head">
         <h2 class="pin xmas-title" ${sheet ? 'id="sheetTitle"' : ""}>We made it to Bethlehem.</h2>${close}
       </div>
       <p class="when">Christmas Day, December 25</p>
       <p class="theme">The miles were the challenge. Coming closer to Christ was the point.</p>
       <dl class="xmas-stats" data-xstats></dl>`
    : `<div class="panel-head">
         <h2 class="pin" ${sheet ? 'id="sheetTitle"' : ""}>Luke ${n}</h2>${close}
       </div>
       <p class="when">${today ? `<b>Today</b>, ` : ""}${esc(longDate(n))}</p>
       <p class="theme">${esc(CHAPTERS[n - 1])}</p>`;

  const readRow = `<div class="read-row">
      <a class="btn" data-readlink href="${xmas ? CHRISTMAS_URL : lukeUrl(n)}" target="_blank" rel="noopener">
        ${icon("i-book")} <span>Read ${xmas ? "Luke 2:1–20" : `Luke ${n}`}</span> ${icon("i-out")}</a>
      ${xmas ? "" : `<button type="button" class="btn" data-read aria-pressed="false"></button>`}
    </div>`;

  const walkRow = future
    ? `<div class="walk-row"><p class="locked-note">Miles open on ${esc(short(n))}. You can read ahead.</p></div>`
    : `<div class="walk-row">
        <div class="goal-line"><strong data-goal></strong><span data-goal-sub></span></div>
        <div class="walk-actions">
          <div class="stepper">
            <button type="button" data-step="-0.25" data-minus aria-label="Quarter mile less">−</button>
            <label><input data-miles inputmode="decimal" enterkeyhint="done" aria-label="Miles walked"><span class="unit">mi</span></label>
            <button type="button" data-step="0.25" aria-label="Quarter mile more">+</button>
          </div>
          <p class="field-error" data-miles-error role="alert" hidden></p>
          ${today || xmas ? `<button type="button" class="btn wide" data-journey>${icon("i-walk")} ${xmas ? "Celebration walk" : "Start Journey Mode"}</button>` : ""}
        </div>
      </div>`;

  const doneRow = future || xmas ? "" : `<div class="done-row"><button type="button" class="btn wide" data-done aria-pressed="false"></button></div>`;

  const reflect = `<details class="reflect" ${xmas ? "open" : ""}>
      <summary><span>${xmas ? "A last reflection" : "Reflect"}<span class="optional">optional</span></span></summary>
      ${fields.map(([k, label]) => `<label class="field"><span>${label}</span><textarea data-field="${k}" rows="3"></textarea></label>`).join("")}
      <p class="saved" data-saved></p>
    </details>`;

  el.innerHTML = head + readRow + walkRow + doneRow + reflect;

  // Wire up
  for (const ta of el.querySelectorAll("[data-field]")) {
    ta.value = d()[ta.dataset.field] || "";
    let t;
    ta.addEventListener("input", () => {
      d()[ta.dataset.field] = ta.value;
      clearTimeout(t);
      unsaved = true;
      $("[data-saved]", el).textContent = "";
      t = setTimeout(() => { save(); $("[data-saved]", el).textContent = "Saved"; }, 400);
    });
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    // Toggles ignore a burst of taps: five fast taps on "Mark day complete" log it once.
    if ((b.hasAttribute("data-read") || b.hasAttribute("data-done")) && settling(b)) return;
    if (b.hasAttribute("data-read")) { d().read = !d().read; commit(); }
    else if (b.hasAttribute("data-done")) {
      d().done = !d().done;
      commit();
      if (d().done) {
        b.classList.add("just-done");
        setTimeout(() => b.classList.remove("just-done"), 700);
        toast(`Dec ${n} complete`, d().miles ? `${fmt(d().miles)} miles closer to Bethlehem.` : "One more day on the road.");
      }
    } else if (b.dataset.step) {
      if (b.disabled) return;
      d().miles = parseMiles(round2(d().miles + Number(b.dataset.step)));
      commit();
    } else if (b.hasAttribute("data-journey")) {
      if (sheet) $("#daySheet").close();
      startJourney(n);
    }
  });
  const milesInput = $("[data-miles]", el);
  if (milesInput) {
    const err = $("[data-miles-error]", el);
    // parseMiles caps at 99, so check the typed number itself.
    const typed = (v) => parseFloat(String(v).replace(",", ".")) || 0;
    const valid = (v) => /^\s*(\d+([.,]\d*)?|[.,]\d+)?\s*$/.test(v) && typed(v) <= 99;
    const showErr = (msg) => {
      err.textContent = msg; err.hidden = !msg;
      if (msg) shake($(".stepper", el));
    };
    // Typing is saved as you go, so closing the app mid-entry keeps the number.
    milesInput.addEventListener("input", () => {
      if (valid(milesInput.value)) { d().miles = parseMiles(milesInput.value); save(); showErr(""); }
    });
    milesInput.addEventListener("change", () => {
      if (!valid(milesInput.value)) {
        showErr(typed(milesInput.value) > 99 ? "That's more than a day's walk. Try 99 or less." : "Use a number, like 3.5");
        milesInput.value = fmt(d().miles);
        return;
      }
      showErr("");
      d().miles = parseMiles(milesInput.value);
      commit();
    });
    milesInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); milesInput.blur(); } });
    milesInput.addEventListener("focus", () => milesInput.select());
  }

  const update = () => {
    const day = d();
    const r = $("[data-read]", el);
    if (r) { r.setAttribute("aria-pressed", day.read); r.innerHTML = day.read ? `${icon("i-check")} Read` : "Mark read"; }
    const dn = $("[data-done]", el);
    if (dn) { dn.setAttribute("aria-pressed", day.done); dn.innerHTML = day.done ? `${icon("i-check")} Day complete` : "Mark day complete"; }
    if (milesInput && document.activeElement !== milesInput) milesInput.value = fmt(day.miles);
    const minus = $("[data-minus]", el);
    if (minus) {
      minus.disabled = day.miles <= 0;
      minus.setAttribute("aria-label", day.miles <= 0 ? "Quarter mile less (already at 0)" : "Quarter mile less");
    }
    // One filled button at a time: read first, then walk.
    const rl = $("[data-readlink]", el), jb = $("[data-journey]", el);
    rl?.classList.toggle("primary", xmas || !day.read);
    jb?.classList.toggle("primary", !xmas && day.read);
    const g = $("[data-goal]", el), gs = $("[data-goal-sub]", el);
    if (g) {
      const st = stats(state, when.day);
      if (xmas) { g.textContent = "Your last miles"; gs.textContent = day.miles ? `${fmt(day.miles)} mi` : "Any distance"; }
      else if (today) {
        const left = round2(st.todayTarget - day.miles);
        g.textContent = `Today’s stretch ${fmt(st.todayTarget)} mi`;
        gs.textContent = st.remaining === 0 ? "Goal reached" : left > 0 ? `${fmt(left)} to go` : "Met";
      } else { g.textContent = "Miles walked"; gs.textContent = ""; }
    }
    const xs = $("[data-xstats]", el);
    if (xs) {
      const st = stats(state, when.day);
      xs.innerHTML = `<div><dt>Miles walked</dt><dd>${fmt(st.done)}</dd></div>
        <div><dt>Chapters of Luke</dt><dd>${st.read}</dd></div>
        <div><dt>Days on the road</dt><dd>${st.walked}</dd></div>`;
    }
  };
  update();
  panels.add(update);
  return { el, dispose: () => panels.delete(update) };
}

// ---------- The road: every day is a stop on one map ----------
// Places along one likely road (the Jordan valley), as a share of the goal.
const PLACES = [
  { f: 0, name: "Nazareth", town: "city" },
  { f: 0.07, name: "Mount Tabor", hill: true },
  { f: 0.25, name: "Beth-shean", town: "town" },
  { f: 0.5, name: "The Jordan", water: true },
  { f: 0.79, name: "Jericho", town: "town" },
  { f: 0.93, name: "Jerusalem", town: "town" },
];
const stopMile = (n) => round2(((n - 1) * state.goal) / DAYS); // where day n's stretch begins
let hereLi = null;
let todayPanel = null;

function renderRoute() {
  const list = $("#stops");
  todayPanel?.dispose();
  todayPanel = null;
  hereLi = null;
  const items = [];
  const places = PLACES.map((p) => ({ ...p, mile: round2(p.f * state.goal) }));
  let pi = 0;
  for (let n = 1; n <= DAYS + 1; n++) {
    const m = n > DAYS ? state.goal : stopMile(n);
    while (pi < places.length && places[pi].mile <= m && !(n > DAYS)) items.push({ place: places[pi++] });
    items.push({ day: n, mile: m });
  }
  list.innerHTML = "";
  for (const it of items) {
    const li = document.createElement("li");
    li.dataset.mile = it.mile ?? it.place.mile;
    if (it.place) {
      const p = it.place;
      li.className = `place ${p.town || ""} ${p.hill ? "hill" : ""} ${p.water ? "water" : ""}`;
      li.dataset.kind = p.town || (p.hill ? "hill" : "water");
      li.innerHTML = `<span class="pin">${esc(p.name)}</span>`;
    } else {
      const n = it.day;
      const expanded = (when.phase === "during" && n === when.day) || (when.phase === "christmas" && n === CHRISTMAS) || (when.phase === "before" && n === 1);
      li.className = `stop ${n === CHRISTMAS ? "bethlehem" : ""}`;
      li.dataset.day = n;
      if (expanded) {
        li.classList.add("here");
        hereLi = li;
        if (when.phase === "before") li.append(beforePanel());
        else {
          todayPanel = dayPanel(n, { today: true });
          li.append(todayPanel.el);
          const cu = Object.assign(document.createElement("div"), { id: "catchup", className: "catchup" });
          li.append(cu);
        }
      } else {
        li.innerHTML = `<button type="button" class="stop-btn" data-open="${n}"></button>`;
      }
    }
    list.append(li);
  }
  updateStops();
  renderCatchup();
}

function beforePanel() {
  const st = stats(state, 0);
  const el = document.createElement("div");
  el.className = "panel";
  el.innerHTML = `<div class="panel-head"><h2 class="pin">Luke 1 is first</h2></div>
    <p class="when">The road opens ${esc(longDate(1))}</p>
    <p class="theme">${esc(CHAPTERS[0])}</p>
    <div class="read-row"><a class="btn primary" href="${lukeUrl(1)}" target="_blank" rel="noopener">${icon("i-book")} <span>Read Luke 1</span> ${icon("i-out")}</a></div>
    <div class="walk-row"><div class="goal-line"><strong>${fmt(st.todayTarget)} mi a day</strong><span>${st.goal} miles in 24 days</span></div>
    <button type="button" class="btn wide" id="tryJourney">${icon("i-walk")} Try Journey Mode</button></div>`;
  $("#tryJourney", el).onclick = () => startJourney(0);
  return el;
}

// The compact stops: date, chapter, and what's logged. Updated in place so Today keeps focus.
function updateStops() {
  for (const b of document.querySelectorAll("#stops .stop-btn")) {
    const n = Number(b.dataset.open);
    const d = state.days[n];
    if (n === CHRISTMAS) {
      b.className = "stop-btn xmas-btn";
      b.setAttribute("aria-label", `December 25, Bethlehem, Luke 2:1 to 20${d.miles ? `, ${fmt(d.miles)} miles` : ""}`);
      b.innerHTML = `<span class="s-date">Dec 25</span>
        <span class="s-ch"><b class="pin">Bethlehem</b><span class="s-theme">Christmas Day <span class="sep">·</span> Luke 2:1–20</span></span>
        <span class="s-log">${d.miles ? `<b>${fmt(d.miles)}</b> mi` : ""}</span>`;
      continue;
    }
    const future = isFuture(n);
    const open = !future && !d.miles && !d.done;
    b.className = `stop-btn ${future ? "ahead" : ""} ${open ? "open" : ""} ${d.miles || d.done ? "walked" : ""}`;
    b.setAttribute("aria-label", `December ${n}, Luke ${n}${d.miles ? `, ${fmt(d.miles)} miles` : ""}${d.done ? ", complete" : ""}${d.read ? ", read" : ""}${open ? ", not logged yet" : ""}`);
    const marks = `${d.read ? icon("i-book", "mark") : ""}${d.done ? icon("i-check", "mark") : ""}`;
    b.innerHTML = `<span class="s-date">Dec ${n}</span>
      <span class="s-ch"><b class="pin">Luke ${n}</b><span class="s-theme">${esc(CHAPTERS[n - 1])}</span></span>
      <span class="s-log">${d.miles ? `<b>${fmt(d.miles)}</b> mi` : open ? "<em>Add miles</em>" : ""}${marks ? `<span class="s-marks">${marks}</span>` : ""}</span>`;
  }
}

// Past days with nothing logged, one tap from Today.
function renderCatchup() {
  const box = $("#catchup");
  if (!box) return;
  const last = when.phase === "christmas" ? DAYS : when.day - 1;
  const open = [];
  for (let n = 1; n <= last; n++) if (!state.days[n].miles && !state.days[n].done) open.push(n);
  box.hidden = !open.length;
  box.innerHTML = open.length
    ? `<span>Not logged yet:</span> ${open.map((n) => `<button type="button" class="link" data-catchup="${n}">Dec ${n}</button>`).join(" ")}`
    : "";
}
$("#stops").addEventListener("click", (e) => {
  const c = e.target.closest("[data-catchup]");
  if (c) return openDay(Number(c.dataset.catchup), { focusMiles: true });
  const b = e.target.closest("[data-open]");
  if (!b) return;
  const n = Number(b.dataset.open);
  if (n === CHRISTMAS) {
    if (when.phase === "christmas") return;
    return toast("Not yet", "Bethlehem opens on Christmas morning.");
  }
  openDay(n, { focusMiles: !state.days[n].miles && !isFuture(n) && !state.days[n].done });
});

// ---------- Drawing the map under the stops ----------
const SVGNS = "http://www.w3.org/2000/svg";
let geo = null;          // the measured road: points, lengths, anchors
let geoKey = "";
let drawQueued = false;
let animateInk = false;

function queueDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => { drawQueued = false; drawMap(); });
}

function measure() {
  const map = $("#routeMap");
  const top = map.getBoundingClientRect().top;
  const W = map.clientWidth, H = map.clientHeight;
  const anchors = [...map.querySelectorAll("#stops > li")].map((li) => {
    const pin = li.querySelector(".pin") || li;
    const r = pin.getBoundingClientRect();
    const line = parseFloat(getComputedStyle(pin).lineHeight) || 24;
    return { li, mile: Number(li.dataset.mile), y: Math.round(r.top - top + Math.min(r.height, line) / 2) };
  });
  return { W, H, anchors };
}

function yAt(anchors, m) {
  if (m <= anchors[0].mile) return anchors[0].y;
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1], b = anchors[i];
    if (m <= b.mile) return b.mile === a.mile ? a.y : a.y + ((b.y - a.y) * (m - a.mile)) / (b.mile - a.mile);
  }
  return anchors[anchors.length - 1].y;
}

function drawMap() {
  const svg = $("#terrain");
  const { W, H, anchors } = measure();
  if (!anchors.length || !W) return;
  const key = `${W}|${H}|${anchors.map((a) => a.y).join(",")}|${state.goal}`;
  if (key !== geoKey) { geoKey = key; buildMap(svg, W, H, anchors); }
  paintMap();
}

function buildMap(svg, W, H, anchors) {
  const g = state.goal;
  const y0 = anchors[0].y, yEnd = anchors[anchors.length - 1].y;
  const find = (name) => anchors.find((a) => a.li.textContent.trim() === name)?.y;
  const yJer = find("Jericho") ?? yEnd - 200;
  const yTabor = find("Mount Tabor") ?? y0 + 60;
  const yJerusalem = find("Jerusalem") ?? yEnd - 80;
  const road = W - 52;
  // The road wanders, then climbs west out of the Jordan valley after Jericho.
  const rx = (y) => {
    const lean = y > yJer ? Math.min(1, (y - yJer) / Math.max(1, yEnd - yJer)) * 20 : 0;
    return road + 9 * Math.sin(y / 70) + 4 * Math.sin(y / 23) - lean;
  };
  const pts = [];
  for (let y = y0; y < yEnd; y += 5) pts.push([rx(y), y]);
  pts.push([rx(yEnd), yEnd]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const d = "M" + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" L");
  const L = cum[cum.length - 1];
  const lenAtY = (y) => {
    const i = Math.max(0, Math.min(pts.length - 1, Math.round((y - y0) / 5)));
    return cum[i];
  };

  // Water: the Sea of Galilee, the Jordan, the Dead Sea, along the east (right) edge.
  const rv = (y) => W - 16 + 3 * Math.sin(y / 31);
  const galY = yTabor;
  const deadTop = yJer - 30;
  let river = `M${rv(galY + 40).toFixed(1)} ${galY + 40}`;
  for (let y = galY + 44; y <= deadTop; y += 6) river += ` L${rv(y).toFixed(1)} ${y}`;
  const deadH = Math.max(120, yEnd - deadTop + 40);

  // Hill country: contour rings around Tabor and the Jerusalem ridge.
  const rings = (cx, cy, n, step) => Array.from({ length: n }, (_, k) => {
    const r = 10 + k * step;
    let p = "";
    for (let a = 0; a <= 360; a += 15) {
      const t = (a * Math.PI) / 180;
      const wob = 1 + 0.12 * Math.sin(3 * t + k) + 0.06 * Math.sin(5 * t);
      p += `${a ? "L" : "M"}${(cx + Math.cos(t) * r * 0.8 * wob).toFixed(1)} ${(cy + Math.sin(t) * r * 1.3 * wob).toFixed(1)}`;
    }
    return `<path d="${p}Z"/>`;
  }).join("");

  // Mile ticks along the road, numbered every ten.
  const step = g <= 120 ? 1 : 5, every = g <= 120 ? 10 : 50;
  let ticks = "", labels = "";
  for (let m = step; m < g; m += step) {
    const y = yAt(anchors, m), x = rx(y);
    ticks += `<line data-m="${m}" x1="${(x - 10).toFixed(1)}" x2="${(x - 4).toFixed(1)}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/>`;
    if (m % every === 0) labels += `<text x="${(x - 13).toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="end">${m}</text>`;
  }

  // Quarter flags: pennants that fill in once you pass them.
  const flags = milestones(g).filter((m) => m.kind && m.kind !== "goal").map((m) => {
    const y = yAt(anchors, m.mile), x = rx(y) + 5;
    return `<g class="flag" data-flag="${m.mile}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
      <circle class="flag-ring" r="11"/><path class="flag-pole" d="M0 0 V-18"/><path class="flag-cloth" d="M0 -18 L13 -13.5 L0 -9Z"/></g>`;
  }).join("");

  // Stops: towns as map squares, days as waypoints.
  const marks = anchors.map((a) => {
    const x = rx(a.y).toFixed(1), y = a.y;
    const kind = a.li.dataset.kind;
    if (a.li.classList.contains("bethlehem") || kind === "city") return `<g class="city" transform="translate(${x} ${y})"><rect x="-7" y="-7" width="14" height="14"/><rect class="hole" x="-3" y="-3" width="6" height="6"/></g>`;
    if (kind === "town") return `<rect class="town" x="${(x - 4.5)}" y="${y - 4.5}" width="9" height="9"/>`;
    if (kind === "hill") return `<path class="peak" d="M${x - 6} ${y + 4} L${x} ${y - 6} L${+x + 6} ${y + 4}Z"/>`;
    if (kind === "water") return "";
    return `<circle class="wp" data-wp="${a.li.dataset.day}" cx="${x}" cy="${y}" r="5"/>`;
  }).join("");

  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("width", W);
  svg.setAttribute("height", H);
  svg.innerHTML = `
    <g class="contours">${rings(rx(yTabor) - 28, yTabor, 3, 7)}${rings(rx(yJerusalem) - 24, yJerusalem + 10, 4, 8)}</g>
    <g class="water">
      <ellipse cx="${W - 4}" cy="${galY}" rx="20" ry="44"/>
      <ellipse cx="${W - 2}" cy="${deadTop + deadH / 2}" rx="17" ry="${deadH / 2}"/>
      <path class="river" d="${river}"/>
    </g>
    <path class="road-ahead" d="${d}"/>
    <path class="road-walked" d="${d}" style="stroke-dasharray:${L.toFixed(1)} ${(L + 20).toFixed(1)};stroke-dashoffset:${L.toFixed(1)}"/>
    <g class="ticks">${ticks}</g><g class="tick-labels">${labels}</g>
    <g class="marks">${marks}</g>
    <g class="flags">${flags}</g>
    <g class="here" style="transform:translate(${rx(y0).toFixed(1)}px,${y0}px)"><circle class="here-halo" r="10"/><circle class="here-dot" r="5.5"/></g>`;
  geo = { anchors, rx, lenAtY, L, fresh: true };
}

// The parts that change with your miles: walked road, ticks, waypoints, flags, you-are-here.
function paintMap() {
  if (!geo) return;
  const svg = $("#terrain");
  const t = Math.min(totalMiles(state), state.goal);
  const y = yAt(geo.anchors, t);
  const walked = $(".road-walked", svg);
  const calmNow = calm() || !animateInk || geo.fresh;
  walked.classList.toggle("moving", !calmNow);
  $(".here", svg).classList.toggle("moving", !calmNow);
  walked.style.strokeDashoffset = (geo.L - geo.lenAtY(y)).toFixed(1);
  $(".here", svg).style.transform = `translate(${geo.rx(y).toFixed(1)}px,${y.toFixed(1)}px)`;
  geo.fresh = false;
  animateInk = false;
  for (const l of svg.querySelectorAll(".ticks line")) l.classList.toggle("on", Number(l.dataset.m) <= t);
  for (const f of svg.querySelectorAll(".flag")) f.classList.toggle("on", Number(f.dataset.flag) <= t);
  for (const c of svg.querySelectorAll(".wp")) {
    const n = Number(c.dataset.wp), d = state.days[n];
    const future = isFuture(n);
    c.setAttribute("class", `wp ${d.miles || d.done ? "walked" : future ? "ahead" : "open"} ${hereLi?.dataset.day == n ? "today" : ""}`);
    c.setAttribute("r", hereLi?.dataset.day == n ? 7 : 5);
  }
}

new ResizeObserver(queueDraw).observe($("#stops"));
document.fonts?.ready.then(queueDraw);

// ---------- Scale bar (progress) + key ----------
function renderProgress() {
  const st = stats(state, when.day);
  renderScale(st);
  renderKey(st);
  $("#goalWords").textContent = `${st.goal} miles`;
}

function renderScale(st) {
  const box = $("#scale");
  const g = st.goal;
  const f = Math.min(1, st.done / g);
  const STEPS = [1, 2, 5, 10, 20, 25, 50, 100];
  const step = STEPS.find((s) => g / s <= 9) || 100;
  let segs = "";
  for (let m = 0, i = 0; m < g; m += step, i++) segs += `<i class="${i % 2 ? "" : "dark"}" style="left:${((m / g) * 100).toFixed(3)}%;width:${((Math.min(step, g - m) / g) * 100).toFixed(3)}%"></i>`;
  const qs = milestones(g).filter((m) => m.kind);
  const nums = [{ mile: 0 }, ...qs].map((m) => `<span style="--at:${((m.mile / g) * 100).toFixed(2)}%">${m.mile}</span>`).join("");
  const pins = qs.filter((m) => m.kind !== "goal").map((m) => `<b class="${st.done >= m.mile ? "on" : ""}" style="--at:${((m.mile / g) * 100).toFixed(2)}%"></b>`).join("");
  let line;
  if (f >= 1) line = `<strong>${fmt(st.done)} mi</strong> <span class="arrived">You made it to Bethlehem</span>`;
  else line = `<strong>${fmt(st.done)} mi</strong> <span>${fmt(st.remaining)} to Bethlehem</span>`;
  if (!box.firstChild) {
    box.innerHTML = `<p class="scale-line"></p>
      <div class="scale-bar" role="progressbar" aria-valuemin="0" aria-label="Miles walked">
        <span class="segs"></span><span class="fill"></span><span class="pins" aria-hidden="true"></span>
      </div>
      <div class="scale-nums" aria-hidden="true"></div>`;
    box.style.setProperty("--f", 0);
    requestAnimationFrame(() => requestAnimationFrame(() => box.style.setProperty("--f", f)));
  } else box.style.setProperty("--f", f);
  $(".scale-line", box).innerHTML = line;
  $(".segs", box).innerHTML = segs;
  $(".pins", box).innerHTML = pins;
  $(".scale-nums", box).innerHTML = nums;
  const bar = $(".scale-bar", box);
  bar.setAttribute("aria-valuemax", g);
  bar.setAttribute("aria-valuenow", st.done);
  bar.setAttribute("aria-valuetext", `${fmt(st.done)} of ${g} miles`);
  box.classList.toggle("arrived", f >= 1);
}

function renderKey(st) {
  const ahead = st.remaining === 0
    ? "You made it"
    : when.phase === "christmas" ? `${fmt(st.remaining)} mi` : `${fmt(st.remaining)} mi <span class="sep">·</span> ${fmt(when.phase === "during" ? st.perDay : st.todayTarget)} a day`;
  const run = st.streak || !st.best
    ? [`${st.streak} ${st.streak === 1 ? "day" : "days"}`, "In a row"]
    : [`${st.best} ${st.best === 1 ? "day" : "days"}`, "Best run"];
  const sym = {
    walked: `<svg viewBox="0 0 28 12"><path class="k-walked" d="M1 6 H27"/></svg>`,
    ahead: `<svg viewBox="0 0 28 12"><path class="k-ahead" d="M1 6 H27"/></svg>`,
    day: `<svg viewBox="0 0 28 12"><circle class="k-wp" cx="14" cy="6" r="4.5"/></svg>`,
    read: `<svg viewBox="0 0 28 12"><use href="#i-book" x="8" y="-0" width="12" height="12"/></svg>`,
    run: `<svg viewBox="0 0 28 12"><circle class="k-wp" cx="5" cy="6" r="3.5"/><circle class="k-wp" cx="14" cy="6" r="3.5"/><circle class="k-wp" cx="23" cy="6" r="3.5"/></svg>`,
  };
  $("#key").innerHTML = [
    [sym.walked, "Walked", `${fmt(st.done)} of ${st.goal} mi <span class="sep">·</span> ${st.pct}%`],
    [sym.ahead, "Still ahead", ahead],
    [sym.day, "Days walked", `${st.walked} of 24`],
    [sym.read, "Chapters read", `${st.read} of 24`],
    [sym.run, run[1], run[0]],
  ].map(([s, dt, dd]) => `<div><dt>${s}<span>${dt}</span></dt><dd>${dd}</dd></div>`).join("");
}

// ---------- Day sheet ----------
let sheetPanel = null;
function openDay(n, { focusMiles = false } = {}) {
  if (hereLi && Number(hereLi.dataset.day) === n) { hereLi.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" }); return; }
  const dlg = $("#daySheet");
  const form = $("#dayForm");
  sheetPanel?.dispose();
  sheetPanel = dayPanel(n, { sheet: true });
  form.innerHTML = "";
  form.append(sheetPanel.el);
  dlg.showModal();
  dlg.scrollTop = 0;
  if (focusMiles) $("[data-miles]", form)?.focus();
}
$("#daySheet").addEventListener("close", () => { sheetPanel?.dispose(); sheetPanel = null; });
$("#daySheet").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---------- Commit + milestones ----------
const MSG = {
  quarter: ["A quarter of the way", "Keep walking. Keep reading."],
  half: ["Halfway to Bethlehem", "The road is shorter from here."],
  three: ["Three quarters there", "Bethlehem is in sight."],
  goal: ["You made it to Bethlehem", "Every mile, every chapter. Well done."],
};
const STAMP = { quarter: "One quarter", half: "Halfway", three: "Three quarters" };
function commit() {
  save();
  const t = totalMiles(state);
  // Taking miles back off lets a milestone celebrate again when it's reached for real.
  state.celebrated = state.celebrated.filter((m) => m <= t);
  const fresh = newMilestones(state);
  let best = null;
  if (fresh.length) {
    state.celebrated.push(...fresh.map((m) => m.mile));
    save();
    best = [...fresh].reverse().find((m) => m.kind) || fresh[fresh.length - 1];
  }
  animateInk = true;
  renderProgress();
  updateStops();
  renderCatchup();
  for (const u of panels) u();
  drawMap();
  if (best) {
    const [title, sub] = best.kind ? MSG[best.kind] : [`Mile ${best.mile}`, "Another mile marker passed."];
    if (best.kind) celebrate(best, title, sub); else toast(title, sub);
  }
}

// ---------- Celebrations ----------
// Quarter, half and three quarters: a survey stamp lands and the flag on the map fills.
// Reaching Bethlehem: the whole road is drawn again, by night, ending at the town.
function celebrate(m, title, sub) {
  const box = $("#celebrate");
  const st = stats(state, when.day);
  const arrived = m.kind === "goal";
  box.className = `celebrate ${arrived ? "arrive" : "milestone"}`;
  if (arrived) {
    box.innerHTML = `<div class="arrival" role="dialog" aria-modal="true" aria-labelledby="celTitle" tabindex="-1">
        ${arrivalMap()}
        <div class="arrival-text">
          <h2 id="celTitle">${esc(title)}</h2>
          <p class="cel-stats">${fmt(st.done)} miles <span class="sep">·</span> ${st.read} chapters of Luke <span class="sep">·</span> ${st.walked} days on the road</p>
          <p class="cel-sub">${esc(sub)}</p>
          <p class="cel-note">${state.name ? `${esc(state.name)}, every` : "Every"} step from Nazareth counted. Keep walking with Luke through Christmas.</p>
          <button type="button" class="btn primary wide" data-cel-close>Keep walking</button>
        </div>
      </div>`;
  } else {
    const flag = document.querySelector(`#terrain [data-flag="${m.mile}"]`);
    flag?.classList.remove("flash"); void flag?.getBBox?.(); flag?.classList.add("flash");
    box.innerHTML = `<div class="stamp" role="status" aria-labelledby="celTitle">
        <p class="stamp-big" id="celTitle">${STAMP[m.kind]}</p>
        <p class="stamp-small">Mile ${m.mile} <span class="sep">·</span> ${esc(short(Math.min(Math.max(when.day, 1), CHRISTMAS)))}</p>
      </div>
      <p class="stamp-caption"><span class="sr">${esc(title)}. </span>${esc(sub)} <span>${fmt(st.remaining)} miles to Bethlehem.</span></p>`;
  }
  box.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add("in")));
  const close = () => {
    clearTimeout(box._t);
    box.classList.remove("in");
    setTimeout(() => { box.hidden = true; box.innerHTML = ""; }, calm() ? 0 : 220);
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  box.onclick = (e) => { if (!arrived || e.target.closest("[data-cel-close]")) close(); };
  if (arrived) { $("[data-cel-close]", box).focus({ preventScroll: true, focusVisible: false }); if (navigator.vibrate) navigator.vibrate([60, 60, 60, 60, 180]); }
  else { clearTimeout(box._t); box._t = setTimeout(close, 3400); if (navigator.vibrate) navigator.vibrate(40); }
}

// A small night copy of the whole road for the arrival screen.
function arrivalMap() {
  const pts = [];
  for (let y = 30; y <= 266; y += 4) pts.push([62 + 10 * Math.sin(y / 30) + 4 * Math.sin(y / 11) - (y > 200 ? (y - 200) * 0.3 : 0), y]);
  const d = "M" + pts.map((p) => `${p[0].toFixed(1)} ${p[1]}`).join(" L");
  const last = pts[pts.length - 1];
  return `<svg class="arrival-map" viewBox="0 0 130 300" aria-hidden="true">
    <ellipse class="a-water" cx="116" cy="46" rx="12" ry="26"/>
    <path class="a-river" d="M110 72 C 106 110, 114 150, 108 196"/>
    <ellipse class="a-water" cx="114" cy="246" rx="11" ry="44"/>
    <path class="a-road-under" d="${d}"/>
    <path class="a-road" d="${d}" pathLength="1"/>
    <rect class="a-city" x="${pts[0][0] - 6}" y="${pts[0][1] - 6}" width="12" height="12"/>
    <text class="a-label" x="${pts[0][0]}" y="${pts[0][1] - 13}" text-anchor="middle">NAZARETH</text>
    <g class="a-end" transform="translate(${last[0].toFixed(1)} ${last[1]})"><rect x="-8" y="-8" width="16" height="16"/><rect class="a-hole" x="-3.5" y="-3.5" width="7" height="7"/></g>
    <text class="a-label a-end-label" x="${last[0]}" y="${last[1] + 26}" text-anchor="middle">BETHLEHEM</text>
  </svg>`;
}

// ---------- Name + goal ----------
const nameIn = $("#name"), goalIn = $("#goal");
nameIn.value = state.name;
goalIn.value = state.goal;
nameIn.addEventListener("input", () => { state.name = nameIn.value; save(); });
const goalErr = $("#goalError");
// Checked when you leave the box: a bad goal shakes and explains instead of quietly turning into 90.
goalIn.addEventListener("change", () => {
  const n = Number(goalIn.value.trim());
  if (!Number.isInteger(n) || n < 1 || n > 300) {
    goalErr.textContent = "Pick a goal from 1 to 300 miles.";
    goalErr.hidden = false;
    shake(goalIn.closest(".line-field"));
    goalIn.value = state.goal;
    return;
  }
  goalErr.hidden = true;
  state.goal = clampGoal(n);
  goalIn.value = state.goal;
  // Don't fire celebrations for miles already walked just because the goal moved.
  const t = totalMiles(state);
  state.celebrated = milestones(state.goal).filter((m) => m.mile <= t).map((m) => m.mile);
  commit();
  renderAll();
});
goalIn.addEventListener("focus", () => goalIn.select());
goalIn.addEventListener("input", () => { goalErr.hidden = true; });
for (const inp of [nameIn, goalIn]) inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); inp.blur(); } });

// ---------- Hymns ----------
const HYMNS = ["Silent Night", "O Little Town of Bethlehem", "Away in a Manger", "Joy to the World", "Far, Far Away on Judea’s Plains",
  "With Wondering Awe", "Once in Royal David’s City", "Angels We Have Heard on High", "Hark! The Herald Angels Sing", "O Come, All Ye Faithful",
  "It Came upon the Midnight Clear", "The First Noel"];
$("#hymns").innerHTML = HYMNS.map((h) =>
  `<li><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(h + " hymn")}" target="_blank" rel="noopener">${esc(h)}</a></li>`).join("");

// ---------- Back up / restore / start over ----------
$("#exportBtn").onclick = () => {
  const blob = new Blob([JSON.stringify({ ...state, session: null }, null, 1)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `walk-to-bethlehem-${when.year}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  flash($("#exportBtn"), "Backup saved");
};
// Swap a text button's label for a short confirmation, then put it back.
function flash(b, text) {
  b._label ??= b.textContent;
  b.textContent = text;
  b.classList.add("flashed");
  clearTimeout(b._ft);
  b._ft = setTimeout(() => { b.textContent = b._label; b.classList.remove("flashed"); }, 2000);
}
$("#shareBtn").onclick = async () => {
  const b = $("#shareBtn");
  const url = "https://bethlehem.softlockedlive.com/";
  const data = { title: "Walk to Bethlehem", text: "90 miles in 24 days, reading Luke along the way. Walk with me?", url };
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share(data); return; }
    await navigator.clipboard.writeText(url);
    flash(b, "Link copied");
  } catch (e) {
    if (e?.name !== "AbortError") toast("Couldn't copy the link", url);
  }
};
$("#importBtn").onclick = () => $("#importFile").click();
$("#importFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data.days !== "object") throw new Error();
    if (!confirm("Replace what's on this device with the backup?")) return;
    state = normalize({ ...data, session: null });
    state.celebrated = milestones(state.goal).filter((m) => m.mile <= totalMiles(state)).map((m) => m.mile);
    nameIn.value = state.name; goalIn.value = state.goal;
    save(); renderAll();
    toast("Restored", `${fmt(totalMiles(state))} miles back on the road.`);
  } catch { toast("That file didn't work", "Pick a backup saved from this page."); }
};
// Start over: press and hold for a second. A tap only explains.
{
  const b = $("#resetBtn");
  let timer = null;
  const HOLD = 1000;
  const cancel = () => { clearTimeout(timer); timer = null; b.classList.remove("holding"); };
  b.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    b.setPointerCapture?.(e.pointerId);
    b.classList.add("holding");
    timer = setTimeout(() => {
      timer = null;
      b.classList.remove("holding");
      state = blankState();
      nameIn.value = ""; goalIn.value = state.goal;
      save(); renderAll();
      scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
      toast("Fresh start", "Back in Nazareth. Everything on this device was erased.");
    }, HOLD);
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(ev, () => {
    if (timer) { cancel(); toast("Keep holding to start over", "This erases all miles and reflections on this device."); }
  });
  b.addEventListener("contextmenu", (e) => e.preventDefault());
  // Keyboard: Enter/Space works as a hold too.
  b.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && !timer && !e.repeat) {
      e.preventDefault();
      b.dispatchEvent(new PointerEvent("pointerdown", { button: 0, pointerId: 1 }));
    }
  });
  b.addEventListener("keyup", (e) => { if (e.key === "Enter" || e.key === " ") b.dispatchEvent(new PointerEvent("pointerup")); });
}

// ---------- Toast ----------
// Stays while a finger or pointer rests on it; tap to dismiss.
let toastTimer, toastLeft = 0, toastStarted = 0;
const hideToast = () => { clearTimeout(toastTimer); $("#toast").classList.remove("show"); };
const runToast = (ms) => { clearTimeout(toastTimer); toastLeft = ms; toastStarted = Date.now(); toastTimer = setTimeout(hideToast, ms); };
export function toast(title, sub = "") {
  const t = $("#toast");
  t.innerHTML = `<b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}`;
  t.classList.remove("show");
  void t.offsetWidth;
  t.classList.add("show");
  runToast(4000);
}
{
  const t = $("#toast");
  const pause = () => { clearTimeout(toastTimer); toastLeft = Math.max(1200, toastLeft - (Date.now() - toastStarted)); };
  t.addEventListener("pointerenter", pause);
  t.addEventListener("pointerleave", () => { if (t.classList.contains("show")) runToast(toastLeft); });
  t.addEventListener("click", hideToast);
}

// ---------- Journey Mode ----------
function startJourney(n) {
  openJourney({
    state, save, day: n, toast,
    onLog: logMiles,
  });
}
function logMiles(miles, n) {
  if (n < 1) return;
  state.days[n].miles = parseMiles(round2(state.days[n].miles + miles));
  commit();
}

// ---------- Boot ----------
function renderAll() {
  renderRoute();
  renderProgress();
  geoKey = "";
  queueDraw();
}
renderAll();
// Open on today's stop, the way a calendar opens on today. The title and key are one scroll up.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
if (hereLi && (when.phase === "christmas" || when.day > 1)) {
  hereLi.scrollIntoView({ block: "start" });
  document.fonts?.ready.then(() => { if (scrollY > 0 && scrollY < hereLi.offsetTop) hereLi.scrollIntoView({ block: "start" }); });
}
if (state.session) resumeJourney({ state, save, toast, onLog: logMiles });

// The date can roll over while the page sits open (or comes back from the background).
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  const w = phaseOf(now());
  if (w.day !== when.day || w.phase !== when.phase) { when = w; renderAll(); }
});

// Closing the app mid-entry keeps what was typed.
// Only flushes words still waiting to be saved, so it never writes over another tab.
const flush = () => { if (unsaved) save(); };
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
// Another tab (or the installed app) changed progress: show it here too.
addEventListener("storage", (e) => {
  if (e.key !== KEY || document.querySelector("#journey:not([hidden])")) return;
  state = load();
  nameIn.value = state.name; goalIn.value = state.goal;
  renderAll();
});

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost"))
  navigator.serviceWorker.register("sw.js");

import {
  DAYS, CHRISTMAS, CHAPTERS, CHRISTMAS_URL, lukeUrl, fmt, parseMiles, round2,
  phaseOf, normalize, blankState, clampGoal, totalMiles, stats, milestones, newMilestones,
} from "./logic.js";
import { openJourney, resumeJourney } from "./journey.js";

const KEY = "walk-to-bethlehem";
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const icon = (id, cls = "") => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;

// ---------- State ----------
let state = load();
function load() {
  try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return blankState(); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { toast("Couldn't save", "Your browser's storage is full or turned off."); }
}

// ?today=2026-12-25 previews another date without touching saved progress.
const override = new URLSearchParams(location.search).get("today");
const now = () => (override ? new Date(`${override}T12:00:00`) : new Date());
let when = phaseOf(now());

const dayDate = (n) => new Date(when.year, 11, n);
const short = (n) => dayDate(n).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const isFuture = (n) => when.phase === "before" || (when.phase === "during" && n > when.day);

// ---------- Day panel (used by Today and the day sheet) ----------
const panels = new Set();

function dayPanel(n, { today = false, sheet = false } = {}) {
  const el = document.createElement("div");
  const d = () => state.days[n];
  const xmas = n === CHRISTMAS;
  const future = isFuture(n);
  const fields = xmas
    ? [["stood", "What will you remember from this December?"], ["learned", "How do you know Him better now?"], ["notes", "Notes"]]
    : [["stood", "What stood out to me?"], ["learned", "What did I learn about Jesus Christ?"], ["apply", "What can I apply today?"], ["notes", "Notes"]];

  const head = xmas
    ? `<svg class="star" viewBox="0 0 64 64" aria-hidden="true"><use href="#star"/></svg>
       <p class="eyebrow">Dec 25 · Christmas Day</p>
       <h2 ${sheet ? 'id="sheetTitle"' : ""}>We made it to Bethlehem.</h2>
       <p class="lede">The miles were the challenge. Coming closer to Christ was the point.</p>
       <div class="xmas-stats" data-xstats></div>`
    : `<div class="today-head">
         <div>
           <p class="eyebrow">${today ? "Today · " : ""}${esc(short(n))}</p>
           <h2 ${sheet ? 'id="sheetTitle"' : ""}>Luke ${n}</h2>
           <p class="theme">${esc(CHAPTERS[n - 1])}</p>
         </div>
         ${sheet ? `<button type="submit" class="icon-btn" aria-label="Close">${icon("i-x")}</button>` : ""}
       </div>`;

  const readRow = `<div class="read-row">
      <a class="btn primary" href="${xmas ? CHRISTMAS_URL : lukeUrl(n)}" target="_blank" rel="noopener">
        ${icon("i-book")} <span>Read ${xmas ? "Luke 2:1–20" : `Luke ${n}`}</span> ${icon("i-out")}</a>
      ${xmas ? "" : `<button type="button" class="btn" data-read aria-pressed="false"></button>`}
    </div>`;

  const walkRow = future
    ? `<div class="walk-row"><p class="locked-note">Miles open on ${esc(short(n))}. You can read ahead.</p></div>`
    : `<div class="walk-row">
        <div class="goal-line"><strong data-goal></strong><span data-goal-sub></span></div>
        <div class="walk-actions">
          <div class="stepper">
            <button type="button" data-step="-0.25" aria-label="Quarter mile less">−</button>
            <label><input data-miles inputmode="decimal" enterkeyhint="done" aria-label="Miles walked"><span class="unit">mi</span></label>
            <button type="button" data-step="0.25" aria-label="Quarter mile more">+</button>
          </div>
          ${today || xmas ? `<button type="button" class="btn ${xmas ? "gold" : "primary"} wide" data-journey>${icon("i-walk")} ${xmas ? "Celebration walk" : "Start Journey Mode"}</button>` : ""}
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
      t = setTimeout(() => { save(); $("[data-saved]", el).textContent = "Saved"; }, 400);
    });
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-read")) { d().read = !d().read; commit(); }
    else if (b.hasAttribute("data-done")) {
      d().done = !d().done;
      commit();
      if (d().done) toast(`Dec ${n} complete`, d().miles ? `${fmt(d().miles)} miles closer to Bethlehem.` : "One more day on the road.");
    } else if (b.dataset.step) {
      d().miles = parseMiles(round2(d().miles + Number(b.dataset.step)));
      commit();
    } else if (b.hasAttribute("data-journey")) {
      if (sheet) $("#daySheet").close();
      startJourney(n);
    }
  });
  const milesInput = $("[data-miles]", el);
  if (milesInput) {
    const apply = () => { d().miles = parseMiles(milesInput.value); commit(); };
    milesInput.addEventListener("change", apply);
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
    const g = $("[data-goal]", el), gs = $("[data-goal-sub]", el);
    if (g) {
      const st = stats(state, when.day);
      if (xmas) { g.textContent = "Your last miles"; gs.textContent = day.miles ? `${fmt(day.miles)} mi` : "Any distance"; }
      else if (today) {
        const left = round2(st.todayTarget - day.miles);
        g.textContent = `Today’s goal ${fmt(st.todayTarget)} mi`;
        gs.textContent = st.remaining === 0 ? "Goal reached" : left > 0 ? `${fmt(left)} to go` : "Met";
      } else { g.textContent = "Miles walked"; gs.textContent = ""; }
    }
    const xs = $("[data-xstats]", el);
    if (xs) {
      const st = stats(state, when.day);
      xs.innerHTML = `<div><strong>${fmt(st.done)}</strong><span>miles walked</span></div>
        <div><strong>${st.read}</strong><span>chapters of Luke</span></div>
        <div><strong>${st.walked}</strong><span>days on the road</span></div>`;
    }
  };
  update();
  panels.add(update);
  return { el, dispose: () => panels.delete(update) };
}

// ---------- Today ----------
let todayPanel = null;
function renderToday() {
  const sec = $("#today");
  todayPanel?.dispose();
  sec.className = "today";
  sec.innerHTML = "";
  if (when.phase === "before") {
    const st = stats(state, 0);
    sec.innerHTML = `<p class="eyebrow">Starts ${esc(short(1))}</p>
      <h2>Luke 1 is first</h2>
      <p class="theme">${esc(CHAPTERS[0])}</p>
      <div class="read-row"><a class="btn primary" href="${lukeUrl(1)}" target="_blank" rel="noopener">${icon("i-book")} Read Luke 1 ${icon("i-out")}</a></div>
      <div class="walk-row"><div class="goal-line"><strong>${fmt(st.todayTarget)} mi a day</strong><span>${st.goal} miles in 24 days</span></div>
      <button type="button" class="btn wide" id="tryJourney">${icon("i-walk")} Try Journey Mode</button></div>`;
    $("#tryJourney").onclick = () => startJourney(0);
    todayPanel = null;
    return;
  }
  if (when.phase === "christmas") sec.classList.add("xmas");
  todayPanel = dayPanel(when.day, { today: true });
  sec.append(todayPanel.el, Object.assign(document.createElement("div"), { id: "catchup", className: "catchup" }));
  renderCatchup();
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
    ? `<span>Not logged yet</span>${open.map((n) => `<button type="button" class="chip" data-catchup="${n}">Dec ${n}</button>`).join("")}`
    : "";
}
$("#today").addEventListener("click", (e) => {
  const b = e.target.closest("[data-catchup]");
  if (b) openDay(Number(b.dataset.catchup), { focusMiles: true });
});

// ---------- Progress + map ----------
function renderProgress() {
  const st = stats(state, when.day);
  const perDay = when.phase === "during" ? st.perDay : when.phase === "before" ? st.todayTarget : 0;
  $("#progress").innerHTML = `
    <div class="big-miles">${fmt(st.done)}<small>of ${st.goal} mi</small></div>
    <div></div>
    <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${st.pct}" aria-label="Journey progress"><i style="transform:scaleX(${st.pct / 100})"></i></div>
    <div class="stat-row">
      <div class="stat"><b>${st.pct}%</b><span>of the way</span></div>
      <div class="stat"><b>${fmt(st.remaining)}</b><span>miles to go</span></div>
      <div class="stat"><b>${st.remaining === 0 ? "—" : when.phase === "christmas" ? "—" : fmt(perDay)}</b><span>${st.remaining === 0 ? "You made it" : "a day to finish"}</span></div>
      <div class="stat"><b>${st.read}/24</b><span>chapters read</span></div>
      <div class="stat"><b>${st.walked}/24</b><span>days walked</span></div>
      ${st.streak || !st.best
        ? `<div class="stat"><b>${st.streak}</b><span>${st.streak === 1 ? "day" : "days"} in a row</span></div>`
        : `<div class="stat"><b>${st.best}</b><span>best run (days)</span></div>`}
    </div>`;
  $("#perDayAside").textContent = `About ${fmt(round2(st.goal / DAYS))} miles a day`;
  $("#eyebrow").textContent = `Dec 1–24 · ${st.goal} miles`;
  $("#goalWords").textContent = `${st.goal} miles`;
  renderMap(st);
}

const ROUTE = "M26 206 C 72 198, 58 176, 108 172 S 176 186, 198 160 S 226 130, 268 134 S 318 132, 338 114";
function renderMap(st) {
  const map = $("#map");
  if (!map.firstChild) {
    map.innerHTML = `<svg viewBox="0 0 400 228" role="img" aria-label="Illustrated road to Bethlehem">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7efdc"/><stop offset="1" stop-color="#fbf6ea"/></linearGradient>
        <radialGradient id="halo"><stop offset="0" stop-color="#f6dc9c" stop-opacity=".9"/><stop offset="1" stop-color="#f6dc9c" stop-opacity="0"/></radialGradient>
      </defs>
      <rect width="400" height="228" fill="url(#sky)"/>
      <circle class="glow" cx="346" cy="42" r="30" fill="url(#halo)"/>
      <g transform="translate(333 29) scale(.4)" color="#a8781f"><use href="#star" width="64" height="64"/></g>
      <path d="M0 128 L34 104 L58 116 L96 80 L132 112 L170 88 L206 108 L246 72 L282 100 L318 86 L352 104 L400 90 V228 H0Z" fill="#dfe2d3"/>
      <path d="M0 150 Q54 126 112 144 T226 134 T330 126 T400 122 V228 H0Z" fill="#c8d6c1"/>
      <path d="M268 140 Q310 102 362 106 Q392 110 400 116 V228 H260Z" fill="#b6cbb0"/>
      <path d="M0 196 Q70 166 150 186 T300 176 T400 170 V228 H0Z" fill="#a7c0a2"/>
      <g fill="#fbf6ea" stroke="#0f4a32" stroke-width="1.2" stroke-linejoin="round">
        <rect x="321" y="99" width="14" height="11"/><rect x="335" y="93" width="17" height="17"/>
        <path d="M339 93 a4.5 4.5 0 0 1 9 0"/><rect x="352" y="101" width="15" height="9"/>
        <path d="M341.5 110 v-5 a2 2 0 0 1 4 0 v5" fill="#0f4a32" stroke="none"/>
        <path d="M326 110 v-3.5 a1.5 1.5 0 0 1 3 0 v3.5" fill="#0f4a32" stroke="none"/>
        <rect x="357" y="104" width="3" height="3" fill="#0f4a32" stroke="none"/>
      </g>
      <g fill="#5f8a64">
        <circle cx="62" cy="178" r="6"/><circle cx="72" cy="182" r="4.5"/><circle cx="160" cy="150" r="5"/>
        <circle cx="232" cy="122" r="5"/><circle cx="240" cy="127" r="3.6"/><circle cx="300" cy="150" r="5.5"/>
      </g>
      <path id="road" d="${ROUTE}" fill="none" stroke="#fbf6ea" stroke-width="7" stroke-linecap="round"/>
      <path d="${ROUTE}" fill="none" stroke="#b9a77d" stroke-width="1.4" stroke-dasharray="3 5" stroke-linecap="round"/>
      <path id="roadDone" d="${ROUTE}" fill="none" stroke="#0f4a32" stroke-width="3" stroke-linecap="round"/>
      <g id="mileDots"></g>
      <text x="14" y="223" font-family="Fraunces, serif" font-style="italic" font-size="14" fill="#0f4a32">Nazareth</text>
      <text x="388" y="132" text-anchor="end" font-family="Fraunces, serif" font-style="italic" font-size="14" fill="#0f4a32">Bethlehem</text>
      <g id="marker" class="marker">
        <circle r="9" fill="#fff" stroke="#0f4a32" stroke-width="2"/><circle r="3.6" fill="#a8781f"/>
        <text id="markerText" y="-14" text-anchor="middle" font-family="Inter, sans-serif" font-weight="700" font-size="14" fill="#0f4a32" paint-order="stroke" stroke="#fbf6ea" stroke-width="3"></text>
      </g>
    </svg>`;
  }
  const road = $("#road", map);
  const len = road.getTotalLength();
  const f = Math.min(1, st.done / st.goal);
  const done = $("#roadDone", map);
  done.setAttribute("stroke-dasharray", `${len * f} ${len}`);
  const dots = milestones(st.goal).filter((m) => m.mile % 10 === 0 && m.mile < st.goal);
  $("#mileDots", map).innerHTML = dots.map((m) => {
    const p = road.getPointAtLength((m.mile / st.goal) * len);
    const on = st.done >= m.mile;
    return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.4" fill="${on ? "#a8781f" : "#fbf6ea"}" stroke="#a8781f" stroke-width="1.3"/>`;
  }).join("");
  const p = road.getPointAtLength(len * f);
  $("#marker", map).style.transform = `translate(${p.x}px, ${p.y}px)`;
  $("#markerText", map).textContent = f >= 1 ? "Arrived" : `${fmt(st.done)} mi`;
}

// ---------- Circles ----------
function renderMiles(pop = []) {
  const goal = state.goal;
  const t = totalMiles(state);
  const gold = new Set(milestones(goal).filter((m) => m.mile % 10 === 0 || m.mile === goal).map((m) => m.mile));
  let html = "";
  for (let i = 1; i <= goal; i++) {
    const on = t >= i;
    const part = !on && t > i - 1 ? Math.round((t - (i - 1)) * 100) : 0;
    const cls = ["mile", gold.has(i) && "gold", on && "on", part && "part", pop.includes(i) && "pop"].filter(Boolean).join(" ");
    html += `<li class="${cls}" ${part ? `style="--p:${part}"` : ""} aria-label="Mile ${i}${on ? ", walked" : ""}">${i}</li>`;
  }
  $("#miles").innerHTML = html;
}

// ---------- Day cards ----------
function renderDays() {
  let html = "";
  for (let n = 1; n <= DAYS; n++) {
    const d = state.days[n];
    const cls = ["day", d.done && "done", when.phase === "during" && n === when.day && "today-card", isFuture(n) && "future"].filter(Boolean).join(" ");
    html += `<li><button type="button" class="${cls}" data-day="${n}" aria-label="December ${n}, Luke ${n}${d.miles ? `, ${fmt(d.miles)} miles` : ""}${d.done ? ", complete" : ""}${d.read ? ", read" : ""}">
      <span class="d">Dec ${n}</span><span class="l">Luke ${n}</span>
      <span class="box">${icon("i-check")}</span>
      ${d.read ? icon("i-book", "readmark") : ""}
      <span class="mi"><b>${d.miles ? fmt(d.miles) : ""}</b><span>mi</span></span>
    </button></li>`;
  }
  $("#days").innerHTML = html;

  const open = when.phase === "christmas";
  $("#christmasCard").innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true"><use href="#star"/></svg>
    <p class="eyebrow">Dec 25 · Christmas Day</p>
    <strong>Luke 2:1–20: We made it to Bethlehem.</strong>
    <span>${open ? "Read the birth story again, slowly. Then take one last celebration walk." : "Opens Christmas morning."}</span>`;
}

// ---------- Day sheet ----------
let sheetPanel = null;
function openDay(n, { focusMiles = false } = {}) {
  if (when.phase === "during" && n === when.day) { $("#today").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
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
$("#days").addEventListener("click", (e) => { const b = e.target.closest("[data-day]"); if (b) openDay(Number(b.dataset.day)); });
$("#christmasCard").addEventListener("click", () => {
  if (when.phase === "christmas") $("#today").scrollIntoView({ behavior: "smooth", block: "start" });
  else toast("Not yet", "Christmas Day opens on December 25.");
});

// ---------- Commit + milestones ----------
const MSG = {
  quarter: ["A quarter of the way", "Keep walking. Keep reading."],
  half: ["Halfway to Bethlehem", "The road is shorter from here."],
  three: ["Three quarters there", "Bethlehem is in sight."],
  goal: ["You made it to Bethlehem", "Every mile, every chapter. Well done."],
};
function commit() {
  save();
  const t = totalMiles(state);
  // Taking miles back off lets a milestone celebrate again when it's reached for real.
  state.celebrated = state.celebrated.filter((m) => m <= t);
  const fresh = newMilestones(state);
  if (fresh.length) {
    state.celebrated.push(...fresh.map((m) => m.mile));
    save();
    const best = [...fresh].reverse().find((m) => m.kind) || fresh[fresh.length - 1];
    const [title, sub] = best.kind ? MSG[best.kind] : [`Mile ${best.mile}`, "Another gold circle."];
    toast(title, sub);
  }
  renderMiles(fresh.map((m) => m.mile));
  renderProgress();
  renderDays();
  renderCatchup();
  for (const u of panels) u();
}

// ---------- Name + goal ----------
const nameIn = $("#name"), goalIn = $("#goal");
nameIn.value = state.name;
goalIn.value = state.goal;
nameIn.addEventListener("input", () => { state.name = nameIn.value; save(); });
goalIn.addEventListener("change", () => {
  state.goal = clampGoal(goalIn.value);
  goalIn.value = state.goal;
  // Don't fire celebrations for miles already walked just because the goal moved.
  const t = totalMiles(state);
  state.celebrated = milestones(state.goal).filter((m) => m.mile <= t).map((m) => m.mile);
  commit();
});
goalIn.addEventListener("focus", () => goalIn.select());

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
$("#resetBtn").onclick = () => {
  if (!confirm("Erase all miles, checkmarks and reflections on this device?")) return;
  state = blankState();
  nameIn.value = ""; goalIn.value = state.goal;
  save(); renderAll();
};

// ---------- Toast ----------
let toastTimer;
export function toast(title, sub = "") {
  const t = $("#toast");
  t.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true"><use href="#star"/></svg><div><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3600);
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
  renderToday();
  renderProgress();
  renderMiles();
  renderDays();
}
renderAll();
if (state.session) resumeJourney({ state, save, toast, onLog: logMiles });

// The date can roll over while the page sits open (or comes back from the background).
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  const w = phaseOf(now());
  if (w.day !== when.day || w.phase !== when.phase) { when = w; renderAll(); }
});

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");

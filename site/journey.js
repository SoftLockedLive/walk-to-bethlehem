// Journey Mode: a walk split into terrain legs, with treadmill inclines or outdoor pace cues.
import {
  DIFFICULTY, buildPlan, inclineText, elapsed, sessionDistance, segmentIndex,
  haversineMiles, clock, fmt, parseMiles, round2, CHRISTMAS,
} from "./logic.js";

const root = document.getElementById("journey");
const $ = (s) => root.querySelector(s);
const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
let ctx = null;       // { state, save, toast, day, onLog }
let timer = null;
let watchId = null;
let lastFix = null;
let wakeLock = null;
let audio = null;

const S = () => ctx.state.session;
const J = () => ctx.state.journey;

export function openJourney(opts) {
  ctx = opts;
  show();
  renderSetup();
}

export function resumeJourney(opts) {
  ctx = { ...opts, day: opts.state.session.day };
  show();
  if (S().finished && !S().runningSince) renderFinish(); else renderSession();
}

function show() {
  root.hidden = false;
  root.classList.add("enter");
  document.body.style.overflow = "hidden";
  root.scrollTop = 0;
}
function hide() {
  stopRunning();
  root.hidden = true;
  root.innerHTML = "";
  document.body.style.overflow = "";
}

// ---------- Setup ----------
const DISTANCES = [1, 2, 3, 3.75, 5];

function renderSetup() {
  const j = J();
  const day = ctx.day;
  const plan = buildPlan(j.distance, j.difficulty, day >= 1 && day <= 24 ? day : 0);
  const tread = j.mode === "treadmill";
  const custom = !DISTANCES.includes(j.distance);
  root.innerHTML = `<div class="j-wrap">
    <div class="j-top"><p class="bar-title">Journey Mode</p>
      <button class="icon-btn" data-close aria-label="Close">${icon("i-x")}</button></div>
    <h2 class="j-title">${day === CHRISTMAS ? "One last walk" : "Your journey today"}</h2>
    <p class="j-sub">${day >= 1 && day <= 24 ? `Walk with Luke ${day}.` : day === CHRISTMAS ? "Into Bethlehem." : "Try a walk before December 1."}</p>

    <span class="j-label">Where</span>
    <div class="seg" role="group" aria-label="Where you're walking">
      <button data-mode="treadmill" aria-pressed="${tread}">Treadmill</button>
      <button data-mode="outdoor" aria-pressed="${!tread}">Outdoors</button>
    </div>

    <span class="j-label">Distance</span>
    <div class="chips" role="group" aria-label="Distance">
      ${DISTANCES.map((d) => `<button class="chip" data-dist="${d}" aria-pressed="${j.distance === d}">${fmt(d)} mi</button>`).join("")}
      <label class="chip-input ${custom ? "on" : ""}">Other <input data-custom inputmode="decimal" enterkeyhint="done" value="${custom ? fmt(j.distance) : ""}" aria-label="Custom distance in miles"> mi</label>
    </div>
    <p class="field-error" data-custom-err role="alert" hidden>Pick a distance from 0.1 to 30 miles.</p>

    ${tread ? `<span class="j-label">Hills</span>
    <div class="seg" role="group" aria-label="How steep">
      ${Object.entries(DIFFICULTY).map(([k, v]) => `<button data-diff="${k}" aria-pressed="${j.difficulty === k}">${v}</button>`).join("")}
    </div>` : `<div class="toggle-row" style="margin-top:18px">
      <span>Track distance with GPS<small>Keep this screen open while you walk</small></span>
      <input type="checkbox" class="switch" data-gps ${j.gps ? "checked" : ""} aria-label="Track distance with GPS">
    </div>`}

    ${tread || !j.gps ? `<div class="speed">
      <span>${tread ? "Treadmill speed" : "Walking pace"}</span>
      ${speedStepper(j.speed)}
    </div>` : ""}

    <div class="toggle-row">
      <span>Chime at each new leg</span>
      <input type="checkbox" class="switch" data-sound ${j.sound ? "checked" : ""} aria-label="Chime at each new leg">
    </div>

    <span class="j-label">The route</span>
    <div class="profile">${profileSvg(plan, -1)}</div>
    <ol class="route-legs">${plan.map((s) => routeRow(s, tread, 0)).join("")}</ol>
    <p class="fine">${tread ? "Inclines are suggestions, not the real road’s elevation. " : ""}Change or skip any leg as you go.</p>

    <div class="j-start"><button class="btn primary wide" data-start>${icon("i-walk")} Start walking</button></div>
  </div>`;

  root.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) return hide();
    if (b.dataset.mode) { j.mode = b.dataset.mode; }
    else if (b.dataset.dist) { j.distance = Number(b.dataset.dist); }
    else if (b.dataset.diff) { j.difficulty = b.dataset.diff; }
    else if (b.dataset.speed) { j.speed = clampSpeed(j.speed + Number(b.dataset.speed)); }
    else if (b.hasAttribute("data-start")) return start();
    else return;
    ctx.save();
    renderSetup();
  };
  $("[data-custom]").onchange = (e) => {
    const raw = e.target.value.trim();
    const d = parseMiles(raw);
    if (!raw) return renderSetup();
    if (!/^\d*([.,]\d+)?$|^\d+[.,]?$/.test(raw) || d < 0.1 || d > 30) {
      const box = e.target.closest(".chip-input");
      box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake");
      e.target.value = "";
      $("[data-custom-err]").hidden = false;
      return;
    }
    j.distance = d; ctx.save();
    renderSetup();
  };
  $("[data-custom]").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } };
  const sp = root.querySelector("[data-speed-in]");
  if (sp) sp.onchange = (e) => { j.speed = clampSpeed(parseFloat(e.target.value) || j.speed); ctx.save(); renderSetup(); };
  const g = $("[data-gps]");
  if (g) g.onchange = () => { j.gps = g.checked; ctx.save(); renderSetup(); };
  $("[data-sound]").onchange = (e) => { j.sound = e.target.checked; ctx.save(); };
}

const clampSpeed = (v) => Math.round(Math.min(6, Math.max(0.5, v)) * 10) / 10;
const speedStepper = (v) => `<div class="stepper">
  <button type="button" data-speed="-0.1" aria-label="Slower">−</button>
  <label><input data-speed-in inputmode="decimal" value="${v.toFixed(1)}" aria-label="Speed in miles per hour"><span class="unit">mph</span></label>
  <button type="button" data-speed="0.1" aria-label="Faster">+</button></div>`;

function routeRow(s, tread, offset, cls = "") {
  return `<li class="${cls}"><span class="rn">${s.name}</span>
    <span class="rt">${s.terrain} <span class="sep">·</span> ${fmt(round2(s.end - s.start))} mi</span>
    <span class="ri">${tread ? inclineText(s.incline, offset) : ""}<small>${tread ? "incline" : s.cue}</small></span></li>`;
}

// ---------- Elevation sketch ----------
function profilePoints(plan) {
  const total = plan[plan.length - 1].end;
  let y = 0;
  const pts = [[0, 0]];
  for (const s of plan) {
    const avg = (s.incline[0] + s.incline[1]) / 2;
    const frac = (s.end - s.start) / total;
    const rise = s.terrain.startsWith("Downhill") ? -y * 0.7 : (0.6 + avg) * frac * 10;
    y += rise;
    pts.push([s.end / total, y]);
  }
  const max = Math.max(...pts.map((p) => p[1]), 1);
  return pts.map(([x, yy]) => [8 + x * 584, 104 - (yy / max) * 76]);
}
function profileSvg(plan, progress, current = -1) {
  const pts = profilePoints(plan);
  // Smooth the corners a little so it reads as hills, not a chart.
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`;
  }
  const area = `${d} L592 120 L8 120 Z`;
  const px = 8 + Math.max(0, Math.min(1, progress)) * 584;
  const ticks = pts.slice(1, -1).map(([x]) => `<line x1="${x}" x2="${x}" y1="112" y2="120" style="stroke:var(--rule)" stroke-width="1"/>`).join("");
  const nums = pts.slice(0, -1).map(([x], i) => {
    const xm = (x + pts[i + 1][0]) / 2;
    const on = i === current;
    return `<text x="${xm}" y="134" text-anchor="middle" font-size="12" font-family="Overpass, sans-serif" font-weight="${on ? 700 : 500}" style="fill:var(${on ? "--road" : "--muted"})">${i + 1}</text>`;
  }).join("");
  return `<svg viewBox="0 0 600 140" role="img" aria-label="Sketch of the route's hills">
    <defs><clipPath id="walked"><rect x="0" y="0" width="${progress >= 0 ? px : 0}" height="140"/></clipPath></defs>
    <path d="${area}" style="fill:var(--land)"/>
    <path d="${area}" style="fill:color-mix(in srgb, var(--road) 22%, var(--land))" clip-path="url(#walked)"/>
    <path d="${d}" fill="none" style="stroke:var(--road-ahead)" stroke-width="2" stroke-dasharray="6 5"/>
    <path d="${d}" fill="none" style="stroke:var(--road)" stroke-width="4" clip-path="url(#walked)"/>
    ${ticks}${nums}
    <rect x="${pts[pts.length - 1][0] - 7}" y="${pts[pts.length - 1][1] - 7}" width="14" height="14" style="fill:var(--ink)"/><rect x="${pts[pts.length - 1][0] - 3}" y="${pts[pts.length - 1][1] - 3}" width="6" height="6" style="fill:var(--paper)"/>
    ${progress >= 0 ? `<line x1="${px}" x2="${px}" y1="10" y2="120" style="stroke:var(--ink)" stroke-width="1" stroke-dasharray="3 3"/>
      <circle cx="${px}" cy="${yAt(pts, px)}" r="7" style="fill:var(--road);stroke:var(--paper)" stroke-width="2.5"/>` : ""}
  </svg>`;
}
function yAt(pts, x) {
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const t = (x - x0) / (x1 - x0 || 1);
      const e = t * t * (3 - 2 * t); // matches the eased curve closely enough
      return y0 + (y1 - y0) * e;
    }
  }
  return pts[pts.length - 1][1];
}

// ---------- Session ----------
function start() {
  const j = J();
  const day = ctx.day;
  const t = Date.now();
  ctx.state.session = {
    day,
    mode: j.mode,
    difficulty: j.difficulty,
    distance: j.distance,
    plan: buildPlan(j.distance, j.difficulty, day >= 1 && day <= 24 ? day : 0),
    speed: j.speed,
    gps: j.mode === "outdoor" && j.gps,
    sound: j.sound,
    offset: 0,
    startedAt: t,
    elapsedMs: 0,
    runningSince: t,
    distBase: 0,
    distAt: 0,
    minSeg: 0,
    lastSeg: 0,
    finished: false,
  };
  ctx.save();
  unlockAudio();
  renderSession();
}

function renderSession() {
  const s = S();
  const tread = s.mode === "treadmill";
  root.innerHTML = `<div class="j-wrap">
    <div class="j-top"><p class="bar-title"><span data-leg></span><span data-paused></span></p>
      <button class="icon-btn" data-end aria-label="End walk">${icon("i-x")}</button></div>
    <div class="terrain-band">
      <p class="terrain-name" data-name></p>
      <p class="terrain-sub" data-terrain></p>
      <div class="incline">
        <div class="incline-val ${tread ? "" : "cue"}" data-incline></div>
        ${tread ? `<div class="nudge"><button data-off="-1" aria-label="Lower every incline by 1%">−</button><button data-off="1" aria-label="Raise every incline by 1%">+</button></div>` : ""}
      </div>
    </div>
    <div class="readouts">
      <button class="readout" data-fix aria-label="Correct the distance"><b data-dist></b><span>${s.gps ? "miles" : "miles (est.)"}</span></button>
      <div class="readout"><b data-left></b><span>to go</span></div>
      <div class="readout"><b data-time></b><span>time</span></div>
    </div>
    <div class="profile" data-profile></div>
    <p class="next-up" data-next></p>
    <p class="prompt" data-prompt></p>
    ${s.gps ? "" : `<div class="speed"><span>${tread ? "Treadmill speed" : "Walking pace"}</span>${speedStepper(s.speed)}</div>`}
    <div class="j-controls">
      <button class="btn primary" data-pause></button>
      <button class="btn" data-skip>Next leg</button>
      <button class="btn" data-finish>Finish</button>
    </div>
  </div>`;

  root.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const t = Date.now();
    if (b.hasAttribute("data-pause")) togglePause();
    else if (b.hasAttribute("data-skip")) {
      const i = segmentIndex(s, sessionDistance(s, t));
      if (i < s.plan.length - 1) { s.minSeg = i + 1; ctx.save(); tick(); }
    } else if (b.dataset.off) {
      s.offset = Math.max(-3, Math.min(6, s.offset + Number(b.dataset.off)));
      ctx.save(); tick();
    } else if (b.dataset.speed) setSpeed(clampSpeed(s.speed + Number(b.dataset.speed)));
    else if (b.hasAttribute("data-fix")) fixDistance();
    else if (b.hasAttribute("data-finish") || b.hasAttribute("data-end")) finish();
  };
  const sp = root.querySelector("[data-speed-in]");
  if (sp) sp.onchange = (e) => setSpeed(clampSpeed(parseFloat(e.target.value) || s.speed));

  if (s.runningSince) startRunning(); else tick();
}

function setSpeed(v) {
  const s = S(), t = Date.now();
  s.distBase = sessionDistance(s, t);
  s.distAt = elapsed(s, t);
  s.speed = v;
  J().speed = v;
  ctx.save();
  tick();
}

function fixDistance() {
  const s = S(), t = Date.now();
  const cur = round2(sessionDistance(s, t));
  const v = prompt(s.mode === "treadmill" ? "Miles on the treadmill's display:" : "Miles walked so far:", fmt(cur));
  if (v === null) return;
  s.distBase = parseMiles(v);
  s.distAt = elapsed(s, Date.now());
  s.minSeg = 0;
  ctx.save();
  tick();
}

function togglePause() {
  const s = S(), t = Date.now();
  if (s.runningSince) {
    s.elapsedMs += t - s.runningSince;
    s.runningSince = null;
    stopRunning();
    ctx.save();
    tick();
  } else {
    s.runningSince = t;
    ctx.save();
    unlockAudio();
    startRunning();
  }
}

function startRunning() {
  clearInterval(timer);
  timer = setInterval(tick, 500);
  tick();
  keepAwake();
  if (S().gps) startGps();
}
function stopRunning() {
  clearInterval(timer);
  timer = null;
  stopGps();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

let lastSave = 0;
function tick() {
  const s = S();
  if (!s || root.hidden) return;
  const t = Date.now();
  const dist = sessionDistance(s, t);
  const i = segmentIndex(s, dist);
  const seg = s.plan[i];
  const tread = s.mode === "treadmill";
  const next = s.plan[i + 1];

  if (i !== s.lastSeg) {
    s.lastSeg = i;
    ctx.save();
    if (s.runningSince) announce(seg, tread, s.offset);
  }

  $("[data-leg]").textContent = `Leg ${i + 1} of ${s.plan.length}`;
  $("[data-paused]").innerHTML = s.runningSince ? "" : `<span class="paused-tag">Paused</span>`;
  $("[data-name]").textContent = seg.name;
  $("[data-terrain]").textContent = tread ? seg.terrain : seg.terrain.replace(" (recovery)", "");
  $("[data-incline]").innerHTML = tread ? `${inclineText(seg.incline, s.offset)}<small>Incline</small>` : `${seg.cue}`;
  $("[data-dist]").textContent = dist.toFixed(2);
  $("[data-left]").textContent = Math.max(0, s.distance - dist).toFixed(2);
  $("[data-time]").textContent = clock(elapsed(s, t));
  $("[data-profile]").innerHTML = profileSvg(s.plan, dist / s.distance, i);
  $("[data-next]").innerHTML = next
    ? `<span>Next: <b>${next.name}</b>${tread ? ` <span class="sep">·</span> ${inclineText(next.incline, s.offset)}` : ""}</span><span>${Math.max(0, next.start - dist).toFixed(2)} mi</span>`
    : `<span>Next: <b>Bethlehem</b></span><span>${Math.max(0, s.distance - dist).toFixed(2)} mi</span>`;
  $("[data-prompt]").textContent = seg.prompt;
  const pb = $("[data-pause]");
  pb.textContent = s.runningSince ? "Pause" : "Resume";

  if (!s.finished && dist >= s.distance) {
    s.finished = true;
    s.elapsedMs = elapsed(s, t);
    s.runningSince = null;
    stopRunning();
    ctx.save();
    chime(true);
    renderFinish();
    return;
  }
  if (t - lastSave > 5000) { lastSave = t; ctx.save(); }
}

function announce(seg, tread, offset) {
  ctx.toast(seg.name, tread ? `Set the incline to ${inclineText(seg.incline, offset)}.` : seg.cue);
  if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
  chime(false);
}

// ---------- Finish ----------
function finish() {
  const s = S(), t = Date.now();
  if (s.runningSince) { s.elapsedMs = elapsed(s, t); s.runningSince = null; }
  stopRunning();
  s.finished = true;
  ctx.save();
  renderFinish();
}

function renderFinish() {
  const s = S();
  const dist = round2(sessionDistance(s, Date.now()));
  const reached = dist >= s.distance;
  const canLog = s.day >= 1;
  root.innerHTML = `<div class="j-wrap finish">
    <h2 class="j-title">${reached ? "You made it." : "Good walk."}</h2>
    <p class="j-sub">${fmt(dist)} miles in ${clock(s.elapsedMs)}</p>
    ${canLog ? `<span class="j-label">Add to ${s.day === CHRISTMAS ? "your celebration walk" : `Dec ${s.day}`}</span>
    <div class="stepper">
      <button type="button" data-step="-0.05" aria-label="Less">−</button>
      <label><input data-log inputmode="decimal" value="${fmt(dist)}" aria-label="Miles to add"><span class="unit">mi</span></label>
      <button type="button" data-step="0.05" aria-label="More">+</button>
    </div>
    <button class="btn primary wide" data-save><span class="btn-label">Add these miles</span></button>` : `<button class="btn primary wide" data-discard>Done</button>`}
    <button class="btn wide" data-keep>Keep walking</button>
    ${canLog ? `<button class="link" data-discard style="margin-top:14px">Don't add them</button>` : ""}
  </div>`;
  root.scrollTop = 0;
  root.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const inp = $("[data-log]");
    if (b.dataset.step) inp.value = fmt(parseMiles(round2(parseMiles(inp.value) + Number(b.dataset.step))));
    else if (b.hasAttribute("data-save")) {
      // Logs exactly once, however many times it's tapped: the button locks, spins, then checks.
      if (b.disabled || !ctx.state.session) return;
      const miles = parseMiles(inp.value);
      const day = s.day;
      ctx.state.session = null;
      ctx.save();
      for (const x of root.querySelectorAll("button, input")) x.disabled = true;
      b.classList.add("busy");
      b.setAttribute("aria-busy", "true");
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      setTimeout(() => {
        b.classList.replace("busy", "ok");
        b.querySelector(".btn-label").textContent = "Added";
        setTimeout(() => {
          hide();
          ctx.toast(`${fmt(miles)} miles added`, day === CHRISTMAS ? "Merry Christmas." : `Dec ${day}, Luke ${day}`);
          if (miles > 0) ctx.onLog(miles, day); // after, so a milestone celebration wins
        }, calm ? 250 : 650);
      }, calm ? 0 : 380);
    } else if (b.hasAttribute("data-discard")) {
      if (!ctx.state.session) return;
      ctx.state.session = null;
      ctx.save();
      hide();
    } else if (b.hasAttribute("data-keep")) {
      // Walking past the goal: push the finish line out so it doesn't stop again right away.
      if (reached) {
        const extra = Math.max(0.5, round2(s.distance * 0.25));
        s.distance = round2(s.distance + extra);
        s.plan[s.plan.length - 1].end = s.distance;
      }
      s.finished = false;
      s.runningSince = Date.now();
      ctx.save();
      renderSession();
    }
  };
}

// ---------- GPS ----------
function startGps() {
  if (watchId !== null || !navigator.geolocation) return;
  lastFix = null;
  watchId = navigator.geolocation.watchPosition(onFix, (err) => {
    stopGps();
    const s = S();
    if (!s) return;
    // Fall back to the pace estimate from here on.
    const t = Date.now();
    s.gps = false;
    s.distAt = elapsed(s, t);
    ctx.save();
    ctx.toast("GPS isn't available", err.code === 1 ? "Location was blocked. Using your pace instead." : "Using your pace instead.");
    renderSession();
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
}
function stopGps() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  lastFix = null;
}
function onFix(pos) {
  const s = S();
  if (!s || !s.runningSince) { lastFix = null; return; }
  const { latitude: lat, longitude: lon, accuracy } = pos.coords;
  if (accuracy > 35) return;
  const fix = { lat, lon, t: pos.timestamp };
  if (!lastFix) { lastFix = fix; return; }
  const mi = haversineMiles(lastFix, fix);
  const meters = mi * 1609.34;
  const secs = Math.max(1, (fix.t - lastFix.t) / 1000);
  if (meters < 6) return;                         // standing still: let small moves add up first
  if (meters / secs > 7) { lastFix = fix; return; } // faster than a run: a jump, not a walk
  s.distBase += mi;
  lastFix = fix;
}

// ---------- Screen + sound ----------
async function keepAwake() {
  try { if ("wakeLock" in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request("screen"); } catch { /* not allowed; fine */ }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && S()?.runningSince && !root.hidden) { wakeLock = null; keepAwake(); tick(); }
});

function unlockAudio() {
  try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { audio = null; }
}
function chime(final) {
  const s = S();
  if (!audio || (s && !s.sound)) return;
  const notes = final ? [659.25, 783.99, 987.77] : [783.99, 1046.5];
  notes.forEach((f, k) => {
    const o = audio.createOscillator(), g = audio.createGain();
    const t0 = audio.currentTime + k * 0.18;
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.18, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.2);
    o.connect(g).connect(audio.destination);
    o.start(t0);
    o.stop(t0 + 1.3);
  });
}

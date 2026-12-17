// The intro page. It reads the same data files as the dashboard, so the numbers always match.

import { mountFlash } from "./flash-buddy.js";

const DATA = "/data";
const TZ = "Europe/Dublin";

const MARKET_SHORT = { dam: "day-ahead", ida1: "intraday", imbalance: "imbalance" };

const eur0 = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const clock = new Intl.DateTimeFormat("en-IE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
const dayFmt = new Intl.DateTimeFormat("en-IE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

const $ = (id) => document.getElementById(id);
const has = (v) => v !== null && v !== undefined && !Number.isNaN(v);
const eur = (v) => (has(v) ? eur0.format(v) : "n/a");
const t = (iso) => clock.format(new Date(iso));
const plus30 = (iso) => new Date(new Date(iso).getTime() + 30 * 60000).toISOString();
const prettyDay = (ymd) => dayFmt.format(new Date(`${ymd}T12:00:00Z`));
const setText = (id, text) => {
  const node = $(id);
  if (node) node.textContent = text;
};

async function getJSON(path) {
  const bust = Math.floor(Date.now() / 60000);
  const res = await fetch(`${DATA}/${path}?v=${bust}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

// ------------------------------------------------------------------ menu and reveal

function setupMenu() {
  const btn = $("menu-btn");
  const menu = $("menu");
  const setOpen = (open, focusButton) => {
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    btn.setAttribute("aria-label", open ? "Close the menu" : "Open the menu");
    if (open) menu.querySelector("a").focus();
    else if (focusButton) btn.focus();
  };
  btn.addEventListener("click", () => setOpen(menu.hidden, false));
  menu.addEventListener("click", (e) => {
    if (e.target.closest("a")) setOpen(false, false);
  });
  document.addEventListener("click", (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) setOpen(false, false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menu.hidden) setOpen(false, true);
  });
}

const revealed = new Set();
const onReveal = new Map();

function setupReveal() {
  const els = document.querySelectorAll(".reveal");
  const show = (el) => {
    el.classList.add("is-in");
    revealed.add(el);
    const fn = onReveal.get(el);
    if (fn) fn();
  };
  if (!("IntersectionObserver" in window)) {
    els.forEach(show);
    return;
  }
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        show(entry.target);
        io.unobserve(entry.target);
      }
    }
  }, { threshold: 0.15 });
  els.forEach((el) => io.observe(el));
}

// Run fn once el has scrolled into view (or straight away if it already has).
function whenRevealed(el, fn) {
  if (!el || revealed.has(el)) fn();
  else onReveal.set(el, fn);
}

// ------------------------------------------------------------------ hero

function renderHero(latest) {
  if (latest.generated_at) {
    const ageH = (Date.now() - new Date(latest.generated_at).getTime()) / 3600000;
    setText("live-text", ageH < 3
      ? `Live from SEMO, last read at ${t(latest.generated_at)}`
      : `Last read on ${prettyDay(latest.generated_at.slice(0, 10))} at ${t(latest.generated_at)}`);
  }

  const imb = latest.imbalance_now;
  if (imb && has(imb.price)) {
    setText("s-imb", eur(imb.price));
    setText("s-imb-when", `per MWh, ${t(imb.period)} to ${t(plus30(imb.period))}`);
  } else {
    setText("s-imb", "n/a");
  }

  const dam = latest.dam_now;
  setText("s-dam", dam && has(dam.price) ? eur(dam.price) : "n/a");

  const today = latest.today;
  const best = today && today.best;
  if (best && has(today[best])) {
    setText("s-bat", eur(today[best]));
    setText("s-bat-note", `per MW at most, ${MARKET_SHORT[best] || best}`);
  } else {
    setText("s-bat", "n/a");
  }

  const tm = latest.tomorrow;
  if (tm && has(tm.mean)) {
    setText("s-tmrw", eur(tm.mean));
    setText("s-tmrw-note", "average per MWh");
  } else {
    setText("s-tmrw", "Soon");
    setText("s-tmrw-note", "usually out around midday");
  }
}

// ------------------------------------------------------------------ today's curve

const W = 480;
const H = 300;
const PAD_TOP = 26;

function niceStep(range) {
  for (const s of [25, 50, 100, 200, 250, 500, 1000, 2000, 5000]) {
    if (range / s <= 4) return s;
  }
  return 10000;
}

function renderCurve(day) {
  const svg = $("plot-svg");
  const values = (day && day.imbalance) || [];
  const periods = (day && day.periods) || [];
  const n = periods.length || 48;
  const pts = [];
  values.forEach((v, i) => { if (has(v)) pts.push({ i, v }); });

  if (pts.length < 2) {
    svg.setAttribute("aria-label", "Today's imbalance prices have not settled yet.");
    $("plot-labels").innerHTML = '<span style="top:55%;left:50%;transform:translate(-50%,-50%);font-size:.9rem">The first prices of the day settle soon after midnight.</span>';
    return;
  }

  const lo = Math.min(0, ...pts.map((p) => p.v));
  const hi = Math.max(...pts.map((p) => p.v));
  const step = niceStep(Math.max(hi - lo, 1));
  const bottom = Math.floor(lo / step) * step;
  const top = Math.max(Math.ceil((hi * 1.08) / step) * step, bottom + step);
  const x = (i) => ((i + 0.5) / n) * W;
  const y = (v) => H - ((v - bottom) / (top - bottom)) * (H - PAD_TOP);

  // gridlines and their labels
  const grid = $("plot-grid");
  const labels = $("plot-labels");
  grid.innerHTML = "";
  labels.innerHTML = "";
  for (let g = bottom; g <= top; g += step) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", "0");
    line.setAttribute("x2", String(W));
    line.setAttribute("y1", String(y(g)));
    line.setAttribute("y2", String(y(g)));
    if (g === 0) line.setAttribute("class", "zero");
    grid.appendChild(line);
    if (g !== bottom) {
      const lab = document.createElement("span");
      lab.style.top = `${(y(g) / H) * 100}%`;
      lab.textContent = eur(g);
      labels.appendChild(lab);
    }
  }

  // the line and its glow, broken wherever a half-hour is missing
  let line = "";
  let area = "";
  let run = [];
  const flush = () => {
    if (run.length > 1) {
      line += run.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ") + " ";
      area += `M${x(run[0].i).toFixed(1)} ${y(0).toFixed(1)} ` +
        run.map((p) => `L${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ") +
        ` L${x(run[run.length - 1].i).toFixed(1)} ${y(0).toFixed(1)} Z `;
    }
    run = [];
  };
  values.forEach((v, i) => { if (has(v)) run.push({ i, v }); else flush(); });
  flush();
  $("plot-line").setAttribute("d", line.trim());
  $("plot-area").setAttribute("d", area.trim());

  // time axis, every six hours from the start of the trading day
  const axis = $("plot-axis");
  axis.innerHTML = "";
  if (periods.length) {
    const ticks = [0, Math.round(n / 4), Math.round(n / 2), Math.round((3 * n) / 4), n];
    for (const k of ticks) {
      const s = document.createElement("span");
      s.style.left = `${(k / n) * 100}%`;
      s.textContent = k < n ? t(periods[k]) : t(plus30(periods[n - 1]));
      axis.appendChild(s);
    }
  }

  // hotspots: the high, the low and the latest settled half-hour
  const at = (p) => periods[p.i];
  const maxP = pts.reduce((a, b) => (b.v > a.v ? b : a));
  const minP = pts.reduce((a, b) => (b.v < a.v ? b : a));
  const lastP = pts[pts.length - 1];
  const spots = [];
  if (lastP === maxP) spots.push({ p: lastP, text: `Latest, and the high so far, ${eur(lastP.v)} at ${t(at(lastP))}`, short: `Latest ${eur(lastP.v)}` });
  else if (lastP === minP) spots.push({ p: lastP, text: `Latest, and the low so far, ${eur(lastP.v)} at ${t(at(lastP))}`, short: `Latest ${eur(lastP.v)}` });
  else spots.push({ p: lastP, text: `Latest ${eur(lastP.v)} at ${t(at(lastP))}` });
  if (maxP !== lastP) spots.push({ p: maxP, text: `High ${eur(maxP.v)} at ${t(at(maxP))}` });
  if (minP !== lastP && minP !== maxP) spots.push({ p: minP, text: `Low ${eur(minP.v)} at ${t(at(minP))}` });

  const holder = $("spots");
  holder.innerHTML = "";
  const buttons = spots.map((s, k) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "spot";
    const left = (x(s.p.i) / W) * 100;
    const topPct = (y(s.p.v) / H) * 100;
    b.style.left = `${left}%`;
    b.style.top = `${topPct}%`;
    if (topPct < 24) b.classList.add("below");
    if (left < 14) b.classList.add("edge-l");
    if (left > 86) b.classList.add("edge-r");
    b.setAttribute("aria-label", s.text);
    const lab = document.createElement("span");
    lab.className = "spot-label";
    lab.setAttribute("aria-hidden", "true");
    lab.textContent = s.text;
    b.appendChild(lab);
    if (k === 0) b.classList.add("is-active");
    holder.appendChild(b);
    return b;
  });
  const activate = (b) => buttons.forEach((o) => o.classList.toggle("is-active", o === b));
  for (const b of buttons) {
    b.addEventListener("pointerenter", () => activate(b));
    b.addEventListener("focus", () => activate(b));
    b.addEventListener("click", () => activate(b));
  }

  svg.setAttribute("aria-label",
    `Imbalance price today so far. ${spots.map((s) => s.text).join(". ")}. Prices in euro per megawatt-hour.`);

  // crosshair and readout for any half-hour
  const plot = $("plot");
  const cross = $("plot-cross");
  const tip = $("plot-tip");
  const byIndex = new Map(pts.map((p) => [p.i, p]));
  const hide = () => {
    cross.setAttribute("hidden", "");
    tip.hidden = true;
  };
  plot.addEventListener("pointermove", (e) => {
    if (e.target.closest(".spot")) { hide(); return; }
    const r = plot.getBoundingClientRect();
    const i = Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n)));
    const p = byIndex.get(i);
    if (!p) { hide(); return; }
    const cx = x(i);
    cross.setAttribute("x1", String(cx));
    cross.setAttribute("x2", String(cx));
    cross.removeAttribute("hidden");
    tip.hidden = false;
    tip.textContent = `${t(periods[i])} to ${t(plus30(periods[i]))}  ·  ${eur(p.v)}`;
    const pct = (cx / W) * 100;
    tip.style.left = `${Math.min(84, Math.max(16, pct))}%`;
  });
  plot.addEventListener("pointerleave", hide);
}

// ------------------------------------------------------------------ the battery index meters

function renderMeters(index, tradeDate) {
  const days = ((index && index.days) || []).filter((d) => d.date < tradeDate);
  const day = [...days].reverse().find((d) => has(d.imbalance) || has(d.dam));
  if (!day) {
    setText("value-day", "The index fills in after the first full day.");
    return;
  }
  setText("value-day", day.complete
    ? `Looking back at ${prettyDay(day.date)}, now settled.`
    : `Looking back at ${prettyDay(day.date)}. The figures settle over the next few days.`);

  const apply = () => {
    for (const li of document.querySelectorAll(".meter")) {
      const key = li.dataset.key;
      const v = day[key];
      const track = li.querySelector(".track");
      const chip = li.querySelector("[data-chip]");
      const valEl = li.querySelector("[data-val]");
      const history = days.map((d) => d[key]).filter(has);
      if (!has(v) || !history.length) {
        li.classList.add("is-empty");
        valEl.textContent = "Not yet";
        chip.textContent = "n/a";
        track.setAttribute("aria-valuetext", "Not published yet");
        continue;
      }
      const avg = history.reduce((a, b) => a + b, 0) / history.length;
      const max = Math.max(...history, v, 1);
      const pct = Math.max(0, Math.min(100, (v / max) * 100));
      const avgPct = Math.max(0, Math.min(100, (avg / max) * 100));
      const diff = avg > 0 ? ((v - avg) / avg) * 100 : 0;
      const d = Math.round(Math.abs(diff));
      const words = `${eur(v)} per MW, ${d}% ${diff >= 0 ? "above" : "below"} the 30-day average of ${eur(avg)}`;

      valEl.textContent = `${eur(v)} per MW`;
      chip.textContent = `${diff >= 0 ? "+" : "-"}${d}%`;
      chip.title = words;
      track.querySelector(".fill").style.width = `${pct}%`;
      track.querySelector(".knob").style.left = `${pct}%`;
      const avgMark = track.querySelector(".avg");
      avgMark.style.left = `${avgPct}%`;
      avgMark.style.opacity = "1";
      track.setAttribute("aria-valuemax", String(Math.round(max)));
      track.setAttribute("aria-valuenow", String(Math.round(v)));
      track.setAttribute("aria-valuetext", words);
    }
  };
  whenRevealed(document.querySelector(".value-copy"), () => requestAnimationFrame(apply));
}

// ------------------------------------------------------------------ boot

function dataUnavailable() {
  setText("live-text", "The market data is taking a moment to arrive");
  for (const id of ["s-imb", "s-dam", "s-bat", "s-tmrw"]) setText(id, "n/a");
  setText("value-day", "The numbers will be back shortly. The dashboard has the full picture.");
  renderCurve(null);
}

async function boot() {
  setupMenu();
  setupReveal();
  const flash = mountFlash({ page: "intro" });
  let latest;
  let index;
  try {
    [latest, index] = await Promise.all([getJSON("latest.json"), getJSON("index.json")]);
  } catch (err) {
    console.warn(err);
    dataUnavailable();
    flash.setContext({});
    return;
  }
  renderHero(latest);
  renderMeters(index, latest.trade_date);
  const day = await getJSON(`prices/${latest.trade_date}.json`).catch(() => null);
  renderCurve(day);
  flash.setContext({ latest, index, day });
}

boot();

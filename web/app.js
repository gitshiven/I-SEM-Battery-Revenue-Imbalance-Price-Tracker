import { lineChart, scheduleChart, sparkBars, gauge, renderTable, hideTooltip } from "./charts.js";

// Data is served from the repository's "data" branch through a Vercel rewrite.
const DATA = "/data";
const TZ = "Europe/Dublin";

const MARKETS = [
  { key: "dam", name: "Day-ahead", long: "Day-ahead auction", color: "--series-1" },
  { key: "ida1", name: "Intraday 1", long: "Intraday auction 1", color: "--series-2" },
  { key: "imbalance", name: "Imbalance", long: "Imbalance market", color: "--series-3" },
];
const MARKET = Object.fromEntries(MARKETS.map((m) => [m.key, m]));

const eur0 = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const num0 = new Intl.NumberFormat("en-IE", { maximumFractionDigits: 0 });
const clock = new Intl.DateTimeFormat("en-IE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
const hourOnly = new Intl.DateTimeFormat("en-IE", { hour: "numeric", hour12: false, timeZone: TZ });
const dayFmt = new Intl.DateTimeFormat("en-IE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const dayNum = new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short", timeZone: "UTC" });

const $ = (id) => document.getElementById(id);
const state = { latest: null, index: null, note: null, cache: new Map(), selected: "today" };

const eur = (v) => (v === null || v === undefined ? "n/a" : eur0.format(v));
const t = (iso) => clock.format(new Date(iso));
const plus30 = (iso) => new Date(new Date(iso).getTime() + 30 * 60000).toISOString();
const span = (iso) => `${t(iso)} to ${t(plus30(iso))}`;
const dateOf = (ymd) => new Date(`${ymd}T12:00:00Z`);
const prettyDay = (ymd) => dayFmt.format(dateOf(ymd));

async function getJSON(path) {
  const bust = Math.floor(Date.now() / 60000);
  const res = await fetch(`${DATA}/${path}?v=${bust}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

function badge(diff, text) {
  const b = document.createElement("span");
  const dir = Math.abs(diff) < 0.5 ? "flat" : diff > 0 ? "up" : "down";
  b.className = `badge ${dir}`;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 12 12");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", dir === "up" ? "M3 7.5l3-3 3 3" : dir === "down" ? "M3 4.5l3 3 3-3" : "M3 6h6");
  svg.appendChild(p);
  b.appendChild(svg);
  b.appendChild(document.createTextNode(text));
  return b;
}

function setText(id, text) {
  const node = $(id);
  if (node) node.textContent = text;
}

// ------------------------------------------------------------------ header

function greeting() {
  const h = Number(hourOnly.format(new Date()));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function subline(latest) {
  const imb = latest.imbalance_now;
  const dam = latest.dam_now;
  const share = latest.grid && latest.grid.wind_share;
  const parts = [];
  if (imb && dam && dam.price !== null) {
    const diff = imb.price - dam.price;
    if (Math.abs(diff) < 10) {
      parts.push(`The balancing market is sitting close to the day-ahead price, at about ${eur(imb.price)} a megawatt-hour. A settled sort of hour.`);
    } else if (diff > 0) {
      parts.push(`The balancing market is running warm at ${eur(imb.price)}, a little above the day-ahead price of ${eur(dam.price)} for this half-hour.`);
    } else {
      parts.push(`Things have eased in the balancing market, ${eur(imb.price)} against a day-ahead price of ${eur(dam.price)}.`);
    }
  } else if (imb) {
    parts.push(`The last settled imbalance price was ${eur(imb.price)} a megawatt-hour.`);
  }
  if (share !== null && share !== undefined) {
    parts.push(share >= 50
      ? `Wind is doing the heavy lifting, carrying about ${Math.round(share)}% of demand.`
      : share >= 25
        ? `Wind is carrying about ${Math.round(share)}% of demand.`
        : `The wind is quiet, carrying only ${Math.round(share)}% of demand.`);
  }
  return parts.join(" ") || "The market is ticking over quietly.";
}

function renderHeader(latest) {
  setText("greeting", greeting());
  setText("subline", subline(latest));
  const pill = $("live-pill");
  const gen = new Date(latest.generated_at);
  const ageMin = (Date.now() - gen.getTime()) / 60000;
  pill.classList.toggle("is-live", ageMin < 50);
  pill.classList.toggle("is-stale", ageMin >= 50);
  setText("updated", ageMin < 50 ? `Live, updated ${t(latest.generated_at)}` : `Last updated ${prettyDay(latest.generated_at.slice(0, 10))}, ${t(latest.generated_at)}`);
  setText("foot-gen", `Collected at ${t(latest.generated_at)} Irish time on ${prettyDay(latest.generated_at.slice(0, 10))}.`);
}

// ------------------------------------------------------------------ right now

function renderNow(latest, today) {
  const imb = latest.imbalance_now;
  if (imb) {
    setText("imb-now", eur(imb.price));
    setText("imb-period", span(imb.period));
    const d = $("imb-delta");
    d.replaceChildren();
    const damAtImb = today ? today.dam[today.periods.indexOf(imb.period)] : null;
    if (damAtImb !== null && damAtImb !== undefined) {
      const diff = imb.price - damAtImb;
      d.appendChild(badge(diff, `${eur(Math.abs(diff))}`));
      d.appendChild(document.createTextNode(diff >= 0 ? " above day-ahead then" : " below day-ahead then"));
    }
  }
  if (today) {
    const last = today.imbalance.filter((v) => v !== null && v !== undefined).slice(-12);
    sparkBars($("imb-spark"), last);
  }

  const dam = latest.dam_now;
  if (dam && dam.price !== null) {
    setText("dam-now", eur(dam.price));
    setText("dam-period", span(dam.period));
  }
  const st = latest.today && latest.today.stats;
  if (st && st.dam_min !== null) setText("dam-range", `Today from ${eur(st.dam_min)} to ${eur(st.dam_max)}`);

  const tm = latest.tomorrow;
  if (tm && tm.mean !== undefined) {
    setText("tmrw-mean", eur(tm.mean));
    setText("tmrw-date", prettyDay(tm.date));
    setText("tmrw-range", `Low ${eur(tm.min)} at ${t(tm.min_at)}, high ${eur(tm.max)} at ${t(tm.max_at)}`);
  } else {
    setText("tmrw-mean", "Soon");
    setText("tmrw-range", "The auction results land around midday.");
  }

  const g = latest.grid;
  if (g && g.latest && g.latest.wind !== null) {
    setText("wind-now", `${num0.format(g.latest.wind)} MW`);
    setText("wind-time", t(g.latest.t));
    const share = g.wind_share;
    setText("wind-share-text", share === null ? "share of demand unavailable" : `${Math.round(share)}% of ${num0.format(g.latest.demand)} MW demand`);
    $("wind-meter-fill").style.width = `${Math.max(0, Math.min(100, share || 0))}%`;
    $("wind-meter").setAttribute("aria-label", `Wind share of demand ${Math.round(share || 0)}%`);
  } else {
    setText("wind-now", "Resting");
    setText("wind-share-text", "EirGrid's feed is quiet just now");
  }
}

// ------------------------------------------------------------------ note

function renderNote(note) {
  const body = $("note-body");
  if (!note || !note.text) return;
  body.replaceChildren();
  for (const para of note.text.split(/\n\s*\n/)) {
    const p = document.createElement("p");
    p.textContent = para.trim();
    body.appendChild(p);
  }
  setText("note-meta", `From Flash, on the numbers for ${prettyDay(note.date)}`);
}

// ------------------------------------------------------------------ day view

async function loadDay(ymd) {
  if (!state.cache.has(ymd)) state.cache.set(ymd, getJSON(`prices/${ymd}.json`));
  try {
    return await state.cache.get(ymd);
  } catch (e) {
    state.cache.delete(ymd);
    throw e;
  }
}

function selectedDate() {
  const today = state.latest.trade_date;
  if (state.selected === "today") return today;
  if (state.selected === "yesterday") {
    const d = dateOf(today);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  return state.selected;
}

function tickEvery6h(periods) {
  return (i) => {
    const d = new Date(periods[i]);
    const hh = clock.format(d);
    return ["00:00", "06:00", "12:00", "18:00"].includes(hh) ? hh : null;
  };
}

function renderPrices(day) {
  const labels = day.periods.map(span);
  const series = MARKETS.map((m) => ({ key: m.key, name: m.long, short: m.name, color: m.color, values: day[m.key] || [] }));
  const shown = series.filter((s) => s.values.some((v) => v !== null));
  const legend = $("price-legend");
  legend.replaceChildren();
  for (const s of shown) {
    const item = document.createElement("span");
    const key = document.createElement("i");
    key.style.background = `var(${s.color})`;
    item.appendChild(key);
    item.appendChild(document.createTextNode(s.name));
    legend.appendChild(item);
  }
  const hourly = day.dam_resolution === "60min";
  setText("prices-sub", day.live
    ? `Half-hourly, euro per MWh, Irish time. ${hourly ? "Day-ahead is hourly until the day closes. " : ""}Imbalance arrives about an hour behind.`
    : `Half-hourly, euro per MWh, Irish time${hourly ? ". Day-ahead shown hourly" : ""}.`);

  lineChart($("price-chart"), {
    labels,
    xTick: tickEvery6h(day.periods),
    series: shown,
    format: (v) => eur(v),
    endLabels: true,
    ariaLabel: `Prices through ${prettyDay(day.date)}`,
    emptyText: "No prices for this day yet.",
  });

  renderTable($("price-chart-table"), ["Half-hour", ...shown.map((s) => s.name)],
    day.periods.map((p, i) => [span(p), ...shown.map((s) => (s.values[i] === null ? "" : s.values[i].toFixed(2)))]));

  const best = (day.index && Object.entries(day.index).filter(([, v]) => v).sort((a, b) => b[1].revenue - a[1].revenue)[0]) || null;
  const key = best ? best[0] : null;
  if (key && day.schedule && day.schedule[key]) {
    const cycles = day.index[key].cycles;
    setText("sched-sub", `Following the ${MARKET[key].long.toLowerCase()}, ${cycles} ${cycles === 1 ? "cycle" : "cycles"}`);
    scheduleChart($("sched-chart"), {
      values: day.schedule[key], labels, color: MARKET[key].color,
      ariaLabel: `Battery schedule in the ${MARKET[key].long}`,
    });
  } else {
    setText("sched-sub", "");
    scheduleChart($("sched-chart"), { values: [], labels, color: "--series-1", emptyText: "No schedule for this day yet." });
  }
}

function renderEarnings(day, entry) {
  const idx = day.index || {};
  const ranked = MARKETS.filter((m) => idx[m.key]).sort((a, b) => idx[b.key].revenue - idx[a.key].revenue);
  const tag = $("earn-tag");
  tag.textContent = day.live ? "So far today" : day.complete ? (entry && entry.gaps ? "Settled, some gaps" : "Settled") : "Provisional";
  if (ranked.length) {
    const top = ranked[0];
    setText("earn-best", eur(idx[top.key].revenue));
    setText("earn-best-name", `per MW, in the ${top.long.toLowerCase()}`);
  } else {
    setText("earn-best", "€ …");
    setText("earn-best-name", "Waiting for prices");
  }
  const damRev = idx.dam ? idx.dam.revenue : null;
  const imbRev = idx.imbalance ? idx.imbalance.revenue : null;
  const pct = typeof damRev === "number" && typeof imbRev === "number" && imbRev > 0
    ? Math.max(0, Math.min(100, (100 * damRev) / imbRev))
    : null;
  gauge($("gauge"), pct, pct === null ? "Day-ahead capture not available" : `Day-ahead captured ${Math.round(pct)}% of the imbalance upper bound`);
  setText("gauge-cap", pct === null
    ? "Once both markets have prices, this shows how much of the imbalance market's upper bound the day-ahead auction alone could catch."
    : day.live
      ? "Share of the imbalance market's upper bound the day-ahead auction alone could catch, so far today."
      : "Share of the imbalance market's upper bound the day-ahead auction alone could catch.");

  const list = $("earn-list");
  list.replaceChildren();
  for (const m of MARKETS) {
    const li = document.createElement("li");
    const k = document.createElement("span");
    k.className = "k";
    const sw = document.createElement("i");
    sw.style.background = `var(${m.color})`;
    k.appendChild(sw);
    k.appendChild(document.createTextNode(m.long));
    const v = document.createElement("span");
    v.className = "v";
    v.textContent = idx[m.key] ? eur(idx[m.key].revenue) : "not yet";
    li.append(k, v);
    list.appendChild(li);
  }
}

function renderSwings(day) {
  const list = $("swing-list");
  list.replaceChildren();
  const rows = [];
  day.periods.forEach((p, i) => {
    const d = day.dam[i];
    const im = day.imbalance[i];
    if (d !== null && d !== undefined && im !== null && im !== undefined) rows.push({ p, d, im, gap: im - d });
  });
  rows.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  if (!rows.length) {
    const li = document.createElement("li");
    li.className = "muted";
    li.textContent = "Nothing to compare yet.";
    list.appendChild(li);
    return;
  }
  for (const r of rows.slice(0, 4)) {
    const li = document.createElement("li");
    const left = document.createElement("div");
    const when = document.createElement("div");
    when.className = "when";
    when.textContent = span(r.p);
    const detail = document.createElement("div");
    detail.className = "detail";
    detail.textContent = `Day-ahead ${eur(r.d)}, imbalance ${eur(r.im)}`;
    left.append(when, detail);
    li.append(left, badge(r.gap, `${r.gap >= 0 ? "+" : "-"}${eur(Math.abs(r.gap))}`));
    list.appendChild(li);
  }
}

function renderIndex(ymd) {
  const days = state.index.days.filter((e) => !e.live && e.date <= ymd).slice(-30);
  const labels = days.map((e) => prettyDay(e.date));
  const series = MARKETS.map((m) => ({ key: m.key, name: m.long, short: m.name, color: m.color, values: days.map((e) => e[m.key]) }));
  const legend = $("index-legend");
  legend.replaceChildren();
  for (const s of series) {
    const item = document.createElement("span");
    const key = document.createElement("i");
    key.style.background = `var(${s.color})`;
    item.appendChild(key);
    item.appendChild(document.createTextNode(s.name));
    legend.appendChild(item);
  }
  const refIndex = days.findIndex((e) => e.date === ymd);
  lineChart($("index-chart"), {
    labels,
    xTick: (i) => (i % 7 === (days.length - 1) % 7 ? dayNum.format(dateOf(days[i].date)) : null),
    series,
    format: (v) => eur(v),
    zero: true,
    endLabels: true,
    refIndex: refIndex >= 0 && refIndex < days.length - 1 ? refIndex : null,
    refLabel: refIndex >= 0 ? prettyDay(ymd) : null,
    ariaLabel: "Battery revenue index for the last thirty days",
    emptyText: "The index needs at least two settled days.",
  });
  renderTable($("index-chart-table"), ["Day", ...series.map((s) => s.name), "Settled"],
    days.map((e) => [prettyDay(e.date), ...MARKETS.map((m) => (e[m.key] === null ? "" : e[m.key].toFixed(2))), e.complete ? "yes" : "not yet"]));
  const avg = (k) => {
    const v = days.map((e) => e[k]).filter((x) => x !== null && x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  setText("index-foot", days.length
    ? `Average over these ${days.length} days: day-ahead ${eur(avg("dam"))}, intraday ${eur(avg("ida1"))}, imbalance ${eur(avg("imbalance"))} per MW per day.`
    : "");
}

async function renderDay() {
  const ymd = selectedDate();
  const charts = ["price-chart", "sched-chart", "index-chart"].map($);
  charts.forEach((c) => c.classList.add("is-loading"));
  hideTooltip();
  try {
    const day = await loadDay(ymd);
    const entry = state.index.days.find((e) => e.date === ymd);
    renderPrices(day);
    renderEarnings(day, entry);
    renderSwings(day);
    renderIndex(ymd);
    setText("day-note", day.live ? `Trading day ${prettyDay(ymd)}, still open` : `Trading day ${prettyDay(ymd)}, 23:00 to 23:00`);
  } catch (e) {
    setText("day-note", `No data for ${prettyDay(ymd)} yet.`);
  } finally {
    charts.forEach((c) => c.classList.remove("is-loading"));
  }
}

// ------------------------------------------------------------------ controls

function setupControls() {
  const seg = $("day-seg");
  const select = $("day-select");
  const mark = () => {
    for (const b of seg.querySelectorAll("button")) {
      const on = b.dataset.day === state.selected;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", String(on));
    }
    const custom = state.selected !== "today" && state.selected !== "yesterday";
    select.classList.toggle("is-on", custom);
    if (!custom) select.value = "";
  };
  seg.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    state.selected = b.dataset.day;
    mark();
    renderDay();
  });
  select.addEventListener("change", () => {
    if (!select.value) return;
    state.selected = select.value;
    mark();
    renderDay();
  });

  for (const btn of document.querySelectorAll("[data-table-for]")) {
    btn.addEventListener("click", () => {
      const id = btn.dataset.tableFor;
      const table = $(`${id}-table`);
      const showTable = table.hidden;
      table.hidden = !showTable;
      $(id).hidden = showTable;
      btn.setAttribute("aria-pressed", String(showTable));
      btn.textContent = showTable ? "Chart" : "Table";
    });
  }

  $("method-open").addEventListener("click", () => $("method-dialog").showModal());

  $("theme-toggle").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) { /* private mode */ }
  });

  // Highlight the rail button for the section nearest the top of the view.
  const links = [...document.querySelectorAll(".rail-nav a")];
  const targets = links.map((a) => document.querySelector(a.getAttribute("href")));
  let ticking = false;
  const sync = () => {
    ticking = false;
    const atBottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 4;
    const line = atBottom ? Infinity : window.innerHeight * 0.3;
    let active = 0;
    let bestTop = -Infinity;
    targets.forEach((el, i) => {
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      if (top <= line && top > bestTop) { bestTop = top; active = i; }
    });
    links.forEach((a, i) => a.classList.toggle("is-active", i === active));
  };
  window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(sync); } }, { passive: true });
  sync();
}

function fillDaySelect() {
  const select = $("day-select");
  const today = state.latest.trade_date;
  const keep = select.value;
  select.replaceChildren(new Option("Earlier day", ""));
  const days = state.index.days.filter((e) => !e.live && e.date < today).map((e) => e.date).reverse().slice(1);
  for (const d of days) select.appendChild(new Option(prettyDay(d), d));
  select.value = keep;
}

// ------------------------------------------------------------------ Flash

// Flash gives a live read of the market from /api/flash, a small Vercel
// function that asks the Claude API. Answers are shared for a while, so
// tapping again within a few minutes reuses the last one.
const flash = { last: null, fetchedAt: 0, busy: false };
const FLASH_REUSE_MS = 5 * 60 * 1000;

function flashShow(data) {
  const body = $("flash-body");
  body.replaceChildren();
  for (const para of data.text.split(/\n\s*\n/)) {
    const p = document.createElement("p");
    p.textContent = para.trim();
    body.appendChild(p);
  }
  const written = data.written_at ? `, written at ${t(data.written_at)}` : "";
  setText("flash-meta", `From the ${t(data.as_of)} data${written}`);
}

function flashThinking() {
  const body = $("flash-body");
  body.replaceChildren();
  const row = document.createElement("div");
  row.className = "flash-thinking";
  const img = new Image(28, 28);
  img.src = "/flash-mark.svg";
  img.alt = "";
  row.append(img, document.createTextNode("Flash is reading the market…"));
  body.appendChild(row);
  setText("flash-meta", "");
}

function flashError(code, message) {
  const body = $("flash-body");
  body.replaceChildren();
  const p = document.createElement("p");
  p.className = "flash-error";
  p.textContent = code === "not-configured"
    ? "Flash is resting until its API key is set up. The morning note still arrives each day."
    : message || "Flash couldn't finish a read just now. Try again in a minute.";
  body.appendChild(p);
  setText("flash-meta", "");
}

async function askFlash(force = false) {
  if (flash.busy) return;
  if (!force && flash.last && Date.now() - flash.fetchedAt < FLASH_REUSE_MS) {
    flashShow(flash.last);
    return;
  }
  flash.busy = true;
  $("flash-again").disabled = true;
  flashThinking();
  try {
    const res = await fetch("/api/flash", { headers: { Accept: "application/json" } });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.text) {
      flash.last = data;
      flash.fetchedAt = Date.now();
      flashShow(data);
    } else {
      flashError(data.error, data.message);
    }
  } catch (e) {
    flashError("offline", "Flash couldn't be reached. Check your connection and try again.");
  } finally {
    flash.busy = false;
    $("flash-again").disabled = false;
  }
}

function setupFlash() {
  const panel = $("flash-panel");
  const fab = $("flash-fab");
  const open = () => {
    panel.hidden = false;
    fab.setAttribute("aria-expanded", "true");
    $("flash-close").focus();
    askFlash();
  };
  const close = () => {
    panel.hidden = true;
    fab.setAttribute("aria-expanded", "false");
    fab.focus();
  };
  for (const btn of document.querySelectorAll("[data-flash-open]")) {
    btn.addEventListener("click", () => {
      if (panel.hidden) open();
      else if (btn === fab) close();
      else askFlash();
    });
  }
  $("flash-close").addEventListener("click", close);
  $("flash-again").addEventListener("click", () => askFlash(true));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden && !$("method-dialog").open) close();
  });
  // The intro page links to /dashboard#flash to open Flash straight away.
  if (location.hash === "#flash") open();
}

// ------------------------------------------------------------------ boot

async function refresh(first = false) {
  const [latest, index, note] = await Promise.all([
    getJSON("latest.json"),
    getJSON("index.json"),
    getJSON("note.json").catch(() => null),
  ]);
  state.latest = latest;
  state.index = index;
  state.note = note;
  state.cache.delete(latest.trade_date);
  let today = null;
  try { today = await loadDay(latest.trade_date); } catch (e) { /* not written yet */ }
  renderHeader(latest);
  renderNow(latest, today);
  renderNote(note);
  fillDaySelect();
  if (first || state.selected === "today") await renderDay();
}

setupControls();
setupFlash();
refresh(true).catch((e) => {
  setText("subline", "The data is taking its time to arrive. Try again in a few minutes.");
  setText("updated", "Offline");
  console.error(e);
});
setInterval(() => refresh().catch(() => {}), 5 * 60 * 1000);

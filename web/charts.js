// Small hand-made SVG charts. Thin lines, quiet grids, a crosshair that
// finds the nearest half-hour, and a tooltip that lists every series.

const SVGNS = "http://www.w3.org/2000/svg";
const tooltip = document.getElementById("tooltip");

function svgEl(tag, attrs = {}, parent) {
  const node = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, v);
  }
  if (parent) parent.appendChild(node);
  return node;
}

function niceStep(range, count) {
  const raw = range / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const nice = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return nice * mag;
}

function niceScale(min, max, count = 4) {
  if (!isFinite(min) || !isFinite(max)) return { lo: 0, hi: 1, step: 0.25 };
  if (min === max) { min -= 1; max += 1; }
  const step = niceStep(max - min, count);
  return { lo: Math.floor(min / step) * step, hi: Math.ceil(max / step) * step, step };
}

function compact(v) {
  const a = Math.abs(v);
  if (a >= 10000) return (v / 1000).toFixed(0) + "K";
  return Math.round(v).toLocaleString("en-IE");
}

// ------------------------------------------------------------------ tooltip

export function showTooltip(title, rows, clientX, clientY) {
  tooltip.replaceChildren();
  const t = document.createElement("div");
  t.className = "tt-title";
  t.textContent = title;
  tooltip.appendChild(t);
  for (const r of rows) {
    const row = document.createElement("div");
    row.className = "tt-row";
    if (r.color) {
      const key = document.createElement("span");
      key.className = "tt-key";
      key.style.background = `var(${r.color})`;
      row.appendChild(key);
    }
    const b = document.createElement("b");
    b.textContent = r.value;
    row.appendChild(b);
    if (r.name) {
      const n = document.createElement("span");
      n.className = "tt-name";
      n.textContent = r.name;
      row.appendChild(n);
    }
    tooltip.appendChild(row);
  }
  tooltip.hidden = false;
  const pad = 14;
  const { innerWidth: W, innerHeight: H } = window;
  const box = tooltip.getBoundingClientRect();
  let x = clientX + pad;
  let y = clientY + pad;
  if (x + box.width > W - 8) x = clientX - box.width - pad;
  if (y + box.height > H - 8) y = clientY - box.height - pad;
  tooltip.style.left = `${Math.max(8, x)}px`;
  tooltip.style.top = `${Math.max(8, y)}px`;
}

export function hideTooltip() {
  tooltip.hidden = true;
}

// Re-render on resize, once per container.
const renderers = new WeakMap();
const observer = new ResizeObserver((entries) => {
  for (const e of entries) {
    const fn = renderers.get(e.target);
    if (fn) fn();
  }
});
function mount(container, render) {
  if (!renderers.has(container)) observer.observe(container);
  renderers.set(container, render);
  render();
}

function emptyState(container, text) {
  container.replaceChildren();
  const d = document.createElement("div");
  d.className = "empty";
  d.textContent = text;
  container.appendChild(d);
}

// ------------------------------------------------------------------ line chart

/**
 * opts: {
 *   labels: string[] (tooltip titles, one per x)
 *   xTick: (i) => string | null
 *   series: [{ key, name, color: "--series-1", values: (number|null)[] }]
 *   format: (v) => string
 *   zero: boolean (include zero in the scale)
 *   refIndex, refLabel: optional dashed vertical reference line
 *   endLabels: boolean
 *   ariaLabel: string
 *   emptyText: string
 * }
 */
export function lineChart(container, opts) {
  mount(container, () => drawLine(container, opts));
}

function drawLine(container, opts) {
  const series = opts.series.filter((s) => s.values.some((v) => v !== null && v !== undefined));
  const n = opts.labels.length;
  if (!series.length || n < 2) {
    emptyState(container, opts.emptyText || "Nothing to show for this day yet.");
    return;
  }
  container.replaceChildren();
  const w = container.clientWidth;
  const h = container.clientHeight;
  // On narrow screens the legend and tooltip carry identity; end labels would squeeze the plot.
  const endLabels = opts.endLabels && w >= 520;
  const m = { l: 46, r: endLabels ? 92 : 14, t: 14, b: 26 };
  const pw = Math.max(10, w - m.l - m.r);
  const ph = Math.max(10, h - m.t - m.b);

  const vals = series.flatMap((s) => s.values.filter((v) => v !== null && v !== undefined));
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (opts.zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  const sc = niceScale(lo, hi, 4);
  const x = (i) => m.l + (i * pw) / (n - 1);
  const y = (v) => m.t + ph - ((v - sc.lo) / (sc.hi - sc.lo)) * ph;

  const svg = svgEl("svg", {
    width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: "img",
    "aria-label": opts.ariaLabel || "Line chart", tabindex: 0,
  }, container);

  const axis = svgEl("g", { class: "axis" }, svg);
  for (let v = sc.lo; v <= sc.hi + sc.step / 2; v += sc.step) {
    const yy = Math.round(y(v)) + 0.5;
    svgEl("line", { class: v === 0 && sc.lo < 0 ? "baseline" : "gridline", x1: m.l, x2: m.l + pw, y1: yy, y2: yy }, axis);
    const t = svgEl("text", { x: m.l - 8, y: yy + 4, "text-anchor": "end" }, axis);
    t.textContent = compact(v);
  }
  for (let i = 0; i < n; i++) {
    const label = opts.xTick(i);
    if (!label) continue;
    const t = svgEl("text", { x: x(i), y: m.t + ph + 18, "text-anchor": "middle" }, axis);
    t.textContent = label;
  }

  if (opts.refIndex !== undefined && opts.refIndex !== null && opts.refIndex >= 0 && opts.refIndex < n) {
    const rx = Math.round(x(opts.refIndex)) + 0.5;
    svgEl("line", { class: "ref", x1: rx, x2: rx, y1: m.t, y2: m.t + ph }, svg);
    if (opts.refLabel) {
      const anchorEnd = rx > m.l + pw * 0.8;
      const t = svgEl("text", { class: "ref-label", x: anchorEnd ? rx - 6 : rx + 6, y: m.t + 10, "text-anchor": anchorEnd ? "end" : "start" }, svg);
      t.textContent = opts.refLabel;
    }
  }

  for (const s of series) {
    let d = "";
    let pen = false;
    s.values.forEach((v, i) => {
      if (v === null || v === undefined) { pen = false; return; }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    const p = svgEl("path", { class: "series", d }, svg);
    p.style.stroke = `var(${s.color})`;
  }

  // End markers and labels, only where they sit well apart.
  if (endLabels) {
    const ends = series.map((s) => {
      let i = s.values.length - 1;
      while (i >= 0 && (s.values[i] === null || s.values[i] === undefined)) i--;
      return i >= 0 ? { s, i, yy: y(s.values[i]) } : null;
    }).filter(Boolean);
    const sorted = [...ends].sort((a, b) => a.yy - b.yy);
    const apart = sorted.every((e, k) => k === 0 || e.yy - sorted[k - 1].yy >= 15);
    for (const e of ends) {
      const c = svgEl("circle", { class: "dot-ring", cx: x(e.i), cy: e.yy, r: 4 }, svg);
      c.style.fill = `var(${e.s.color})`;
      if (apart) {
        const t = svgEl("text", { class: "end-label", x: x(e.i) + 9, y: e.yy + 4 }, svg);
        t.textContent = `${e.s.short || e.s.name} ${opts.format(e.s.values[e.i])}`;
      }
    }
  }

  // Hover layer: crosshair, dots, one tooltip for every series.
  const hover = svgEl("g", { visibility: "hidden" }, svg);
  const cross = svgEl("line", { class: "crosshair", y1: m.t, y2: m.t + ph }, hover);
  const dots = series.map((s) => {
    const c = svgEl("circle", { class: "dot-ring", r: 4 }, hover);
    c.style.fill = `var(${s.color})`;
    return c;
  });
  const hit = svgEl("rect", { class: "hit", x: m.l, y: m.t, width: pw, height: ph }, svg);

  let current = -1;
  const showAt = (i, cx, cy) => {
    current = i;
    const xx = Math.round(x(i)) + 0.5;
    cross.setAttribute("x1", xx);
    cross.setAttribute("x2", xx);
    series.forEach((s, k) => {
      const v = s.values[i];
      if (v === null || v === undefined) { dots[k].setAttribute("visibility", "hidden"); return; }
      dots[k].setAttribute("visibility", "visible");
      dots[k].setAttribute("cx", x(i));
      dots[k].setAttribute("cy", y(v));
    });
    hover.setAttribute("visibility", "visible");
    const rows = series.map((s) => ({
      color: s.color,
      name: s.name,
      value: s.values[i] === null || s.values[i] === undefined ? "no data" : opts.format(s.values[i]),
    }));
    showTooltip(opts.labels[i], rows, cx, cy);
  };
  const hide = () => { hover.setAttribute("visibility", "hidden"); hideTooltip(); };
  const indexAt = (clientX) => {
    const r = svg.getBoundingClientRect();
    const px = clientX - r.left;
    return Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / pw) * (n - 1))));
  };
  hit.addEventListener("pointermove", (e) => showAt(indexAt(e.clientX), e.clientX, e.clientY));
  hit.addEventListener("pointerleave", hide);
  svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = current < 0 ? n - 1 : Math.max(0, Math.min(n - 1, current + (e.key === "ArrowRight" ? 1 : -1)));
    const r = svg.getBoundingClientRect();
    showAt(next, r.left + x(next), r.top + m.t + 10);
  });
}

// ------------------------------------------------------------------ battery schedule

/** Columns above and below a zero line. values in MW, + selling, - charging. */
export function scheduleChart(container, opts) {
  mount(container, () => drawSchedule(container, opts));
}

function drawSchedule(container, opts) {
  const n = opts.values.length;
  if (!n || opts.values.every((v) => !v)) {
    emptyState(container, opts.emptyText || "The battery would rest all day.");
    return;
  }
  container.replaceChildren();
  const w = container.clientWidth;
  const h = container.clientHeight;
  const m = { l: 46, r: 14, t: 4, b: 4 };
  const pw = w - m.l - m.r;
  const ph = h - m.t - m.b;
  const max = Math.max(1, ...opts.values.map((v) => Math.abs(v || 0)));
  const mid = m.t + ph / 2;
  const band = pw / n;
  const bw = Math.min(24, Math.max(2, band - 2));
  const r = Math.min(4, bw / 2);

  const svg = svgEl("svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: "img", "aria-label": opts.ariaLabel }, container);
  const axis = svgEl("g", { class: "axis" }, svg);
  const top = svgEl("text", { x: m.l - 8, y: m.t + 10, "text-anchor": "end" }, axis);
  top.textContent = "Sell";
  const bottom = svgEl("text", { x: m.l - 8, y: m.t + ph - 2, "text-anchor": "end" }, axis);
  bottom.textContent = "Charge";
  svgEl("line", { class: "baseline", x1: m.l, x2: m.l + pw, y1: Math.round(mid) + 0.5, y2: Math.round(mid) + 0.5 }, svg);

  opts.values.forEach((v, i) => {
    const cx = m.l + band * i + band / 2;
    const x0 = cx - bw / 2;
    const g = svgEl("g", {}, svg);
    if (v) {
      const len = Math.max(1.5, (Math.abs(v) / max) * (ph / 2 - 2));
      // Rounded at the data end, square at the baseline.
      const d = v > 0
        ? `M${x0},${mid} V${mid - len + r} Q${x0},${mid - len} ${x0 + r},${mid - len} H${x0 + bw - r} Q${x0 + bw},${mid - len} ${x0 + bw},${mid - len + r} V${mid} Z`
        : `M${x0},${mid} V${mid + len - r} Q${x0},${mid + len} ${x0 + r},${mid + len} H${x0 + bw - r} Q${x0 + bw},${mid + len} ${x0 + bw},${mid + len - r} V${mid} Z`;
      const p = svgEl("path", { class: "bar", d }, g);
      p.style.fill = `var(${opts.color})`;
    }
    const hitBox = svgEl("rect", { class: "hit", x: m.l + band * i, y: m.t, width: band, height: ph }, g);
    hitBox.addEventListener("pointermove", (e) => {
      const word = !v ? "Resting" : v > 0 ? `Selling ${Math.abs(v).toFixed(1)} MW` : `Charging ${Math.abs(v).toFixed(1)} MW`;
      showTooltip(opts.labels[i], [{ color: opts.color, value: word }], e.clientX, e.clientY);
    });
    hitBox.addEventListener("pointerleave", hideTooltip);
  });
}

// ------------------------------------------------------------------ sparkline bars

export function sparkBars(container, values) {
  container.replaceChildren();
  const vals = values.filter((v) => v !== null && v !== undefined);
  if (vals.length < 2) return;
  const w = 96, h = 40, gap = 2;
  const n = values.length;
  const bw = Math.min(8, (w - gap * (n - 1)) / n);
  const lo = Math.min(0, ...vals);
  const hi = Math.max(...vals);
  const svg = svgEl("svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}` }, container);
  values.forEach((v, i) => {
    if (v === null || v === undefined) return;
    const bh = Math.max(2, ((v - lo) / (hi - lo || 1)) * (h - 2));
    const x0 = w - (n - i) * (bw + gap) + gap;
    const rect = svgEl("rect", { x: x0, y: h - bh, width: bw, height: bh, rx: Math.min(2, bw / 2) }, svg);
    rect.style.fill = i === n - 1 ? "var(--series-3)" : "var(--sage-3)";
  });
}

// ------------------------------------------------------------------ gauge

export function gauge(container, pct, label) {
  container.replaceChildren();
  const w = 132, h = 78, r = 54, cx = w / 2, cy = 70, sw = 12;
  const svg = svgEl("svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: "img", "aria-label": label }, container);
  const arc = (frac) => {
    const a = Math.PI * (1 - frac);
    return `M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r * Math.cos(a)},${cy - r * Math.sin(a)}`;
  };
  const track = svgEl("path", { d: arc(1), fill: "none", "stroke-width": sw, "stroke-linecap": "round" }, svg);
  track.style.stroke = "var(--sage-3)";
  if (pct !== null && pct !== undefined) {
    const f = Math.max(0.001, Math.min(1, pct / 100));
    const fill = svgEl("path", { d: arc(f), fill: "none", "stroke-width": sw, "stroke-linecap": "round" }, svg);
    fill.style.stroke = "var(--sage-1)";
  }
  const t = svgEl("text", { x: cx, y: cy - 6, "text-anchor": "middle", "font-size": 22, "font-weight": 700 }, svg);
  t.style.fill = "var(--text-1)";
  t.textContent = pct === null || pct === undefined ? "n/a" : `${Math.round(pct)}%`;
}

// ------------------------------------------------------------------ table view

export function renderTable(container, columns, rows) {
  container.replaceChildren();
  const table = document.createElement("table");
  const thead = table.createTHead().insertRow();
  for (const c of columns) {
    const th = document.createElement("th");
    th.textContent = c;
    thead.appendChild(th);
  }
  const body = table.createTBody();
  for (const r of rows) {
    const tr = body.insertRow();
    for (const cell of r) {
      const td = tr.insertCell();
      td.textContent = cell;
    }
  }
  container.appendChild(table);
}

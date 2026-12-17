// Flash, the guide who lives in the corner of both pages.
//
// Flash is an original doodle character: a small battery with a spark for
// hair, a sage scarf and a window on its belly that shows what the model
// battery would be doing right now. It says hello, remembers the last price
// you saw (in this browser only), answers a few questions from the data the
// page already holds, and walks you round the page. Only "Give me a live
// read" calls the Claude API, through /api/flash, which shares each answer
// between visitors for a while.

const TZ = "Europe/Dublin";
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const narrowQuery = window.matchMedia("(max-width: 640px)");
const reduced = () => motionQuery.matches;
const narrow = () => narrowQuery.matches;

const eur0 = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const clock = new Intl.DateTimeFormat("en-IE", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TZ });
const hourOf = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TZ });
const weekdayOf = new Intl.DateTimeFormat("en-IE", { weekday: "long", timeZone: TZ });
const dateOf = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: TZ });

const has = (v) => typeof v === "number" && Number.isFinite(v);
const eur = (v) => eur0.format(v);
const t = (iso) => clock.format(new Date(iso));
const plus30 = (iso) => new Date(Date.parse(iso) + 30 * 60000).toISOString();
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const MARKET = { dam: "day-ahead auction", ida1: "first intraday auction", imbalance: "imbalance market" };
const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';

// ------------------------------------------------------------------ the character

const FIGURE = `
<svg class="fb-svg" viewBox="0 0 200 220" aria-hidden="true" focusable="false">
  <ellipse class="fb-shadow" cx="100" cy="209" rx="40" ry="6"/>
  <g class="fb-figure" filter="url(#fb-ink)">
    <g class="fb-bob">
      <g class="fb-legs">
        <path class="fb-limb" d="M87 175c0 9.5-.8 16-2.2 22"/>
        <path class="fb-limb" d="M113 175c0 9.5.8 16 2.2 22"/>
        <path class="fb-shoe" d="M71 203c-.6-6.6 7-9.6 14-8.6 6 .8 8.6 6.4 5 9.4-4.6 3.6-18.4 4.4-19-.8z"/>
        <path class="fb-shoe" d="M129 203c.6-6.6-7-9.6-14-8.6-6 .8-8.6 6.4-5 9.4 4.6 3.6 18.4 4.4 19-.8z"/>
      </g>
      <g class="fb-arm fb-arm-l">
        <path class="fb-limb" d="M55 139c-8 5-13.5 11-17 19"/>
        <circle class="fb-hand" cx="36.5" cy="161.5" r="6.8"/>
      </g>
      <g class="fb-arm fb-arm-r">
        <path class="fb-limb" d="M145 139c8 5 13.5 11 17 19"/>
        <g class="fb-mug">
          <path class="fb-steam s1" d="M163 142c-3.5-4 3.5-6.5 0-11"/>
          <path class="fb-steam s2" d="M172 143c-3.5-4 3.5-6.5 0-11"/>
          <path class="fb-mug-handle" d="M177 154.5c5.8-1.2 8.6 2.6 7 6.8-1.3 3.3-4.8 4.2-7.8 3.6"/>
          <path class="fb-mug-cup" d="M156.5 149.5h21.5l-2 19c-.3 2.6-2.4 4.5-5 4.5h-7.6c-2.6 0-4.7-1.9-5-4.5z"/>
          <path class="fb-mug-band" d="M158 158h18.6"/>
        </g>
        <circle class="fb-hand" cx="163.5" cy="161.5" r="6.8"/>
      </g>
      <g class="fb-tuft"><path class="fb-spark" d="M97.5 50.5 103 37.5l-7 1.5 9.5-18-1.5 12.5 7.5-1.5-9 18.5z"/></g>
      <rect class="fb-cap" x="84" y="47" width="32" height="17" rx="6"/>
      <path class="fb-body" d="M84 61C61 61 50.5 73 50.5 97L51 147c0 22 13 33 35.5 33l27.5.5c23 0 35.5-12.5 35.5-34.5L149 97.5C149 73 138 61.5 115.5 61z"/>
      <path class="fb-shine" d="M62.5 97c-.4-11 4.6-19.4 14.5-22.4"/>
      <circle class="fb-shine-dot" cx="62" cy="106" r="2.3"/>
      <g class="fb-face">
        <ellipse class="fb-cheek" cx="70.5" cy="113" rx="7.5" ry="4.6"/>
        <ellipse class="fb-cheek" cx="129.5" cy="113" rx="7.5" ry="4.6"/>
        <path class="fb-brow fb-brow-l" d="M76 85.5c3.5-2.5 8.5-3 12.5-1.5"/>
        <path class="fb-brow fb-brow-r" d="M111.5 84c4-1.5 9-1 12.5 1.5"/>
        <g class="fb-eyes">
          <g class="fb-eye"><ellipse class="fb-pupil" cx="84" cy="100" rx="7" ry="8.6"/><circle class="fb-glint" cx="86.6" cy="96.4" r="2.5"/></g>
          <g class="fb-eye"><ellipse class="fb-pupil" cx="116" cy="100" rx="7" ry="8.6"/><circle class="fb-glint" cx="118.6" cy="96.4" r="2.5"/></g>
        </g>
        <path class="fb-alt fb-eye-happy" d="M77 103.5c2.5-8 11.5-8 14 0M109 103.5c2.5-8 11.5-8 14 0"/>
        <path class="fb-alt fb-eye-shut" d="M77 100c3 4.6 11 4.6 14 0M109 100c3 4.6 11 4.6 14 0"/>
        <path class="fb-mouth fb-m-smile" d="M92.5 115c3 5.6 12 5.6 15 0"/>
        <path class="fb-mouth fb-m-open" d="M91.5 113.5c.6 11 16.4 11 17 0z"/>
        <ellipse class="fb-mouth fb-m-o" cx="100" cy="118" rx="4" ry="4.8"/>
        <path class="fb-mouth fb-m-wobble" d="M92 118.5c2.6-3 5.2-3 8 0s5.4 3 8 0"/>
      </g>
      <g class="fb-belly">
        <rect class="fb-window" x="80" y="146" width="40" height="22" rx="7"/>
        <rect class="fb-bar b1" x="85" y="150.5" width="8" height="13" rx="2.6"/>
        <rect class="fb-bar b2" x="96" y="150.5" width="8" height="13" rx="2.6"/>
        <rect class="fb-bar b3" x="107" y="150.5" width="8" height="13" rx="2.6"/>
      </g>
      <g class="fb-scarf">
        <path class="fb-scarf-band" d="M48.5 125c22 7.5 81 7.5 103 0l.6 13.5c-22 7.6-82 7.6-104.2 0z"/>
        <path class="fb-knit" d="M63 130.5v6.5M75 132v6.5M87 133v6.5M99 133.3v6.5M111 133v6.5M123 132v6.5M135 130.5v6.5"/>
        <g class="fb-scarf-tail">
          <path class="fb-scarf-band" d="M126 134c4.6 9.4 3.2 19.6 8 29.6l-11.4 2.6c-3.8-10.2-2-20.4-7-28.6z"/>
          <path class="fb-knit" d="M124 166.4l-.4 5.4M128 165.6l.2 5.4M132 164.6l.7 5.2"/>
        </g>
      </g>
      <g class="fb-sparks">
        <path class="k1" d="M36 62l2.4 6.2 6.2 2.4-6.2 2.4L36 79.2l-2.4-6.2-6.2-2.4 6.2-2.4z"/>
        <path class="k2" d="M165 44l1.9 5 5 1.9-5 1.9-1.9 5-1.9-5-5-1.9 5-1.9z"/>
        <path class="k3" d="M174 96l1.6 4.2 4.2 1.6-4.2 1.6-1.6 4.2-1.6-4.2-4.2-1.6 4.2-1.6z"/>
      </g>
      <g class="fb-think"><circle cx="147" cy="52" r="3.4"/><circle cx="158" cy="40" r="4.6"/><circle cx="172" cy="26" r="6.2"/></g>
      <g class="fb-zzz"><path class="z1" d="M140 52h9l-9 9h9"/><path class="z2" d="M154 36h7.4l-7.4 7.4h7.4"/><path class="z3" d="M166 21h6l-6 6h6"/></g>
      <path class="fb-sweat" d="M143 72c-3.4 5-4.4 7.8-2.2 10s6 0 5.6-3.4c-.3-2.2-1.6-4.4-3.4-6.6z"/>
      <path class="fb-heart" d="M60 44c-3-5-11-4-11 2 0 5 7 9 11 12 4-3 11-7 11-12 0-6-8-7-11-2z"/>
    </g>
  </g>
</svg>`;

// The ink filter gives every line a hand-drawn wobble that "boils" a few
// times a second, like a pencil animation, and a cream sticker edge so Flash
// reads on dark and light pages alike. It is defined once for the page.
let defsReady = false;
function ensureDefs() {
  if (defsReady) return;
  defsReady = true;
  const holder = document.createElement("div");
  holder.innerHTML = `<svg class="fb-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
    <filter id="fb-ink" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="3" result="noise">
        <animate attributeName="seed" values="3;8;13" dur="0.45s" calcMode="discrete" repeatCount="indefinite"/>
      </feTurbulence>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="wobble"/>
      <feMorphology in="wobble" operator="dilate" radius="4.5" result="fat"/>
      <feFlood flood-color="#fff8ec" result="paper"/>
      <feComposite in="paper" in2="fat" operator="in" result="sticker"/>
      <feMerge><feMergeNode in="sticker"/><feMergeNode in="wobble"/></feMerge>
    </filter>
    <filter id="fb-sketch" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="4" result="noise">
        <animate attributeName="seed" values="4;9;14" dur="0.6s" calcMode="discrete" repeatCount="indefinite"/>
      </feTurbulence>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="3.5" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
  </defs></svg>`;
  const svg = holder.firstElementChild;
  document.body.appendChild(svg);
  const sync = () => (reduced() ? svg.pauseAnimations() : svg.unpauseAnimations());
  sync();
  motionQuery.addEventListener("change", sync);
}

const doodles = new Set();

class Doodle {
  constructor(host, { big = false } = {}) {
    ensureDefs();
    this.el = document.createElement("span");
    this.el.className = big ? "fb-char fb-char--big" : "fb-char";
    this.el.dataset.pose = "idle";
    this.el.dataset.charge = "resting";
    this.el.innerHTML = FIGURE;
    this.svg = this.el.querySelector("svg");
    host.appendChild(this.el);
    this.base = "idle";
    this.timer = 0;
    this.lockedLook = false;
    doodles.add(this);
    this.blinkLater();
  }

  get current() { return this.el.dataset.pose; }

  // Strike a pose, and after ms (if given) drift back to the resting one.
  pose(name, ms) {
    clearTimeout(this.timer);
    this.el.dataset.pose = name;
    if (ms) this.timer = setTimeout(() => { this.el.dataset.pose = this.base; }, ms);
  }

  rest(name) {
    this.base = name;
    this.pose(name);
  }

  set charge(v) { this.el.dataset.charge = v; }
  set mood(v) { this.el.dataset.mood = v; }

  blinkLater() {
    setTimeout(() => {
      const open = !["happy", "tickle", "sleep"].includes(this.current);
      if (open && !document.hidden) {
        this.blink();
        if (Math.random() < 0.22) setTimeout(() => this.blink(), 260);
      }
      this.blinkLater();
    }, 2200 + Math.random() * 4200);
  }

  blink() {
    this.el.classList.add("is-blink");
    setTimeout(() => this.el.classList.remove("is-blink"), 130);
  }

  lookAt(x, y) {
    const r = this.svg.getBoundingClientRect();
    if (!r.width) return;
    const dx = x - (r.left + r.width / 2);
    const dy = y - (r.top + r.height * 0.45);
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 220) * 4;
    this.el.style.setProperty("--lx", ((dx / d) * k).toFixed(2));
    this.el.style.setProperty("--ly", ((dy / d) * k * 0.8).toFixed(2));
  }

  // Aim the nearer arm at a point on screen, or rest both arms with null.
  point(x, y) {
    if (x === null || x === undefined) {
      delete this.el.dataset.point;
      this.lockedLook = false;
      return;
    }
    const r = this.svg.getBoundingClientRect();
    const s = r.width / 200;
    const angle = (ux, uy) => (Math.atan2(y - (r.top + uy * s), x - (r.left + ux * s)) * 180) / Math.PI;
    const right = angle(145, 139);
    const useLeft = Math.cos((right * Math.PI) / 180) < -0.25;
    let rot = useLeft ? angle(55, 139) - 126.5 : right - 53.5;
    rot = ((rot + 540) % 360) - 180;
    this.el.dataset.point = useLeft ? "l" : "r";
    this.el.style.setProperty("--point", `${rot.toFixed(1)}deg`);
    this.lockedLook = true;
    this.lookAt(x, y);
  }

  hand() {
    const side = this.el.dataset.point === "l" ? ".fb-arm-l" : ".fb-arm-r";
    const b = this.el.querySelector(`${side} .fb-hand`).getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }
}

// One pointer listener keeps every Flash on the page watching the cursor.
let lookFrame = 0;
let pointerX = 0;
let pointerY = 0;
function followPointer(e) {
  pointerX = e.clientX;
  pointerY = e.clientY;
  if (lookFrame) return;
  lookFrame = requestAnimationFrame(() => {
    lookFrame = 0;
    for (const d of doodles) if (!d.lockedLook) d.lookAt(pointerX, pointerY);
  });
}
window.addEventListener("pointermove", followPointer, { passive: true });
window.addEventListener("pointerdown", followPointer, { passive: true });

// ------------------------------------------------------------------ reading the market

function partOfDay(d = new Date()) {
  const h = Number(hourOf.format(d));
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 22) return "evening";
  return "night";
}
const HELLO = { morning: "Morning.", afternoon: "Afternoon.", evening: "Evening.", night: "A late one, then." };
const hello = () => HELLO[partOfDay()];

function ageHours(latest) {
  return latest && latest.generated_at ? (Date.now() - Date.parse(latest.generated_at)) / 3.6e6 : Infinity;
}

function moodOf(latest) {
  if (!latest) return "quiet";
  if (ageHours(latest) > 3) return "stale";
  const p = latest.imbalance_now && latest.imbalance_now.price;
  if (!has(p)) return "quiet";
  if (p < 0) return "negative";
  if (p >= 250) return "buzzing";
  if (p <= 80) return "calm";
  return "steady";
}

// What the model battery would be doing this half-hour, on today's
// day-ahead prices (known for the whole day, so the schedule is complete).
function chargeOf(day) {
  const sched = day && day.schedule && day.schedule.dam;
  if (!sched || !day.periods) return "resting";
  const now = Date.now();
  const i = day.periods.findIndex((p) => {
    const start = Date.parse(p);
    return now >= start && now < start + 30 * 60000;
  });
  const v = i >= 0 ? sched[i] : null;
  if (!has(v) || Math.abs(v) < 0.05) return "resting";
  return v < 0 ? "charging" : "selling";
}

function priceLine(latest) {
  const imb = latest && latest.imbalance_now;
  if (!imb || !has(imb.price)) return "The latest imbalance price hasn't come through yet.";
  const p = eur(imb.price);
  const when = `${t(imb.period)} to ${t(plus30(imb.period))}`;
  switch (moodOf(latest)) {
    case "negative": return `Imbalance dipped below zero, ${p} for ${when}. Someone was paying to offload power, which is a battery's favourite moment.`;
    case "buzzing": return `Imbalance settled at ${p} for ${when}, which is on the lively side.`;
    case "calm": return `Imbalance settled at ${p} for ${when}, fairly quiet.`;
    case "stale": return `My last look at the market was at ${t(latest.generated_at)}, when imbalance sat at ${p}. The numbers may have moved since.`;
    default: return `Imbalance settled at ${p} for ${when}, nothing too dramatic.`;
  }
}

const CHARGE_LINE = {
  charging: "On today's day-ahead prices, a small battery would be charging right now.",
  selling: "On today's day-ahead prices, a small battery would be selling into the grid right now.",
  resting: "On today's day-ahead prices, a small battery would be sitting tight for now.",
};

function whenWas(iso) {
  const then = new Date(iso);
  const days = Math.round((Date.parse(dateOf.format(new Date())) - Date.parse(dateOf.format(then))) / 864e5);
  const part = partOfDay(then);
  if (days <= 0) return "earlier today";
  if (days === 1) return `yesterday ${part}`;
  if (days < 7) return `on ${weekdayOf.format(then)} ${part === "night" ? "night" : part}`;
  return "a while back";
}

function welcomeBack(prev, latest) {
  const imb = latest && latest.imbalance_now;
  if (!has(prev.lastImb) || !imb || !has(imb.price)) return `${hello()} Welcome back. ${priceLine(latest)}`;
  const before = prev.lastImb;
  const now = imb.price;
  const rel = Math.abs(now - before) / Math.max(Math.abs(before), 20);
  let drift = "much the same";
  if (rel >= 0.12) drift = now > before ? (rel > 0.5 ? "quite a bit higher" : "a little higher") : (rel > 0.5 ? "quite a bit lower" : "a little lower");
  return `${hello()} Welcome back. When you were last here, ${whenWas(prev.lastAt)}, imbalance sat at ${eur(before)}. It's ${eur(now)} now, ${drift}.`;
}

function average30(index, key, beforeDate) {
  const vals = ((index && index.days) || [])
    .filter((d) => d.date < beforeDate && has(d[key]))
    .slice(-30)
    .map((d) => d[key]);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

function moneyAnswer(ctx) {
  const today = ctx.latest && ctx.latest.today;
  if (!today || !today.best || !has(today[today.best])) {
    return ["The day has only just begun, so there isn't much to count yet. Give it a few hours and I'll have something worth telling."];
  }
  const best = today.best;
  let text = `So far today, the ${MARKET[best]} leads. With perfect hindsight, a 1 MW battery could have made ${eur(today[best])} per MW there.`;
  const others = ["dam", "ida1", "imbalance"].filter((k) => k !== best && has(today[k])).map((k) => `${eur(today[k])} in the ${MARKET[k]}`);
  if (others.length) text += ` For comparison, ${others.join(" and ")}.`;
  const avg = average30(ctx.index, best, ctx.latest.trade_date);
  if (has(avg)) text += ` Its 30-day average is ${eur(avg)}, though today isn't finished yet.`;
  return [text];
}

function chargeAnswer(ctx) {
  const lead = {
    charging: "Yes. On today's day-ahead prices, the model battery would be charging right now, soaking up the cheaper hours.",
    selling: "Not at the moment. It would be selling, emptying into the grid while the price sits near the top of the day.",
    resting: "Neither, just now. The model battery would be sitting tight, waiting for a better gap between cheap and dear.",
  }[chargeOf(ctx.day)];
  const dam = ctx.latest && ctx.latest.dam_now;
  const stats = ctx.day && ctx.day.stats && ctx.day.stats.dam;
  let text = lead;
  if (dam && has(dam.price)) text += ` Day-ahead is ${eur(dam.price)} per MWh this half-hour.`;
  if (stats && has(stats.min) && has(stats.max) && stats.min_at && stats.max_at) {
    text += ` Today runs from ${eur(stats.min)} around ${t(stats.min_at)} to ${eur(stats.max)} near ${t(stats.max_at)}.`;
  }
  return [text];
}

function tomorrowAnswer(ctx) {
  const tm = ctx.latest && ctx.latest.tomorrow;
  if (!tm || !has(tm.mean)) return ["Tomorrow's day-ahead prices usually land around midday. I'll have them as soon as SEMO does."];
  let text = `Tomorrow's day-ahead averages ${eur(tm.mean)} per MWh`;
  if (has(tm.min) && tm.min_at) text += `, lowest around ${t(tm.min_at)} at ${eur(tm.min)}`;
  if (has(tm.max) && tm.max_at) text += ` and highest near ${t(tm.max_at)} at ${eur(tm.max)}`;
  return [`${text}.`];
}

const WHAT = {
  intro: [
    "This is a quiet tracker for Ireland's electricity market. It follows prices every half hour and works out what a small battery could have earned, which is a good way to see where the value in a day sat.",
    "Every battery figure uses perfect hindsight, so read it as a ceiling rather than a forecast.",
  ],
  dashboard: [
    "This is the full picture: prices right now, a note each morning, the day half-hour by half-hour, and a running index of what a model battery could have earned.",
    "Every battery figure uses perfect hindsight, so read it as a ceiling rather than a forecast.",
  ],
};

// ------------------------------------------------------------------ tours

const TOURS = {
  intro: [
    { sel: ".strip", text: "These four numbers are the market as it stands. Imbalance is the one that swings. It settles every half hour, about an hour after the fact." },
    { sel: ".how-copy", text: "Three markets price the same electricity at different times. A battery can buy in a cheap one and sell in a dearer one." },
    { sel: "#curve", text: "Today's imbalance price, half-hour by half-hour. Run your finger or mouse along the line to see each one." },
    { sel: ".value-copy", text: "And here's what a small battery could have earned on the last settled day, market by market, against its own 30-day average." },
    { sel: ".value .pill-light", text: "That's the short version. The dashboard has the full picture, and I can show you round there too.", last: [
      { label: "Continue on the dashboard", main: true, go: "/dashboard#tour" },
      { label: "I'm all set" },
    ] },
  ],
  dashboard: [
    { sel: "#now", narrow: "#now .stat", text: "Right now, at a glance. Imbalance settles about an hour behind, so that's as fresh as it gets." },
    { sel: "#note", text: "Each morning I write a short note on the day before. Tap Live read for my take on the market as it stands." },
    { sel: ".filters", text: "Pick a day here. Everything below follows your choice, from today back through the last month." },
    { sel: "#prices .chart-card", text: "The day's prices, half-hour by half-hour. Underneath, what the battery would do: charging in the dips, selling into the peaks." },
    { sel: "#prices .earn", text: "What that battery could have earned, market by market. It's perfect hindsight, so read it as a ceiling, not a promise." },
    { sel: "#index .chart-card", text: "Thirty days side by side. Handy for spotting which days were worth getting out of bed for." },
    { sel: ".fb-buddy", self: true, text: "And this is me. Tap me whenever you'd like a live read, a hand finding something, or a bit of company.", last: [
      { label: "Thanks, Flash", main: true },
    ] },
  ],
};

// A rounded rectangle drawn twice, a touch off each time, like a marker
// circling something on paper.
function sketchRect(x, y, w, h, r) {
  const pass = (dx, dy, dw, dh, rr) => {
    const X = x + dx;
    const Y = y + dy;
    const W = w + dw;
    const H = h + dh;
    return `M${X + rr} ${Y}H${X + W - rr}Q${X + W} ${Y} ${X + W} ${Y + rr}V${Y + H - rr}Q${X + W} ${Y + H} ${X + W - rr} ${Y + H}H${X + rr}Q${X} ${Y + H} ${X} ${Y + H - rr}V${Y + rr}Q${X} ${Y} ${X + rr + 8} ${Y - 2}`;
  };
  return `${pass(0, 0, 0, 0, r)} ${pass(-3, 2, 5, -3, r + 4)}`;
}

function nearestOnRect(px, py, r) {
  return { x: clamp(px, r.left, r.right), y: clamp(py, r.top, r.bottom) };
}

// ------------------------------------------------------------------ memory

const MEMORY_KEY = "flash.v1";
function loadMemory() {
  try {
    const m = JSON.parse(localStorage.getItem(MEMORY_KEY) || "{}");
    return m && typeof m === "object" ? m : {};
  } catch (e) {
    return {};
  }
}
function saveMemory(m) {
  try { localStorage.setItem(MEMORY_KEY, JSON.stringify(m)); } catch (e) { /* private browsing */ }
}
function sessionFlag(name, set) {
  try {
    if (set) sessionStorage.setItem(`flash.${name}`, "1");
    return sessionStorage.getItem(`flash.${name}`) === "1";
  } catch (e) {
    return false;
  }
}

// Reveal text a word at a time. Screen readers get the whole text at once.
function typeOut(container, paragraphs, onWord) {
  const items = paragraphs.map((text) => {
    const p = document.createElement("p");
    container.appendChild(p);
    return { p, words: text.split(" "), i: 0 };
  });
  if (reduced()) {
    for (const it of items) it.p.textContent = it.words.join(" ");
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let k = 0;
    const tick = () => {
      const it = items[k];
      if (!it) { resolve(); return; }
      it.i += 1;
      it.p.textContent = it.words.slice(0, it.i).join(" ");
      if (it.i >= it.words.length) k += 1;
      if (onWord) onWord();
      setTimeout(tick, it.i >= it.words.length ? 140 : 26);
    };
    tick();
  });
}

function speak(container, paragraphs, onWord) {
  container.replaceChildren();
  const sr = document.createElement("span");
  sr.className = "fb-sr";
  sr.textContent = paragraphs.join(" ");
  const vis = document.createElement("div");
  vis.setAttribute("aria-hidden", "true");
  container.append(sr, vis);
  return typeOut(vis, paragraphs, onWord);
}

// ------------------------------------------------------------------ mount

export function mountFlash({ page }) {
  const ctx = { latest: null, index: null, day: null };
  let ready = false;
  const memory = loadMemory();
  memory.pages = memory.pages || {};
  memory.toured = memory.toured || {};
  const previous = { lastAt: memory.lastAt, lastImb: memory.lastImb };
  const firstHere = !memory.pages[page];

  // --- the dock in the corner: the card, a speech bubble and Flash
  const dock = document.createElement("div");
  dock.className = "fb-dock is-away";
  dock.dataset.side = "right";
  dock.innerHTML = `
    <section class="fb-card" id="fb-card" role="dialog" aria-modal="false" aria-labelledby="fb-card-title" hidden>
      <header class="fb-card-head">
        <div>
          <h2 id="fb-card-title">Flash<svg class="fb-squiggle" viewBox="0 0 64 10" aria-hidden="true"><path d="M2 6c6-5 10 3 16-1s10 3 16-1 10 3 16-1 8 1 12 0"/></svg></h2>
          <p class="fb-status"><span class="fb-dot" aria-hidden="true"></span><span class="fb-status-text">Waiting for the market data</span></p>
        </div>
        <button class="fb-x" type="button" data-fb="close" aria-label="Close Flash">${X_ICON}</button>
      </header>
      <div class="fb-log" role="log" aria-live="polite" aria-label="Conversation with Flash"></div>
      <div class="fb-replies" role="group" aria-label="Things to ask Flash"></div>
    </section>
    <div class="fb-bubble" hidden>
      <button class="fb-x fb-x-sm" type="button" data-fb="dismiss" aria-label="Dismiss">${X_ICON}</button>
      <p class="fb-count" hidden></p>
      <div class="fb-say" aria-live="polite"></div>
      <div class="fb-actions"></div>
      <svg class="fb-tail" viewBox="0 0 32 24" aria-hidden="true"><path class="fill" d="M1 0C8 9 16 16 29 22 22 12 21 6 22 0z"/><path class="line" d="M1 0C8 9 16 16 29 22 22 12 21 6 22 0"/></svg>
    </div>
    <button class="fb-buddy" type="button" aria-label="Flash, your guide. Open the chat" aria-expanded="false" aria-controls="fb-card">
      <span class="fb-hint" aria-hidden="true">Ask Flash</span>
    </button>`;
  document.body.appendChild(dock);

  const card = dock.querySelector(".fb-card");
  const log = dock.querySelector(".fb-log");
  const replies = dock.querySelector(".fb-replies");
  const statusText = dock.querySelector(".fb-status-text");
  const bubble = dock.querySelector(".fb-bubble");
  const say = bubble.querySelector(".fb-say");
  const actions = bubble.querySelector(".fb-actions");
  const count = bubble.querySelector(".fb-count");
  const buddyBtn = dock.querySelector(".fb-buddy");
  const buddy = new Doodle(buddyBtn);

  // --- the big Flash in the intro's "Meet Flash" section
  const stage = document.querySelector("[data-flash-stage]");
  const big = stage ? new Doodle(stage, { big: true }) : null;
  const meetLine = document.getElementById("meet-line");

  const all = () => [buddy, big].filter(Boolean);
  const setPose = (name, ms) => buddy.pose(name, ms);

  // --- talking: the mouth moves while words appear
  let talking = 0;
  const talk = (d, promise) => {
    talking += 1;
    const before = d.current;
    if (!["think", "oops", "happy", "tickle"].includes(before)) d.pose("talk");
    return promise.finally(() => {
      talking -= 1;
      if (d.current === "talk") d.pose(d.base);
    });
  };

  // --- speech bubble
  let bubbleTimer = 0;
  let bubbleHover = false;
  bubble.addEventListener("pointerenter", () => { bubbleHover = true; });
  bubble.addEventListener("pointerleave", () => { bubbleHover = false; });

  function makeButton(label, cls, run) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = label;
    b.addEventListener("click", run);
    return b;
  }

  function showBubble(paragraphs, buttons = [], { autoHide = 0 } = {}) {
    clearTimeout(bubbleTimer);
    bubble.hidden = false;
    bubble.classList.remove("is-tour");
    count.hidden = true;
    actions.replaceChildren(...buttons.map(({ label, main, run }) => makeButton(label, main ? "fb-chip fb-chip--main" : "fb-chip", run)));
    const done = talk(buddy, speak(say, paragraphs));
    if (autoHide) {
      const hideLater = () => {
        bubbleTimer = setTimeout(() => {
          if (bubbleHover || bubble.contains(document.activeElement)) hideLater();
          else hideBubble();
        }, autoHide);
      };
      done.then(hideLater);
    }
    return done;
  }

  function hideBubble() {
    clearTimeout(bubbleTimer);
    bubble.hidden = true;
  }

  // --- the card
  let opened = false;
  const usedChips = new Set();

  function setStatus() {
    const latest = ctx.latest;
    const charge = chargeOf(ctx.day);
    card.dataset.charge = charge;
    statusText.textContent = latest && latest.generated_at
      ? `Battery ${charge}, data from ${t(latest.generated_at)}`
      : "Waiting for the market data";
  }

  function scrollLog() {
    log.scrollTop = log.scrollHeight;
  }

  function addMine(text) {
    const m = document.createElement("div");
    m.className = "fb-msg fb-msg-me";
    m.textContent = text;
    log.appendChild(m);
    scrollLog();
  }

  function addFlash(paragraphs, meta) {
    const m = document.createElement("div");
    m.className = "fb-msg";
    log.appendChild(m);
    const body = document.createElement("div");
    m.appendChild(body);
    return talk(buddy, speak(body, paragraphs, scrollLog)).then(() => {
      if (meta) {
        const p = document.createElement("p");
        p.className = "fb-meta";
        p.textContent = meta;
        m.appendChild(p);
      }
      scrollLog();
    });
  }

  function addTyping() {
    const m = document.createElement("div");
    m.className = "fb-msg fb-typing";
    m.innerHTML = '<span class="fb-sr">Flash is reading the market</span><span class="fb-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
    log.appendChild(m);
    scrollLog();
    return m;
  }

  const CHIPS = {
    live: { label: "Give me a live read", run: () => liveRead() },
    money: { label: "Where's the money today?", run: () => answer(moneyAnswer(ctx)) },
    charge: { label: "Would a battery be charging now?", run: () => answer(chargeAnswer(ctx)) },
    tomorrow: { label: "What about tomorrow?", run: () => answer(tomorrowAnswer(ctx)) },
    what: { label: "What am I looking at?", run: () => answer(WHAT[page]) },
    tour: { label: "Show me around", run: () => { closeCard(false); startTour(); } },
    dash: { label: "Take me to the dashboard", run: () => { location.href = "/dashboard"; } },
  };
  const ORDER = page === "intro"
    ? ["live", "tour", "money", "charge", "tomorrow", "what", "dash"]
    : ["live", "money", "charge", "tomorrow", "tour", "what"];

  function showChips() {
    let pick = ORDER.filter((k) => !usedChips.has(k));
    if (pick.length < 3) {
      usedChips.clear();
      pick = ORDER.slice();
    }
    replies.replaceChildren(...pick.slice(0, 4).map((k) => makeButton(CHIPS[k].label, k === "live" ? "fb-chip fb-chip--main" : "fb-chip", () => ask(k))));
  }

  let busy = false;
  async function ask(key) {
    if (busy) return;
    const chip = CHIPS[key];
    usedChips.add(key);
    if (key === "tour" || key === "dash") { chip.run(); return; }
    addMine(chip.label);
    replies.replaceChildren();
    busy = true;
    try { await chip.run(); } finally {
      busy = false;
      showChips();
    }
  }

  function answer(paragraphs) {
    buddy.pose("happy", 900);
    return addFlash(paragraphs);
  }

  function openCard({ silent = false } = {}) {
    hideBubble();
    if (tour) endTour(false);
    card.hidden = false;
    dock.classList.add("is-open");
    buddyBtn.setAttribute("aria-expanded", "true");
    buddyBtn.setAttribute("aria-label", "Flash, your guide. Close the chat");
    setStatus();
    if (!opened) {
      opened = true;
      showChips();
      if (!silent) addFlash([`${hello()} What would you like to know?`]);
    }
    card.querySelector(".fb-x").focus({ preventScroll: true });
  }

  function closeCard(focusBuddy = true) {
    if (card.hidden) return;
    card.hidden = true;
    dock.classList.remove("is-open");
    buddyBtn.setAttribute("aria-expanded", "false");
    buddyBtn.setAttribute("aria-label", "Flash, your guide. Open the chat");
    if (focusBuddy) buddyBtn.focus({ preventScroll: true });
  }

  // --- the live read, the one thing that calls the Claude API
  const live = { last: null, at: 0 };
  const LIVE_REUSE_MS = 5 * 60 * 1000;
  const liveMeta = (data) => `From the ${t(data.as_of)} data${data.written_at ? `, written at ${t(data.written_at)}` : ""}`;
  const paras = (text) => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  async function liveRead() {
    if (live.last && Date.now() - live.at < LIVE_REUSE_MS) {
      buddy.pose("happy", 900);
      return addFlash(paras(live.last.text), liveMeta(live.last));
    }
    const typing = addTyping();
    buddy.pose("think");
    try {
      const res = await fetch("/api/flash", { headers: { Accept: "application/json" } });
      const data = await res.json().catch(() => ({}));
      typing.remove();
      if (res.ok && data.text) {
        live.last = data;
        live.at = Date.now();
        buddy.pose("happy", 1400);
        await addFlash(paras(data.text), liveMeta(data));
      } else {
        buddy.pose("oops", 2600);
        await addFlash([data.error === "not-configured"
          ? "I'm resting until my API key is set up. The morning note still arrives each day."
          : data.message || "I couldn't finish a read just now. Try again in a minute."]);
      }
    } catch (e) {
      typing.remove();
      buddy.pose("oops", 2600);
      await addFlash(["I couldn't reach the market just now. Check your connection and try again."]);
    }
  }

  function askLive() {
    openCard({ silent: true });
    ask("live");
  }

  // --- the tour
  let tour = null;
  let inerted = [];

  function setInert(on) {
    if (on) {
      for (const node of document.body.children) {
        if (node === dock || (tour && node === tour.layer) || node.classList.contains("fb-defs") || node.inert) continue;
        node.inert = true;
        inerted.push(node);
      }
    } else {
      for (const node of inerted) node.inert = false;
      inerted = [];
    }
  }

  function setSide(side) {
    if (dock.dataset.side === side) return;
    const before = dock.getBoundingClientRect();
    dock.dataset.side = side;
    const after = dock.getBoundingClientRect();
    if (reduced()) return;
    dock.animate([{ transform: `translateX(${before.left - after.left}px)` }, { transform: "none" }], { duration: 650, easing: "cubic-bezier(.5,0,.2,1)" });
    buddyBtn.animate([{ transform: "none" }, { transform: "translateY(-48px) rotate(-8deg)", offset: 0.45 }, { transform: "none" }], { duration: 650, easing: "ease-in-out" });
  }

  function overlap(a, b) {
    const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return w * h;
  }

  function startTour(from = 0) {
    if (tour) return;
    closeCard(false);
    hideBubble();
    const steps = TOURS[page]
      .map((s) => ({ ...s, el: document.querySelector(narrow() && s.narrow ? s.narrow : s.sel) }))
      .filter((s) => s.el);
    if (!steps.length) return;
    const layer = document.createElement("div");
    layer.className = "fb-tour";
    layer.innerHTML = `
      <div class="fb-spot"></div>
      <svg class="fb-ink-layer" aria-hidden="true">
        <path class="fb-ring"/>
        <path class="fb-arrow"/>
        <path class="fb-arrow-head"/>
      </svg>`;
    document.body.appendChild(layer);
    tour = {
      steps, i: -1, layer, frame: 0, drawFrom: 0,
      spot: layer.querySelector(".fb-spot"),
      ring: layer.querySelector(".fb-ring"),
      arrow: layer.querySelector(".fb-arrow"),
      head: layer.querySelector(".fb-arrow-head"),
    };
    layer.addEventListener("click", (e) => e.stopPropagation());
    dock.classList.add("is-touring");
    bubble.setAttribute("role", "dialog");
    bubble.setAttribute("aria-modal", "true");
    bubble.setAttribute("aria-label", "A short tour with Flash");
    setInert(true);
    goTo(from);
    const loop = () => {
      if (!tour) return;
      tour.frame = requestAnimationFrame(loop);
      syncTour();
    };
    loop();
  }

  function goTo(i) {
    const step = tour.steps[i];
    tour.i = i;
    const last = i === tour.steps.length - 1;
    bubble.hidden = false;
    bubble.classList.add("is-tour");
    count.hidden = false;
    count.textContent = `${i + 1} of ${tour.steps.length}`;
    const buttons = [];
    if (i > 0) buttons.push(makeButton("Back", "fb-chip", () => goTo(i - 1)));
    if (last && step.last) {
      for (const a of step.last) {
        buttons.push(makeButton(a.label, a.main ? "fb-chip fb-chip--main" : "fb-chip", () => {
          endTour(true, !a.go);
          if (a.go) location.href = a.go;
        }));
      }
    } else {
      buttons.push(makeButton("Next", "fb-chip fb-chip--main", () => goTo(i + 1)));
    }
    actions.replaceChildren(...buttons);
    talk(buddy, speak(say, [step.text]));
    if (step.self) {
      buddy.point(null);
      buddy.pose("wave", 2400);
    }

    // Bring the step into view, above the bubble on a phone.
    if (!step.self) {
      const r = step.el.getBoundingClientRect();
      // Wide steps have no room beside the bubble, so keep them above it.
      const wide = narrow() || r.width > innerWidth - dock.offsetWidth - 80;
      const reserve = wide ? dock.offsetHeight + 28 : 0;
      const avail = innerHeight - reserve;
      let y;
      if (r.height + 40 <= avail) y = scrollY + r.top - Math.max(20, (avail - r.height) / 2);
      else y = scrollY + r.top - 28;
      window.scrollTo({ top: Math.max(0, y), behavior: reduced() ? "auto" : "smooth" });
    }
    tour.drawFrom = performance.now() + (reduced() ? 0 : 450);
    tour.sided = false;
    const main = actions.querySelector(".fb-chip--main") || actions.lastElementChild;
    if (main) main.focus({ preventScroll: true });
  }

  function syncTour() {
    const step = tour.steps[tour.i];
    const r = step.el.getBoundingClientRect();
    const pad = step.self ? 6 : 10;
    const box = { left: r.left - pad, top: r.top - pad, right: r.right + pad, bottom: r.bottom + pad };
    Object.assign(tour.spot.style, {
      left: `${box.left}px`, top: `${box.top}px`,
      width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px`,
      borderRadius: step.self ? "50%" : "22px",
    });
    const now = performance.now();

    // Once the scroll has settled, move to whichever corner covers less.
    if (!tour.sided && now >= tour.drawFrom && !narrow() && !step.self) {
      tour.sided = true;
      const d = dock.getBoundingClientRect();
      const w = d.width;
      const right = { left: innerWidth - 22 - w, right: innerWidth - 22, top: d.top, bottom: d.bottom };
      const left = { left: 22, right: 22 + w, top: d.top, bottom: d.bottom };
      setSide(overlap(box, left) < overlap(box, right) ? "left" : "right");
    }

    const progress = clamp((now - tour.drawFrom) / 700, 0, 1);
    const ease = 1 - (1 - progress) ** 3;
    const ringPath = sketchRect(box.left - 6, box.top - 6, box.right - box.left + 12, box.bottom - box.top + 12, step.self ? 40 : 26);
    tour.ring.setAttribute("d", ringPath);
    const ringLen = tour.ring.getTotalLength();
    tour.ring.style.strokeDasharray = `${ringLen} ${ringLen}`;
    tour.ring.style.strokeDashoffset = `${ringLen * (1 - ease)}`;

    if (step.self) {
      tour.arrow.setAttribute("d", "");
      tour.head.setAttribute("d", "");
      return;
    }
    // Flash points with an arm, and an inked arrow runs from the bubble.
    const b = buddy.svg.getBoundingClientRect();
    const centre = { x: b.left + b.width / 2, y: b.top + b.height * 0.5 };
    const ringBox = { left: box.left - 6, top: box.top - 6, right: box.right + 6, bottom: box.bottom + 6 };
    const aim = nearestOnRect(centre.x, centre.y, ringBox);
    buddy.point(aim.x, aim.y);
    if (buddy.current !== "talk" && buddy.current !== "point") buddy.pose("point");
    const bb = bubble.getBoundingClientRect();
    const mid = { x: (ringBox.left + ringBox.right) / 2, y: (ringBox.top + ringBox.bottom) / 2 };
    const from = nearestOnRect(mid.x, mid.y, { left: bb.left + 24, top: bb.top, right: bb.right - 24, bottom: bb.bottom });
    const target = nearestOnRect(from.x, from.y, ringBox);
    if (overlap(bb, ringBox) > 0) {
      tour.arrow.setAttribute("d", "");
      tour.head.setAttribute("d", "");
      return;
    }
    const start = from;
    const dx = target.x - start.x;
    const dy = target.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 36) {
      tour.arrow.setAttribute("d", "");
      tour.head.setAttribute("d", "");
      return;
    }
    const ux = dx / len;
    const uy = dy / len;
    const s = { x: start.x + ux * 10, y: start.y + uy * 10 };
    const e = { x: target.x - ux * 8, y: target.y - uy * 8 };
    const bow = clamp(len * 0.22, 18, 90) * (ux > 0 ? -1 : 1);
    const c = { x: (s.x + e.x) / 2 - uy * bow, y: (s.y + e.y) / 2 + ux * bow };
    tour.arrow.setAttribute("d", `M${s.x} ${s.y}Q${c.x} ${c.y} ${e.x} ${e.y}`);
    const arrowLen = tour.arrow.getTotalLength();
    tour.arrow.style.strokeDasharray = `${arrowLen} ${arrowLen}`;
    tour.arrow.style.strokeDashoffset = `${arrowLen * (1 - ease)}`;
    // Arrow head along the curve's final direction.
    const tx = e.x - c.x;
    const ty = e.y - c.y;
    const tl = Math.hypot(tx, ty) || 1;
    const a = Math.atan2(ty / tl, tx / tl);
    const wing = (off) => `${e.x - 15 * Math.cos(a + off)} ${e.y - 15 * Math.sin(a + off)}`;
    tour.head.setAttribute("d", progress >= 0.9 ? `M${wing(0.5)}L${e.x} ${e.y}L${wing(-0.5)}` : "");
  }

  function endTour(finished, cheer = true) {
    if (!tour) return;
    cancelAnimationFrame(tour.frame);
    tour.layer.remove();
    tour = null;
    setInert(false);
    dock.classList.remove("is-touring");
    bubble.removeAttribute("role");
    bubble.removeAttribute("aria-modal");
    bubble.removeAttribute("aria-label");
    setSide("right");
    buddy.point(null);
    buddy.pose(buddy.base);
    hideBubble();
    memory.toured[page] = true;
    saveMemory(memory);
    if (finished && cheer) {
      buddy.pose("happy", 1500);
      showBubble(["Enjoy the numbers. I'll be right here if you need me."], [], { autoHide: 4000 });
    }
    buddyBtn.focus({ preventScroll: true });
  }

  // --- wiring
  buddyBtn.addEventListener("click", () => {
    if (tour) return;
    if (card.hidden) openCard();
    else closeCard();
  });
  dock.querySelector('[data-fb="close"]').addEventListener("click", () => closeCard());
  bubble.querySelector('[data-fb="dismiss"]').addEventListener("click", () => {
    if (tour) endTour(false);
    else hideBubble();
  });

  document.addEventListener("click", (e) => {
    const open = e.target.closest("[data-flash-open]");
    const tourBtn = e.target.closest("[data-flash-tour]");
    const liveBtn = e.target.closest("[data-flash-live]");
    if (!open && !tourBtn && !liveBtn) return;
    e.preventDefault();
    if (liveBtn) askLive();
    else if (tourBtn) startTour();
    else openCard();
  });

  document.addEventListener("keydown", (e) => {
    if (tour) {
      if (e.key === "Escape") { e.preventDefault(); endTour(false); }
      else if (e.key === "ArrowRight" && tour.i < tour.steps.length - 1) { e.preventDefault(); goTo(tour.i + 1); }
      else if (e.key === "ArrowLeft" && tour.i > 0) { e.preventDefault(); goTo(tour.i - 1); }
      else if (e.key === "Tab") {
        const f = [...bubble.querySelectorAll("button")];
        const at = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(at + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
      return;
    }
    if (e.key !== "Escape") return;
    const dialog = document.querySelector("dialog[open]");
    if (dialog) return;
    if (!card.hidden) closeCard();
    else if (!bubble.hidden) hideBubble();
  });

  // --- dozing off when nobody is about, and waking with a start
  let lastActive = Date.now();
  const wake = () => {
    lastActive = Date.now();
    for (const d of all()) {
      if (d.base === "sleep") {
        d.rest("idle");
        d.pose("surprised", 700);
      }
    }
  };
  for (const ev of ["pointermove", "pointerdown", "keydown", "scroll", "touchstart"]) {
    window.addEventListener(ev, wake, { passive: true });
  }
  setInterval(() => {
    if (tour || !card.hidden || !bubble.hidden || talking) return;
    if (Date.now() - lastActive < 60000) return;
    for (const d of all()) if (d.base === "idle" && d.current === "idle") d.rest("sleep");
  }, 5000);

  // --- the big Flash on the intro page
  if (big && stage) {
    const pokes = [
      () => ["wave", 1800, "Hello there. Mind the scarf, it's new."],
      () => ["tickle", 1500, "Ha, that tickles. Right, back to the numbers."],
      () => ["happy", 1500, `${priceLine(ctx.latest)} ${CHARGE_LINE[chargeOf(ctx.day)]}`],
      () => ["surprised", 1200, "Careful now, I'm carrying tea."],
    ];
    let poke = 0;
    const meetSay = (text) => (meetLine ? talk(big, speak(meetLine, [text])) : Promise.resolve());
    stage.addEventListener("click", () => {
      const [pose, ms, text] = pokes[poke % pokes.length]();
      poke += 1;
      lastActive = Date.now();
      big.pose(pose, ms);
      meetSay(text);
    });

    // Wave and say something when the section first comes into view, and
    // send the corner Flash off for a rest while the big one is on show.
    const section = stage.closest("section") || stage;
    let greeted = false;
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const visible = entry.isIntersecting && entry.intersectionRatio > 0.3;
        dock.classList.toggle("is-hiding", visible && !tour && card.hidden);
        if (visible && !greeted) {
          greeted = true;
          big.pose("wave", 2200);
          const line = ready
            ? `${hello()} ${priceLine(ctx.latest)} ${CHARGE_LINE[chargeOf(ctx.day)]}`
            : `${hello()} I'm Flash. Have a poke around, I don't mind.`;
          meetSay(line);
        }
      }
    }, { threshold: [0, 0.3, 0.6] });
    io.observe(section);
  }

  // --- greetings, once the data is in
  function greet() {
    const hash = location.hash;
    if (hash === "#tour" || hash === "#flash") history.replaceState(null, "", location.pathname + location.search);
    if (hash === "#tour") { setTimeout(() => startTour(), reduced() ? 0 : 500); return; }
    if (hash === "#flash") { askLive(); return; }

    const gap = previous.lastAt ? Date.now() - Date.parse(previous.lastAt) : Infinity;
    const greetedSession = sessionFlag("greeted");
    let lines = null;
    let buttons = [];
    const later = { label: "Not now", run: () => hideBubble() };
    const around = { label: "Show me around", main: true, run: () => startTour() };
    const liveBtn = { label: "Live read", run: () => askLive() };

    if (!greetedSession && previous.lastAt && gap > 30 * 60000) {
      lines = [welcomeBack(previous, ctx.latest)];
      buttons = [liveBtn, { label: "Thanks", run: () => hideBubble() }];
      if (!memory.toured[page]) buttons.unshift(around);
    } else if (page === "intro" && firstHere) {
      lines = [`${hello()} I'm Flash. I keep a quiet eye on Ireland's electricity market, half an hour at a time. Fancy a short look around?`];
      buttons = [around, later];
    } else if (page === "dashboard" && firstHere && !memory.toured.dashboard) {
      lines = [`${hello()} This is the full picture. I can walk you through it, it only takes a minute.`];
      buttons = [around, liveBtn, later];
    }
    if (lines) {
      sessionFlag("greeted", true);
      setTimeout(() => {
        if (tour || !card.hidden) return;
        buddy.pose("wave", 2000);
        showBubble(lines, buttons, { autoHide: 20000 });
      }, reduced() ? 300 : 900);
    }
  }

  // Flash hops up from below the screen edge once the page has settled.
  setTimeout(() => dock.classList.remove("is-away"), reduced() ? 0 : 700);

  function setContext(next) {
    Object.assign(ctx, next);
    const mood = moodOf(ctx.latest);
    const charge = chargeOf(ctx.day);
    for (const d of all()) {
      d.mood = mood;
      d.charge = charge;
    }
    setStatus();
    const imb = ctx.latest && ctx.latest.imbalance_now;
    memory.lastAt = new Date().toISOString();
    memory.lastImb = imb && has(imb.price) ? imb.price : memory.lastImb ?? null;
    memory.pages[page] = memory.lastAt;
    memory.visits = (memory.visits || 0) + (ready ? 0 : 1);
    saveMemory(memory);
    if (!ready) {
      ready = true;
      greet();
    }
  }

  // Greet anyway if the data never arrives.
  setTimeout(() => { if (!ready) setContext({}); }, 6000);

  return { setContext, openCard, startTour, askLive };
}

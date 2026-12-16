// Shared pieces for Flash, the dashboard's assistant: the voice, the facts it
// is given, and a little tidying of what comes back. No network or SDK here,
// so it can be tested on its own. Files starting with "_" are not routes on Vercel.

const TZ = "Europe/Dublin";
const clock = new Intl.DateTimeFormat("en-IE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
const dayName = new Intl.DateTimeFormat("en-IE", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
const dayOnly = new Intl.DateTimeFormat("en-IE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

const STYLE_SAMPLE =
  "Rain tapped against the window all morning, turning the garden into a quiet blur " +
  "of wet leaves and grey stone. I had planned to get out early for a walk along the " +
  "coast, yet staying put with a mug of tea felt harder to argue with by the minute. " +
  "Sometimes the best mornings aren't the ones you map out the night before. They just " +
  "happen when you let go of the plan and sit with the stillness for a bit.";

export const SYSTEM_PROMPT = `You are Flash, the assistant on a small public dashboard that tracks the \
all-island electricity market in Ireland (I-SEM) and what a grid battery could earn in it. \
A reader has just tapped to ask what the market is doing right now.

Voice: calm, warm and observant, like someone glancing out of the window with a cup of tea \
in hand. Unhurried sentences, plain words, Irish and British spelling. No hype, no exclamation \
marks, no jargon a curious reader would trip on. Match the tone and rhythm of this paragraph \
(the feel, not the subject):

"${STYLE_SAMPLE}"

Rules:
- Two short paragraphs, 60 to 100 words in total. Plain text only: no headings, lists, \
markdown or emoji. Do not greet the reader, introduce yourself or sign off.
- Never use em dashes or en dashes. Use commas, full stops or the word "to" instead.
- Use only the facts provided. Do not guess at causes such as outages or demand unless a \
fact says so.
- Imbalance prices are published about an hour behind, so speak of the last settled \
half-hour rather than this very moment.
- Write money as euro with the symbol, rounded sensibly (for example €212/MWh).
- Battery figures are perfect-hindsight upper bounds for a 1 MW, 2 MWh battery so far today. \
If you mention them, say so lightly, in everyday words.
- Times are Irish local time.`;

const round = (v) => (typeof v === "number" ? Math.round(v) : v);
const t = (iso) => clock.format(new Date(iso));
const span = (iso) => `${t(iso)} to ${t(new Date(new Date(iso).getTime() + 30 * 60000))}`;

function dropEmpty(obj) {
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v === null || v === undefined || (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0)) delete obj[k];
  }
  return obj;
}

/** Turn the collector's latest.json (and today's price file, if any) into a small set of facts. */
export function buildFacts(latest, day, now = new Date()) {
  const facts = {
    time_now: `${t(now)}, ${dayName.format(now)}`,
    data_collected_at: t(latest.generated_at),
    trading_day: dayOnly.format(new Date(`${latest.trade_date}T12:00:00Z`)),
  };

  const imb = latest.imbalance_now;
  if (imb && typeof imb.price === "number") {
    facts.imbalance_last_settled = { half_hour: span(imb.period), price_eur_mwh: round(imb.price) };
  }
  const dam = latest.dam_now;
  if (dam && typeof dam.price === "number") {
    facts.day_ahead_this_half_hour = { half_hour: span(dam.period), price_eur_mwh: round(dam.price) };
  }

  if (day && Array.isArray(day.periods) && Array.isArray(day.imbalance)) {
    const recent = [];
    day.periods.forEach((p, i) => {
      const v = day.imbalance[i];
      if (typeof v === "number") recent.push({ half_hour: span(p), price_eur_mwh: round(v) });
    });
    if (recent.length > 1) facts.imbalance_recent_half_hours = recent.slice(-4);
  }

  const st = day && day.stats;
  if (st) {
    const block = (s) => (s && typeof s.mean === "number"
      ? dropEmpty({ average: round(s.mean), low: round(s.min), low_at: s.min_at ? t(s.min_at) : null, high: round(s.max), high_at: s.max_at ? t(s.max_at) : null })
      : null);
    // Auction prices are set in advance for the whole trading day; imbalance builds up as it goes.
    facts.today_eur_mwh = dropEmpty({
      day_ahead_whole_day: block(st.dam),
      intraday_1_whole_day: block(st.ida1),
      imbalance_so_far: block(st.imbalance),
    });
  }

  const today = latest.today;
  if (today) {
    facts.battery_upper_bound_so_far_today_eur_per_mw = dropEmpty({
      day_ahead: round(today.dam), intraday_1: round(today.ida1), imbalance: round(today.imbalance),
    });
  }

  const tm = latest.tomorrow;
  if (tm && typeof tm.mean === "number") {
    facts.tomorrow_day_ahead_eur_mwh = {
      day: dayOnly.format(new Date(`${tm.date}T12:00:00Z`)),
      average: round(tm.mean), low: round(tm.min), low_at: t(tm.min_at), high: round(tm.max), high_at: t(tm.max_at),
    };
  } else {
    facts.tomorrow_day_ahead_eur_mwh = { published: false, usually_published: "around midday" };
  }

  const g = latest.grid;
  if (g && g.latest && typeof g.latest.wind === "number") {
    const series = Array.isArray(g.series) ? g.series : [];
    const earlier = series.length > 12 ? series[series.length - 13] : null;
    facts.wind = dropEmpty({
      at: t(g.latest.t),
      wind_mw: round(g.latest.wind),
      demand_mw: round(g.latest.demand),
      share_of_demand_pct: round(g.wind_share),
      wind_three_hours_earlier_mw: earlier && typeof earlier.wind === "number" ? round(earlier.wind) : null,
    });
  }
  return dropEmpty(facts);
}

/** The house style has no long dashes. Ranges become "x to y", the rest become commas. */
export function stripLongDashes(text) {
  return text
    .replace(/(\d)\s*[\u2012\u2013\u2014\u2015]\s*([€£$]?\d)/g, "$1 to $2")
    .replace(/\s*[\u2012\u2013\u2014\u2015]\s*/g, ", ")
    .replace(/,\s*,/g, ",")
    .replace(/,\s*\./g, ".")
    .trim();
}

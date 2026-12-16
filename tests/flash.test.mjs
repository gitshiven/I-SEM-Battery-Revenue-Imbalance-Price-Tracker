// Tests for Flash's facts and tidying. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFacts, stripLongDashes, SYSTEM_PROMPT } from "../api/_flash-core.js";

const latest = {
  generated_at: "2026-12-16T14:32:02Z",
  trade_date: "2026-12-16",
  imbalance_now: { period: "2026-12-16T13:00:00Z", price: 264.4, niv: 10 },
  dam_now: { period: "2026-12-16T14:30:00Z", price: 179.55 },
  today: { dam: 71.43, ida1: null, imbalance: 242.2 },
  tomorrow: { date: "2026-12-17", mean: 172.91, min: 144.37, min_at: "2026-12-17T04:00:00Z", max: 205, max_at: "2026-12-17T18:00:00Z" },
  grid: { latest: { t: "2026-12-16T14:15:00Z", wind: 1995, demand: 5882 }, wind_share: 33.9, series: [] },
};
const day = {
  periods: ["2026-12-16T12:00:00Z", "2026-12-16T12:30:00Z", "2026-12-16T13:00:00Z", "2026-12-16T13:30:00Z"],
  imbalance: [262, 251.9, 264.4, null],
  stats: { dam: { mean: 187.6, min: 162.6, min_at: "2026-12-16T22:00:00Z", max: 220, max_at: "2026-12-16T08:00:00Z" } },
};

test("facts carry the right now figures in Irish time", () => {
  const f = buildFacts(latest, day, new Date("2026-12-16T14:50:00Z"));
  assert.equal(f.time_now, "14:50, Wednesday, 16 December");
  assert.deepEqual(f.imbalance_last_settled, { half_hour: "13:00 to 13:30", price_eur_mwh: 264 });
  assert.equal(f.day_ahead_this_half_hour.price_eur_mwh, 180);
  assert.equal(f.imbalance_recent_half_hours.length, 3);
  assert.equal(f.today_eur_mwh.day_ahead_whole_day.low_at, "22:00");
  assert.deepEqual(f.battery_upper_bound_so_far_today_eur_per_mw, { day_ahead: 71, imbalance: 242 });
  assert.equal(f.tomorrow_day_ahead_eur_mwh.average, 173);
  assert.equal(f.wind.share_of_demand_pct, 34);
});

test("summer times move to Irish Summer Time", () => {
  const summer = { ...latest, generated_at: "2026-07-01T11:02:00Z", trade_date: "2026-07-01", imbalance_now: { period: "2026-07-01T10:00:00Z", price: 90 } };
  const f = buildFacts(summer, null, new Date("2026-07-01T11:05:00Z"));
  assert.equal(f.imbalance_last_settled.half_hour, "11:00 to 11:30");
  assert.equal(f.data_collected_at, "12:02");
});

test("missing pieces are left out rather than guessed", () => {
  const f = buildFacts({ generated_at: latest.generated_at, trade_date: latest.trade_date, tomorrow: null, grid: null }, null);
  assert.equal(f.imbalance_last_settled, undefined);
  assert.equal(f.wind, undefined);
  assert.deepEqual(f.tomorrow_day_ahead_eur_mwh, { published: false, usually_published: "around midday" });
});

test("long dashes never reach the page", () => {
  assert.equal(stripLongDashes("Prices ran €150\u2013€300 today \u2014 a busy one."), "Prices ran €150 to €300 today, a busy one.");
  assert.equal(stripLongDashes("12\u201314 MW"), "12 to 14 MW");
  assert.ok(!/[\u2013\u2014]/.test(SYSTEM_PROMPT));
});

import math
import unittest
from datetime import date, datetime, timezone

from collector.battery import Battery, optimise
from collector.note import strip_long_dashes
from collector.timeutil import half_hours, trade_date_of


class BatteryTests(unittest.TestCase):
    def test_flat_prices_earn_nothing(self):
        res = optimise([100.0] * 48)
        self.assertAlmostEqual(res["revenue"], 0.0, places=6)
        self.assertEqual(res["cycles"], 0.0)

    def test_one_clean_spread(self):
        # 2 hours cheap, then 2 hours dear: one full cycle of a 1 MW, 2 MWh battery.
        b = Battery(wear_eur_per_mwh=0.0)
        prices = [0.0] * 4 + [100.0] * 4 + [50.0] * 40
        res = optimise(prices, b)
        eta = math.sqrt(b.round_trip)
        # Charging is capped by power: 4 half-hours at 1 MW stores at most 2*eta MWh,
        # discharging that sells 2*eta*eta MWh at 100.
        expected = 100.0 * 2 * eta * eta
        self.assertAlmostEqual(res["revenue"], expected, delta=expected * 0.05)
        self.assertLessEqual(res["cycles"], b.max_cycles + 1e-9)

    def test_cycle_cap_holds(self):
        b = Battery(max_cycles=1.0)
        prices = [0.0, 300.0] * 24
        res = optimise(prices, b)
        self.assertLessEqual(res["cycles"], 1.0 + 1e-9)
        self.assertGreater(res["revenue"], 0)

    def test_missing_prices_rest(self):
        prices = [None] * 10 + [10.0] * 4 + [200.0] * 4 + [None] * 30
        res = optimise(prices)
        self.assertTrue(all(s == 0 for s in res["schedule"][:10]))
        self.assertGreater(res["revenue"], 0)

    def test_schedule_never_beats_power(self):
        res = optimise([float(i % 7) * 40 for i in range(48)])
        self.assertTrue(all(abs(mw) <= 1.0 + 1e-6 for mw in res["schedule"]))


class TimeTests(unittest.TestCase):
    def test_winter_and_summer_days(self):
        self.assertEqual(len(half_hours(date(2026, 12, 15))), 48)
        self.assertEqual(half_hours(date(2026, 12, 15))[0], datetime(2026, 12, 14, 23, 0, tzinfo=timezone.utc))
        self.assertEqual(half_hours(date(2026, 10, 20))[0], datetime(2026, 10, 19, 22, 0, tzinfo=timezone.utc))

    def test_clock_change_days(self):
        self.assertEqual(len(half_hours(date(2026, 3, 29))), 46)
        self.assertEqual(len(half_hours(date(2026, 10, 25))), 50)

    def test_trade_date_rolls_at_eleven(self):
        self.assertEqual(trade_date_of(datetime(2026, 12, 15, 22, 59, tzinfo=timezone.utc)), date(2026, 12, 15))
        self.assertEqual(trade_date_of(datetime(2026, 12, 15, 23, 0, tzinfo=timezone.utc)), date(2026, 12, 16))


class NoteTests(unittest.TestCase):
    def test_long_dashes_are_removed(self):
        text = "Prices rose \u2014 slowly \u2014 through the evening, from 18:00\u201320:00."
        clean = strip_long_dashes(text)
        self.assertNotIn("\u2014", clean)
        self.assertNotIn("\u2013", clean)
        self.assertIn("18:00 to 20:00", clean)


if __name__ == "__main__":
    unittest.main()

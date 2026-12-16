import unittest
from datetime import date
from unittest import mock

from collector import sources

MISSING = '{"errorMessage":"","code":0}'

ONE_HOUR = """<?xml version="1.0" encoding="UTF-8"?>
<Publication_MarketDocument xmlns="urn:example">
  <TimeSeries>
    <Period>
      <TimeInterval v="2026-12-16T23:00Z/2026-12-17T00:00Z"/>
      <Resolution v="PT60M"/>
      <Interval><MarketPriceRoundedAmount v="101.50"/></Interval>
    </Period>
  </TimeSeries>
</Publication_MarketDocument>"""


class DamHourlyReferenceTest(unittest.TestCase):
    def test_unpublished_file_is_a_fetch_error(self):
        # SEMO answers a missing document with HTTP 200 and a small JSON body.
        with mock.patch.object(sources, "http_get_text", return_value=MISSING):
            with self.assertRaises(sources.FetchError):
                sources.dam_hourly_reference(date(2026, 12, 18))

    def test_hourly_prices_fill_both_half_hours(self):
        with mock.patch.object(sources, "http_get_text", return_value=ONE_HOUR):
            out = sources.dam_hourly_reference(date(2026, 12, 17))
        self.assertEqual(len(out), 2)
        self.assertEqual(set(out.values()), {101.5})


if __name__ == "__main__":
    unittest.main()

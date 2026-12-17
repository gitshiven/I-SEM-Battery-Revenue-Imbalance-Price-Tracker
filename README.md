<p align="center"><img src="web/logo.svg" alt="I-SEM Tracker" width="360"></p>

# I-SEM Battery Revenue and Imbalance Price Tracker

The all-island electricity market never really sleeps. Prices drift through the small hours, lift with the kettle at breakfast and climb again as the lights come on in the evening. This little project keeps watch over it, quietly, every half hour, and asks one simple question each day: if a battery had been sitting on the Irish grid, what could it have earned?

It reads public data from SEMO and EirGrid, works out a daily battery revenue index for three markets, and shows it all on a calm, unfussy dashboard. Flash, the dashboard's assistant, writes a short morning note each day and gives a live read of the market whenever you ask.

## What you will find on the dashboard

- **Right now.** The last settled imbalance price, this half-hour's day-ahead price, tomorrow's day-ahead prices once the auction lands around midday, and how much of demand the wind is carrying.
- **The morning note.** A few unhurried lines from Flash about the last complete trading day.
- **Flash, the guide.** A small doodle battery in the corner of both pages. It says hello, remembers the last price you saw (in your browser only), answers a few questions from the data already on the page, and walks you round with a short tour. Its belly shows what the model battery would be doing right now.
- **Live read.** Ask Flash, or tap **Live read** on the note, for a short read of the market as it stands right now. This is the only part that calls the Claude API.
- **Prices through the day.** Day-ahead, intraday and imbalance prices for any day you choose, with the battery's charge and sell schedule underneath.
- **Battery earnings.** What a 1 MW, 2 MWh battery could have made in each market that day.
- **The revenue index.** Thirty days of the index, so you can watch the good days and the quiet ones come and go.
- **Biggest swings.** The half-hours where the balancing market strayed furthest from the day-ahead price.

## How the battery index works

The model battery has 1 MW of power and 2 MWh of storage. It loses 12% of its energy over a round trip, pays €5 for every MWh it sells to cover wear, starts and ends each day empty, and cycles fully no more than twice a day.

For each completed trading day (23:00 to 23:00 Irish time) and each market, an exact dynamic programming optimiser finds the best possible schedule with perfect hindsight. The cycle limit is part of the state, so it is a hard limit rather than a nudge. That makes every number an upper bound. A real battery earns less, because it cannot see the future and spreads itself across markets and system services. The index is best read as a way to compare days and markets.

| Market | Source | Resolution |
|---|---|---|
| Day-ahead auction | SEMOpx market results (EA-001), with the hourly reference price (EA-025) for today | 30 minutes |
| Intraday auction 1 | SEMOpx market results (EA-001) | 30 minutes |
| Imbalance market | SEMO imbalance settlement price (BM-026) | 30 minutes |
| Wind and demand | EirGrid Smart Grid Dashboard | 15 minutes |

All of it is free to read, with no keys needed. SEMO publishes imbalance prices about an hour behind real time, and the half-hourly auction files the day after delivery, so today's figures are marked as provisional until the day settles.

## How it fits together

1. **GitHub Actions** runs the Python collector every 30 minutes.
2. The collector reads SEMO and EirGrid, computes the battery index, asks Claude for the morning note once a day, and commits the JSON to the `data` branch.
3. **Vercel** serves the static site from `web/`. Requests for `/data/...` are rewritten to the `data` branch on raw.githubusercontent.com.
4. When someone asks Flash for a live read, the Vercel function in `api/flash.js` reads the latest data, asks the Claude API for a few lines, and caches the answer.

Keeping the data on its own branch means the website never needs rebuilding when new numbers arrive. Vercel serves the same page and the page fetches fresh JSON.

```
collector/          data fetchers, battery optimiser, morning note, main run
api/                Flash's live read, a Vercel function
tests/              unit tests for the optimiser, clock changes, the note and Flash
web/                the intro page (index.html, intro.css, intro.js) and the dashboard
                    (dashboard.html, styles.css, app.js, charts.js), plus the logos
scripts/            a small local web server for development
.github/workflows/  the half-hourly collector and the tests
```

## Running it on your own machine

You will need Python 3.10 or newer.

```bash
pip install -r collector/requirements.txt
python -m collector.run --out data --backfill 30
python scripts/dev_server.py
```

Then open http://localhost:8787 for the intro page, or http://localhost:8787/dashboard for the dashboard. The first run fills thirty days of history and takes a minute or so. To include the note locally, sign in with `ant auth login` or set `ANTHROPIC_API_KEY` in your shell first. Flash's live read needs the Vercel runtime, so locally it politely declines; `npx vercel dev` runs the whole site with the function if you would like to try it. Run the tests with `python -m unittest discover -s tests -t .` and `npm test`.

## Deploying on Vercel

Import the repository in Vercel and leave the settings as they are. `vercel.json` tells Vercel to serve the `web` folder with no build step, rewrites `/data` to this repository's `data` branch, and switches off deployments from that branch so the half-hourly data commits never trigger a rebuild. From the command line, `npx vercel --prod` in the repository root does the same.

## A few honest caveats

- EirGrid's dashboard feed is unofficial and sometimes says no. The collector retries gently and the wind card rests when it cannot get through.
- Perfect hindsight flatters every market, the imbalance market most of all.
- Check the terms of use of SEMO and EirGrid before building anything commercial on their data.
- None of this is trading advice. It is a way of paying attention.

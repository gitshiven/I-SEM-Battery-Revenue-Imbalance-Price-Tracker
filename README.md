<p align="center"><img src="web/logo.svg" alt="I-SEM Tracker" width="360"></p>

# I-SEM Battery Revenue and Imbalance Price Tracker

The all-island electricity market never really sleeps. Prices drift through the small hours, lift with the kettle at breakfast and climb again as the lights come on in the evening. This little project keeps watch over it, quietly, every half hour, and asks one simple question each day: if a battery had been sitting on the Irish grid, what could it have earned?

It reads public data from SEMO and EirGrid, works out a daily battery revenue index for three markets, and shows it all on a calm, unfussy dashboard. Once a day, Claude writes a short morning note about what the market did.

## What you will find on the dashboard

- **Right now.** The last settled imbalance price, this half-hour's day-ahead price, tomorrow's day-ahead prices once the auction lands around midday, and how much of demand the wind is carrying.
- **The morning note.** A few unhurried lines from Claude about the last complete trading day.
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

## Where to put your Claude API key

The morning note is the only part that needs a key, and it runs inside GitHub Actions, so the key lives there as a secret.

1. Open the repository on GitHub and go to **Settings**, then **Secrets and variables**, then **Actions**.
2. Choose **New repository secret**.
3. Name it `ANTHROPIC_API_KEY` and paste your key as the value.
4. Save. The next half-hourly run writes the note. To see it straight away, go to **Actions**, pick **Collect market data**, choose **Run workflow** and tick **Write a fresh morning note now**.

The key is never sent to the website or stored in the data. Without it, everything else keeps working and the note simply waits.

**Model and cost.** The note uses `claude-opus-5-5` at low effort. One note a day comes to roughly two or three cents, so well under a dollar a month. To use a different model, add a repository **variable** (not a secret) called `CLAUDE_MODEL`, for example `claude-haiku-5-5`, which costs a small fraction of that.

## How it fits together

1. **GitHub Actions** runs the Python collector every 30 minutes.
2. The collector reads SEMO and EirGrid, computes the battery index, asks Claude for the morning note once a day, and commits the JSON to the `data` branch.
3. **Vercel** serves the static site from `web/`. Requests for `/data/...` are rewritten to the `data` branch on raw.githubusercontent.com.

Keeping the data on its own branch means the website never needs rebuilding when new numbers arrive. Vercel serves the same page and the page fetches fresh JSON.

```
collector/          data fetchers, battery optimiser, Claude note, main run
tests/              unit tests for the optimiser, clock changes and the note
web/                the dashboard: index.html, styles.css, app.js, charts.js, logo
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

Then open http://localhost:8787. The first run fills thirty days of history and takes a minute or so. To include the note locally, sign in with `ant auth login` or set `ANTHROPIC_API_KEY` in your shell first. Run the tests with `python -m unittest discover -s tests -t .`.

## Deploying on Vercel

Import the repository in Vercel and leave the settings as they are. `vercel.json` tells Vercel to serve the `web` folder with no build step, rewrites `/data` to this repository's `data` branch, and switches off deployments from that branch so the half-hourly data commits never trigger a rebuild. From the command line, `npx vercel --prod` in the repository root does the same.

## A few honest caveats

- EirGrid's dashboard feed is unofficial and sometimes says no. The collector retries gently and the wind card rests when it cannot get through.
- Perfect hindsight flatters every market, the imbalance market most of all.
- Check the terms of use of SEMO and EirGrid before building anything commercial on their data.
- None of this is trading advice. It is a way of paying attention.

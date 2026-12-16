<p align="center"><img src="web/logo.svg" alt="I-SEM Tracker" width="360"></p>

# I-SEM Battery Revenue and Imbalance Price Tracker

The all-island electricity market never really sleeps. Prices drift through the small hours, lift with the kettle at breakfast and climb again as the lights come on in the evening. This little project keeps watch over it, quietly, every half hour, and asks one simple question each day: if a battery had been sitting on the Irish grid, what could it have earned?

It reads public data from SEMO and EirGrid, works out a daily battery revenue index for three markets, and shows it all on a calm, unfussy dashboard. Flash, the dashboard's assistant, writes a short morning note each day and gives a live read of the market whenever you ask. Flash runs on the Claude API.

## What you will find on the dashboard

- **Right now.** The last settled imbalance price, this half-hour's day-ahead price, tomorrow's day-ahead prices once the auction lands around midday, and how much of demand the wind is carrying.
- **The morning note.** A few unhurried lines from Flash about the last complete trading day.
- **Ask Flash.** Tap the Flash button, or **Live read** on the note, for a short read of the market as it stands right now.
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

## Where to put your API key

Flash needs the same API key in two places, because it writes in two places.

**The morning note** is written by GitHub Actions, so the key lives there as a secret.

1. Open the repository on GitHub and go to **Settings**, then **Secrets and variables**, then **Actions**.
2. Choose **New repository secret**.
3. Name it `ANTHROPIC_API_KEY` and paste your key as the value.
4. Save. The next half-hourly run writes the note. To see it straight away, go to **Actions**, pick **Collect market data**, choose **Run workflow** and tick **Write a fresh morning note now**.

**The live read** is written by a small Vercel function at `/api/flash`, so the key also lives in Vercel.

1. Open the project in Vercel and go to **Settings**, then **Environment Variables**.
2. Add `ANTHROPIC_API_KEY` with your key as the value, for the **Production** environment.
3. Save, then redeploy (or run `npx vercel --prod`). Environment variables only reach new deployments.

The key is never sent to the browser or stored in the data. Without it, everything else keeps working: the note waits, and Flash says it is resting.

**Model and cost.** Both use `claude-opus-5-5` at low effort. A morning note costs about two cents, and a live read a little less. To keep a small budget safe, the live read is written at most once per data update (every half hour) and shared with everyone who taps in that time, and any request that tries to dodge that cache is turned away. Even so, a busy public page could ask for a fresh read every half hour, which comes to roughly 75 cents a day. For peace of mind, give the website its own key in a Console workspace with a monthly spend limit. To use a different model, set `CLAUDE_MODEL` (a GitHub repository **variable**) for the note or `FLASH_MODEL` (a Vercel environment variable) for the live read, for example `claude-haiku-5-5`, which costs a small fraction of that.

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
web/                the dashboard: index.html, styles.css, app.js, charts.js, logos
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

Then open http://localhost:8787. The first run fills thirty days of history and takes a minute or so. To include the note locally, sign in with `ant auth login` or set `ANTHROPIC_API_KEY` in your shell first. Flash's live read needs the Vercel runtime, so locally it politely declines; `npx vercel dev` runs the whole site with the function if you would like to try it. Run the tests with `python -m unittest discover -s tests -t .` and `npm test`.

## Deploying on Vercel

Import the repository in Vercel and leave the settings as they are. `vercel.json` tells Vercel to serve the `web` folder with no build step, rewrites `/data` to this repository's `data` branch, and switches off deployments from that branch so the half-hourly data commits never trigger a rebuild. From the command line, `npx vercel --prod` in the repository root does the same.

## A few honest caveats

- EirGrid's dashboard feed is unofficial and sometimes says no. The collector retries gently and the wind card rests when it cannot get through.
- Perfect hindsight flatters every market, the imbalance market most of all.
- Check the terms of use of SEMO and EirGrid before building anything commercial on their data.
- None of this is trading advice. It is a way of paying attention.

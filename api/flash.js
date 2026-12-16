// GET /api/flash : a short live read of the market, written by Flash on request.
//
// Flash runs on the Claude API. The key comes from the ANTHROPIC_API_KEY
// environment variable in the Vercel project, never from the browser.
//
// To keep a small API budget safe, a read is written at most once per data
// update (every half hour) per warm server, and the CDN shares each answer
// with everyone for fifteen minutes. Requests with a query string are refused,
// so they cannot be used to skip the cache.

import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT, buildFacts, stripLongDashes } from "./_flash-core.js";

const DATA_BASE = process.env.FLASH_DATA_BASE
  || "https://raw.githubusercontent.com/gitshiven/I-SEM-Battery-Revenue-Imbalance-Price-Tracker/data";
const DEFAULT_MODEL = "claude-opus-5-5";
// Models that accept the server-side refusal fallback.
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"]);

let cached = null;   // { key, body } for the newest data seen by this server
let inFlight = null; // { key, promise } so simultaneous taps share one call

function reply(status, body, cacheSeconds) {
  const cache = cacheSeconds > 0
    ? `public, max-age=0, s-maxage=${cacheSeconds}`
    : "no-store";
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache },
  });
}

async function getJSON(path) {
  const res = await fetch(`${DATA_BASE}/${path}`, { headers: { "User-Agent": "isem-battery-tracker/1.0" } });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

async function writeRead(facts) {
  const model = process.env.FLASH_MODEL || process.env.CLAUDE_MODEL || DEFAULT_MODEL;
  const client = new Anthropic({ maxRetries: 1, timeout: 45_000 });
  const request = {
    model,
    max_tokens: 2000,
    system: SYSTEM_PROMPT,
    output_config: { effort: "low" },
    messages: [{
      role: "user",
      content: `Here is the market right now, as JSON. Write the live read.\n\n${JSON.stringify(facts, null, 2)}`,
    }],
  };
  const response = FALLBACK_MODELS.has(model)
    ? await client.beta.messages.create({ ...request, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
    : await client.messages.create(request);

  if (response.stop_reason === "refusal") return { ok: false, reason: "declined" };
  if (response.stop_reason === "max_tokens") return { ok: false, reason: "cut-short" };
  const text = response.content
    .filter((b) => b.type === "text" && b.text.trim())
    .map((b) => b.text.trim())
    .join("\n\n");
  if (!text) return { ok: false, reason: "empty" };
  return { ok: true, text: stripLongDashes(text), usage: response.usage };
}

export async function GET(request) {
  const url = new URL(request.url);
  if (url.search) {
    return reply(400, { error: "bad-request", message: "Flash takes no options. Ask for /api/flash on its own." }, 0);
  }
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    return reply(503, { error: "not-configured", message: "Flash is waiting for its API key." }, 60);
  }

  let latest;
  let day = null;
  try {
    latest = await getJSON("latest.json");
    try { day = await getJSON(`prices/${latest.trade_date}.json`); } catch { /* the read works without it */ }
  } catch (e) {
    console.error("flash: could not read market data", e);
    return reply(502, { error: "no-data", message: "Flash could not reach the market data just now." }, 0);
  }

  const key = latest.generated_at;
  if (cached && cached.key === key) return reply(200, cached.body, 900);

  if (!inFlight || inFlight.key !== key) {
    const facts = buildFacts(latest, day);
    inFlight = { key, promise: writeRead(facts).finally(() => { if (inFlight && inFlight.key === key) inFlight = null; }) };
  }

  let result;
  try {
    result = await inFlight.promise;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) {
      console.error("flash: the API key was not accepted");
      return reply(503, { error: "not-configured", message: "Flash's API key was not accepted." }, 60);
    }
    if (e instanceof Anthropic.RateLimitError) {
      console.error("flash: rate limited");
      return reply(429, { error: "busy", message: "Flash is catching its breath. Try again in a minute." }, 0);
    }
    if (e instanceof Anthropic.APIError) {
      console.error(`flash: API error ${e.status}: ${e.message}`);
    } else {
      console.error("flash: unexpected error", e);
    }
    return reply(502, { error: "upstream", message: "Flash could not finish its read just now." }, 0);
  }

  if (!result.ok) {
    console.error(`flash: no read (${result.reason})`);
    return reply(502, { error: result.reason, message: "Flash could not finish its read just now." }, 0);
  }

  const u = result.usage || {};
  console.log(`flash: wrote a read for ${key} (${u.input_tokens} in, ${u.output_tokens} out)`);
  const body = { text: result.text, as_of: key, written_at: new Date().toISOString() };
  cached = { key, body };
  return reply(200, body, 900);
}

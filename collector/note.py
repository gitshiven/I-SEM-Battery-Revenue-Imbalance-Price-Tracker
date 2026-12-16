"""The daily market note, written by Claude.

Once a day the collector hands Claude a small set of facts about the last
complete trading day and asks for a short note in a calm, unhurried voice.
The key is read from the ANTHROPIC_API_KEY environment variable (a GitHub
Actions secret in production). Without it, the note is simply skipped.
"""

from __future__ import annotations

import json
import os
import re

DEFAULT_MODEL = "claude-opus-5-5"
# Models that accept the server-side refusal fallback.
FALLBACK_MODELS = {"claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"}

STYLE_SAMPLE = (
    "Rain tapped against the window all morning, turning the garden into a quiet blur "
    "of wet leaves and grey stone. I had planned to get out early for a walk along the "
    "coast, yet staying put with a mug of tea felt harder to argue with by the minute. "
    "Sometimes the best mornings aren't the ones you map out the night before. They just "
    "happen when you let go of the plan and sit with the stillness for a bit."
)

SYSTEM_PROMPT = f"""You write the morning note for a small public dashboard that tracks the \
all-island electricity market in Ireland (I-SEM) and what a grid battery could earn in it.

Voice: calm, warm and observant, like someone writing by a window with a cup of tea. \
Unhurried sentences, plain words, Irish and British spelling. A light touch of weather \
or season is welcome when it fits, never forced. No hype, no exclamation marks, no \
jargon a curious reader would trip on. Here is a paragraph whose tone and rhythm you \
should match (match the feel, not the subject):

"{STYLE_SAMPLE}"

Rules:
- Two short paragraphs, 90 to 140 words in total. Plain text only: no headings, lists, \
markdown or emoji.
- Never use em dashes or en dashes. Use commas, full stops or the word "to" instead.
- Use only the facts provided. Do not guess at causes such as wind, outages or demand \
unless a fact says so.
- Write money as euro with the symbol, rounded sensibly (for example €212/MWh, €418 per MW).
- The battery figures are perfect-hindsight upper bounds for a 1 MW, 2 MWh battery. Say \
so lightly once, in everyday words.
- Times are Irish local time."""


def strip_long_dashes(text: str) -> str:
    text = re.sub(r"(\d)\s*[\u2012\u2013\u2014\u2015]\s*([€£$]?\d)", r"\1 to \2", text)
    text = re.sub(r"\s*[\u2012\u2013\u2014\u2015]\s*", ", ", text)
    text = re.sub(r",\s*,", ",", text)
    text = re.sub(r",\s*\.", ".", text)
    return text.strip()


def write_note(facts: dict, model: str | None = None) -> dict | None:
    """Ask Claude for the note. Returns {"text", "model"} or None on any failure."""
    if not os.environ.get("ANTHROPIC_API_KEY") and not os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        print("note: no ANTHROPIC_API_KEY set, skipping the morning note")
        return None
    try:
        import anthropic
    except ImportError:
        print("note: the anthropic package is not installed, skipping")
        return None

    model = model or os.environ.get("CLAUDE_MODEL") or DEFAULT_MODEL
    client = anthropic.Anthropic()
    request = dict(
        model=model,
        max_tokens=4000,
        system=SYSTEM_PROMPT,
        output_config={"effort": "low"},
        messages=[
            {
                "role": "user",
                "content": "Here are today's facts as JSON. Write the note.\n\n"
                + json.dumps(facts, indent=2, ensure_ascii=False),
            }
        ],
    )
    try:
        if model in FALLBACK_MODELS:
            response = client.beta.messages.create(
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
                **request,
            )
        else:
            response = client.messages.create(**request)
    except anthropic.AuthenticationError:
        print("note: the API key was not accepted, skipping")
        return None
    except anthropic.RateLimitError:
        print("note: rate limited after retries, skipping for now")
        return None
    except anthropic.APIStatusError as e:
        print(f"note: API error {e.status_code}: {e.message}")
        return None
    except anthropic.APIConnectionError:
        print("note: could not reach the API, skipping")
        return None

    if response.stop_reason == "refusal":
        print("note: the model declined, skipping")
        return None
    if response.stop_reason == "max_tokens":
        print("note: the reply was cut short, skipping")
        return None

    text = "\n\n".join(b.text.strip() for b in response.content if b.type == "text" and b.text.strip())
    if not text:
        return None
    usage = getattr(response, "usage", None)
    return {
        "text": strip_long_dashes(text),
        "model": response.model,
        "input_tokens": getattr(usage, "input_tokens", None),
        "output_tokens": getattr(usage, "output_tokens", None),
    }

"""Battery revenue index.

For one trading day and one price series, what is the most a battery could
have earned by charging low and discharging high? We solve it exactly with
dynamic programming over a fine grid of state of charge, with perfect
hindsight. That makes each number an upper bound for its market, which is
the standard way such indices are built and the honest way to read them.

The state also tracks how much energy has been discharged so far, so the
daily cycle cap is a hard limit rather than a penalty.
"""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass

import numpy as np

NEG = -1e18


@dataclass(frozen=True)
class Battery:
    power_mw: float = 1.0
    energy_mwh: float = 2.0
    round_trip: float = 0.88
    max_cycles: float = 2.0
    wear_eur_per_mwh: float = 5.0
    soc_steps: int = 64

    def describe(self) -> dict:
        return asdict(self)


def optimise(prices: list[float | None], battery: Battery | None = None, period_h: float = 0.5) -> dict:
    """Best perfect-hindsight arbitrage for one day of prices.

    Returns revenue in euro for the whole battery (net of wear), gross trading
    margin, full cycles used and the schedule in MW (+ discharge, - charge).
    Periods with no price are left idle. The battery starts and ends empty.
    """
    b = battery or Battery()
    steps = len(prices)
    if sum(p is not None for p in prices) < 2:
        return {"revenue": 0.0, "gross": 0.0, "cycles": 0.0, "schedule": [0.0] * steps}

    n = b.soc_steps
    de = b.energy_mwh / n
    eta = math.sqrt(b.round_trip)
    k_charge = int(math.floor(b.power_mw * period_h * eta / de + 1e-9))
    k_dis = int(math.floor(b.power_mw * period_h / eta / de + 1e-9))
    u_max = int(math.floor(b.max_cycles * n + 1e-9))  # discharge budget in grid steps
    actions = list(range(-k_dis, k_charge + 1))

    S, U = n + 1, u_max + 1
    value = np.full((S, U), NEG)
    value[0, :] = 0.0  # must finish empty; unused budget is free
    choice = np.zeros((steps, S, U), dtype=np.int8)

    for t in range(steps - 1, -1, -1):
        p = prices[t]
        if p is None:
            choice[t] = 0
            continue  # idle: value carries over unchanged
        best = np.full((S, U), NEG)
        best_k = np.zeros((S, U), dtype=np.int8)
        for k in actions:
            used = max(0, -k)
            if k > 0:
                reward = -p * (k * de / eta)
            elif k < 0:
                reward = (p - b.wear_eur_per_mwh) * (-k * de * eta)
            else:
                reward = 0.0
            cand = np.full((S, U), NEG)
            # s ranges where s + k stays inside [0, n]; u where u + used <= u_max.
            s_lo, s_hi = max(0, -k), min(S, S - k)
            if s_lo >= s_hi or used >= U:
                continue
            cand[s_lo:s_hi, : U - used] = value[s_lo + k : s_hi + k, used:] + reward
            better = cand > best
            best = np.where(better, cand, best)
            best_k = np.where(better, k, best_k)
        value = best
        choice[t] = best_k

    # Walk forward from empty with the full budget unused.
    s, u = 0, 0
    revenue = gross = discharged = 0.0
    schedule: list[float] = []
    for t in range(steps):
        p = prices[t]
        k = int(choice[t, s, u]) if p is not None else 0
        if k > 0:
            grid = k * de / eta
            revenue -= p * grid
            gross -= p * grid
            schedule.append(round(-grid / period_h, 3))
        elif k < 0:
            out = -k * de * eta
            revenue += (p - b.wear_eur_per_mwh) * out
            gross += p * out
            discharged += -k * de
            schedule.append(round(out / period_h, 3))
            u += -k
        else:
            schedule.append(0.0)
        s += k
    return {
        "revenue": float(revenue),
        "gross": float(gross),
        "cycles": discharged / b.energy_mwh,
        "schedule": schedule,
    }

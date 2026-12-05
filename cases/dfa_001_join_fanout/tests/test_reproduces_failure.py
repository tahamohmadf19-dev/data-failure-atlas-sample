"""Tests proving DFA-001 broken pipeline silently reproduces join fan-out inflation."""

from __future__ import annotations

from collections import defaultdict

import pandas as pd
from cases.dfa_001_join_fanout.broken_pipeline import run_broken_daily_revenue
from cases.dfa_001_join_fanout.generate_data import DEFAULT_SEED, generate_dfa_001_datasets

from dfa_core.money import sum_minor_units_by_currency


def _independent_pure_python_oracle(orders: pd.DataFrame) -> dict[str, int]:
    """Independent expected-value oracle using pure Python integer accumulation."""
    totals: dict[str, int] = defaultdict(int)
    for cur, amt in zip(
        orders["currency"].tolist(),
        orders["net_amount_minor"].tolist(),
        strict=True,
    ):
        totals[str(cur)] += int(amt)
    return dict(totals)


def test_broken_pipeline_silently_inflates_revenue_without_error() -> None:
    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    orders = ds["orders"]
    campaigns = ds["campaign_attributions"]

    expected_by_currency = _independent_pure_python_oracle(orders)
    broken_output = run_broken_daily_revenue(orders, campaigns)

    assert not broken_output.empty
    reported_by_currency = sum_minor_units_by_currency(
        broken_output, "currency", "reported_net_amount_minor"
    )
    reported_rows = int(broken_output["reported_order_rows"].sum())

    # Structural failure assertions (never hardcoded guessed percentages)
    assert reported_rows > len(orders), "Expected broken join to multiply order rows"
    for currency, true_minor in expected_by_currency.items():
        assert reported_by_currency[currency] > true_minor, (
            f"Expected silent fan-out inflation for {currency}"
        )

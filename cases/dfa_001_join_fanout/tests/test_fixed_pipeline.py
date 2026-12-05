"""Tests proving DFA-001 fixed pipeline satisfies exact monetary and cardinality invariants."""

from __future__ import annotations

from collections import defaultdict

from cases.dfa_001_join_fanout.fixed_pipeline import run_fixed_daily_revenue
from cases.dfa_001_join_fanout.generate_data import DEFAULT_SEED, generate_dfa_001_datasets

from dfa_core.money import sum_minor_units_by_currency


def test_fixed_pipeline_matches_independent_oracle_exactly() -> None:
    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    orders = ds["orders"]
    campaigns = ds["campaign_attributions"]

    # Independent pure-Python oracle (no DuckDB, no pandas groupby)
    oracle_currency: dict[str, int] = defaultdict(int)
    oracle_daily: dict[tuple[object, str], int] = defaultdict(int)
    for dt, cur, amt in zip(
        orders["order_date"].tolist(),
        orders["currency"].tolist(),
        orders["net_amount_minor"].tolist(),
        strict=True,
    ):
        oracle_currency[str(cur)] += int(amt)
        oracle_daily[(dt, str(cur))] += int(amt)

    fixed_output = run_fixed_daily_revenue(orders, campaigns)
    actual_currency = sum_minor_units_by_currency(fixed_output, "currency", "net_amount_minor")

    assert actual_currency == dict(oracle_currency)
    assert int(fixed_output["order_count"].sum()) == len(orders)

    for dt, cur, amt in zip(
        fixed_output["order_date"].tolist(),
        fixed_output["currency"].tolist(),
        fixed_output["net_amount_minor"].tolist(),
        strict=True,
    ):
        assert int(amt) == oracle_daily[(dt, str(cur))]

    # Campaign touch accounting remains accurate without duplicating revenue
    assert int(fixed_output["total_campaign_touches"].sum()) == len(campaigns)
    assert int(fixed_output["attributed_order_count"].sum()) == int(
        campaigns["order_id"].nunique()
    )

"""Live execution entrypoint for DFA-001 used by dfa_core.runner."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd

from cases.dfa_001_join_fanout.broken_pipeline import run_broken_daily_revenue
from cases.dfa_001_join_fanout.exercise import summarize_refunds_by_currency_broken_starter
from cases.dfa_001_join_fanout.fixed_pipeline import run_fixed_daily_revenue
from cases.dfa_001_join_fanout.generate_data import DEFAULT_SEED, write_dfa_001_datasets
from cases.dfa_001_join_fanout.solution import summarize_refunds_by_currency_solution
from dfa_core.money import sum_minor_units_by_currency


def execute_case_lab(case_dir: Path, seed: int = DEFAULT_SEED) -> dict[str, Any]:
    """Generate deterministic datasets, execute broken/fixed/solution pipelines, return live metrics."""
    data_dir = case_dir / "data"
    digests = write_dfa_001_datasets(data_dir=data_dir, seed=seed)

    orders = pd.read_parquet(data_dir / "orders.parquet")
    campaigns = pd.read_parquet(data_dir / "campaign_attributions.parquet")
    refunds = pd.read_parquet(data_dir / "refunds.parquet")
    legs = pd.read_parquet(data_dir / "shipment_legs.parquet")

    true_totals = sum_minor_units_by_currency(orders, "currency", "net_amount_minor")
    broken_df = run_broken_daily_revenue(orders, campaigns)
    fixed_df = run_fixed_daily_revenue(orders, campaigns)

    broken_totals = sum_minor_units_by_currency(broken_df, "currency", "reported_net_amount_minor")
    fixed_totals = sum_minor_units_by_currency(fixed_df, "currency", "net_amount_minor")

    inflation_minor_by_currency = {
        cur: broken_totals[cur] - true_totals[cur] for cur in sorted(true_totals)
    }
    inflation_pct_by_currency = {
        cur: round((broken_totals[cur] - true_totals[cur]) * 100.0 / true_totals[cur], 2)
        for cur in sorted(true_totals)
    }

    broken_order_rows = int(broken_df["reported_order_rows"].sum())
    fixed_order_count = int(fixed_df["order_count"].sum())
    multi_touch_orders = int((campaigns.groupby("order_id").size() > 1).sum())

    # Exercise live check
    true_refund_totals = sum_minor_units_by_currency(refunds, "currency", "refund_amount_minor")
    ex_broken = summarize_refunds_by_currency_broken_starter(refunds, legs)
    ex_fixed = summarize_refunds_by_currency_solution(refunds, legs)
    ex_broken_totals = sum_minor_units_by_currency(ex_broken, "currency", "total_refund_minor")
    ex_fixed_totals = sum_minor_units_by_currency(ex_fixed, "currency", "total_refund_minor")

    invariants_broken_detected = (
        broken_order_rows > len(orders)
        and all(broken_totals[c] > true_totals[c] for c in true_totals)
    )
    invariants_fixed_passed = (
        fixed_order_count == len(orders) and fixed_totals == true_totals
    )
    exercise_solution_passed = (
        ex_fixed_totals == true_refund_totals
        and all(ex_broken_totals[c] > true_refund_totals[c] for c in true_refund_totals)
    )

    return {
        "dataset_semantic_digests": digests,
        "broken_metrics": {
            "source_order_count": int(len(orders)),
            "campaign_attribution_rows": int(len(campaigns)),
            "multi_touch_order_count": multi_touch_orders,
            "reported_order_rows": broken_order_rows,
            "excess_fanned_rows": broken_order_rows - int(len(orders)),
            "true_net_minor_by_currency": true_totals,
            "reported_net_minor_by_currency": broken_totals,
            "inflation_minor_by_currency": inflation_minor_by_currency,
            "inflation_pct_by_currency": inflation_pct_by_currency,
        },
        "fixed_metrics": {
            "order_count": fixed_order_count,
            "attributed_order_count": int(fixed_df["attributed_order_count"].sum()),
            "total_campaign_touches": int(fixed_df["total_campaign_touches"].sum()),
            "net_minor_by_currency": fixed_totals,
            "delta_minor_by_currency": {
                cur: fixed_totals[cur] - true_totals[cur] for cur in sorted(true_totals)
            },
        },
        "exercise_solution_metrics": {
            "refund_count": int(len(refunds)),
            "shipment_leg_rows": int(len(legs)),
            "true_refund_minor_by_currency": true_refund_totals,
            "broken_starter_refund_minor_by_currency": ex_broken_totals,
            "solution_refund_minor_by_currency": ex_fixed_totals,
            "multi_leg_refund_count": int(ex_fixed["multi_leg_refund_count"].sum()),
            "unshipped_refund_count": int(ex_fixed["unshipped_refund_count"].sum()),
        },
        "invariants_broken_detected": invariants_broken_detected,
        "invariants_fixed_passed": invariants_fixed_passed,
        "exercise_solution_passed": exercise_solution_passed,
    }

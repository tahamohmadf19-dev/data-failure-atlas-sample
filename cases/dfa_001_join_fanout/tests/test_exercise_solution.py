"""Tests verifying DFA-001 practical exercise starter defect and verified solution."""

from __future__ import annotations

from collections import defaultdict

import pandas as pd
from cases.dfa_001_join_fanout.exercise import summarize_refunds_by_currency_broken_starter
from cases.dfa_001_join_fanout.generate_data import DEFAULT_SEED, generate_dfa_001_datasets
from cases.dfa_001_join_fanout.solution import summarize_refunds_by_currency_solution

from dfa_core.money import sum_minor_units_by_currency


def test_exercise_starter_reproduces_refund_fanout_and_solution_reconciles() -> None:
    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    refunds = ds["refunds"]
    legs = ds["shipment_legs"]

    # Independent pure-Python oracle
    oracle: dict[str, int] = defaultdict(int)
    for cur, amt in zip(
        refunds["currency"].tolist(),
        refunds["refund_amount_minor"].tolist(),
        strict=True,
    ):
        oracle[str(cur)] += int(amt)

    starter_df = summarize_refunds_by_currency_broken_starter(refunds, legs)
    starter_totals = sum_minor_units_by_currency(starter_df, "currency", "total_refund_minor")
    for cur, true_minor in oracle.items():
        assert starter_totals[cur] > true_minor, f"Starter should inflate {cur} refunds"

    sol_df = summarize_refunds_by_currency_solution(refunds, legs)
    sol_totals = sum_minor_units_by_currency(sol_df, "currency", "total_refund_minor")
    assert sol_totals == dict(oracle)
    assert int(sol_df["refund_count"].sum()) == len(refunds)
    assert int(sol_df["multi_leg_refund_count"].sum()) > 0
    assert int(sol_df["unshipped_refund_count"].sum()) > 0


def test_exercise_solution_handles_empty_refunds() -> None:
    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    empty_refunds = ds["refunds"].iloc[0:0].copy()
    res = summarize_refunds_by_currency_solution(empty_refunds, ds["shipment_legs"])
    assert res.empty
    assert isinstance(res, pd.DataFrame)

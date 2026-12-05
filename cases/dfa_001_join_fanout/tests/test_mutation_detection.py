"""Mutation / defect-reintroduction verification for DFA-001.

Proves that DFA-001's invariant guardrails genuinely fail if the fan-out defect
or cardinality corruption is reintroduced (eliminating tautological tests).
"""

from __future__ import annotations

import pytest
from cases.dfa_001_join_fanout.broken_pipeline import run_broken_daily_revenue
from cases.dfa_001_join_fanout.fixed_pipeline import (
    run_fixed_daily_revenue,
    verify_daily_revenue_invariants,
)
from cases.dfa_001_join_fanout.generate_data import DEFAULT_SEED, generate_dfa_001_datasets

from dfa_core.contracts import DataContractError
from dfa_core.money import CurrencyReconciliationError


@pytest.mark.mutation
def test_guardrail_catches_reintroduced_fanout_defect() -> None:
    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    broken_df = run_broken_daily_revenue(ds["orders"], ds["campaign_attributions"])

    # Map broken output columns onto fixed schema to simulate silent regression
    mutated_rollup = broken_df.rename(
        columns={
            "reported_order_rows": "order_count",
            "reported_net_amount_minor": "net_amount_minor",
        }
    )

    with pytest.raises(CurrencyReconciliationError):
        verify_daily_revenue_invariants(orders=ds["orders"], rollup=mutated_rollup)


@pytest.mark.mutation
def test_guardrail_catches_single_cent_drift() -> None:
    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    fixed_df = run_fixed_daily_revenue(ds["orders"], ds["campaign_attributions"]).copy()
    # Mutate by exactly +1 minor unit (1 cent)
    fixed_df.loc[fixed_df.index[0], "net_amount_minor"] += 1

    with pytest.raises(CurrencyReconciliationError):
        verify_daily_revenue_invariants(orders=ds["orders"], rollup=fixed_df)


@pytest.mark.mutation
def test_guardrail_catches_cardinality_mismatch() -> None:
    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    fixed_df = run_fixed_daily_revenue(ds["orders"], ds["campaign_attributions"]).copy()
    fixed_df.loc[fixed_df.index[0], "order_count"] += 1

    with pytest.raises(DataContractError):
        verify_daily_revenue_invariants(orders=ds["orders"], rollup=fixed_df)

"""Semantic reproducibility and data contract tests for DFA-001."""

from __future__ import annotations

import pandas as pd
from cases.dfa_001_join_fanout.generate_data import DEFAULT_SEED, generate_dfa_001_datasets

from dfa_core.contracts import semantic_dataframe_digest, validate_grain_uniqueness


def test_semantic_reproducibility_across_runs() -> None:
    run_a = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    run_b = generate_dfa_001_datasets(seed=DEFAULT_SEED)

    sort_keys = {
        "orders": ["order_id"],
        "campaign_attributions": ["order_id", "campaign_id"],
        "refunds": ["refund_id"],
        "shipment_legs": ["shipment_leg_id"],
    }
    for name, keys in sort_keys.items():
        digest_a = semantic_dataframe_digest(run_a[name], sort_by=keys)
        digest_b = semantic_dataframe_digest(run_b[name], sort_by=keys)
        assert digest_a == digest_b, f"Semantic digest diverged for {name}"


def test_monetary_columns_are_exact_integers_never_float() -> None:
    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    assert pd.api.types.is_integer_dtype(ds["orders"]["net_amount_minor"].dtype)
    assert pd.api.types.is_integer_dtype(ds["refunds"]["refund_amount_minor"].dtype)
    assert (ds["orders"]["net_amount_minor"] >= 0).all()
    assert (ds["refunds"]["refund_amount_minor"] >= 0).all()


def test_declared_grain_contracts() -> None:
    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    validate_grain_uniqueness(ds["orders"], ["order_id"], "orders")
    validate_grain_uniqueness(
        ds["campaign_attributions"], ["order_id", "campaign_id"], "campaign_attributions"
    )
    validate_grain_uniqueness(ds["refunds"], ["refund_id"], "refunds")
    validate_grain_uniqueness(ds["shipment_legs"], ["shipment_leg_id"], "shipment_legs")

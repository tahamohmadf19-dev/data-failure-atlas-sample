"""Mandatory 4-class edge-case tests (duplicate, null, unmatched, empty) for DFA-001."""

from __future__ import annotations

from datetime import date

import pandas as pd
import pytest
from cases.dfa_001_join_fanout.fixed_pipeline import run_fixed_daily_revenue

from dfa_core.contracts import DataContractError, GrainViolationError
from dfa_core.money import sum_minor_units_by_currency


def _make_orders(rows: list[dict[str, object]]) -> pd.DataFrame:
    if not rows:
        return pd.DataFrame(
            {
                "order_id": pd.Series(dtype="string"),
                "order_date": pd.Series(dtype="object"),
                "currency": pd.Series(dtype="string"),
                "net_amount_minor": pd.Series(dtype="int64"),
            }
        )
    return pd.DataFrame(
        {
            "order_id": pd.Series([r["order_id"] for r in rows], dtype="string"),
            "order_date": [r["order_date"] for r in rows],
            "currency": pd.Series([r["currency"] for r in rows], dtype="string"),
            "net_amount_minor": pd.Series([r["net_amount_minor"] for r in rows], dtype="int64"),
        }
    )


def _make_campaigns(rows: list[dict[str, object]]) -> pd.DataFrame:
    if not rows:
        return pd.DataFrame(
            {
                "order_id": pd.Series(dtype="string"),
                "campaign_id": pd.Series(dtype="string"),
                "channel": pd.Series(dtype="string"),
                "touch_weight_bps": pd.Series(dtype="int64"),
            }
        )
    return pd.DataFrame(
        {
            "order_id": pd.Series([r["order_id"] for r in rows], dtype="string"),
            "campaign_id": pd.Series([r["campaign_id"] for r in rows], dtype="string"),
            "channel": pd.Series([r["channel"] for r in rows], dtype="string"),
            "touch_weight_bps": pd.Series([r["touch_weight_bps"] for r in rows], dtype="int64"),
        }
    )


@pytest.mark.edge_case
def test_empty_inputs_return_valid_empty_schema() -> None:
    empty_orders = _make_orders([])
    empty_campaigns = _make_campaigns([])
    res = run_fixed_daily_revenue(empty_orders, empty_campaigns)
    assert res.empty
    assert list(res.columns) == [
        "order_date",
        "currency",
        "order_count",
        "net_amount_minor",
        "attributed_order_count",
        "total_campaign_touches",
    ]


@pytest.mark.edge_case
def test_duplicate_primary_key_in_orders_raises_grain_violation() -> None:
    dup_orders = _make_orders(
        [
            {"order_id": "ORD-1", "order_date": date(2026, 3, 1), "currency": "USD", "net_amount_minor": 1000},
            {"order_id": "ORD-1", "order_date": date(2026, 3, 1), "currency": "USD", "net_amount_minor": 1000},
        ]
    )
    with pytest.raises(GrainViolationError):
        run_fixed_daily_revenue(dup_orders, _make_campaigns([]))


@pytest.mark.edge_case
def test_duplicate_campaign_rows_do_not_inflate_orders() -> None:
    orders = _make_orders(
        [{"order_id": "ORD-1", "order_date": date(2026, 3, 1), "currency": "EUR", "net_amount_minor": 5000}]
    )
    heavy_campaigns = _make_campaigns(
        [
            {"order_id": "ORD-1", "campaign_id": "C1", "channel": "email", "touch_weight_bps": 2500},
            {"order_id": "ORD-1", "campaign_id": "C2", "channel": "search", "touch_weight_bps": 2500},
            {"order_id": "ORD-1", "campaign_id": "C3", "channel": "coupon", "touch_weight_bps": 2500},
            {"order_id": "ORD-1", "campaign_id": "C4", "channel": "partner", "touch_weight_bps": 2500},
        ]
    )
    res = run_fixed_daily_revenue(orders, heavy_campaigns)
    assert sum_minor_units_by_currency(res, "currency", "net_amount_minor") == {"EUR": 5000}
    assert int(res["order_count"].sum()) == 1
    assert int(res["total_campaign_touches"].sum()) == 4


@pytest.mark.edge_case
def test_null_handling_rejects_null_order_key_and_ignores_null_campaign_key() -> None:
    orders_null_pk = _make_orders(
        [{"order_id": None, "order_date": date(2026, 3, 1), "currency": "USD", "net_amount_minor": 1000}]
    )
    with pytest.raises(GrainViolationError):
        run_fixed_daily_revenue(orders_null_pk, _make_campaigns([]))

    orders_null_currency = _make_orders(
        [{"order_id": "ORD-1", "order_date": date(2026, 3, 1), "currency": None, "net_amount_minor": 1000}]
    )
    with pytest.raises(DataContractError):
        run_fixed_daily_revenue(orders_null_currency, _make_campaigns([]))

    valid_orders = _make_orders(
        [{"order_id": "ORD-1", "order_date": date(2026, 3, 1), "currency": "GBP", "net_amount_minor": 2500}]
    )
    campaigns_with_null_fk = _make_campaigns(
        [{"order_id": None, "campaign_id": "C-NULL", "channel": "email", "touch_weight_bps": 10000}]
    )
    res = run_fixed_daily_revenue(valid_orders, campaigns_with_null_fk)
    assert sum_minor_units_by_currency(res, "currency", "net_amount_minor") == {"GBP": 2500}
    assert int(res["attributed_order_count"].sum()) == 0


@pytest.mark.edge_case
def test_unmatched_orders_and_orphan_campaigns_reconcile_exactly() -> None:
    orders = _make_orders(
        [
            {"order_id": "ORD-ORGANIC", "order_date": date(2026, 3, 2), "currency": "USD", "net_amount_minor": 3300},
            {"order_id": "ORD-ORGANIC-2", "order_date": date(2026, 3, 2), "currency": "GBP", "net_amount_minor": 4400},
        ]
    )
    orphan_campaigns = _make_campaigns(
        [{"order_id": "ORD-NONEXISTENT", "campaign_id": "C-ORPHAN", "channel": "search", "touch_weight_bps": 10000}]
    )
    res = run_fixed_daily_revenue(orders, orphan_campaigns)
    assert sum_minor_units_by_currency(res, "currency", "net_amount_minor") == {"GBP": 4400, "USD": 3300}
    assert int(res["attributed_order_count"].sum()) == 0
    assert int(res["total_campaign_touches"].sum()) == 0

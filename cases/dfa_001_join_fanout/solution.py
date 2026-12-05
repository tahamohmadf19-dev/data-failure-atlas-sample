"""Verified Exercise Solution for DFA-001: Multi-Currency Refund Reconciliation."""

from __future__ import annotations

import duckdb
import pandas as pd

from dfa_core.contracts import (
    DataContractError,
    validate_grain_uniqueness,
    validate_required_columns,
)
from dfa_core.money import (
    assert_currency_reconciliation,
    sum_minor_units_by_currency,
    validate_minor_unit_series,
)


def summarize_refunds_by_currency_solution(
    refunds: pd.DataFrame,
    shipment_legs: pd.DataFrame,
) -> pd.DataFrame:
    """Grain-safe multi-currency refund summary collapsing shipment legs to order grain."""
    validate_required_columns(
        refunds,
        ["refund_id", "order_id", "refund_date", "currency", "refund_amount_minor"],
        "refunds",
    )
    validate_required_columns(
        shipment_legs,
        ["order_id", "shipment_leg_id", "carrier", "warehouse_zone"],
        "shipment_legs",
    )
    validate_grain_uniqueness(refunds, ["refund_id"], "refunds")

    if refunds.empty:
        return pd.DataFrame(
            {
                "currency": pd.Series(dtype="string"),
                "refund_count": pd.Series(dtype="int64"),
                "total_refund_minor": pd.Series(dtype="int64"),
                "multi_leg_refund_count": pd.Series(dtype="int64"),
                "unshipped_refund_count": pd.Series(dtype="int64"),
            }
        )

    exact_refunds = validate_minor_unit_series(refunds["refund_amount_minor"], "refund_amount_minor")
    if any(v < 0 for v in exact_refunds):
        raise DataContractError("Refunds table contains negative refund_amount_minor values.")

    clean_legs = shipment_legs.dropna(subset=["order_id"])
    con = duckdb.connect(database=":memory:")
    try:
        con.register("refunds_tbl", refunds)
        con.register("legs_tbl", clean_legs)
        query = """
        WITH legs_at_order_grain AS (
            SELECT
                order_id,
                CAST(COUNT(DISTINCT shipment_leg_id) AS BIGINT) AS distinct_leg_count
            FROM legs_tbl
            GROUP BY order_id
        )
        SELECT
            r.currency,
            CAST(COUNT(r.refund_id) AS BIGINT) AS refund_count,
            CAST(SUM(r.refund_amount_minor) AS BIGINT) AS total_refund_minor,
            CAST(SUM(CASE WHEN COALESCE(l.distinct_leg_count, 0) > 1 THEN 1 ELSE 0 END) AS BIGINT) AS multi_leg_refund_count,
            CAST(SUM(CASE WHEN COALESCE(l.distinct_leg_count, 0) = 0 THEN 1 ELSE 0 END) AS BIGINT) AS unshipped_refund_count
        FROM refunds_tbl AS r
        LEFT JOIN legs_at_order_grain AS l
            ON r.order_id = l.order_id
        GROUP BY r.currency
        ORDER BY r.currency
        """
        result = con.execute(query).df()
    finally:
        con.close()

    for col in ("refund_count", "total_refund_minor", "multi_leg_refund_count", "unshipped_refund_count"):
        result[col] = result[col].astype("int64")

    expected = sum_minor_units_by_currency(refunds, "currency", "refund_amount_minor")
    actual = sum_minor_units_by_currency(result, "currency", "total_refund_minor")
    assert_currency_reconciliation(expected, actual, context="DFA-001 exercise refund solution")

    if int(result["refund_count"].sum()) != len(refunds):
        raise DataContractError("Refund cardinality invariant violated in exercise solution.")

    return result

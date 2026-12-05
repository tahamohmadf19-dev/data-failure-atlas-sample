"""Corrected implementation for DFA-001 enforcing grain and currency-aware reconciliation."""

from __future__ import annotations

import duckdb
import pandas as pd

from dfa_core.contracts import (
    DataContractError,
    setup_logging,
    validate_grain_uniqueness,
    validate_required_columns,
)
from dfa_core.money import (
    assert_currency_reconciliation,
    sum_minor_units_by_currency,
    validate_minor_unit_series,
)

LOGGER = setup_logging("dfa_001.fixed_pipeline")

EXPECTED_OUTPUT_COLUMNS = [
    "order_date",
    "currency",
    "order_count",
    "net_amount_minor",
    "attributed_order_count",
    "total_campaign_touches",
]


def verify_daily_revenue_invariants(
    orders: pd.DataFrame,
    rollup: pd.DataFrame,
) -> None:
    """Independent post-condition guardrail verifying exact conservation and cardinality."""
    expected_by_currency = sum_minor_units_by_currency(orders, "currency", "net_amount_minor")
    actual_by_currency = sum_minor_units_by_currency(rollup, "currency", "net_amount_minor")
    assert_currency_reconciliation(
        expected=expected_by_currency,
        actual=actual_by_currency,
        context="DFA-001 daily revenue currency reconciliation",
    )

    expected_order_count = int(len(orders))
    actual_order_count = int(rollup["order_count"].sum()) if not rollup.empty else 0
    if actual_order_count != expected_order_count:
        raise DataContractError(
            f"Cardinality invariant violated: expected {expected_order_count} unique orders, "
            f"reported {actual_order_count}"
        )


def run_fixed_daily_revenue(
    orders: pd.DataFrame,
    campaign_attributions: pd.DataFrame,
) -> pd.DataFrame:
    """Grain-safe daily revenue rollup with pre-aggregation and exact reconciliation."""
    validate_required_columns(
        orders,
        ["order_id", "order_date", "currency", "net_amount_minor"],
        "orders",
    )
    validate_required_columns(
        campaign_attributions,
        ["order_id", "campaign_id", "channel", "touch_weight_bps"],
        "campaign_attributions",
    )
    validate_grain_uniqueness(orders, ["order_id"], "orders")

    if orders.empty:
        return pd.DataFrame(
            {
                "order_date": pd.Series(dtype="object"),
                "currency": pd.Series(dtype="string"),
                "order_count": pd.Series(dtype="int64"),
                "net_amount_minor": pd.Series(dtype="int64"),
                "attributed_order_count": pd.Series(dtype="int64"),
                "total_campaign_touches": pd.Series(dtype="int64"),
            }
        )

    if orders["currency"].isna().any() or orders["net_amount_minor"].isna().any():
        raise DataContractError("Orders table contains NULL currency or net_amount_minor.")
    exact_net_amounts = validate_minor_unit_series(orders["net_amount_minor"], "net_amount_minor")
    if any(v < 0 for v in exact_net_amounts):
        raise DataContractError("Orders table contains negative net_amount_minor values.")

    # Filter out null order_ids from right-hand bridge cleanly before collapsing grain
    clean_campaigns = campaign_attributions.dropna(subset=["order_id"])

    con = duckdb.connect(database=":memory:")
    try:
        con.register("orders_tbl", orders)
        con.register("campaigns_tbl", clean_campaigns)
        query = """
        WITH campaigns_at_order_grain AS (
            -- Collapse multi-touch attribution rows strictly to 1 row per order_id
            SELECT
                order_id,
                CAST(COUNT(*) AS BIGINT) AS campaign_touch_count,
                MIN(campaign_id) AS primary_campaign_id
            FROM campaigns_tbl
            GROUP BY order_id
        )
        SELECT
            o.order_date,
            o.currency,
            CAST(COUNT(o.order_id) AS BIGINT) AS order_count,
            CAST(SUM(o.net_amount_minor) AS BIGINT) AS net_amount_minor,
            CAST(SUM(CASE WHEN c.order_id IS NOT NULL THEN 1 ELSE 0 END) AS BIGINT) AS attributed_order_count,
            CAST(COALESCE(SUM(c.campaign_touch_count), 0) AS BIGINT) AS total_campaign_touches
        FROM orders_tbl AS o
        LEFT JOIN campaigns_at_order_grain AS c
            ON o.order_id = c.order_id
        GROUP BY o.order_date, o.currency
        ORDER BY o.order_date, o.currency
        """
        result = con.execute(query).df()
    finally:
        con.close()

    # Enforce date & integer dtypes explicitly and verify conservation invariants
    if not result.empty:
        result["order_date"] = pd.to_datetime(result["order_date"]).dt.date
    for col in ("order_count", "net_amount_minor", "attributed_order_count", "total_campaign_touches"):
        result[col] = result[col].astype("int64")

    verify_daily_revenue_invariants(orders=orders, rollup=result)
    LOGGER.debug("DFA-001 fixed rollup reconciled %d orders across %d rows.", len(orders), len(result))
    return result

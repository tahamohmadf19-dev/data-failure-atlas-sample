"""Practical Exercise Starter for DFA-001: Multi-Currency Refund-to-Shipment Fan-Out.

INSTRUCTIONS:
A logistics finance report joins ``refunds`` (grain: 1 row per refund_id) to
``shipment_legs`` (grain: 1 row per shipment_leg_id, many legs per order_id).
Because split orders ship in 2 or 3 legs, the starter query silently inflates
total refunded minor units across USD, EUR, and GBP.

Fix ``summarize_refunds_by_currency`` so that:
1. Refunded minor-unit totals reconcile EXACTLY per currency against ``refunds``.
2. Total refund counts equal COUNT(DISTINCT refund_id).
3. ``multi_leg_refund_count`` accurately reports how many refunds belong to orders
   with > 1 shipment leg, and ``unshipped_refund_count`` counts refunds with 0 legs.
4. Empty, null-key, unmatched, and duplicate right-hand leg tables are handled cleanly.
"""

from __future__ import annotations

import duckdb
import pandas as pd


def summarize_refunds_by_currency_broken_starter(
    refunds: pd.DataFrame,
    shipment_legs: pd.DataFrame,
) -> pd.DataFrame:
    """Broken exercise starter reproducing split-shipment refund fan-out."""
    con = duckdb.connect(database=":memory:")
    try:
        con.register("refunds_tbl", refunds)
        con.register("legs_tbl", shipment_legs)
        query = """
        SELECT
            r.currency,
            CAST(COUNT(r.refund_id) AS BIGINT) AS refund_count,
            CAST(SUM(r.refund_amount_minor) AS BIGINT) AS total_refund_minor
        FROM refunds_tbl AS r
        LEFT JOIN legs_tbl AS l
            ON r.order_id = l.order_id
        GROUP BY r.currency
        ORDER BY r.currency
        """
        return con.execute(query).df()
    finally:
        con.close()

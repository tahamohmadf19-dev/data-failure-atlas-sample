"""Broken implementation for DFA-001 reproducing silent join fan-out."""

from __future__ import annotations

import duckdb
import pandas as pd


def run_broken_daily_revenue(
    orders: pd.DataFrame,
    campaign_attributions: pd.DataFrame,
) -> pd.DataFrame:
    """Flawed pipeline: joins orders directly to multi-touch campaign_attributions.

    Produces zero SQL or Python exceptions while silently multiplying order rows
    and inflating reported net_amount_minor totals for multi-touch orders.
    """
    con = duckdb.connect(database=":memory:")
    try:
        con.register("orders_tbl", orders)
        con.register("campaigns_tbl", campaign_attributions)
        query = """
        SELECT
            o.order_date,
            o.currency,
            CAST(COUNT(o.order_id) AS BIGINT) AS reported_order_rows,
            CAST(SUM(o.net_amount_minor) AS BIGINT) AS reported_net_amount_minor,
            CAST(SUM(CASE WHEN c.campaign_id IS NOT NULL THEN 1 ELSE 0 END) AS BIGINT) AS attributed_rows
        FROM orders_tbl AS o
        LEFT JOIN campaigns_tbl AS c
            ON o.order_id = c.order_id
        GROUP BY o.order_date, o.currency
        ORDER BY o.order_date, o.currency
        """
        result = con.execute(query).df()
        return result
    finally:
        con.close()

-- DFA-001 Forensic Diagnostic Workflow (DuckDB SQL)
-- Execute step-by-step against tables registered as `orders_tbl` and `campaigns_tbl`.

-- STEP 1: Pre-Join vs. Post-Join Currency-Aware Monetary Conservation Probe
WITH source_totals AS (
    SELECT
        currency,
        COUNT(*) AS source_orders,
        CAST(SUM(net_amount_minor) AS BIGINT) AS source_net_minor
    FROM orders_tbl
    GROUP BY currency
),
joined_totals AS (
    SELECT
        o.currency,
        COUNT(*) AS post_join_rows,
        COUNT(DISTINCT o.order_id) AS distinct_orders,
        CAST(SUM(o.net_amount_minor) AS BIGINT) AS post_join_net_minor
    FROM orders_tbl AS o
    LEFT JOIN campaigns_tbl AS c
        ON o.order_id = c.order_id
    GROUP BY o.currency
)
SELECT
    s.currency,
    s.source_orders,
    j.post_join_rows,
    (j.post_join_rows - s.source_orders) AS excess_fanned_rows,
    s.source_net_minor,
    j.post_join_net_minor,
    (j.post_join_net_minor - s.source_net_minor) AS silent_inflation_minor
FROM source_totals AS s
INNER JOIN joined_totals AS j
    ON s.currency = j.currency
ORDER BY s.currency;

-- STEP 2: Right-Hand Join Key Cardinality Profile (One-to-Many Fan-Out on order_id)
-- Aggregates original attribution rows via SUM(touches_per_order), distinct attributed
-- orders via COUNT(*), and excess join-key rows via SUM(touches_per_order) - COUNT(*).
-- On an empty campaigns_tbl input, COALESCE deterministically yields (0, 0, 0, 0).
SELECT
    CAST(COALESCE(SUM(touches_per_order), 0) AS BIGINT) AS total_attribution_rows,
    CAST(COUNT(*) AS BIGINT) AS distinct_attributed_orders,
    CAST(COALESCE(SUM(touches_per_order), 0) - COUNT(*) AS BIGINT) AS excess_join_key_rows,
    CAST(COALESCE(MAX(touches_per_order), 0) AS BIGINT) AS max_touches_on_single_order
FROM (
    SELECT order_id, COUNT(*) AS touches_per_order
    FROM campaigns_tbl
    GROUP BY order_id
);

-- STEP 3: Isolate Worst Offending Fanned-Out Orders
SELECT
    o.order_id,
    o.currency,
    o.net_amount_minor AS true_amount_minor,
    COUNT(c.campaign_id) AS campaign_touches,
    CAST(o.net_amount_minor * COUNT(c.campaign_id) AS BIGINT) AS naive_joined_amount_minor,
    STRING_AGG(c.campaign_id, ', ' ORDER BY c.campaign_id) AS overlapping_campaigns
FROM orders_tbl AS o
INNER JOIN campaigns_tbl AS c
    ON o.order_id = c.order_id
GROUP BY o.order_id, o.currency, o.net_amount_minor
HAVING COUNT(c.campaign_id) > 1
ORDER BY campaign_touches DESC, o.order_id
LIMIT 10;

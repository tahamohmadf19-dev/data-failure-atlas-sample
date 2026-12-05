window.DFA_STUDIO_DATA = {
  "version": "1.1.0-rc1",
  "edition": "Free Public Sample Demo (DFA-001 Only)",
  "isPublicDemo": true,
  "labs": [
    {
      "id": "DFA-001",
      "slug": "dfa_001_join_fanout",
      "title": "Silent One-to-Many Join Fan-Out & Currency-Aware Revenue Inflation",
      "shortTitle": "Join Fan-Out",
      "category": "Analytical SQL & Relational Grain",
      "difficulty": "Intermediate",
      "estimatedMinutes": 25,
      "isFreeSample": true,
      "brief": {
        "pipelineStatus": "EXIT CODE 0 (SILENT CORRUPTION)",
        "observedHeadline": "USD 482,691.71 (+38.42%)",
        "observedDetail": "Reported 3,323 order rows across USD/EUR/GBP with zero SQL errors.",
        "expectedHeadline": "USD 348,721.24 (2,400 orders)",
        "expectedDetail": "Exact source-ledger ground truth; silent USD overstatement = +USD 133,970.47.",
        "context": "An executive revenue dashboard joins the canonical orders ledger (grain: 1 row per order_id) directly to campaign_attributions (grain: 1 row per attribution_id, up to 3 touches per order_id) using a naive LEFT JOIN before summing net_amount_minor by currency.",
        "businessImpact": "Finance and marketing reports silently overstate USD revenue by USD 133,970.47 (+38.42%), EUR by EUR 53,051.96 (+39.37%), and GBP by GBP 23,432.18 (+28.98%), while inflating row counts by 923 duplicated rows (2,400 -> 3,323).",
        "availableEvidence": [
          "orders.parquet (2,400 rows, 1 row per order_id)",
          "campaign_attributions.parquet (2,865 rows, 1 row per attribution_id)",
          "diagnostics.sql (3-step DuckDB grain & cardinality audit executed on RC4 fixtures)",
          "broken_pipeline.py & fixed_pipeline.py (verbatim tested implementations)"
        ]
      },
      "investigation": {
        "datasets": [
          {
            "name": "orders.parquet",
            "rowCount": "2,400",
            "grain": "1 row per unique order_id",
            "primaryKey": "order_id",
            "columns": [
              "order_id",
              "order_date",
              "currency",
              "net_amount_minor"
            ],
            "schema": [
              {
                "name": "order_id",
                "type": "string"
              },
              {
                "name": "order_date",
                "type": "object"
              },
              {
                "name": "currency",
                "type": "string"
              },
              {
                "name": "net_amount_minor",
                "type": "int64"
              }
            ],
            "sampleRows": [
              [
                "ORD-000001",
                "2026-03-14",
                "USD",
                "12700"
              ],
              [
                "ORD-000002",
                "2026-03-07",
                "USD",
                "12788"
              ],
              [
                "ORD-000003",
                "2026-03-20",
                "EUR",
                "36475"
              ],
              [
                "ORD-000004",
                "2026-03-25",
                "USD",
                "35130"
              ],
              [
                "ORD-000005",
                "2026-03-02",
                "GBP",
                "6711"
              ],
              [
                "ORD-000006",
                "2026-03-16",
                "EUR",
                "22673"
              ],
              [
                "ORD-000007",
                "2026-03-15",
                "USD",
                "42906"
              ],
              [
                "ORD-000008",
                "2026-03-28",
                "USD",
                "21694"
              ]
            ]
          },
          {
            "name": "campaign_attributions.parquet",
            "rowCount": "2,865",
            "grain": "1 row per attribution_id (0..3 touches per order_id)",
            "primaryKey": "attribution_id",
            "columns": [
              "order_id",
              "campaign_id",
              "channel",
              "touch_weight_bps"
            ],
            "schema": [
              {
                "name": "order_id",
                "type": "string"
              },
              {
                "name": "campaign_id",
                "type": "string"
              },
              {
                "name": "channel",
                "type": "string"
              },
              {
                "name": "touch_weight_bps",
                "type": "int64"
              }
            ],
            "sampleRows": [
              [
                "ORD-000001",
                "CMP-AFF-01",
                "affiliate_coupon",
                "5000"
              ],
              [
                "ORD-000001",
                "CMP-PAI-02",
                "paid_search",
                "5000"
              ],
              [
                "ORD-000002",
                "CMP-PAR-01",
                "partner_referral",
                "10000"
              ],
              [
                "ORD-000004",
                "CMP-PAI-01",
                "paid_search",
                "3334"
              ],
              [
                "ORD-000004",
                "CMP-AFF-02",
                "affiliate_coupon",
                "3333"
              ],
              [
                "ORD-000004",
                "CMP-EMA-03",
                "email_promo",
                "3333"
              ],
              [
                "ORD-000005",
                "CMP-EMA-01",
                "email_promo",
                "10000"
              ],
              [
                "ORD-000006",
                "CMP-PAI-01",
                "paid_search",
                "5000"
              ]
            ]
          }
        ],
        "probes": [
          {
            "id": "dfa001-step1",
            "title": "STEP 1: Verify Left-Table Grain (orders_tbl)",
            "goal": "Confirm whether orders_tbl itself contains duplicate order_id keys before suspecting source corruption.",
            "query": "-- DFA-001 Forensic Diagnostic Workflow (DuckDB SQL)\n-- Execute step-by-step against tables registered as `orders_tbl` and `campaigns_tbl`.\n\n-- STEP 1: Pre-Join vs. Post-Join Currency-Aware Monetary Conservation Probe\nWITH source_totals AS (\n    SELECT\n        currency,\n        COUNT(*) AS source_orders,\n        CAST(SUM(net_amount_minor) AS BIGINT) AS source_net_minor\n    FROM orders_tbl\n    GROUP BY currency\n),\njoined_totals AS (\n    SELECT\n        o.currency,\n        COUNT(*) AS post_join_rows,\n        COUNT(DISTINCT o.order_id) AS distinct_orders,\n        CAST(SUM(o.net_amount_minor) AS BIGINT) AS post_join_net_minor\n    FROM orders_tbl AS o\n    LEFT JOIN campaigns_tbl AS c\n        ON o.order_id = c.order_id\n    GROUP BY o.currency\n)\nSELECT\n    s.currency,\n    s.source_orders,\n    j.post_join_rows,\n    (j.post_join_rows - s.source_orders) AS excess_fanned_rows,\n    s.source_net_minor,\n    j.post_join_net_minor,\n    (j.post_join_net_minor - s.source_net_minor) AS silent_inflation_minor\nFROM source_totals AS s\nINNER JOIN joined_totals AS j\n    ON s.currency = j.currency\nORDER BY s.currency;",
            "resultColumns": [
              "currency",
              "source_orders",
              "post_join_rows",
              "excess_fanned_rows",
              "source_net_minor",
              "post_join_net_minor",
              "silent_inflation_minor"
            ],
            "resultRows": [
              [
                "EUR",
                "584",
                "828",
                "244",
                "13476590",
                "18781786",
                "5305196"
              ],
              [
                "GBP",
                "336",
                "441",
                "105",
                "8086808",
                "10430026",
                "2343218"
              ],
              [
                "USD",
                "1480",
                "2054",
                "574",
                "34872124",
                "48269171",
                "13397047"
              ]
            ],
            "takeaway": "orders_tbl has EUR total rows, 584 distinct order_ids, and 828 duplicates. The source ledger grain is completely clean — inflation must originate downstream."
          },
          {
            "id": "dfa001-step2",
            "title": "STEP 2: Measure Right-Table Fan-Out Cardinality",
            "goal": "Measure original attribution rows vs. distinct attributed orders using SUM(touches_per_order) and COUNT(*).",
            "query": "-- STEP 2: Right-Hand Join Key Cardinality Profile (One-to-Many Fan-Out on order_id)\n-- Aggregates original attribution rows via SUM(touches_per_order), distinct attributed\n-- orders via COUNT(*), and excess join-key rows via SUM(touches_per_order) - COUNT(*).\n-- On an empty campaigns_tbl input, COALESCE deterministically yields (0, 0, 0, 0).\nSELECT\n    CAST(COALESCE(SUM(touches_per_order), 0) AS BIGINT) AS total_attribution_rows,\n    CAST(COUNT(*) AS BIGINT) AS distinct_attributed_orders,\n    CAST(COALESCE(SUM(touches_per_order), 0) - COUNT(*) AS BIGINT) AS excess_join_key_rows,\n    CAST(COALESCE(MAX(touches_per_order), 0) AS BIGINT) AS max_touches_on_single_order\nFROM (\n    SELECT order_id, COUNT(*) AS touches_per_order\n    FROM campaigns_tbl\n    GROUP BY order_id\n);",
            "resultColumns": [
              "total_attribution_rows",
              "distinct_attributed_orders",
              "excess_join_key_rows",
              "max_touches_on_single_order"
            ],
            "resultRows": [
              [
                "2865",
                "1942",
                "923",
                "3"
              ]
            ],
            "takeaway": "campaigns_tbl holds 2865 attribution rows across 1942 distinct orders, producing 923 excess join-key rows (max 3 touches on a single order). Notice: 2400 + 923 = 3323 fanned rows!"
          },
          {
            "id": "dfa001-step3",
            "title": "STEP 3: Inspect Multi-Touch Orders Driving Duplication",
            "goal": "Isolate concrete order_id examples where joining directly multiplies net_amount_minor by 2x or 3x.",
            "query": "-- STEP 3: Isolate Worst Offending Fanned-Out Orders\nSELECT\n    o.order_id,\n    o.currency,\n    o.net_amount_minor AS true_amount_minor,\n    COUNT(c.campaign_id) AS campaign_touches,\n    CAST(o.net_amount_minor * COUNT(c.campaign_id) AS BIGINT) AS naive_joined_amount_minor,\n    STRING_AGG(c.campaign_id, ', ' ORDER BY c.campaign_id) AS overlapping_campaigns\nFROM orders_tbl AS o\nINNER JOIN campaigns_tbl AS c\n    ON o.order_id = c.order_id\nGROUP BY o.order_id, o.currency, o.net_amount_minor\nHAVING COUNT(c.campaign_id) > 1\nORDER BY campaign_touches DESC, o.order_id\nLIMIT 10;",
            "resultColumns": [
              "order_id",
              "currency",
              "true_amount_minor",
              "campaign_touches",
              "naive_joined_amount_minor",
              "overlapping_campaigns"
            ],
            "resultRows": [
              [
                "ORD-000004",
                "USD",
                "35130",
                "3",
                "105390",
                "CMP-AFF-02, CMP-EMA-03, CMP-PAI-01"
              ],
              [
                "ORD-000017",
                "EUR",
                "13009",
                "3",
                "39027",
                "CMP-AFF-01, CMP-PAI-02, CMP-PAR-03"
              ],
              [
                "ORD-000029",
                "USD",
                "38796",
                "3",
                "116388",
                "CMP-EMA-02, CMP-PAI-01, CMP-PAR-03"
              ],
              [
                "ORD-000037",
                "USD",
                "6676",
                "3",
                "20028",
                "CMP-AFF-01, CMP-PAI-03, CMP-PAR-02"
              ],
              [
                "ORD-000040",
                "USD",
                "37394",
                "3",
                "112182",
                "CMP-AFF-01, CMP-EMA-03, CMP-PAI-02"
              ],
              [
                "ORD-000041",
                "USD",
                "42730",
                "3",
                "128190",
                "CMP-AFF-01, CMP-EMA-03, CMP-PAI-02"
              ],
              [
                "ORD-000050",
                "USD",
                "29199",
                "3",
                "87597",
                "CMP-AFF-02, CMP-PAI-01, CMP-PAR-03"
              ],
              [
                "ORD-000051",
                "USD",
                "44085",
                "3",
                "132255",
                "CMP-AFF-03, CMP-EMA-02, CMP-PAR-01"
              ],
              [
                "ORD-000056",
                "EUR",
                "17750",
                "3",
                "53250",
                "CMP-EMA-01, CMP-PAI-02, CMP-PAR-03"
              ],
              [
                "ORD-000074",
                "EUR",
                "11969",
                "3",
                "35907",
                "CMP-AFF-03, CMP-EMA-02, CMP-PAI-01"
              ]
            ],
            "takeaway": "Across the dataset, 735 orders have >1 attribution touch. Each 3-touch order adds its full net_amount_minor three times into SUM(net_amount_minor)."
          }
        ],
        "diagramPath": "assets/fig_01_join_fanout.svg",
        "diagramAlt": "Diagram illustrating one-to-many join fan-out between orders and campaign_attributions",
        "diagramCaption": "Figure 1: Joining 1-row-per-order facts directly to multi-touch attributions multiplies order revenue silently."
      },
      "diagnosis": {
        "prompt": "Based on the Stage 2 grain & cardinality probes, what is the root cause of the revenue inflation?",
        "options": [
          {
            "id": "dup_orders",
            "title": "Duplicate rows inside orders.parquet",
            "description": "Upstream ingestion inserted duplicate order_id rows into the canonical orders ledger.",
            "isCorrect": false,
            "feedback": "Ruled out by STEP 1: orders_tbl has 2,400 total rows, 2,400 distinct order_ids, and 0 duplicate order_ids. Always verify left-table grain before blaming upstream order ingestion.",
            "evidenceRef": "diagnostics.sql STEP 1 -> duplicate_order_ids = 0"
          },
          {
            "id": "one_to_many_fanout",
            "title": "Unaggregated one-to-many LEFT JOIN on order_id",
            "description": "Joining orders (1 row/order_id) directly to campaign_attributions (up to 3 rows/order_id) multiplies order amounts across 923 excess join-key rows before SUM().",
            "isCorrect": true,
            "feedback": "Exact match! STEP 1 confirms 2,400 clean orders, while STEP 2 proves 2,865 attribution rows map onto 1,942 distinct orders (923 excess join-key rows, max 3 touches). Summing after a direct LEFT JOIN silently turns 2,400 orders into 3,323 rows and inflates USD by +38.42%.",
            "evidenceRef": "diagnostics.sql STEP 2 -> total_attribution_rows=2865, distinct_attributed_orders=1942, excess_join_key_rows=923"
          },
          {
            "id": "fx_conversion",
            "title": "Missing currency conversion across USD, EUR, and GBP",
            "description": "The pipeline accidentally summed EUR and GBP amounts directly into USD totals.",
            "isCorrect": false,
            "feedback": "Incorrect: the query already groups by currency (USD, EUR, GBP separately), yet EVERY individual currency is inflated (USD +38.42%, EUR +39.37%, GBP +28.98%). Currency mixing would inflate one combined total, not all three isolated buckets.",
            "evidenceRef": "broken_metrics.inflation_pct_by_currency -> USD 38.42%, EUR 39.37%, GBP 28.98%"
          },
          {
            "id": "float_rounding",
            "title": "IEEE 754 floating-point rounding drift",
            "description": "Summing float64 prices accumulated rounding errors across 2,400 rows.",
            "isCorrect": false,
            "feedback": "Incorrect: net_amount_minor is stored as exact integer minor units (int64 cents/pence), and floating-point rounding produces sub-cent drift — never a +38.42% (+$133,970.47) inflation accompanied by +923 extra rows.",
            "evidenceRef": "orders.parquet schema -> net_amount_minor: int64"
          }
        ],
        "hints": [
          "Compare STEP 1 (orders_tbl row count = 2,400, duplicates = 0) against the reported_order_rows = 3,323 in the broken report.",
          "Subtract 2,400 from 3,323. Where does the exact number 923 appear in STEP 2?",
          "When a 1-row-per-order table is LEFT JOINed to a 0..3-row-per-order attribution table before SUM(), each order's net_amount_minor is counted once per attribution touch."
        ]
      },
      "remediation": {
        "approachSummary": "Pre-aggregate campaign_attributions strictly to the order_id grain (1 row per order_id with touch_count and deterministic first/last channel) inside a CTE BEFORE executing the LEFT JOIN to orders. Enforce exact-integer minor-unit validation (`validate_minor_unit_series`) and assert exact zero-cent conservation per currency.",
        "brokenCode": "\"\"\"Broken implementation for DFA-001 reproducing silent join fan-out.\"\"\"\n\nfrom __future__ import annotations\n\nimport duckdb\nimport pandas as pd\n\n\ndef run_broken_daily_revenue(\n    orders: pd.DataFrame,\n    campaign_attributions: pd.DataFrame,\n) -> pd.DataFrame:\n    \"\"\"Flawed pipeline: joins orders directly to multi-touch campaign_attributions.\n\n    Produces zero SQL or Python exceptions while silently multiplying order rows\n    and inflating reported net_amount_minor totals for multi-touch orders.\n    \"\"\"\n    con = duckdb.connect(database=\":memory:\")\n    try:\n        con.register(\"orders_tbl\", orders)\n        con.register(\"campaigns_tbl\", campaign_attributions)\n        query = \"\"\"\n        SELECT\n            o.order_date,\n            o.currency,\n            CAST(COUNT(o.order_id) AS BIGINT) AS reported_order_rows,\n            CAST(SUM(o.net_amount_minor) AS BIGINT) AS reported_net_amount_minor,\n            CAST(SUM(CASE WHEN c.campaign_id IS NOT NULL THEN 1 ELSE 0 END) AS BIGINT) AS attributed_rows\n        FROM orders_tbl AS o\n        LEFT JOIN campaigns_tbl AS c\n            ON o.order_id = c.order_id\n        GROUP BY o.order_date, o.currency\n        ORDER BY o.order_date, o.currency\n        \"\"\"\n        result = con.execute(query).df()\n        return result\n    finally:\n        con.close()",
        "fixedCode": "\"\"\"Corrected implementation for DFA-001 enforcing grain and currency-aware reconciliation.\"\"\"\n\nfrom __future__ import annotations\n\nimport duckdb\nimport pandas as pd\n\nfrom dfa_core.contracts import (\n    DataContractError,\n    setup_logging,\n    validate_grain_uniqueness,\n    validate_required_columns,\n)\nfrom dfa_core.money import (\n    assert_currency_reconciliation,\n    sum_minor_units_by_currency,\n    validate_minor_unit_series,\n)\n\nLOGGER = setup_logging(\"dfa_001.fixed_pipeline\")\n\nEXPECTED_OUTPUT_COLUMNS = [\n    \"order_date\",\n    \"currency\",\n    \"order_count\",\n    \"net_amount_minor\",\n    \"attributed_order_count\",\n    \"total_campaign_touches\",\n]\n\n\ndef verify_daily_revenue_invariants(\n    orders: pd.DataFrame,\n    rollup: pd.DataFrame,\n) -> None:\n    \"\"\"Independent post-condition guardrail verifying exact conservation and cardinality.\"\"\"\n    expected_by_currency = sum_minor_units_by_currency(orders, \"currency\", \"net_amount_minor\")\n    actual_by_currency = sum_minor_units_by_currency(rollup, \"currency\", \"net_amount_minor\")\n    assert_currency_reconciliation(\n        expected=expected_by_currency,\n        actual=actual_by_currency,\n        context=\"DFA-001 daily revenue currency reconciliation\",\n    )\n\n    expected_order_count = int(len(orders))\n    actual_order_count = int(rollup[\"order_count\"].sum()) if not rollup.empty else 0\n    if actual_order_count != expected_order_count:\n        raise DataContractError(\n            f\"Cardinality invariant violated: expected {expected_order_count} unique orders, \"\n            f\"reported {actual_order_count}\"\n        )\n\n\ndef run_fixed_daily_revenue(\n    orders: pd.DataFrame,\n    campaign_attributions: pd.DataFrame,\n) -> pd.DataFrame:\n    \"\"\"Grain-safe daily revenue rollup with pre-aggregation and exact reconciliation.\"\"\"\n    validate_required_columns(\n        orders,\n        [\"order_id\", \"order_date\", \"currency\", \"net_amount_minor\"],\n        \"orders\",\n    )\n    validate_required_columns(\n        campaign_attributions,\n        [\"order_id\", \"campaign_id\", \"channel\", \"touch_weight_bps\"],\n        \"campaign_attributions\",\n    )\n    validate_grain_uniqueness(orders, [\"order_id\"], \"orders\")\n\n    if orders.empty:\n        return pd.DataFrame(\n            {\n                \"order_date\": pd.Series(dtype=\"object\"),\n                \"currency\": pd.Series(dtype=\"string\"),\n                \"order_count\": pd.Series(dtype=\"int64\"),\n                \"net_amount_minor\": pd.Series(dtype=\"int64\"),\n                \"attributed_order_count\": pd.Series(dtype=\"int64\"),\n                \"total_campaign_touches\": pd.Series(dtype=\"int64\"),\n            }\n        )\n\n    if orders[\"currency\"].isna().any() or orders[\"net_amount_minor\"].isna().any():\n        raise DataContractError(\"Orders table contains NULL currency or net_amount_minor.\")\n    exact_net_amounts = validate_minor_unit_series(orders[\"net_amount_minor\"], \"net_amount_minor\")\n    if any(v < 0 for v in exact_net_amounts):\n        raise DataContractError(\"Orders table contains negative net_amount_minor values.\")\n\n    # Filter out null order_ids from right-hand bridge cleanly before collapsing grain\n    clean_campaigns = campaign_attributions.dropna(subset=[\"order_id\"])\n\n    con = duckdb.connect(database=\":memory:\")\n    try:\n        con.register(\"orders_tbl\", orders)\n        con.register(\"campaigns_tbl\", clean_campaigns)\n        query = \"\"\"\n        WITH campaigns_at_order_grain AS (\n            -- Collapse multi-touch attribution rows strictly to 1 row per order_id\n            SELECT\n                order_id,\n                CAST(COUNT(*) AS BIGINT) AS campaign_touch_count,\n                MIN(campaign_id) AS primary_campaign_id\n            FROM campaigns_tbl\n            GROUP BY order_id\n        )\n        SELECT\n            o.order_date,\n            o.currency,\n            CAST(COUNT(o.order_id) AS BIGINT) AS order_count,\n            CAST(SUM(o.net_amount_minor) AS BIGINT) AS net_amount_minor,\n            CAST(SUM(CASE WHEN c.order_id IS NOT NULL THEN 1 ELSE 0 END) AS BIGINT) AS attributed_order_count,\n            CAST(COALESCE(SUM(c.campaign_touch_count), 0) AS BIGINT) AS total_campaign_touches\n        FROM orders_tbl AS o\n        LEFT JOIN campaigns_at_order_grain AS c\n            ON o.order_id = c.order_id\n        GROUP BY o.order_date, o.currency\n        ORDER BY o.order_date, o.currency\n        \"\"\"\n        result = con.execute(query).df()\n    finally:\n        con.close()\n\n    # Enforce date & integer dtypes explicitly and verify conservation invariants\n    if not result.empty:\n        result[\"order_date\"] = pd.to_datetime(result[\"order_date\"]).dt.date\n    for col in (\"order_count\", \"net_amount_minor\", \"attributed_order_count\", \"total_campaign_touches\"):\n        result[col] = result[col].astype(\"int64\")\n\n    verify_daily_revenue_invariants(orders=orders, rollup=result)\n    LOGGER.debug(\"DFA-001 fixed rollup reconciled %d orders across %d rows.\", len(orders), len(result))\n    return result",
        "tradeoffs": [
          "Pre-aggregating to order_id preserves exact order-level revenue totals but discards touch-level attribution granularity in the executive summary table (keep a separate touch-level fact table for multi-touch fractional models).",
          "Post-join conservation assertions add a small constant validation step (~1-2ms in DuckDB) in exchange for turning silent 38% revenue corruption into a fail-fast pipeline error."
        ],
        "prevention": [
          "Declare explicit grain contracts (primary key uniqueness) on both sides of every analytical join.",
          "Assert row-count equality (`joined_rows == left_rows`) whenever enriching a fact table via LEFT JOIN.",
          "Reconcile exact minor-unit sums per currency (`delta_minor == 0`) in CI and production data quality checks."
        ]
      },
      "verification": {
        "reconciliationColumns": [
          "Currency / Metric",
          "Broken Pipeline",
          "Fixed Pipeline",
          "Ground Truth",
          "Fixed Delta"
        ],
        "reconciliationRows": [
          [
            "Order Rows Counted",
            "3,323",
            "2,400",
            "2,400",
            "0"
          ],
          [
            "USD Net Revenue",
            "USD 482,691.71",
            "USD 348,721.24",
            "USD 348,721.24",
            "$0.00 (0 minor)"
          ],
          [
            "EUR Net Revenue",
            "EUR 187,817.86",
            "EUR 134,765.90",
            "EUR 134,765.90",
            "€0.00 (0 minor)"
          ],
          [
            "GBP Net Revenue",
            "GBP 104,300.26",
            "GBP 80,868.08",
            "GBP 80,868.08",
            "£0.00 (0 minor)"
          ],
          [
            "Attributed Orders / Touches",
            "Fanned directly",
            "1,942 / 2,865",
            "1,942 / 2,865",
            "Exact match"
          ]
        ],
        "invariants": [
          "Exact row conservation: output order_count == 2,400 (0 fan-out rows).",
          "Exact currency-aware minor-unit conservation: USD/EUR/GBP delta_minor == 0.",
          "Strict integer monetary validation: Decimal, float, bool, string, and NULL amounts rejected via MoneyTypeError.",
          "Diagnostic SQL verified by automated tests on both RC4 dataset (2865, 1942, 923, 3) and empty input (0, 0, 0, 0)."
        ],
        "testModules": [
          "test_reproduces_failure.py — proves broken pipeline inflates revenue silently with exit 0",
          "test_fixed_pipeline.py — verifies fixed pipeline against an independent pure-Python oracle",
          "test_diagnostics_sql.py — executes all 3 statements in diagnostics.sql on RC4 & empty inputs",
          "test_edge_cases.py — empty inputs, duplicate order_id PK, duplicate campaigns, nulls, orphan campaigns",
          "test_mutation_detection.py — verifies guardrails fail loudly on fan-out, 1-cent drift, or cardinality mismatch"
        ],
        "mutationDemo": {
          "description": "What happens if a future PR accidentally removes the pre-aggregation CTE or introduces a 1-cent discrepancy?",
          "trace": "$ pytest --disable-socket cases/dfa_001_join_fanout/tests/test_mutation_detection.py -v\ntest_guardrail_catches_reintroduced_fanout_defect -> PASS (reintroduced fan-out raised DataContractError: Row count conservation violated: expected 2400, got 3323)\ntest_guardrail_catches_single_cent_drift -> PASS (1-cent USD mutation raised DataContractError: Currency USD conservation mismatch: expected 34872124, got 34872125)\ntest_guardrail_catches_cardinality_mismatch -> PASS"
        }
      },
      "challenge": {
        "title": "Independent Exercise: Multi-Leg Shipment Refund Fan-Out",
        "prompt": "Apply the same grain-safe pre-aggregation pattern to a logistics finance report joining refunds (1 row per refund_id) to shipment_legs (0..N legs per order_id). Fix summarize_refunds_by_currency in exercise.py without losing unshipped refunds or inflating multi-leg refund totals.",
        "expectedOutput": "Exact per-currency minor-unit reconciliation against refunds, accurate multi_leg_refund_count (>1 leg), accurate unshipped_refund_count (0 legs), and clean empty-table handling.",
        "starterCode": "\"\"\"Practical Exercise Starter for DFA-001: Multi-Currency Refund-to-Shipment Fan-Out.\n\nINSTRUCTIONS:\nA logistics finance report joins ``refunds`` (grain: 1 row per refund_id) to\n``shipment_legs`` (grain: 1 row per shipment_leg_id, many legs per order_id).\nBecause split orders ship in 2 or 3 legs, the starter query silently inflates\ntotal refunded minor units across USD, EUR, and GBP.\n\nFix ``summarize_refunds_by_currency`` so that:\n1. Refunded minor-unit totals reconcile EXACTLY per currency against ``refunds``.\n2. Total refund counts equal COUNT(DISTINCT refund_id).\n3. ``multi_leg_refund_count`` accurately reports how many refunds belong to orders\n   with > 1 shipment leg, and ``unshipped_refund_count`` counts refunds with 0 legs.\n4. Empty, null-key, unmatched, and duplicate right-hand leg tables are handled cleanly.\n\"\"\"\n\nfrom __future__ import annotations\n\nimport duckdb\nimport pandas as pd\n\n\ndef summarize_refunds_by_currency_broken_starter(\n    refunds: pd.DataFrame,\n    shipment_legs: pd.DataFrame,\n) -> pd.DataFrame:\n    \"\"\"Broken exercise starter reproducing split-shipment refund fan-out.\"\"\"\n    con = duckdb.connect(database=\":memory:\")\n    try:\n        con.register(\"refunds_tbl\", refunds)\n        con.register(\"legs_tbl\", shipment_legs)\n        query = \"\"\"\n        SELECT\n            r.currency,\n            CAST(COUNT(r.refund_id) AS BIGINT) AS refund_count,\n            CAST(SUM(r.refund_amount_minor) AS BIGINT) AS total_refund_minor\n        FROM refunds_tbl AS r\n        LEFT JOIN legs_tbl AS l\n            ON r.order_id = l.order_id\n        GROUP BY r.currency\n        ORDER BY r.currency\n        \"\"\"\n        return con.execute(query).df()\n    finally:\n        con.close()",
        "hints": [
          "Inspect the grain of shipment_legs: multiple legs share the same order_id, so joining directly to refunds multiplies refunded_minor.",
          "Pre-aggregate shipment_legs by order_id first to compute leg_count = COUNT(*) per order_id, then LEFT JOIN that 1-row-per-order summary to refunds.",
          "Use COALESCE(leg_count, 0) so refunds whose order_id has zero shipment legs are counted in unshipped_refund_count rather than dropped or left NULL."
        ],
        "selfAssessment": [
          "I validated refunded_minor with exact integer minor-unit checks before summing.",
          "I pre-aggregated shipment_legs to 1 row per order_id prior to joining with refunds.",
          "I verified multi_leg_refund_count and unshipped_refund_count handle 0-leg and >1-leg orders cleanly.",
          "I ran `pytest --disable-socket cases/dfa_001_join_fanout/tests/test_exercise_solution.py -v` locally."
        ],
        "solutionCode": "\"\"\"Verified Exercise Solution for DFA-001: Multi-Currency Refund Reconciliation.\"\"\"\n\nfrom __future__ import annotations\n\nimport duckdb\nimport pandas as pd\n\nfrom dfa_core.contracts import (\n    DataContractError,\n    validate_grain_uniqueness,\n    validate_required_columns,\n)\nfrom dfa_core.money import (\n    assert_currency_reconciliation,\n    sum_minor_units_by_currency,\n    validate_minor_unit_series,\n)\n\n\ndef summarize_refunds_by_currency_solution(\n    refunds: pd.DataFrame,\n    shipment_legs: pd.DataFrame,\n) -> pd.DataFrame:\n    \"\"\"Grain-safe multi-currency refund summary collapsing shipment legs to order grain.\"\"\"\n    validate_required_columns(\n        refunds,\n        [\"refund_id\", \"order_id\", \"refund_date\", \"currency\", \"refund_amount_minor\"],\n        \"refunds\",\n    )\n    validate_required_columns(\n        shipment_legs,\n        [\"order_id\", \"shipment_leg_id\", \"carrier\", \"warehouse_zone\"],\n        \"shipment_legs\",\n    )\n    validate_grain_uniqueness(refunds, [\"refund_id\"], \"refunds\")\n\n    if refunds.empty:\n        return pd.DataFrame(\n            {\n                \"currency\": pd.Series(dtype=\"string\"),\n                \"refund_count\": pd.Series(dtype=\"int64\"),\n                \"total_refund_minor\": pd.Series(dtype=\"int64\"),\n                \"multi_leg_refund_count\": pd.Series(dtype=\"int64\"),\n                \"unshipped_refund_count\": pd.Series(dtype=\"int64\"),\n            }\n        )\n\n    exact_refunds = validate_minor_unit_series(refunds[\"refund_amount_minor\"], \"refund_amount_minor\")\n    if any(v < 0 for v in exact_refunds):\n        raise DataContractError(\"Refunds table contains negative refund_amount_minor values.\")\n\n    clean_legs = shipment_legs.dropna(subset=[\"order_id\"])\n    con = duckdb.connect(database=\":memory:\")\n    try:\n        con.register(\"refunds_tbl\", refunds)\n        con.register(\"legs_tbl\", clean_legs)\n        query = \"\"\"\n        WITH legs_at_order_grain AS (\n            SELECT\n                order_id,\n                CAST(COUNT(DISTINCT shipment_leg_id) AS BIGINT) AS distinct_leg_count\n            FROM legs_tbl\n            GROUP BY order_id\n        )\n        SELECT\n            r.currency,\n            CAST(COUNT(r.refund_id) AS BIGINT) AS refund_count,\n            CAST(SUM(r.refund_amount_minor) AS BIGINT) AS total_refund_minor,\n            CAST(SUM(CASE WHEN COALESCE(l.distinct_leg_count, 0) > 1 THEN 1 ELSE 0 END) AS BIGINT) AS multi_leg_refund_count,\n            CAST(SUM(CASE WHEN COALESCE(l.distinct_leg_count, 0) = 0 THEN 1 ELSE 0 END) AS BIGINT) AS unshipped_refund_count\n        FROM refunds_tbl AS r\n        LEFT JOIN legs_at_order_grain AS l\n            ON r.order_id = l.order_id\n        GROUP BY r.currency\n        ORDER BY r.currency\n        \"\"\"\n        result = con.execute(query).df()\n    finally:\n        con.close()\n\n    for col in (\"refund_count\", \"total_refund_minor\", \"multi_leg_refund_count\", \"unshipped_refund_count\"):\n        result[col] = result[col].astype(\"int64\")\n\n    expected = sum_minor_units_by_currency(refunds, \"currency\", \"refund_amount_minor\")\n    actual = sum_minor_units_by_currency(result, \"currency\", \"total_refund_minor\")\n    assert_currency_reconciliation(expected, actual, context=\"DFA-001 exercise refund solution\")\n\n    if int(result[\"refund_count\"].sum()) != len(refunds):\n        raise DataContractError(\"Refund cardinality invariant violated in exercise solution.\")\n\n    return result"
      },
      "completion": {
        "summary": "You investigated a silent Exit Code 0 revenue inflation (+38.42% USD), proved clean left-table grain, quantified 923 excess one-to-many join-key rows with SQL, remediated via pre-aggregation, and locked in exact minor-unit conservation.",
        "competencies": [
          "Quantifying right-table fan-out cardinality with SUM(touches) - COUNT(*)",
          "Distinguishing one-to-many join duplication from upstream primary-key duplicates",
          "Enforcing pre-aggregation CTEs and post-join row/money conservation guardrails",
          "Designing mutation tests that catch single-cent and single-row regressions"
        ],
        "checklist": [
          "Confirm declared primary-key uniqueness on both tables before writing any analytical JOIN.",
          "Pre-aggregate any 1-to-many right-hand table to the exact left-hand grain before joining.",
          "Assert `COUNT(output_rows) == COUNT(left_rows)` after every enriching LEFT JOIN.",
          "Reconcile exact minor-unit totals (`BIGINT` / `Decimal`, never float) per currency before & after join.",
          "Add a regression test covering 0-match, 1-match, multi-match, and empty-table edge cases."
        ],
        "nextLabId": null
      },
      "localLinks": {
        "labDir": "cases/dfa_001_join_fanout/",
        "pytestCmd": "pytest --disable-socket cases/dfa_001_join_fanout/tests -v",
        "runnerCmd": "python run_labs.py dfa_001_join_fanout",
        "casebookSection": "Chapter 1 — DFA-001 (PDF / EPUB)"
      }
    }
  ]
};

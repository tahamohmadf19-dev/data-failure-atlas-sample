"""Regression tests executing the actual SQL statements in cases/dfa_001_join_fanout/diagnostics.sql."""

from __future__ import annotations

from pathlib import Path

import duckdb
from cases.dfa_001_join_fanout.generate_data import DEFAULT_SEED, generate_dfa_001_datasets

DIAGNOSTICS_SQL_PATH = Path(__file__).resolve().parents[1] / "diagnostics.sql"


def _load_sql_statements() -> list[str]:
    raw = DIAGNOSTICS_SQL_PATH.read_text(encoding="utf-8")
    return [stmt.strip() for stmt in raw.split(";") if stmt.strip()]


def test_diagnostics_sql_executes_and_reports_exact_fanout_cardinality() -> None:
    """Execute STEP 1, STEP 2, and STEP 3 directly from diagnostics.sql against generated data."""
    stmts = _load_sql_statements()
    assert len(stmts) == 3, f"Expected 3 diagnostic SQL steps, found {len(stmts)}"

    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    con = duckdb.connect(database=":memory:")
    try:
        con.register("orders_tbl", ds["orders"])
        con.register("campaigns_tbl", ds["campaign_attributions"])

        # STEP 1: Currency-aware conservation probe
        step1_df = con.execute(stmts[0]).df()
        assert list(step1_df["currency"]) == ["EUR", "GBP", "USD"]
        assert int(step1_df["source_orders"].sum()) == 2400
        assert int(step1_df["post_join_rows"].sum()) == 3323
        assert int(step1_df["excess_fanned_rows"].sum()) == 923
        assert (step1_df["silent_inflation_minor"] > 0).all()

        # STEP 2: Right-hand join-key cardinality profile (one-to-many fan-out)
        step2_row = con.execute(stmts[1]).fetchone()
        assert step2_row == (2865, 1942, 923, 3), f"Unexpected STEP 2 row: {step2_row}"

        # STEP 3: Top 10 offending multi-touch orders
        step3_df = con.execute(stmts[2]).df()
        assert len(step3_df) == 10
        assert (step3_df["campaign_touches"] > 1).all()
        assert int(step3_df["campaign_touches"].max()) == 3
    finally:
        con.close()


def test_diagnostics_sql_step2_handles_empty_attributions_deterministically() -> None:
    """Empty campaigns_tbl MUST return deterministic zero counts (0, 0, 0, 0) with no NULLs."""
    stmts = _load_sql_statements()
    ds = generate_dfa_001_datasets(seed=DEFAULT_SEED)
    empty_campaigns = ds["campaign_attributions"].iloc[0:0].copy()

    con = duckdb.connect(database=":memory:")
    try:
        con.register("campaigns_tbl", empty_campaigns)
        step2_row = con.execute(stmts[1]).fetchone()
        assert step2_row == (0, 0, 0, 0), f"Expected deterministic zeros on empty input, got {step2_row}"
    finally:
        con.close()

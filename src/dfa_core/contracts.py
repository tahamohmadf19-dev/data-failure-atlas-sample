"""Formal data contracts, semantic reproducibility digests, and logging utilities."""

from __future__ import annotations

import hashlib
import json
import logging
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any, Literal

import numpy as np
import pandas as pd
from pydantic import BaseModel, ConfigDict, Field


class DataContractError(ValueError):
    """Raised when a table violates its declared schema, grain, or business invariant."""


class GrainViolationError(DataContractError):
    """Raised when a table violates primary-key uniqueness or non-null grain constraints."""


class TableContractSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    grain: str
    primary_key: list[str]
    schema_columns: dict[str, str] = Field(alias="schema")


class SyntheticDataSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    generator: str
    random_seed: int
    tables: list[TableContractSpec]


class CompetencySpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    roles: list[str]
    level: str
    skills: list[str]


class ContextSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    domain: str
    stack: list[str]


class EntrypointSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    entrypoint: str
    failure_mode: str | None = None
    pattern: str | None = None


class ExerciseSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    file: str
    prompt: str


class SolutionSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    file: str
    test_file: str


class LicensingSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    python: str
    code_license: str
    content_license: str


class CaseMetadata(BaseModel):
    """Canonical metadata model validated for every DFA case."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    case_id: str = Field(pattern=r"^DFA-[0-9]{3}$")
    slug: str = Field(pattern=r"^dfa_[0-9]{3}_[a-z0-9_]+$")
    case_title: str = Field(min_length=10)
    version: str = Field(pattern=r"^[0-9]+\.[0-9]+\.[0-9]+$")
    distribution_tier: Literal["public_sample", "commercial"]
    synthetic_data_notice: str = Field(min_length=20)
    target_competency: CompetencySpec
    engineering_context: ContextSpec
    problem_statement: str = Field(min_length=20)
    synthetic_input_data: SyntheticDataSpec
    data_grain_and_invariants: list[str]
    expected_correct_behavior: str = Field(min_length=15)
    reproducible_failure: EntrypointSpec
    observable_symptoms: list[str]
    diagnostic_process: list[str]
    root_cause: str = Field(min_length=20)
    corrected_implementation: EntrypointSpec
    automated_test_cases: list[str]
    prevention_strategy: list[str]
    engineering_trade_offs: list[str]
    practical_exercise: ExerciseSpec
    verified_solution: SolutionSpec
    references: list[str]
    software_compatibility_and_licensing: LicensingSpec


class MetricsSnapshot(BaseModel):
    """Machine-generated execution snapshot derived strictly from executed pipelines."""

    model_config = ConfigDict(extra="forbid")

    case_id: str = Field(pattern=r"^DFA-[0-9]{3}$")
    slug: str
    random_seed: int
    generated_by: str
    dataset_semantic_digests: dict[str, str]
    broken_metrics: dict[str, Any]
    fixed_metrics: dict[str, Any]
    exercise_solution_metrics: dict[str, Any]
    invariants_broken_detected: bool
    invariants_fixed_passed: bool
    exercise_solution_passed: bool


def setup_logging(name: str = "dfa_core", level: int = logging.INFO) -> logging.Logger:
    """Return a consistently formatted standard-library logger."""
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler()
        formatter = logging.Formatter(
            fmt="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
            datefmt="%Y-%m-%dT%H:%M:%S",
        )
        handler.setFormatter(formatter)
        logger.addHandler(handler)
    logger.setLevel(level)
    return logger


def load_case_metadata(case_dir: Path) -> CaseMetadata:
    """Load and validate a case's canonical metadata file (case.json)."""
    meta_path = case_dir / "case.json"
    if not meta_path.exists():
        raise FileNotFoundError(f"Case metadata not found: {meta_path}")
    raw = json.loads(meta_path.read_text(encoding="utf-8"))
    return CaseMetadata.model_validate(raw)


def _normalize_cell(val: Any) -> Any:
    """Convert cell values into canonical cross-OS JSON primitives for semantic hashing."""
    if val is None:
        return None
    if isinstance(val, (pd.Timestamp, datetime)):
        return val.isoformat()
    if isinstance(val, date):
        return val.isoformat()
    if isinstance(val, Decimal):
        return str(val)
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating, float)):
        if np.isnan(val):
            return "__NAN__"
        return f"{float(val):.12g}"
    if isinstance(val, (np.bool_, bool)):
        return bool(val)
    try:
        if pd.isna(val):
            return None
    except (TypeError, ValueError):
        pass
    return str(val) if not isinstance(val, (int, str)) else val


def semantic_dataframe_digest(
    df: pd.DataFrame,
    sort_by: list[str] | None = None,
) -> str:
    """Compute a deterministic cross-OS semantic SHA-256 digest of a DataFrame.

    Decouples semantic data reproducibility (schema + sorted canonical row values)
    from binary file serialization metadata (Parquet footer versions, CRLF/LF).
    """
    hasher = hashlib.sha256()
    schema_header = [
        {"name": str(col), "dtype_kind": str(df[col].dtype)}
        for col in df.columns
    ]
    hasher.update(
        (json.dumps({"columns": schema_header, "row_count": int(len(df))}, sort_keys=True) + "\n")
        .encode("utf-8")
    )

    if df.empty:
        return hasher.hexdigest()

    working = df.copy()
    if sort_by:
        working = working.sort_values(by=sort_by, kind="mergesort", na_position="last")
        rows_iter = (
            [_normalize_cell(v) for v in row]
            for row in working.itertuples(index=False, name=None)
        )
        for row_vals in rows_iter:
            line = json.dumps(row_vals, ensure_ascii=True, separators=(",", ":")) + "\n"
            hasher.update(line.encode("utf-8"))
    else:
        canonical_lines = sorted(
            json.dumps(
                [_normalize_cell(v) for v in row],
                ensure_ascii=True,
                separators=(",", ":"),
            )
            for row in working.itertuples(index=False, name=None)
        )
        for line in canonical_lines:
            hasher.update((line + "\n").encode("utf-8"))

    return hasher.hexdigest()


def validate_required_columns(
    df: pd.DataFrame,
    required_columns: list[str],
    table_name: str,
) -> None:
    """Assert that every required column is present in the DataFrame."""
    missing = [col for col in required_columns if col not in df.columns]
    if missing:
        raise DataContractError(
            f"Table {table_name!r} missing required columns: {missing}"
        )


def validate_grain_uniqueness(
    df: pd.DataFrame,
    primary_key: list[str],
    table_name: str,
) -> None:
    """Assert non-null uniqueness on declared primary key columns (handles empty tables)."""
    validate_required_columns(df, primary_key, table_name)
    if df.empty:
        return
    null_counts = {col: int(df[col].isna().sum()) for col in primary_key if df[col].isna().any()}
    if null_counts:
        raise GrainViolationError(
            f"Table {table_name!r} contains NULL values in primary key columns: {null_counts}"
        )
    dup_mask = df.duplicated(subset=primary_key, keep=False)
    if dup_mask.any():
        dup_rows = int(dup_mask.sum())
        sample_keys = df.loc[dup_mask, primary_key].head(3).to_dict(orient="records")
        raise GrainViolationError(
            f"Table {table_name!r} violates grain uniqueness on {primary_key}: "
            f"{dup_rows} duplicate rows found (sample={sample_keys})"
        )

"""Exact monetary arithmetic and currency-aware reconciliation helpers.

All financial computations in Data Failure Atlas use exact integer minor currency
units (e.g., cents for USD/EUR/GBP) or ``decimal.Decimal`` with zero floating-point
approximation tolerance and zero silent truncation or coercion.
"""

from __future__ import annotations

from collections.abc import Mapping
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Final

import numpy as np
import pandas as pd

SUPPORTED_CURRENCY_EXPONENTS: Final[dict[str, int]] = {
    "USD": 2,
    "EUR": 2,
    "GBP": 2,
    "CAD": 2,
    "JPY": 0,
    "JOD": 3,
}


class MoneyTypeError(TypeError):
    """Raised when non-integral or unsupported types are passed to exact monetary functions."""


class CurrencyReconciliationError(ValueError):
    """Raised when currency-aware exact totals fail to reconcile."""


def require_exact_minor_units(value: object, field_name: str = "amount_cents") -> int:
    """Validate that a monetary value is an exact integer (Python int or NumPy integer).

    Explicitly rejects booleans, floats, fractional or integral Decimal instances,
    numeric strings, nulls, and any other non-integer scalar without silent coercion.
    """
    if isinstance(value, (bool, np.bool_)):
        raise MoneyTypeError(
            f"{field_name} must be an exact int in minor currency units (booleans prohibited), "
            f"got {type(value).__name__}: {value!r}"
        )
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, Decimal):
        raise MoneyTypeError(
            f"{field_name} must be an exact integer in minor currency units, not Decimal ({value!r}); "
            "convert major-unit Decimal values explicitly via decimal_to_minor_units()."
        )
    raise MoneyTypeError(
        f"{field_name} must be an exact int in minor currency units, "
        f"got {type(value).__name__}: {value!r}"
    )


def validate_minor_unit_series(series: pd.Series, field_name: str = "amount_minor") -> list[int]:
    """Validate every value in a monetary Series is a non-null exact integer minor unit.

    Rejects float dtypes, bool dtypes, string dtypes, nulls/NaN/pd.NA, and object-dtype
    elements containing Decimal, float, bool, or numeric strings before aggregation.
    Returns exact Python ``int`` values preserving arbitrary precision for large integers.
    """
    if pd.api.types.is_bool_dtype(series.dtype):
        raise MoneyTypeError(
            f"Column {field_name!r} has boolean dtype {series.dtype}; "
            "exact integer minor units are required."
        )
    if pd.api.types.is_float_dtype(series.dtype):
        raise MoneyTypeError(
            f"Column {field_name!r} has floating-point dtype {series.dtype}; "
            "exact integer minor units are required."
        )
    if isinstance(series.dtype, pd.StringDtype):
        raise MoneyTypeError(
            f"Column {field_name!r} has string dtype {series.dtype}; "
            "exact integer minor units are required."
        )
    if series.empty:
        return []
    if series.isna().any():
        raise ValueError(f"Null monetary values detected in column {field_name!r}.")

    validated: list[int] = []
    for idx, val in enumerate(series.tolist()):
        if val is None or (not isinstance(val, (int, np.integer, Decimal, str, bool, np.bool_)) and pd.isna(val)):
            raise ValueError(f"Null monetary value detected in column {field_name!r} at index {idx}.")
        validated.append(require_exact_minor_units(val, field_name=f"{field_name}[{idx}]"))
    return validated


def decimal_to_minor_units(value: str | Decimal | int | np.integer, currency: str = "USD") -> int:
    """Convert an exact Decimal/string/int major-unit amount to minor currency units.

    Rejects floats and booleans explicitly to prevent IEEE-754 binary representation drift.
    """
    if isinstance(value, (float, bool, np.floating, np.bool_)):
        raise MoneyTypeError(f"Floats and booleans are prohibited for money: {value!r}")
    if currency not in SUPPORTED_CURRENCY_EXPONENTS:
        raise ValueError(f"Unsupported currency code: {currency!r}")
    exponent = SUPPORTED_CURRENCY_EXPONENTS[currency]
    scale = Decimal(10) ** exponent
    try:
        dec = (
            value
            if isinstance(value, Decimal)
            else Decimal(int(value))
            if isinstance(value, (int, np.integer))
            else Decimal(str(value).strip())
        )
    except InvalidOperation as exc:
        raise ValueError(f"Invalid decimal monetary value: {value!r}") from exc
    if not dec.is_finite():
        raise ValueError(f"Non-finite monetary value prohibited: {value!r}")
    scaled = (dec * scale).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return int(scaled)


def format_minor_units(amount_minor: int, currency: str = "USD") -> str:
    """Format exact integer minor units into a canonical currency string without floats."""
    exact_val = require_exact_minor_units(amount_minor)
    if currency not in SUPPORTED_CURRENCY_EXPONENTS:
        raise ValueError(f"Unsupported currency code: {currency!r}")
    exp = SUPPORTED_CURRENCY_EXPONENTS[currency]
    sign = "-" if exact_val < 0 else ""
    abs_val = abs(exact_val)
    if exp == 0:
        return f"{currency} {sign}{abs_val:,}"
    divisor = 10**exp
    major, minor = divmod(abs_val, divisor)
    return f"{currency} {sign}{major:,}.{minor:0{exp}d}"


def sum_minor_units_by_currency(
    df: pd.DataFrame,
    currency_col: str,
    amount_col: str,
) -> dict[str, int]:
    """Compute exact integer minor-unit sums grouped by currency code.

    Validates every element in ``amount_col`` strictly as an exact non-null integer
    (Python ``int`` or NumPy integer) before aggregation, rejecting fractional/integral
    ``Decimal``, object-dtype floats, booleans, numeric strings, and nulls without
    silent coercion or truncation.
    """
    if currency_col not in df.columns or amount_col not in df.columns:
        raise ValueError(
            f"Missing required columns {currency_col!r}/{amount_col!r} in DataFrame "
            f"with columns {list(df.columns)}"
        )
    if df.empty:
        return {}
    if df[currency_col].isna().any():
        raise ValueError(f"Null currency values detected in column {currency_col!r}.")

    exact_amounts = validate_minor_unit_series(df[amount_col], field_name=amount_col)
    currencies = df[currency_col].tolist()

    totals: dict[str, int] = {}
    for cur_raw, amt in zip(currencies, exact_amounts, strict=True):
        code = str(cur_raw)
        if code not in SUPPORTED_CURRENCY_EXPONENTS:
            raise ValueError(f"Unsupported currency code in dataset: {code!r}")
        totals[code] = totals.get(code, 0) + amt

    return dict(sorted(totals.items()))


def assert_currency_reconciliation(
    expected: Mapping[str, int],
    actual: Mapping[str, int],
    context: str = "reconciliation",
) -> None:
    """Assert exact zero-tolerance currency-by-currency reconciliation."""
    expected_clean = {k: require_exact_minor_units(v, f"expected[{k}]") for k, v in expected.items()}
    actual_clean = {k: require_exact_minor_units(v, f"actual[{k}]") for k, v in actual.items()}
    if expected_clean != actual_clean:
        all_currencies = sorted(set(expected_clean) | set(actual_clean))
        diffs = {
            c: actual_clean.get(c, 0) - expected_clean.get(c, 0)
            for c in all_currencies
            if actual_clean.get(c, 0) != expected_clean.get(c, 0)
        }
        raise CurrencyReconciliationError(
            f"Exact currency reconciliation failed ({context}): "
            f"expected={expected_clean}, actual={actual_clean}, delta_minor_units={diffs}"
        )

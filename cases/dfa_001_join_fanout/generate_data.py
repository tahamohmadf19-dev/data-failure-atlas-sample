"""Deterministic synthetic dataset generator for DFA-001 (Join Fan-Out).

Generates multi-currency orders (exact BIGINT minor units), non-unique marketing
campaign attributions, and exercise datasets (refunds + multi-leg shipments).
"""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

from dfa_core.contracts import semantic_dataframe_digest, validate_grain_uniqueness

DEFAULT_SEED = 20260101


def generate_dfa_001_datasets(
    seed: int = DEFAULT_SEED,
    n_orders: int = 2400,
    n_refunds: int = 450,
) -> dict[str, pd.DataFrame]:
    """Generate deterministic synthetic DataFrames for DFA-001 main lab and exercise."""
    rng = np.random.default_rng(seed)

    base_date = date(2026, 3, 1)
    day_offsets = rng.integers(0, 30, size=n_orders)
    order_dates = [base_date + timedelta(days=int(d)) for d in day_offsets]
    currencies = rng.choice(["USD", "EUR", "GBP"], size=n_orders, p=[0.60, 0.25, 0.15])
    # Exact minor units (cents/pence): $15.00 to $450.00
    amounts_minor = rng.integers(1500, 45001, size=n_orders, dtype=np.int64)
    order_ids = [f"ORD-{i + 1:06d}" for i in range(n_orders)]

    orders = pd.DataFrame(
        {
            "order_id": pd.Series(order_ids, dtype="string"),
            "order_date": pd.to_datetime(order_dates).date,
            "currency": pd.Series(currencies, dtype="string"),
            "net_amount_minor": pd.Series(amounts_minor, dtype="int64"),
        }
    )
    validate_grain_uniqueness(orders, ["order_id"], "orders")

    # Campaign attributions:
    # ~20% organic (0 rows - unmatched on LEFT JOIN)
    # ~52% single-touch (1 row)
    # ~20% dual-touch overlapping campaigns (2 rows -> 2x fan-out!)
    # ~8% triple-touch overlapping campaigns (3 rows -> 3x fan-out!)
    touch_counts = rng.choice([0, 1, 2, 3], size=n_orders, p=[0.20, 0.52, 0.20, 0.08])
    channels = ["paid_search", "email_promo", "affiliate_coupon", "partner_referral"]
    campaign_rows: list[dict[str, object]] = []
    for oid, count in zip(order_ids, touch_counts, strict=True):
        c_int = int(count)
        if c_int == 0:
            continue
        chosen_channels = rng.choice(channels, size=c_int, replace=False)
        base_bps = 10000 // c_int
        remainder_bps = 10000 - base_bps * c_int
        for idx, ch in enumerate(chosen_channels):
            campaign_rows.append(
                {
                    "order_id": oid,
                    "campaign_id": f"CMP-{str(ch)[:3].upper()}-{idx + 1:02d}",
                    "channel": str(ch),
                    "touch_weight_bps": base_bps + (remainder_bps if idx == 0 else 0),
                }
            )

    campaign_attributions = pd.DataFrame(
        {
            "order_id": pd.Series([str(r["order_id"]) for r in campaign_rows], dtype="string"),
            "campaign_id": pd.Series([str(r["campaign_id"]) for r in campaign_rows], dtype="string"),
            "channel": pd.Series([str(r["channel"]) for r in campaign_rows], dtype="string"),
            "touch_weight_bps": pd.Series([int(str(r["touch_weight_bps"])) for r in campaign_rows], dtype="int64"),
        }
    )
    validate_grain_uniqueness(
        campaign_attributions, ["order_id", "campaign_id"], "campaign_attributions"
    )

    # Exercise dataset: refunds joined to multi-leg shipments (split packages)
    refund_indices = rng.choice(n_orders, size=n_refunds, replace=False)
    refund_rows: list[dict[str, object]] = []
    shipment_rows: list[dict[str, object]] = []
    carriers = ["NORTH_EXPRESS", "CONTINENT_POST", "RAPID_FREIGHT"]
    for idx_num, ord_idx in enumerate(sorted(int(i) for i in refund_indices)):
        order_row = orders.iloc[ord_idx]
        ref_id = f"REF-{idx_num + 1:05d}"
        # Partial or full refund in exact minor units
        orig_amt = int(order_row["net_amount_minor"])
        ref_amt = int(rng.integers(max(500, orig_amt // 4), orig_amt + 1))
        refund_rows.append(
            {
                "refund_id": ref_id,
                "order_id": str(order_row["order_id"]),
                "refund_date": order_row["order_date"] + timedelta(days=int(rng.integers(1, 10))),
                "currency": str(order_row["currency"]),
                "refund_amount_minor": ref_amt,
            }
        )
        # 15% digital/no-shipment (0 legs), 55% single-leg, 30% split multi-leg (2-3 legs)
        n_legs = int(rng.choice([0, 1, 2, 3], p=[0.15, 0.55, 0.22, 0.08]))
        for leg in range(n_legs):
            shipment_rows.append(
                {
                    "order_id": str(order_row["order_id"]),
                    "shipment_leg_id": f"LEG-{str(order_row['order_id'])}-{leg + 1}",
                    "carrier": str(rng.choice(carriers)),
                    "warehouse_zone": f"ZONE-{(leg % 3) + 1}",
                }
            )

    refunds = pd.DataFrame(
        {
            "refund_id": pd.Series([str(r["refund_id"]) for r in refund_rows], dtype="string"),
            "order_id": pd.Series([str(r["order_id"]) for r in refund_rows], dtype="string"),
            "refund_date": [r["refund_date"] for r in refund_rows],
            "currency": pd.Series([str(r["currency"]) for r in refund_rows], dtype="string"),
            "refund_amount_minor": pd.Series(
                [int(str(r["refund_amount_minor"])) for r in refund_rows], dtype="int64"
            ),
        }
    )
    validate_grain_uniqueness(refunds, ["refund_id"], "refunds")

    shipment_legs = pd.DataFrame(
        {
            "order_id": pd.Series([str(r["order_id"]) for r in shipment_rows], dtype="string"),
            "shipment_leg_id": pd.Series(
                [str(r["shipment_leg_id"]) for r in shipment_rows], dtype="string"
            ),
            "carrier": pd.Series([str(r["carrier"]) for r in shipment_rows], dtype="string"),
            "warehouse_zone": pd.Series(
                [str(r["warehouse_zone"]) for r in shipment_rows], dtype="string"
            ),
        }
    )
    validate_grain_uniqueness(shipment_legs, ["shipment_leg_id"], "shipment_legs")

    return {
        "orders": orders,
        "campaign_attributions": campaign_attributions,
        "refunds": refunds,
        "shipment_legs": shipment_legs,
    }


def write_dfa_001_datasets(data_dir: Path, seed: int = DEFAULT_SEED) -> dict[str, str]:
    """Generate and persist DFA-001 synthetic tables as Parquet, returning semantic digests."""
    data_dir.mkdir(parents=True, exist_ok=True)
    datasets = generate_dfa_001_datasets(seed=seed)
    sort_keys = {
        "orders": ["order_id"],
        "campaign_attributions": ["order_id", "campaign_id"],
        "refunds": ["refund_id"],
        "shipment_legs": ["shipment_leg_id"],
    }
    digests: dict[str, str] = {}
    for name, df in datasets.items():
        df.to_parquet(data_dir / f"{name}.parquet", index=False)
        digests[name] = semantic_dataframe_digest(df, sort_by=sort_keys[name])
    return digests


if __name__ == "__main__":
    out_dir = Path(__file__).resolve().parent / "data"
    result_digests = write_dfa_001_datasets(out_dir)
    for tbl, dig in result_digests.items():
        print(f"{tbl}: {dig}")

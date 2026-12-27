# Data Failure Atlas — Free Public Sample (`DFA-001`, v1.1.0-rc1)

**Silent One-to-Many Join Fan-Out & Currency-Aware Revenue Inflation**

> **Synthetic Data Notice:** 100% deterministic synthetic e-commerce dataset (`orders.parquet`, `campaign_attributions.parquet`, `refunds.parquet`, `shipment_legs.parquet`). Zero confidential company or personal data.

## Try Instantly Without Installing Python (Offline Interactive Demo)
Open `demo/index.html` directly in any modern web browser (`file://`) to walk through all 7 forensic stages of Case `DFA-001` (*Incident Brief -> Investigation -> Diagnosis -> Remediation -> Verification -> Independent Challenge -> Completion*), inspect real Parquet rows and precomputed DuckDB SQL outputs (`2865` attribution rows, `1942` distinct attributed orders, `923` excess join-key rows, max `3` touches), and review the broken-vs-fixed code diff.

You can also read the complete 11-page chapter in `dfa-001-sample.pdf`.

## Run the Executable Python & DuckDB Laboratory Offline (Recommended: Verified Python 3.12)
Empirically verified on **Windows 11 (`Python 3.12.10`)** and **Linux Debian 13 (`Python 3.12.16`)** using the exact `==` locked `requirements.txt` bundled in this repository. *(Do **not** run unlocked `uv sync` inside this unpacked sample; Python `3.11`, `3.13`, and `macOS` remain untested locally.)*

```bash
# 1. One-time online installation of exact locked packages (Python 3.12)
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt

# 2. Execute all 17 automated DFA-001 checks 100% offline (sockets disabled):
pytest --disable-socket -v

# 3. Regenerate & verify DFA-001 synthetic fixtures and semantic digests offline:
python run_labs.py --all
```

## What This Sample Proves
- `broken_pipeline.py` exits with status code `0` while silently inflating USD revenue by `+USD 133,970.47` (`+38.42%`) across `923` excess join-key rows.
- `diagnostics.sql` isolates clean left-table grain (`2,400` orders, `0` duplicates) and exact right-table fan-out cardinality (`2,865` rows / `1,942` orders / `923` excess / max `3` touches).
- `fixed_pipeline.py` pre-aggregates attributions to `order_id` grain before joining, validates exact integer minor units (`BIGINT` cents/pence — rejecting `Decimal`, floats, booleans, strings, and nulls), and enforces exact `0`-cent conservation across USD, EUR, and GBP.
- `tests/` verifies data integrity, `diagnostics.sql` execution (including empty-table handling), 4-class edge cases, defect-reintroduction mutation guardrails, and the independent multi-leg refund exercise.

## Full Commercial Edition
The complete five-lab commercial **Data Failure Atlas Training Kit** adds four additional failure laboratories (Temporal ML Leakage with 14-day delayed labels, Non-Idempotent CDC Replay, Silent Schema Drift & Float64 18-Digit ID Truncation, and 25-Hour DST Timezone Skew), the complete 5-lab Offline Interactive Incident Studio, 56-page PDF/EPUB Casebook, and printable Playbooks under separate commercial single-buyer licenses.

- [View the full training kit on Gumroad](https://tahamo51.gumroad.com/l/data-failure-atlas?utm_source=github&utm_medium=sample_readme&utm_campaign=dfa_sample) — review the current price, included files and license before buying.
- [Explore the product page](https://offline-engineering-hub.pages.dev/products/data-failure-atlas/index.html?utm_source=github&utm_medium=sample_readme&utm_campaign=dfa_sample).

The public sample remains free. The commercial kit is a separate purchase; it is not required to run this repository's sample lab.

## Licensing (Public Sample Only)
- **Code (`cases/dfa_001_join_fanout/**`, `src/dfa_core/**`, `run_labs.py`):** Standard OSI MIT License (`LICENSE-SAMPLE-CODE`).
- **Sample Narrative, PDF & Demo Copy (`dfa-001-sample.pdf`, `demo/`):** Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 (`LICENSE-SAMPLE-CONTENT`).

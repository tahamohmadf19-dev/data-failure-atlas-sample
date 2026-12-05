# Supported Environments & Compatibility Policy

## Verified vs. Untested Platform & Python Combinations

Data Failure Atlas strictly distinguishes **empirically executed** OS + Python combinations from **untested** combinations. Refer to `COMPATIBILITY.json` in the release archive for exact machine-readable verification records.

### Verified Executed Combinations (`v1.1.0-rc1`)

| Environment | Python Version | Status | Verification Evidence |
| :--- | :---: | :---: | :--- |
| **Windows 11 (`NT 10.0.26300`, AMD64)** | `3.12.10` | **VERIFIED_EXECUTED** | Fresh isolated customer venv installed strictly from exact locked `requirements.txt` (`25` packages), followed by zero-network sandboxed `pytest --disable-socket` (`68` Lab ZIP tests + `17` Public Sample tests) and `python run_labs.py --all` |
| **Linux Debian 13 (`trixie`, `x86_64` `python:3.12-slim` Docker)** | `3.12.16` | **VERIFIED_EXECUTED** | Two-phase ephemeral Docker clean-room: online `pip install -r requirements.txt` (`24` customer packages + `pip`), followed by kernel-enforced `--network none` offline `pytest --disable-socket` (`68` Lab ZIP tests + `17` Public Sample tests) and `python run_labs.py --all` |

### Untested Combinations (Do Not Assume Verified Until Executed)

| Environment | Python Version | Status | Notes |
| :--- | :---: | :---: | :--- |
| **Windows / Linux (`x86_64` / AMD64)** | `3.11` / `3.13` | **UNTESTED_LOCALLY** | Covered by `requires-python = ">=3.11,<3.14"` and PEP 508 markers in locked `requirements.txt`, but **NOT** empirically executed in local release testing |
| **macOS (`arm64` / `x86_64`)** | `3.11` / `3.12` / `3.13` | **UNTESTED_LOCALLY** | Pure-Python/PyPI wheels with `tzdata` are designed for portability, but **NOT** executed on macOS hardware locally |

## Dependency Locking vs. Compatibility Bounds

- **Distributed Customer `requirements.txt` (Exact Locked Pins):** Exported directly from `uv.lock` with exact `==` versions for all direct and transitive customer packages plus PEP 508 platform/Python markers (`sys_platform == 'win32'`, `python_full_version`).
- **Authoring `pyproject.toml` (Compatibility Version Ranges):** Declares semantic version ranges (`duckdb>=1.1.0,<2.0.0`, `numpy>=1.26.0,<3.0.0`, `pandas>=2.2.0,<3.0.0`, `pyarrow>=15.0.0,<24.0.0`, `pydantic>=2.7.0,<3.0.0`, `pytest>=9.0.3,<10.0.0`, `pytest-socket>=0.7.0,<1.0.0`, `scikit-learn>=1.5.0,<2.0.0`, `tzdata>=2024.1`) used solely to resolve `uv.lock`. Version ranges are NOT exact pins; reproducible customer installations MUST use verified Python `3.12` with the exact locked `requirements.txt` (`pip install -r requirements.txt` or `uv pip install -r requirements.txt`), and MUST NOT run unlocked `uv sync` inside an unpacked customer archive.

## Long-Term Compatibility Horizon Note

Because upstream Python and PyPI libraries evolve over 18–36+ months, future Python versions (`3.14+`) or major library releases (`pandas 3.x`) may eventually require updated dependency resolution for fresh installations. The Casebook editions (PDF, EPUB, Static HTML) remain permanently readable and independent of runtime changes.

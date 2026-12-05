# Data Failure Atlas — Troubleshooting Guide

## Common Setup & Execution Questions

### 1. `ModuleNotFoundError: No module named 'cases'` or `'dfa_core'`
Run `pytest` or `python run_labs.py --all` from the **extracted laboratory root directory** (the folder containing `pyproject.toml`, `run_labs.py`, `cases/`, and `src/`). The bundled `pyproject.toml` configures `pythonpath = [".", "src"]` automatically for `pytest`, and `run_labs.py` adds `src/` automatically without requiring manual `PYTHONPATH` configuration.

### 2. `ZoneInfoNotFoundError` on Windows (Case `DFA-005`)
Windows does not include the IANA timezone database by default. Ensure `tzdata` from `requirements.txt` is installed inside your active virtual environment (`pip install tzdata`).

### 3. `pytest` Fails With `SocketBlockedError`
`pytest --disable-socket` intentionally blocks all outbound network access to prove offline execution. If you accidentally run `pip` or code that attempts external HTTP calls inside a test, `pytest-socket` blocks it immediately. All DFA laboratories require zero internet access after installation.

### 4. `pyarrow` or `duckdb` Wheel Fails on Python 3.14+
Check `SUPPORTED_ENVIRONMENTS.md` and `COMPATIBILITY.json`. This release (`v1.1.0-rc1`) declares Python compatibility bounds `>=3.11,<3.14` and ships exact `==` locked package versions in `requirements.txt` (empirically verified on Python `3.12.10` Windows 11 and Python `3.12.16` Linux Debian 13 Docker; Python `3.11`/`3.13` and macOS remain untested locally). Use Python `3.12` with `pip install -r requirements.txt` (or `uv pip install -r requirements.txt`) — never unlocked `uv sync` — for verified reproducibility.

### 5. Verifying Download Integrity
Verify every file against the included `MANIFEST.sha256` checksum file:
```bash
# Linux / macOS
sha256sum -c MANIFEST.sha256
# Windows PowerShell (compare individual file hash)
Get-FileHash dfa-lab-v1.1.0-rc1.zip -Algorithm SHA256
```

### 6. Reading Without Running Code
Every code diff, forensic SQL query, metric table, exercise prompt, and verified solution is printed directly in the Casebook (PDF, EPUB, and Offline HTML). You can study the complete methodology offline without installing Python.

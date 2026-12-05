"""Beginner-friendly root CLI runner for Data Failure Atlas offline laboratories.

Works directly from an unpacked customer Lab ZIP or Public Sample folder without
requiring manual PYTHONPATH configuration or editable package installation:

    python run_labs.py --all
    python run_labs.py dfa_001_join_fanout
"""

from __future__ import annotations

import sys
from pathlib import Path


def main(argv: list[str] | None = None) -> int:
    root = Path(__file__).resolve().parent
    src_dir = root / "src"
    for entry in (str(src_dir), str(root)):
        if entry not in sys.path:
            sys.path.insert(0, entry)

    from dfa_core.runner import main as runner_main

    return int(runner_main(argv))


if __name__ == "__main__":
    raise SystemExit(main())

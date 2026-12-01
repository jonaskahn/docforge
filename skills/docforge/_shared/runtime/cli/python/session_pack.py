#!/usr/bin/env python3
"""Launcher: delegates to runtime.session.python.session_pack."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent.parent))
from runtime.session.python.session_pack import main  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(main())

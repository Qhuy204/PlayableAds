"""Headless Chromium for your own Playwright scripts, with the same fallback qa.py, tune.py and capture.py use.

Playwright for Python looks for its own pinned build, which is often missing; this falls back to any installed
headless shell (Linux and macOS cache paths). In a diagnostic script:

    import sys; sys.path.insert(0, "<skill>/scripts")
    from browser import chromium
    with sync_playwright() as pw:
        b = chromium(pw)
"""
import glob
from pathlib import Path


def chromium(pw, **kw):
    try:
        return pw.chromium.launch(**kw)
    except Exception:
        caches = [Path.home() / "Library/Caches/ms-playwright", Path.home() / ".cache/ms-playwright"]
        exe = sorted(p for c in caches for p in glob.glob(str(c / "chromium_headless_shell-*/*/chrome-headless-shell")))
        if not exe:
            raise
        return pw.chromium.launch(executable_path=exe[-1], **kw)

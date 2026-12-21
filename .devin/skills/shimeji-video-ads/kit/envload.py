"""Secrets without hard-coded paths: process env first, then ./.env, then the file named by SHIMEJI_ENV."""
import os
from pathlib import Path

def load() -> dict:
    env = {}
    for p in (os.environ.get("SHIMEJI_ENV"), Path(__file__).resolve().parent / ".env"):
        if p and Path(p).is_file():
            for l in open(p, encoding="utf-8"):
                l = l.strip()
                if l and not l.startswith("#") and "=" in l:
                    k, v = l.split("=", 1); env.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    for k, v in os.environ.items():
        env[k] = v
    return env

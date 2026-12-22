"""Finds the Mooshi art kit on any machine: the KIT env var, else the shimeji-video-ads kit of this workspace."""
import os, sys
from pathlib import Path

REL = Path(".devin/skills/shimeji-video-ads/kit")


def find_kit() -> Path:
    env = os.environ.get("KIT")
    # Walk up from this file, so the template, a project and a shard copy all resolve.
    kits = [Path(env)] if env else [p / REL for p in Path(__file__).resolve().parents]
    for kit in kits:
        if (kit / "render_ad_diagonal.py").is_file():
            return kit.resolve()
    sys.exit(f"Art kit not found ({env or REL}). Set KIT to a folder that holds render_ad_diagonal.py.")

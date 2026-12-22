"""Picks the H.264 GPU encoder that really works on this machine. It never falls back to the CPU by itself.

  python encoder.py                      print the encoder this machine will use
  python encoder.py shrink IN OUT        re-encode a file that is over 15 MB (audio is copied)

ENCODER=<name> forces one of the encoders below. GPU=0 selects libx264: only when the user allows CPU encoding.
"""
from __future__ import annotations

import functools
import os
import subprocess
import sys

# name: (near-lossless flags for intermediate clips, extra flags for a bitrate-capped final file)
ENCODERS = {
    "h264_nvenc": (["-preset", "p5", "-rc", "constqp", "-qp", "16"], ["-preset", "p5", "-rc", "vbr"]),  # NVIDIA
    "h264_amf": (["-quality", "quality", "-rc", "cqp", "-qp_i", "16", "-qp_p", "16", "-qp_b", "16"],
                 ["-quality", "quality", "-rc", "vbr_peak"]),  # AMD
    "h264_qsv": (["-preset", "medium", "-global_quality", "16"], ["-preset", "medium"]),  # Intel
    "h264_videotoolbox": (["-b:v", "20M"], []),  # macOS
}
CPU = (["-preset", "veryfast", "-crf", "16"], ["-preset", "medium"])


def _error(name: str) -> str:
    """Empty when the encoder can write a few frames here. Being listed by ffmpeg does not prove that."""
    try:
        run = subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=black:s=720x1280:r=30",
             "-frames:v", "5", "-c:v", name, *ENCODERS[name][0], "-pix_fmt", "yuv420p", "-f", "null", "-"],
            capture_output=True, text=True, errors="replace", timeout=30)
    except subprocess.TimeoutExpired:
        return "no answer after 30 s"
    lines = run.stderr.strip().splitlines()
    return "" if run.returncode == 0 else (lines[0] if lines else f"exit code {run.returncode}")


@functools.lru_cache(maxsize=None)
def pick() -> str:
    if os.environ.get("GPU", "1") == "0":
        return "libx264"
    forced = os.environ.get("ENCODER")
    if forced and forced not in ENCODERS:
        sys.exit(f"ENCODER={forced} is not supported. Use one of: {', '.join(ENCODERS)}")
    errors = []
    for name in [forced] if forced else ENCODERS:
        error = _error(name)
        if not error:
            return name
        errors.append(f"  {name}: {error}")
    sys.exit("No working GPU encoder on this machine:\n" + "\n".join(errors)
             + "\nUpdate the GPU driver or ffmpeg. GPU=0 encodes on the CPU, only with the user's permission.")


def intermediate() -> list[str]:
    name = pick()
    return ["-c:v", name, *ENCODERS.get(name, CPU)[0]]


def final(rate: str = "4M", peak: str = "6M", buffer: str = "8M") -> list[str]:
    name = pick()
    return ["-c:v", name, *ENCODERS.get(name, CPU)[1], "-b:v", rate, "-maxrate", peak, "-bufsize", buffer]


if __name__ == "__main__":
    if sys.argv[1:2] == ["shrink"] and len(sys.argv) == 4:
        source, target = sys.argv[2:]
        if os.path.abspath(source) == os.path.abspath(target):
            sys.exit("OUT must be a different file from IN")
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", source, *final("3.4M", "5M", "7M"),
                        "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", target], check=True)
    elif len(sys.argv) > 1:
        sys.exit(__doc__)
    print(pick())

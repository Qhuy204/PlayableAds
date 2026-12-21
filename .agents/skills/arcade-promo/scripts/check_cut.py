"""Check a custom ad against the editor's delivery specs, independent of style."""
import argparse
from fractions import Fraction
import json
from pathlib import Path
import re
import subprocess


def check(path, size, fps, frames):
    raw = subprocess.check_output([
        'ffprobe', '-v', 'error', '-show_streams', '-of', 'json', str(path)])
    streams = json.loads(raw)['streams']
    video = next((s for s in streams if s['codec_type'] == 'video'), None)
    audio = next((s for s in streams if s['codec_type'] == 'audio'), None)
    if not video or not audio:
        raise ValueError('Expected video and audio streams')
    if (video['width'], video['height']) != size or Fraction(video['avg_frame_rate']) != fps:
        raise ValueError('Unexpected video dimensions or frame rate')
    for stream in (video, audio):
        if abs(float(stream['duration']) - frames / fps) > max(0.04, 1 / fps):
            raise ValueError(f"Unexpected {stream['codec_type']} duration")
    run = subprocess.run([
        'ffmpeg', '-nostdin', '-hide_banner', '-xerror', '-nostats', '-i', str(path),
        '-map', '0:v:0', '-map', '0:a:0', '-af', 'ebur128=peak=true',
        '-fps_mode', 'passthrough', '-progress', 'pipe:1', '-f', 'null', '-'
    ], capture_output=True, text=True, errors='replace', check=True)
    decoded = int(re.findall(r'^frame=(\d+)', run.stdout, re.M)[-1])
    if decoded != frames:
        raise ValueError(f'Expected {frames} frames, decoded {decoded}')
    peak = float(re.findall(r'Peak:\s+(\S+) dBFS', run.stderr)[-1])
    lufs = float(re.findall(r'I:\s+(\S+) LUFS', run.stderr)[-1])
    if peak >= 0 or peak == float('-inf'):
        raise ValueError(f'Check audio: true peak {peak} dBFS')
    return dict(file=str(path), frames=decoded, video=video['codec_name'],
                audio=audio['codec_name'], peak=peak, lufs=lufs)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('file', type=Path)
    parser.add_argument('--size', required=True, help='WIDTHxHEIGHT')
    parser.add_argument('--fps', type=Fraction, required=True)
    parser.add_argument('--frames', type=int, required=True)
    args = parser.parse_args()
    print(json.dumps(check(args.file, tuple(map(int, args.size.split('x'))),
                           args.fps, args.frames)))

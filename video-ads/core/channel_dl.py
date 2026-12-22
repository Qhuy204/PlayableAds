#!/usr/bin/env python
"""channel_dl.py - liệt kê / tải video, phụ đề, audio của 1 kênh hoặc 1 video (yt-dlp).

Hỗ trợ mọi nền tảng yt-dlp hỗ trợ: YouTube, TikTok, Douyin, Bilibili, Facebook,
Instagram, Xiaohongshu... (mức ổn định khác nhau, xem chú thích cuối file).

Ví dụ:
  # 1) Xem danh sách trước (không tải gì), lưu list.json + list.csv
  python video-ads/core/channel_dl.py https://www.youtube.com/@ngondendauu --mode list

  # 2) Chỉ lấy phụ đề (vi-orig) của top 5 video view cao nhất + gộp ra .txt
  python video-ads/core/channel_dl.py https://www.youtube.com/@ngondendauu --mode subs --top 5

  # 3) Tải video 1080p, mỗi đợt 20 video, nghỉ giữa các đợt
  python video-ads/core/channel_dl.py https://www.tiktok.com/@abc --mode video --min-views 100000

  # 4) Chỉ audio wav (để chạy transcribe)
  python video-ads/core/channel_dl.py <url> --mode audio --ids ID1 ID2

Mặc định lưu vào dist/ref/<tên_kênh>/ của workspace (git bỏ qua). Có
--download-archive theo từng chế độ nên chạy lại chỉ tải video mới. Gặp 429 / bot-check thì DỪNG, không thử lại liên tục.
"""
import argparse
import csv
import importlib.util
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "dist" / "ref"
BLOCK_PATTERNS = ("HTTP Error 429", "Too Many Requests", "Sign in to confirm",
                  "captcha", "CAPTCHA", "rate-limit", "rate limit")
NOISE = ("JavaScript runtime", "impersonat")


def die(msg, code=1):
    print(f"[!] {msg}", file=sys.stderr)
    sys.exit(code)


def ytdlp_bin():
    exe = shutil.which("yt-dlp")
    if exe:
        return [exe]
    if importlib.util.find_spec("yt_dlp"):
        return [sys.executable, "-m", "yt_dlp"]
    die('Không tìm thấy yt-dlp. Cài: python -m pip install -U "yt-dlp[default]"')


def channel_name(url: str) -> str:
    m = re.search(r"@([\w.\-]+)", url)
    if m:
        return m.group(1)
    m = re.search(r"(?:channel|user|c|space\.bilibili\.com)/([\w.\-]+)", url)
    if m:
        return m.group(1)
    return re.sub(r"[^\w\-]+", "_", url.split("//")[-1])[:40].strip("_")


def normalize_url(url: str) -> str:
    # kênh YouTube dạng @handle trơn -> /videos để ra video thay vì danh sách tab
    if "youtube.com/@" in url and not re.search(r"/(videos|shorts|streams|playlists|live)\b", url):
        return url.rstrip("/") + "/videos"
    return url


def common_args(a):
    # --no-playlist: link watch?v=...&list=... chỉ lấy đúng video đó
    args = ["--ignore-config", "--no-warnings", "--ignore-errors", "--no-playlist"]
    if shutil.which("node"):
        args += ["--js-runtimes", "node"]  # YouTube cần JS runtime, thiếu thì dễ 403
    if a.proxy:
        args += ["--proxy", a.proxy]
    if a.cookies_browser:
        args += ["--cookies-from-browser", a.cookies_browser]
    if a.cookies_file:
        args += ["--cookies", a.cookies_file]
    return args


def flatten(entries):
    for e in entries or []:
        if not e:
            continue
        if e.get("entries"):
            yield from flatten(e["entries"])
        else:
            yield e


def list_channel(a, url):
    cmd = ytdlp_bin() + ["--flat-playlist", "-J"] + common_args(a) + ["--", url]
    print("[list]", url)
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if not p.stdout.strip():
        die("Không lấy được danh sách:\n" + p.stderr[-800:])
    data = json.loads(p.stdout)
    if not data:
        die("yt-dlp không trả dữ liệu (tab không tồn tại?). Thử /shorts, /streams hoặc /playlists:\n"
            + p.stderr[-500:])
    items = []
    for e in flatten(data.get("entries") or [data]):
        vid = e.get("id")
        if not vid:
            continue
        items.append({
            "id": vid,
            "url": e.get("webpage_url") or e.get("url") or "",
            "title": e.get("title") or "",
            "views": e.get("view_count"),
            "duration": e.get("duration"),
            "upload_date": e.get("upload_date"),
        })
    return items


def make_url(item, url_hint):
    u = item["url"]
    if u.startswith("http"):
        return u
    if "youtube.com" in url_hint or "youtu.be" in url_hint:
        return f"https://www.youtube.com/watch?v={item['id']}"
    return u or item["id"]


def select(items, a):
    if a.ids:
        items = [i for i in items if i["id"] in set(a.ids)]
    if a.min_views:
        items = [i for i in items if (i["views"] or 0) >= a.min_views]
    if a.min_dur:
        items = [i for i in items if (i["duration"] or 0) >= a.min_dur]
    if a.max_dur:
        items = [i for i in items if i["duration"] and i["duration"] <= a.max_dur]
    if a.since:
        items = [i for i in items if (i["upload_date"] or "99999999") >= a.since]
    if a.sort == "views":
        items.sort(key=lambda i: i["views"] or 0, reverse=True)
    if a.top:
        items = items[: a.top]
    return items


def save_list(items, out: Path):
    out.mkdir(parents=True, exist_ok=True)
    (out / "list.json").write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding="utf-8")
    with open(out / "list.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(items[0].keys()) if items else ["id"])
        w.writeheader()
        w.writerows(items)


def fmt_dur(s):
    if not s:
        return "?"
    s = int(s)
    return f"{s//3600}:{s%3600//60:02d}:{s%60:02d}" if s >= 3600 else f"{s//60}:{s%60:02d}"


def print_table(items):
    print(f"{'#':>3} {'ID':<14} {'VIEW':>9} {'DÀI':>8}  TIÊU ĐỀ")
    for n, i in enumerate(items, 1):
        v = i["views"]
        print(f"{n:>3} {i['id']:<14} {(str(v) if v is not None else '?'):>9} "
              f"{fmt_dur(i['duration']):>8}  {i['title'][:70]}")


def mode_args(a, out: Path):
    # Audio có tên riêng: yt-dlp xoá file gốc sau khi tách tiếng, trùng tên là mất video đã tải.
    tmpl = str(out / ("%(id)s.audio.%(ext)s" if a.mode == "audio" else "%(id)s.%(ext)s"))
    args = ["-o", tmpl, "--download-archive", str(out / f"archive-{a.mode}.txt")]
    if a.mode == "subs":
        args += ["--skip-download", "--write-subs", "--write-auto-subs",
                 "--sub-langs", a.sub_langs, "--sub-format", "srt", "--convert-subs", "srt"]
    elif a.mode == "audio":
        args += ["-x", "--audio-format", "wav", "-f", "ba/b"]
    else:  # video
        h = a.quality
        args += ["-f", f"bv*[height<={h}]+ba/b[height<={h}]/b", "--merge-output-format", "mp4",
                 "--write-info-json"]
    return args


def run_batch(cmd):
    """Chạy yt-dlp, in output, trả (bị chặn 429/captcha, có lỗi)."""
    blocked = False
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         text=True, encoding="utf-8", errors="replace")
    for line in p.stdout:
        if any(n in line for n in NOISE):
            continue
        print(line.rstrip())
        if any(b in line for b in BLOCK_PATTERNS):
            blocked = True
            p.terminate()
            break
    p.wait()
    return blocked, p.returncode != 0


def srt_to_txt(srt: Path):
    lines, last = [], None
    for ln in srt.read_text(encoding="utf-8", errors="replace").splitlines():
        ln = ln.strip()
        if not ln or ln.isdigit() or "-->" in ln:
            continue
        ln = re.sub(r"<[^>]+>", "", ln)
        if ln and ln != last:
            lines.append(ln)
            last = ln
    srt.with_suffix(".txt").write_text("\n".join(lines), encoding="utf-8")


def main():
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("url")
    ap.add_argument("--mode", choices=["list", "subs", "video", "audio"], default="list")
    ap.add_argument("--out", help="thư mục đích (mặc định dist/ref/<tên_kênh>)")
    ap.add_argument("--top", type=int, help="lấy N video đầu sau khi lọc/sắp xếp")
    ap.add_argument("--sort", choices=["views", "none"], default="views")
    ap.add_argument("--min-views", type=int, default=0)
    ap.add_argument("--min-dur", type=int, default=0, help="giây")
    ap.add_argument("--max-dur", type=int, default=0, help="giây")
    ap.add_argument("--since", help="YYYYMMDD (chỉ có tác dụng nếu nền tảng trả ngày)")
    ap.add_argument("--ids", nargs="*", help="chỉ lấy các ID này")
    ap.add_argument("--quality", type=int, default=1080, help="chiều cao tối đa (video)")
    ap.add_argument("--sub-langs", default="vi-orig,vi", help="vd: vi-orig,vi hoặc en-orig")
    ap.add_argument("--batch", type=int, default=20, help="số video mỗi đợt")
    ap.add_argument("--batch-pause", type=int, default=60, help="giây nghỉ giữa các đợt")
    ap.add_argument("--sleep", type=int, default=5, help="nghỉ tối thiểu giữa video (s)")
    ap.add_argument("--max-sleep", type=int, default=15)
    ap.add_argument("--limit-rate", default="5M")
    ap.add_argument("--proxy")
    ap.add_argument("--cookies-browser", help="chrome|firefox|edge... (CHỈ dùng tài khoản phụ)")
    ap.add_argument("--cookies-file")
    ap.add_argument("--yes", action="store_true", help="không hỏi xác nhận trước khi tải")
    a = ap.parse_args()

    url = normalize_url(a.url)
    out = Path(a.out) if a.out else ROOT / channel_name(url)
    items = select(list_channel(a, url), a)
    if not items:
        die("Không có video nào sau khi lọc.")
    save_list(items, out)
    print_table(items)
    tot = sum(i["duration"] or 0 for i in items)
    print(f"\n{len(items)} video, tổng ~{fmt_dur(tot)} -> {out}")
    if a.mode == "list":
        return

    if not a.yes and a.mode in ("video", "audio"):
        try:
            answer = input("Tải các video trên? [y/N] ")
        except EOFError:  # không có người gõ phím (agent, script)
            die("Chưa tải gì. Xem danh sách trên rồi chạy lại với --yes.")
        if answer.strip().lower() != "y":
            return

    base = ytdlp_bin() + common_args(a) + mode_args(a, out)
    if a.mode != "subs":
        base += ["--limit-rate", a.limit_rate]
    base += ["--sleep-interval", str(a.sleep), "--max-sleep-interval", str(a.max_sleep)]

    failed = False
    for s in range(0, len(items), a.batch):
        chunk = items[s:s + a.batch]
        print(f"\n=== Đợt {s // a.batch + 1}: {len(chunk)} video ===")
        blocked, error = run_batch(base + ["--"] + [make_url(i, url) for i in chunk])
        failed |= error
        if blocked:
            die("Bị chặn (429/captcha/bot-check). DỪNG. Chờ vài giờ, hoặc đổi IP/proxy, "
                "rồi chạy lại - archive-*.txt sẽ bỏ qua video đã tải.", 2)
        if s + a.batch < len(items):
            print(f"Nghỉ {a.batch_pause}s ...")
            time.sleep(a.batch_pause)

    if a.mode == "subs":
        for f in out.glob("*.srt"):
            srt_to_txt(f)
        print(f"Đã gộp .txt (bỏ timestamp) cạnh từng .srt trong {out}")
    if failed:
        die("Có video tải lỗi, xem dòng ERROR ở trên. Chạy lại để tải tiếp phần còn thiếu.")
    print("Xong.")


if __name__ == "__main__":
    main()

# Ghi chú theo nền tảng (kinh nghiệm chung, chưa kiểm chứng hết):
#  - YouTube/Bilibili: ổn định. 1080p+ của Bilibili cần cookie.
#  - TikTok: hay captcha khi tải nhiều; thường không cần cookie.
#  - Facebook/Instagram/Douyin/Xiaohongshu: thường cần cookie, dễ lỗi khi tải cả kênh;
#    cookie = rủi ro cho tài khoản -> dùng tài khoản phụ.
#  - Video tải về để tham khảo. Chỉ đưa vào quảng cáo khi có quyền dùng footage đó.

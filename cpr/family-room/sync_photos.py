#!/usr/bin/env python3
"""Download Family Room photos from the public Drive folders.

Lists each folder with the keyless embedded folder view, recurses into
subfolders (each page is its own list, so a 50-file page does not hide a
child folder), and if a page already has 50 files also reads the Drive
folder page for any ids the embed left out. Writes JPEGs at most 1920px
wide and a manifest the TV page reads. Removes local files that left Drive.
"""
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pillow_heif = None

ROOT = Path(__file__).resolve().parent
MANIFEST = ROOT / "manifest.json"
# In-Store Marketing Screens copies. Candids includes subfolder
# "4th of July and Parade" (1n-cLuWLzTGPUo2KLdYwuH8ar2I-awvcX).
FOLDERS = {
    "candids": "1POgob5UUcdgk1_Xxs5nz_smfSwcAY1k1",
    "spotlight": "18z4hS2hI0Ttmv-Qx33ZFzLEupzUBPNdH",
}
UA = {"User-Agent": "Mozilla/5.0 (compatible; wpr-family-room-sync)"}
MAX_W = 1920
ENTRY_RE = re.compile(
    r'<div class="flip-entry" id="entry-([^"]+)"[^>]*>\s*<div class="flip-entry-info"><a href="([^"]+)"[^>]*>(.*?)</a>',
    re.S,
)


def fetch(url, timeout=90):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read(), resp.headers.get("Content-Type", "")


def list_embed(folder_id):
    data, _ = fetch("https://drive.google.com/embeddedfolderview?id=" + folder_id)
    html = data.decode("utf-8", "replace")
    if "flip-entries" not in html:
        raise RuntimeError("Drive listing did not look like a folder view: " + folder_id)
    files, folders = [], []
    for fid, href, block in ENTRY_RE.findall(html):
        title_m = re.search(r'class="flip-entry-title">([^<]*)', block)
        title = title_m.group(1) if title_m else ""
        if "/folders/" in href or "drive-sprite-folder" in block:
            folders.append(fid)
            continue
        is_image = bool(re.search(r"image/(jpeg|png|gif|webp|bmp|heic|heif)", block, re.I))
        is_image = is_image or bool(re.search(r"\.(jpe?g|png|gif|webp|bmp|heic|heif)\b", title, re.I))
        is_image = is_image or bool(re.search(r"(JPEG|PNG|GIF|WEBP|BMP) Image", block))
        if is_image:
            files.append(fid)
    return files, folders, html


def extra_ids(folder_id):
    try:
        data, _ = fetch("https://drive.google.com/drive/folders/" + folder_id)
    except Exception as exc:
        print("extra listing skipped:", exc)
        return []
    html = data.decode("utf-8", "replace")
    found, seen = [], set()
    for fid in re.findall(r'data-id="([0-9A-Za-z_-]{20,})"', html):
        if fid not in seen:
            seen.add(fid)
            found.append(fid)
    return found


def all_images(folder_id, seen_folders=None):
    if seen_folders is None:
        seen_folders = set()
    if folder_id in seen_folders:
        return []
    seen_folders.add(folder_id)
    files, folders, _ = list_embed(folder_id)
    print("folder", folder_id, "images", len(files), "subfolders", len(folders))
    if len(files) >= 50:
        known = set(files) | set(folders) | seen_folders
        for fid in extra_ids(folder_id):
            if fid not in known:
                files.append(fid)
                known.add(fid)
        if len(files) > 50:
            print("embed had 50 files; folder page added", len(files) - 50, "more ids to check")
    out = list(files)
    for child in folders:
        out.extend(all_images(child, seen_folders))
    # stable unique
    uniq = []
    have = set()
    for fid in out:
        if fid not in have:
            have.add(fid)
            uniq.append(fid)
    return uniq


def looks_like_image(data):
    if data[:3] == b"\xff\xd8\xff":
        return True
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return True
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return True
    if data[:4] == b"RIFF" and len(data) >= 12 and data[8:12] == b"WEBP":
        return True
    if len(data) >= 12 and data[4:8] == b"ftyp":
        brands = data[8:32]
        if any(b in brands for b in (
            b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1", b"heif", b"avif")):
            return True
    return False


def is_heif(data):
    return len(data) >= 12 and data[4:8] == b"ftyp" and any(
        b in data[8:64] for b in (b"heic", b"heix", b"heif", b"mif1", b"msf1", b"hevc"))


def download(fid):
    url = "https://drive.usercontent.google.com/download?id=%s&export=download&confirm=t" % fid
    last = None
    for _ in range(3):
        try:
            data, ctype = fetch(url)
        except Exception as exc:
            last = exc
            continue
        if looks_like_image(data):
            return data
        last = RuntimeError("not an image (%s, %d bytes)" % (ctype.split(";")[0], len(data)))
    raise last


def to_jpeg(data):
    im = Image.open(io.BytesIO(data))
    im = ImageOps.exif_transpose(im)
    if im.mode == "RGBA":
        bg = Image.new("RGB", im.size, (0, 0, 0))
        bg.paste(im, mask=im.split()[-1])
        im = bg
    elif im.mode != "RGB":
        im = im.convert("RGB")
    w, h = im.size
    if w > MAX_W:
        h = max(1, int(round(h * (MAX_W / float(w)))))
        w = MAX_W
        resample = getattr(getattr(Image, "Resampling", Image), "LANCZOS")
        im = im.resize((w, h), resample)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=85, optimize=True)
    return buf.getvalue()


def average_luminance(im):
    small = im.convert("RGB").resize((24, 24))
    data = small.tobytes()
    acc, n = 0.0, 0
    for i in range(0, len(data), 3):
        acc += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
        n += 1
    return round(acc / (n * 255.0), 3) if n else 0.4


def photo_record(path, rel, with_meta):
    """Width, height, focal point, and average luminance for the backdrop."""
    if not with_meta:
        return rel
    with Image.open(path) as im:
        w, h = im.size
        lum = average_luminance(im)
    if h > w * 1.05:
        fy = 0.30
    elif w < h * 1.15:
        fy = 0.34
    else:
        fy = 0.50
    return {"file": rel, "w": w, "h": h, "fx": 0.5, "fy": fy, "lum": lum}


def sync_kind(kind, folder_id, with_meta=False):
    dest = ROOT / "photos" / kind
    dest.mkdir(parents=True, exist_ok=True)
    ids = all_images(folder_id)
    if not ids:
        raise RuntimeError("no images listed for " + kind + "; refusing to wipe the folder")
    kept = []
    for fid in ids:
        safe = re.sub(r"[^0-9A-Za-z_-]", "", fid)
        if not safe:
            continue
        path = dest / (safe + ".jpg")
        rel = "photos/%s/%s.jpg" % (kind, safe)
        try:
            raw = download(fid)
            heif = is_heif(raw)
            jpeg = to_jpeg(raw)
            if heif:
                print("converted HEIF", fid, "to", path.name, len(jpeg))
        except Exception as exc:
            if path.exists():
                print("keep existing", path.name, "download failed:", exc)
                kept.append(photo_record(path, rel, with_meta))
            else:
                print("skip", fid, exc)
            continue
        if not path.exists() or path.read_bytes() != jpeg:
            tmp = path.with_suffix(".jpg.tmp")
            tmp.write_bytes(jpeg)
            tmp.replace(path)
            print("wrote", path.name, len(jpeg))
        kept.append(photo_record(path, rel, with_meta))
    def rel_of(item):
        return item if isinstance(item, str) else item["file"]
    keep_names = {Path(rel_of(item)).name for item in kept}
    for old in dest.glob("*.jpg"):
        if old.name not in keep_names:
            old.unlink()
            print("removed", old.name)
    kept.sort(key=rel_of)
    print(kind, len(kept))
    return kept


def meta_only():
    """Refresh width, height, and focal point from photos already on disk."""
    candids = []
    for path in sorted((ROOT / "photos" / "candids").glob("*.jpg")):
        candids.append(photo_record(path, "photos/candids/" + path.name, True))
    spotlight = [photo_record(p, "photos/spotlight/" + p.name, True) for p in sorted((ROOT / "photos" / "spotlight").glob("*.jpg"))]
    text = json.dumps({"candids": candids, "spotlight": spotlight}, indent=2) + "\n"
    if not MANIFEST.exists() or MANIFEST.read_text() != text:
        MANIFEST.write_text(text)
        print("manifest updated", len(candids), len(spotlight))
    else:
        print("manifest unchanged", len(candids), len(spotlight))


def main():
    if "--meta-only" in sys.argv:
        meta_only()
        return
    manifest = {
        "candids": sync_kind("candids", FOLDERS["candids"], True),
        "spotlight": sync_kind("spotlight", FOLDERS["spotlight"], True),
    }
    text = json.dumps(manifest, indent=2) + "\n"
    if not MANIFEST.exists() or MANIFEST.read_text() != text:
        MANIFEST.write_text(text)
        print("manifest updated")
    else:
        print("manifest unchanged")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("sync failed:", exc, file=sys.stderr)
        sys.exit(1)

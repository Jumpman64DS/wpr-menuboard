#!/usr/bin/env python3
"""Rebuild the WPR and CPR Marketing ad pools from the TV Ad Manager sheet and Drive folders.

The Drive folder a file lives in decides who plays it (Both Stores, Wentzville Only, or
Cottleville Only). Nothing in here treats FunZone, Wing Nite, or any other name as
store-locked. If the sheet or a folder cannot be read, or a tab has no data rows, this
exits without writing schedules or deleting the current ads.
"""
import csv
import io
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pillow_heif = None

ROOT = Path(__file__).resolve().parents[1]
SHEET_ID = "1KxI0vXzZNd9DsTnbP5AiXnbbcJjRIxTpRw7Poz6cj_8"
TABS = {"wpr": "Wentzville", "cpr": "Cottleville Marketing"}
FOLDERS = {
    "both": "1UvsDHN9c3IJbzu9tk7-lFlDruxcCP6Vt",
    "wpr": "1Gaem6ZoOe-jfl8EhpiGekSkuBc2xd7A1",
    "cpr": "1oShsntbgg-YDxgBVMr_8M2kL_uZ1E0o6",
}
FOLDER_LABEL = {"both": "Both Stores", "wpr": "Wentzville Only", "cpr": "Cottleville Only"}
SCHEDULES = {"wpr": ROOT / "schedule.json", "cpr": ROOT / "cpr" / "schedule.json"}
DRIVE_DIR = ROOT / "ads" / "drive"
UA = {"User-Agent": "Mozilla/5.0 (compatible; wpr-tv-ads-sync)"}
MAX_W = 1920
ENTRY_RE = re.compile(
    r'<div class="flip-entry" id="entry-([^"]+)"[^>]*>\s*<div class="flip-entry-info"><a href="([^"]+)"[^>]*>(.*?)</a>',
    re.S,
)


class Abort(RuntimeError):
    pass


def fetch(url, timeout=120):
    req = urllib.request.Request(url, headers=UA)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read(), resp.headers.get("Content-Type", "")
    except Exception as exc:
        raise Abort("download failed for %s: %s" % (url.split("?")[0], exc))


def fetch_sheet(tab):
    url = (
        "https://docs.google.com/spreadsheets/d/%s/gviz/tq?tqx=out:csv&sheet=%s"
        % (SHEET_ID, urllib.parse.quote(tab))
    )
    status, data, _ = fetch(url)
    text = data.decode("utf-8-sig", "replace")
    if status != 200 or text.lstrip().startswith("<") or "accounts.google.com" in text[:1500]:
        raise Abort("sheet tab %r is not readable (status %s)" % (tab, status))
    rows = list(csv.reader(io.StringIO(text)))
    if len(rows) < 2:
        raise Abort("sheet tab %r returned zero data rows; leaving schedules unchanged" % tab)
    return rows


def header_map(header):
    want = {
        "ad name": "name",
        "folder": "folder",
        "on": "on",
        "start (mm-dd)": "start",
        "start": "start",
        "end (mm-dd)": "end",
        "end": "end",
        "seconds": "seconds",
        "drive file id": "id",
    }
    out = {}
    for i, cell in enumerate(header):
        key = want.get(cell.strip().lower())
        if key and key not in out:
            out[key] = i
    if "id" not in out or "on" not in out:
        raise Abort("sheet header is missing On or Drive File ID: %s" % header)
    return out


def cell(row, idx):
    if idx is None or idx >= len(row):
        return ""
    return row[idx].strip()


def parse_on(value):
    return value.strip().upper() in ("TRUE", "YES", "1")


def parse_window(value, fid):
    """MM-DD, or Easter / Easter+N / Easter-N / AshWed. Both start and end are still required."""
    value = value.strip()
    if not value:
        return ""
    m = re.match(r"^(\d{1,2})[-/](\d{1,2})$", value)
    if m:
        month, day = int(m.group(1)), int(m.group(2))
        if 1 <= month <= 12 and 1 <= day <= 31:
            return "%02d-%02d" % (month, day)
        print("LOG: ignoring start/end %r on %s (bad month or day)" % (value, fid))
        return ""
    compact = re.sub(r"\s+", "", value)
    if re.fullmatch(r"ashwed", compact, re.I):
        return "AshWed"
    em = re.fullmatch(r"easter(?:([+-])(\d+))?", compact, re.I)
    if em:
        if not em.group(1):
            return "Easter"
        n = int(em.group(2))
        if n == 0:
            return "Easter"
        return "Easter%s%d" % (em.group(1), n)
    print("LOG: ignoring start/end %r on %s (want MM-DD, Easter, Easter+N, Easter-N, or AshWed)" % (value, fid))
    return ""


def parse_seconds(value):
    value = value.strip()
    if not value:
        return None
    try:
        return int(float(value))
    except ValueError:
        print("LOG: ignoring seconds %r" % value)
        return None


def folder_kind_from_label(label):
    text = label.strip().lower()
    if "both" in text:
        return "both"
    if "cottleville" in text:
        return "cpr"
    if "wentzville" in text:
        return "wpr"
    return None


def list_folder(folder_id, kind):
    status, data, _ = fetch("https://drive.google.com/embeddedfolderview?id=" + folder_id)
    html = data.decode("utf-8", "replace")
    if status != 200 or "flip-entries" not in html:
        raise Abort("Drive folder %s (%s) is not readable" % (FOLDER_LABEL[kind], folder_id))
    items = []
    for fid, href, block in ENTRY_RE.findall(html):
        if "/folders/" in href or "drive-sprite-folder" in block:
            continue
        title_m = re.search(r'class="flip-entry-title">([^<]*)', block)
        title = title_m.group(1) if title_m else fid
        blob = title + " " + block
        if re.search(r"video/|\.webm\b|\.mp4\b|WEBM|MP4 video", blob, re.I):
            media = "video"
        elif re.search(r"image/|\.(jpe?g|png|gif|webp|heic|heif)\b|(JPEG|PNG|GIF|WEBP) Image", blob, re.I):
            media = "image"
        else:
            print("LOG: skipping non-image file in %s: %s" % (FOLDER_LABEL[kind], title))
            continue
        items.append({"id": fid, "name": title, "media": media, "kind": kind})
    if len(items) >= 50:
        extra = extra_ids(folder_id)
        known = {item["id"] for item in items}
        for fid in extra:
            if fid not in known and fid != folder_id:
                items.append({"id": fid, "name": fid, "media": "unknown", "kind": kind})
                known.add(fid)
        if len(items) > 50:
            print("LOG: %s embed listed 50; folder page added %d more ids" % (FOLDER_LABEL[kind], len(items) - 50))
    print("folder", FOLDER_LABEL[kind], len(items))
    return items


def extra_ids(folder_id):
    try:
        _, data, _ = fetch("https://drive.google.com/drive/folders/" + folder_id)
    except Abort as exc:
        print("LOG: extra folder listing skipped:", exc)
        return []
    html = data.decode("utf-8", "replace")
    found, seen = [], set()
    for fid in re.findall(r'data-id="([0-9A-Za-z_-]{20,})"', html):
        if fid not in seen:
            seen.add(fid)
            found.append(fid)
    return found


def index_files(items):
    """id -> {kind, name, media}. A file in Both Stores is shared even if another folder still lists it."""
    found = {}
    for item in items:
        prev = found.get(item["id"])
        if prev is None or item["kind"] == "both":
            found[item["id"]] = item
        elif prev["kind"] != "both" and prev["kind"] != item["kind"]:
            found[item["id"]] = dict(item, kind="both")
    return found


def looks_like_video(data):
    if data[:4] == b"\x1a\x45\xdf\xa3":
        return ".webm"
    if len(data) > 12 and data[4:8] == b"ftyp":
        return ".mp4"
    return None


def looks_like_image(data):
    if data[:3] == b"\xff\xd8\xff" or data[:8] == b"\x89PNG\r\n\x1a\n":
        return True
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return True
    if data[:4] == b"RIFF" and len(data) >= 12 and data[8:12] == b"WEBP":
        return True
    if len(data) >= 12 and data[4:8] == b"ftyp" and data[8:12] in (
        b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1"):
        return True
    return False


def download(fid):
    url = "https://drive.usercontent.google.com/download?id=%s&export=download&confirm=t" % fid
    last = None
    for _ in range(3):
        try:
            status, data, ctype = fetch(url)
        except Abort as exc:
            last = exc
            continue
        if status == 200 and not data.lstrip()[:1] == b"<":
            return data, ctype
        last = Abort("not a file (%s, %d bytes)" % (ctype.split(";")[0], len(data)))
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


def save_media(fid, hinted_video):
    data, _ = download(fid)
    video_ext = looks_like_video(data)
    if video_ext or hinted_video:
        ext = video_ext or ".webm"
        payload = data
    elif looks_like_image(data):
        ext = ".jpg"
        payload = to_jpeg(data)
    else:
        raise Abort("Drive file %s is neither an image nor a video" % fid)
    DRIVE_DIR.mkdir(parents=True, exist_ok=True)
    path = DRIVE_DIR / (fid + ext)
    if not path.exists() or path.read_bytes() != payload:
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_bytes(payload)
        tmp.replace(path)
        print("wrote", path.name, len(payload))
    return "ads/drive/" + path.name


def row_to_ad(row, cols, files):
    fid = cell(row, cols.get("id"))
    if not fid:
        return None
    name = cell(row, cols.get("name")) or fid
    located = files.get(fid)
    kind = located["kind"] if located else folder_kind_from_label(cell(row, cols.get("folder")))
    if located is None:
        print("LOG: %s (%s) is on the sheet but not in a Drive folder; using the Folder column" % (name, fid))
    start = parse_window(cell(row, cols.get("start")), fid)
    end = parse_window(cell(row, cols.get("end")), fid)
    if bool(start) != bool(end):
        print("LOG: %s needs both start and end; ignoring the date window" % name)
        start, end = "", ""
    return {
        "id": fid,
        "name": name,
        "on": parse_on(cell(row, cols.get("on"))),
        "start": start,
        "end": end,
        "seconds": parse_seconds(cell(row, cols.get("seconds"))),
        "kind": kind or "both",
        "media": located["media"] if located else "image",
    }


def ad_object(spec, rel):
    ad = {"file": rel}
    if spec.get("name"):
        ad["name"] = spec["name"]
    if spec["kind"] == "wpr":
        ad["stores"] = ["wpr"]
    elif spec["kind"] == "cpr":
        ad["stores"] = ["cpr"]
    if not spec["on"]:
        ad["enabled"] = False
    if spec["start"] and spec["end"]:
        ad["start"] = spec["start"]
        ad["end"] = spec["end"]
    if spec["seconds"] is not None:
        ad["seconds"] = spec["seconds"]
    return ad


def sheet_rows(tab_rows):
    header, data = tab_rows[0], tab_rows[1:]
    cols = header_map(header)
    return cols, data


def build_specs(tab_rows, files, store):
    cols, data = sheet_rows(tab_rows)
    specs, seen = [], set()
    for row in data:
        spec = row_to_ad(row, cols, files)
        if spec is None:
            continue
        if spec["id"] in seen:
            print("LOG: duplicate sheet row for", spec["id"])
            continue
        seen.add(spec["id"])
        specs.append(spec)
    if not specs:
        raise Abort("sheet tab %r had zero usable rows; leaving schedules unchanged" % TABS[store])
    return specs


def unlisted(files, covered, store):
    added = []
    for fid, item in files.items():
        if fid in covered:
            continue
        if item["kind"] == "both" or item["kind"] == store:
            added.append({
                "id": fid,
                "name": item["name"],
                "on": True,
                "start": "",
                "end": "",
                "seconds": 10,
                "kind": item["kind"],
                "media": item["media"],
            })
    return added


def try_append(tab, spec):
    raw = os.environ.get("GOOGLE_SA_JSON", "").strip()
    values = ["", spec["name"], "", FOLDER_LABEL.get(spec["kind"], ""), "TRUE", "", "", spec["seconds"] or 10, spec["id"], ""]
    if not raw:
        print("LOG: no sheet row for %s (%s). GOOGLE_SA_JSON is not set, so the row was not added. Included in the schedule as enabled, %ss."
              % (spec["name"], spec["id"], values[7]))
        return
    try:
        from google.oauth2 import service_account
        from googleapiclient.discovery import build
        info = json.loads(raw)
        creds = service_account.Credentials.from_service_account_info(
            info, scopes=["https://www.googleapis.com/auth/spreadsheets"])
        svc = build("sheets", "v4", credentials=creds, cache_discovery=False)
        svc.spreadsheets().values().append(
            spreadsheetId=SHEET_ID,
            range="'%s'!A:J" % tab,
            valueInputOption="USER_ENTERED",
            insertDataOption="INSERT_ROWS",
            body={"values": [values]},
        ).execute()
        print("appended sheet row", tab, spec["name"])
    except Exception as exc:
        print("LOG: could not append a sheet row for %s (%s). Included in the schedule anyway." % (spec["name"], exc))


def dump_ad(ad):
    order = ["file", "name", "stores", "enabled", "start", "end", "seconds"]
    bits = []
    for key in order:
        if key in ad:
            bits.append(json.dumps(key) + ": " + json.dumps(ad[key]))
    return "{ " + ", ".join(bits) + " }"


def replace_ads(path, ads):
    text = path.read_text()
    marker = '"ads": ['
    start = text.rfind(marker)
    if start < 0:
        raise Abort("could not find the ads list in %s" % path)
    bracket = text.find("[", start)
    depth = 0
    in_str = False
    esc = False
    end = None
    for i in range(bracket, len(text)):
        ch = text[i]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
        elif ch == '"':
            in_str = True
        elif ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                end = i
                break
    if end is None:
        raise Abort("could not find the end of the ads list in %s" % path)
    body = ",\n".join("    " + dump_ad(ad) for ad in ads)
    new = text[:bracket] + "[\n" + body + "\n  ]" + text[end + 1:]
    before = json.loads(text)
    after = json.loads(new)
    # The sheet sync rewrites only the ads list. Holidays, rules, and decks stay in the file.
    for key, value in before.items():
        if key != "ads" and after.get(key) != value:
            raise Abort("refusing to change %s in %s" % (key, path.name))
    if new != text:
        path.write_text(new)
        print("updated", path.relative_to(ROOT), len(ads))
    return new != text


def main():
    sheets = {store: fetch_sheet(tab) for store, tab in TABS.items()}
    listed = []
    for kind, folder_id in FOLDERS.items():
        listed.extend(list_folder(folder_id, kind))
    files = index_files(listed)
    plans = {}
    for store in ("wpr", "cpr"):
        specs = build_specs(sheets[store], files, store)
        covered = {spec["id"] for spec in specs}
        extra = unlisted(files, covered, store)
        for spec in extra:
            try_append(TABS[store], spec)
        plans[store] = specs + extra
    saved = {}
    for store, specs in plans.items():
        for spec in specs:
            if spec["id"] not in saved:
                saved[spec["id"]] = save_media(spec["id"], spec["media"] == "video")
    ads = {}
    for store, specs in plans.items():
        ads[store] = [ad_object(spec, saved[spec["id"]]) for spec in specs]
    changed = False
    for store, path in SCHEDULES.items():
        changed = replace_ads(path, ads[store]) or changed
    referenced = set()
    for spec_list in plans.values():
        for spec in spec_list:
            referenced.add(Path(saved[spec["id"]]).name)
    if DRIVE_DIR.exists():
        for old in DRIVE_DIR.iterdir():
            if old.is_file() and old.name not in referenced and not old.name.endswith(".tmp"):
                old.unlink()
                print("removed unreferenced", old.name)
                changed = True
    for old in (ROOT / "ads").iterdir():
        if old.is_file() and old.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp", ".webm", ".mp4"):
            old.unlink()
            print("removed original", old.name)
            changed = True
    print("done", {store: len(items) for store, items in ads.items()}, "changed" if changed else "unchanged")


if __name__ == "__main__":
    try:
        main()
    except Abort as exc:
        print("ABORT:", exc, file=sys.stderr)
        sys.exit(1)

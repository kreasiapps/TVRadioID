#!/usr/bin/env python3
"""Periksa ketersediaan semua stream dan perbarui stations.json + stations-data.js.

Selain mengecek status, skrip ini mengambil kanal baru dari sumber publik
agregat (bukan menghubungi tiap server stream untuk memilah kandidat):

  - Radio Browser API (https://www.radio-browser.info) untuk radio
    Indonesia, Malaysia, Singapura: hanya HTTPS, lastcheckok, codec audio
    yang dikenal browser.
  - Playlist kategori iptv-org (https://iptv-org.github.io/iptv/):
    hanya HTTPS, tanpa http-referrer/http-user-agent, bukan geo-blocked,
    dibatasi per kategori dan per negara supaya data tidak membengkak.

Kanal yang namanya sudah ada tidak diduplikat: stream-nya disimpan sebagai
alternatif. Kanal baru masuk berstatus "unknown" lalu pengecekan status di
bawah yang menentukan online/offline-nya.

Status:
  online  -> stream merespons HTTP 2xx/3xx
  offline -> stream merespons HTTP 4xx/5xx (nyata mati)
  unknown -> timeout / diblokir (bisa geo-blocked, belum tentu mati)

Jalankan: python3 update_streams.py
Hanya tambah sumber tanpa cek status: python3 update_streams.py --sources-only
"""
import argparse
import concurrent.futures
import datetime
import hashlib
import json
import re
import subprocess
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_FILE = ROOT / "stations.json"
INITIAL_FILE = ROOT / "stations-data.js"
USER_AGENT = "Mozilla/5.0 (compatible; TVRadioCheck/1.0)"

# Playlist kategori iptv-org -> kategori TVRadioID. Kategori general,
# legislative, shop, interactive, xxx sengaja tidak diambil.
IPTV_ORG_CATEGORIES = [
    ("news", "berita"), ("sports", "olahraga"), ("movies", "film"),
    ("kids", "anak"), ("animation", "anak"), ("family", "anak"),
    ("music", "musik"), ("documentary", "dokumenter"),
    ("education", "dokumenter"), ("science", "dokumenter"),
    ("culture", "dokumenter"), ("outdoor", "dokumenter"),
    ("comedy", "komedi"), ("religious", "religi"),
    ("entertainment", "hiburan"), ("series", "hiburan"),
    ("lifestyle", "hiburan"), ("cooking", "hiburan"),
    ("travel", "hiburan"), ("classic", "hiburan"),
    ("business", "berita"), ("weather", "berita"),
    ("auto", "hiburan"), ("relax", "musik"), ("woman", "hiburan"),
]
# Batas ini diterapkan saat mengambil kandidat, sebelum dedupe terhadap
# data lama, jadi jumlah yang benar-benar masuk lebih kecil dari batasnya.
IPTV_ORG_CATEGORY_CAPS = {
    "berita": 360, "olahraga": 180, "film": 220, "anak": 220,
    "musik": 220, "dokumenter": 280, "komedi": 80, "religi": 220,
    "hiburan": 440,
}
IPTV_ORG_COUNTRY_CAP = 90
RADIO_BROWSER_COUNTRIES = ["ID", "MY", "SG"]

# Stream yang terbukti salah negara dan tidak boleh masuk lagi dari sumber
# mana pun: URL ini INews India (iptv-org INews.in, bahasa Telugu), pernah
# terlabel "iNews" Indonesia dari playlist Yosita. Belum ada stream iNews
# Indonesia yang hidup di sumber-sumber yang dipakai pipeline ini.
BLOCKED_STREAMS = {
    "https://cdn.pishow.tv/ott/live/411/master.m3u8",
}


def load_stations():
    if DATA_FILE.exists():
        return json.loads(DATA_FILE.read_text(encoding="utf-8"))
    if INITIAL_FILE.exists():
        raw = INITIAL_FILE.read_text(encoding="utf-8")
        return json.loads(raw[raw.index("=") + 1: raw.rindex(";")])
    raise SystemExit("Tidak ada data stasiun ditemukan.")


def normalize_name(name):
    name = str(name or "").lower().replace("+", "plus")
    name = re.sub(r"\((indonesia|geo-blocked|not 24/7)\)", "", name)
    name = re.sub(r"\(?\d{3,4}p\)?", "", name)
    name = re.sub(r"\b(sd|hd|fhd|uhd|4k|720|1080)\b", "", name)
    name = re.sub(r"\[[^\]]*\]", "", name)
    return re.sub(r"[^\w]", "", name, flags=re.UNICODE)


def normalize_country(code):
    code = str(code or "").strip().upper()
    return "GB" if code == "UK" else code


def station_key(station):
    return (
        station.get("type", ""),
        normalize_country(station.get("country", "")),
        normalize_name(station.get("name", "")),
    )


def fetch_text(url, timeout=30):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read().decode("utf-8", "ignore")


def fetch_json(url, timeout=30):
    return json.loads(fetch_text(url, timeout=timeout))


def make_id(prefix, url):
    return f"{prefix}_{hashlib.sha1(url.encode('utf-8')).hexdigest()[:12]}"


def fetch_radio_browser():
    """Kandidat radio dari Radio Browser API, disaring dari metadata saja."""
    candidates = []
    for country in RADIO_BROWSER_COUNTRIES:
        url = (
            "https://de1.api.radio-browser.info/json/stations/search"
            f"?countrycode={country}&hidebroken=true"
            "&order=clickcount&reverse=true&limit=1000"
        )
        try:
            rows = fetch_json(url)
        except Exception as exc:  # sumber agregat gagal: lewati, jangan gagal total
            print(f"Radio Browser {country} gagal diambil: {exc}")
            continue
        for row in rows:
            stream = row.get("url_resolved") or row.get("url") or ""
            if not stream.startswith("https://"):
                continue
            if not row.get("lastcheckok"):
                continue
            if row.get("codec") not in ("MP3", "AAC", "AAC+", "OGG"):
                continue
            # Sinyal kualitas minimal: pernah diklik/divote pendengar.
            if not (row.get("clickcount") or row.get("votes")):
                continue
            name = re.sub(r"\s+", " ", row.get("name", "")).strip(" -|")
            if len(normalize_name(name)) < 3:
                continue
            favicon = row.get("favicon") or ""
            candidates.append({
                "id": make_id("rb", stream),
                "type": "radio",
                "name": name,
                "city": "",
                "province": row.get("state") or row.get("country") or country,
                "category": "nasional" if country == "ID" else "internasional",
                "stream": stream,
                "desc": ("Tag: " + row["tags"]) if row.get("tags") else "Radio dari Radio Browser.",
                "logo": favicon if favicon.startswith("https://") else "",
                "source": "Radio-Browser",
                "status": "unknown",
                "checkedAt": "",
                "httpCode": 0,
                "country": country,
            })
    return candidates


def parse_playlist(text):
    entries = []
    pending = None
    for raw in text.splitlines():
        line = raw.strip()
        if line.startswith("#EXTINF"):
            name = line.rsplit(",", 1)[-1].strip()
            attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', line))
            pending = (name, attrs)
        elif line and not line.startswith("#") and pending:
            entries.append((pending[0], pending[1], line))
            pending = None
    return entries


def fetch_iptv_org():
    """Kandidat TV dari playlist kategori iptv-org, disaring dari metadata."""
    candidates = []
    per_category = {}
    per_country = {}
    for source_category, category in IPTV_ORG_CATEGORIES:
        if per_category.get(category, 0) >= IPTV_ORG_CATEGORY_CAPS.get(category, 0):
            continue
        url = f"https://iptv-org.github.io/iptv/categories/{source_category}.m3u"
        try:
            entries = parse_playlist(fetch_text(url))
        except Exception as exc:
            print(f"iptv-org {source_category} gagal diambil: {exc}")
            continue
        for name, attrs, stream in entries:
            if per_category.get(category, 0) >= IPTV_ORG_CATEGORY_CAPS.get(category, 0):
                break
            if not stream.startswith("https://"):
                continue
            # Stream yang butuh referrer/user-agent khusus tidak bisa diputar
            # dari browser statis; geo-blocked juga dilewati.
            if attrs.get("http-referrer") or attrs.get("http-user-agent"):
                continue
            if "geo-blocked" in name.lower():
                continue
            match = re.search(r"\.([a-z]{2})(?:@|$)", attrs.get("tvg-id", ""))
            country = normalize_country(match.group(1)) if match else ""
            if not country or per_country.get(country, 0) >= IPTV_ORG_COUNTRY_CAP:
                continue
            clean = re.sub(r"\s*\(\d{3,4}p\)\s*", " ", name)
            clean = re.sub(r"\s*\[(Not 24/7|Geo-blocked)\]\s*", " ", clean, flags=re.I)
            clean = clean.strip(" -")
            if len(normalize_name(clean)) < 3:
                continue
            per_category[category] = per_category.get(category, 0) + 1
            per_country[country] = per_country.get(country, 0) + 1
            candidates.append({
                "id": make_id("org", stream),
                "type": "tv",
                "name": clean,
                "city": "",
                "province": country,
                "category": category,
                "stream": stream,
                "desc": f"Kanal {category} dari iptv-org.",
                "logo": attrs.get("tvg-logo", ""),
                "source": "iptv-org",
                "status": "unknown",
                "checkedAt": "",
                "httpCode": 0,
                "country": country,
            })
    return candidates


def merge_candidates(stations, candidates):
    """Tambahkan kandidat baru; nama yang sudah ada jadi alternatif stream."""
    by_url = {}
    by_key = {}
    for station in stations:
        if station.get("stream"):
            by_url.setdefault(station["stream"], station)
        for alt in station.get("alternatives") or []:
            by_url.setdefault(alt, station)
        if len(normalize_name(station.get("name", ""))) >= 3:
            by_key.setdefault(station_key(station), station)

    added = 0
    alternatives = 0
    for candidate in candidates:
        if candidate["stream"] in BLOCKED_STREAMS:
            continue
        if candidate["stream"] in by_url:
            continue
        existing = by_key.get(station_key(candidate))
        if existing is not None:
            alts = existing.setdefault("alternatives", [])
            if candidate["stream"] != existing.get("stream") and candidate["stream"] not in alts:
                alts.append(candidate["stream"])
                alternatives += 1
            if not existing.get("logo") and candidate.get("logo"):
                existing["logo"] = candidate["logo"]
            by_url[candidate["stream"]] = existing
            continue
        stations.append(candidate)
        by_url[candidate["stream"]] = candidate
        by_key[station_key(candidate)] = candidate
        added += 1
    return added, alternatives


def add_new_sources(stations):
    candidates = fetch_radio_browser() + fetch_iptv_org()
    added, alternatives = merge_candidates(stations, candidates)
    print(f"Sumber baru: {added} kanal ditambah, {alternatives} stream alternatif ditambah.")
    return added, alternatives


def check_stream(station):
    url = station.get("stream", "")
    if not re.match(r"^https?://", url):
        return "offline", 0
    proc = subprocess.run(
        [
            "curl", "-sL", "-o", "/dev/null", "-w", "%{http_code}",
            "--max-time", "10", "--max-filesize", "65536",
            "-A", "Mozilla/5.0 (compatible; TVRadioCheck/1.0)", url,
        ],
        capture_output=True,
        text=True,
    )
    raw = (proc.stdout or "").strip().splitlines()
    try:
        code = int(raw[-1])
    except (ValueError, IndexError):
        return "unknown", 0

    if 200 <= code < 400:
        return "online", code
    if code in (400, 401, 403, 405, 406, 429, 451):
        # Ditolak karena header/hak akses/geo-block, bukan bukti stream mati.
        return "unknown", code
    if 400 <= code < 600:
        return "offline", code
    return "unknown", code


def write_initial_data(stations):
    payload = json.dumps(stations, ensure_ascii=False, separators=(",", ":"))
    INITIAL_FILE.write_text(
        "/* Data stasiun bawaan. Sumber utama untuk refresh: stations.json */\n"
        f"window.STATIONS_DATA = {payload};\n",
        encoding="utf-8",
    )


def write_data(stations, no_html=False):
    DATA_FILE.write_text(
        json.dumps(stations, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    if not no_html:
        write_initial_data(stations)


def main():
    parser = argparse.ArgumentParser(description="Perbarui status stream stasiun.")
    parser.add_argument("--workers", type=int, default=20, help="Jumlah pengecekan paralel")
    parser.add_argument("--no-html", action="store_true", help="Jangan menulis ulang stations-data.js")
    parser.add_argument("--no-sources", action="store_true", help="Jangan mengambil kanal dari sumber baru")
    parser.add_argument("--sources-only", action="store_true",
                        help="Hanya tambah kanal dari sumber baru, tanpa cek status semua stream")
    args = parser.parse_args()

    stations = load_stations()
    if not args.no_sources:
        add_new_sources(stations)

    if args.sources_only:
        write_data(stations, no_html=args.no_html)
        print(f"Selesai (sources-only): {len(stations)} kanal.")
        return

    print(f"Mengecek {len(stations)} stream dengan {args.workers} worker…", flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        results = list(pool.map(check_stream, stations))

    checked_at = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    for station, (status, code) in zip(stations, results):
        station["status"] = status
        station["checkedAt"] = checked_at
        station["httpCode"] = code

    write_data(stations, no_html=args.no_html)

    counts = {}
    for station in stations:
        counts[station["status"]] = counts.get(station["status"], 0) + 1
    print(
        "Selesai: "
        + ", ".join(f"{k}={v}" for k, v in sorted(counts.items()))
        + f" · {checked_at}"
    )
    offline = [s["name"] for s in stations if s["status"] == "offline"]
    if offline:
        print("Contoh offline:", ", ".join(offline[:10]))


if __name__ == "__main__":
    main()

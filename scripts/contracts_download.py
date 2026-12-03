import argparse
import gzip
import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "contracts"
SOURCES = {
    "cf": {"url": "https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search",
           "from": "publishedFrom", "to": "publishedTo"},
    "fts": {"url": "https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages",
            "from": "updatedFrom", "to": "updatedTo"},
}
USER_AGENT = "linkmap-contracts/1.0 (research download, paced)"
PAGE_SIZE = 100
RESULT_CAP_PAGES = 12
RATE_LIMIT_WAIT = 310
lock = threading.Lock()


def days(first, last):
    day = last
    while day >= first:
        yield day
        day -= timedelta(days=1)


def fetch(url, log):
    delay = 5
    for _ in range(10):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json", "Accept-Encoding": "gzip"})
        try:
            with urllib.request.urlopen(request, timeout=180) as response:
                body = response.read()
                if response.headers.get("Content-Encoding") == "gzip":
                    body = gzip.decompress(body)
                return json.loads(body)
        except urllib.error.HTTPError as error:
            if error.code in (403, 429, 500, 502, 503, 504):
                limited = error.code in (403, 429)
                wait = int(error.headers.get("Retry-After") or (RATE_LIMIT_WAIT if limited else delay))
                log(f"http {error.code}, waiting {wait}s: {url}")
                time.sleep(wait)
                delay = min(delay * 2, 300)
                continue
            raise
        except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError) as error:
            log(f"{type(error).__name__} {error}, waiting {delay}s: {url}")
            time.sleep(delay)
            delay = min(delay * 2, 300)
    raise RuntimeError(f"gave up after retries: {url}")


def read_page(path):
    if not path.exists():
        return None
    try:
        with gzip.open(path, "rt") as handle:
            return json.load(handle)
    except (OSError, EOFError, json.JSONDecodeError):
        return None


def write_page(path, package):
    partial = path.with_name(path.name + ".part")
    with gzip.open(partial, "wt") as handle:
        json.dump(package, handle)
    partial.rename(path)


def stamp(moment):
    return moment.strftime("%Y-%m-%dT%H:%M:%S")


def download_window(source, start, end, pause, log):
    spec = SOURCES[source]
    folder = RAW / source / start.strftime("%Y-%m")
    folder.mkdir(parents=True, exist_ok=True)
    label = start.strftime("%Y-%m-%dT%H%M") + "_" + end.strftime("%Y-%m-%dT%H%M")
    done = folder / f"{label}.done"
    if done.exists():
        return [json.loads(done.read_text())]
    query = {"stages": "award", "limit": PAGE_SIZE, spec["from"]: stamp(start), spec["to"]: stamp(end)}
    url = spec["url"] + "?" + urllib.parse.urlencode(query)
    page, releases, last_full = 0, 0, False
    while url:
        path = folder / f"{label}_p{page:03d}.json.gz"
        package = read_page(path)
        if package is None:
            package = fetch(url, log)
            write_page(path, package)
            time.sleep(pause)
        count = len(package.get("releases") or [])
        releases += count
        last_full = count == PAGE_SIZE
        url = (package.get("links") or {}).get("next")
        page += 1
    if page >= RESULT_CAP_PAGES and last_full and end - start > timedelta(minutes=30):
        for stale in folder.glob(f"{label}_p*.json.gz"):
            stale.unlink()
        middle = start + (end - start) / 2
        log(f"cap reached on {source} {label} ({page} pages), splitting")
        return download_window(source, start, middle, pause, log) + download_window(source, middle, end, pause, log)
    summary = {"source": source, "from": stamp(start), "to": stamp(end), "pages": page, "releases": releases,
               "capped": page >= RESULT_CAP_PAGES and last_full}
    done.write_text(json.dumps(summary))
    return [summary]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", choices=sorted(SOURCES), required=True)
    parser.add_argument("--first", type=date.fromisoformat, required=True)
    parser.add_argument("--last", type=date.fromisoformat, required=True)
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--pause", type=float, default=2.5)
    parser.add_argument("--minutes", type=float, default=60.0)
    args = parser.parse_args()
    queue = list(days(args.first, args.last))
    deadline = time.time() + args.minutes * 60
    log_path = RAW / f"{args.source}_download.log"
    log_path.parent.mkdir(parents=True, exist_ok=True)

    def log(message):
        with lock:
            line = f"{time.strftime('%H:%M:%S')} {message}"
            print(line, flush=True)
            with log_path.open("a") as handle:
                handle.write(line + "\n")

    def worker():
        while True:
            with lock:
                if not queue or time.time() > deadline:
                    return
                day = queue.pop(0)
            start = datetime(day.year, day.month, day.day)
            try:
                summaries = download_window(args.source, start, start + timedelta(days=1), args.pause, log)
                if day.day == 1 or any(s["capped"] for s in summaries):
                    log(f"at {args.source} {day}: {sum(s['releases'] for s in summaries)} releases, capped {any(s['capped'] for s in summaries)}")
            except Exception as error:
                log(f"failed {args.source} {day}: {error}")

    log(f"start {args.source} {args.first} to {args.last}, workers {args.workers}, pause {args.pause}s, minutes {args.minutes}")
    threads = [threading.Thread(target=worker) for _ in range(args.workers)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    log(f"stopped; days left unstarted: {len(queue)}; oldest unstarted: {queue[0] if queue else '-'}")


if __name__ == "__main__":
    main()

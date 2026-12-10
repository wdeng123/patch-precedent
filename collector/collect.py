#!/usr/bin/env python3
"""
Patch Precedent: Steam collector.

Runs on your own computer, because Claude's sandboxes cannot reach Steam.
Standard library only (no pip installs). Safe to stop and re-run: anything
already saved is skipped, and threads that failed are tried again.

What it saves, per game, under data/raw/<appid>/:
  events.json     every announcement the game has posted on Steam
                  (title, date, type, full text, thumbs up/down, comment count)
  hist.json       Steam's monthly review histogram (+ last 30 days, daily)
  app.json        store metadata (name, genres, release date, developer)
  steamspy.json   community tags with vote counts (third-party: steamspy.com)
  players.json    concurrent-player history (third-party: steamcharts.com)
  comments/<topic>.json
                  the earliest comments under each announcement (oldest first)

It never logs in, never touches age gates, and never stores player names:
each comment keeps an anonymous author key (a hash), its text, its time and
a link back to the original post.

Usage:
  python collect.py                    all games in games.txt
  python collect.py --only 1245620     one game
  python collect.py --skip-comments    fast pass (no comment threads)
"""
import argparse
import gzip
import hashlib
import json
import os
import random
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import http.cookiejar
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
STORE = "https://store.steampowered.com"
COMMUNITY = "https://steamcommunity.com"

# Steam event types: 12 small update, 13 regular update, 14 major update.
UPDATE_TYPES = {12, 13, 14}
UPDATE_TITLE = re.compile(r"patch|update|hotfix|hot-fix|changelog|version|balance", re.I)

HERE = os.path.dirname(os.path.abspath(__file__))
_print_lock = threading.Lock()
_log_file = None

try:  # keep the Windows console from crashing on unusual characters
    sys.stdout.reconfigure(errors="replace")
except Exception:
    pass


def log(msg):
    line = time.strftime("%H:%M:%S ") + msg
    with _print_lock:
        print(line, flush=True)
        if _log_file:
            _log_file.write(line + "\n")
            _log_file.flush()


def short(url):
    return url if len(url) < 110 else url[:107] + "..."


class Http:
    """One cookie jar per worker; polite delay; retries with backoff."""

    def __init__(self, delay):
        self.cj = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cj))
        self.delay = delay

    def get(self, url, data=None, headers=None, tries=5, timeout=45):
        h = {"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", "Accept-Encoding": "gzip"}
        if headers:
            h.update(headers)
        body = urllib.parse.urlencode(data).encode() if data is not None else None
        for i in range(tries):
            time.sleep(self.delay * (1 + random.random() * 0.5))
            try:
                req = urllib.request.Request(url, data=body, headers=h)
                with self.opener.open(req, timeout=timeout) as r:
                    raw = r.read()
                    if (r.headers.get("Content-Encoding") or "").lower() == "gzip":
                        raw = gzip.decompress(raw)
                    return r.status, r.geturl(), raw.decode("utf-8", "replace")
            except urllib.error.HTTPError as e:
                if e.code in (429, 500, 502, 503, 504):
                    wait = 4 * (2 ** i)
                    log(f"    HTTP {e.code} on {short(url)}; waiting {wait}s")
                    time.sleep(wait)
                    continue
                return e.code, url, ""
            except Exception as e:  # network hiccup
                wait = 3 * (2 ** i)
                log(f"    {type(e).__name__} on {short(url)}; waiting {wait}s")
                time.sleep(wait)
        return None, url, ""

    def cookie(self, name, domain_part):
        for c in self.cj:
            if c.name == name and domain_part in (c.domain or ""):
                return c.value
        return None


def save_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)
    os.replace(tmp, path)


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


# ---------------------------------------------------------------- events

EVENT_KEEP = ["gid", "event_name", "event_type", "appid", "rtime32_start_time", "rtime32_end_time",
              "forum_topic_id", "votes_up", "votes_down", "clan_steamid", "build_id", "build_branch",
              "referenced_appids", "rtime_created", "rtime32_last_modified", "published", "hidden"]
BODY_KEEP = ["gid", "headline", "posttime", "updatetime", "body", "commentcount", "tags",
             "language", "voteupcount", "votedowncount", "forum_topic_id", "event_gid"]


def fetch_events(http, appid):
    events, offset = [], 0
    while True:
        url = (f"{STORE}/events/ajaxgetpartnereventspageable/?clan_accountid=0&appid={appid}"
               f"&offset={offset}&count=100&l=english")
        st, _, txt = http.get(url)
        if st != 200:
            raise RuntimeError(f"events: HTTP {st}")
        batch = (json.loads(txt) or {}).get("events") or []
        for ev in batch:
            slim = {k: ev.get(k) for k in EVENT_KEEP}
            body = ev.get("announcement_body") or {}
            slim["announcement_body"] = {k: body.get(k) for k in BODY_KEEP}
            events.append(slim)
        if len(batch) < 100 or offset > 10000:
            break
        offset += 100
    events.sort(key=lambda e: e.get("rtime32_start_time") or 0)
    return events


def is_update(ev):
    t = ev.get("event_type")
    return t in UPDATE_TYPES or bool(UPDATE_TITLE.search(ev.get("event_name") or ""))


# -------------------------------------------------------------- comments

INIT_RE = re.compile(r'InitializeCommentThread\(\s*"ForumTopic",\s*"ForumTopic_(\d+)_(\d+)_(\d+)"')
EXT_RE = re.compile(r'"extended_data":"((?:[^"\\]|\\.)*)"')
TOTAL_RE = re.compile(r'"total_count":(\d+)')
CHUNK_ID_RE = re.compile(r'id="comment_(\d+)"')
TS_RE = re.compile(r'data-timestamp="(\d+)"')
MINI_RE = re.compile(r'data-miniprofile="(\d+)"')


def author_key(miniprofile, name):
    basis = miniprofile or name or ""
    return hashlib.sha1(("pp:" + basis).encode("utf-8")).hexdigest()[:10]


def parse_comments_html(html):
    """Map comment id -> (timestamp, miniprofile) from Steam's rendered comment HTML."""
    out = {}
    parts = CHUNK_ID_RE.split(html)
    # parts = [pre, id1, chunk1, id2, chunk2, ...]
    for i in range(1, len(parts) - 1, 2):
        cid, chunk = parts[i], parts[i + 1]
        ts = TS_RE.search(chunk)
        mp = MINI_RE.search(chunk)
        out[cid] = (int(ts.group(1)) if ts else None, mp.group(1) if mp else None)
    return out


def fetch_thread(http, appid, topic, max_comments):
    thread_url = f"{COMMUNITY}/app/{appid}/eventcomments/{topic}/"
    st, final, html = http.get(thread_url)
    if st != 200 or not html:
        return {"status": f"http {st}", "comments": []}
    m = INIT_RE.search(html)
    if not m:
        gate = "content_check" if re.search(r"mature|content_check|agecheck", html, re.I) else "no_thread"
        return {"status": gate, "final_url": final, "comments": []}
    owner, feature, topic_found = m.groups()
    ext = EXT_RE.search(html)
    ext_data = json.loads('"' + ext.group(1) + '"') if ext else ""
    total = int(TOTAL_RE.search(html).group(1)) if TOTAL_RE.search(html) else None
    sid = http.cookie("sessionid", "steamcommunity")
    comments, start = [], 0
    while start < max_comments and (total is None or start < total):
        count = min(100, max_comments - start)
        data = {"start": start, "count": count, "sessionid": sid or "", "feature2": topic_found,
                "oldestfirst": "true", "include_raw": "true", "extended_data": ext_data}
        hdr = {"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
               "X-Requested-With": "XMLHttpRequest", "Origin": COMMUNITY, "Referer": thread_url}
        st, _, txt = http.get(f"{COMMUNITY}/comment/ForumTopic/render/{owner}/{feature}/", data=data, headers=hdr)
        if st != 200:
            break
        try:
            j = json.loads(txt)
        except ValueError:
            break
        if not j.get("success"):
            break
        total = j.get("total_count", total)
        raw = j.get("comments_raw") or {}
        meta = parse_comments_html(j.get("comments_html") or "")
        order = list(meta.keys()) or list(raw.keys())
        for k, cid in enumerate(order):
            r = raw.get(cid) or {}
            ts, mp = meta.get(cid, (None, None))
            pos = start + k
            comments.append({
                "id": cid,
                "pos": pos,
                "ts": ts,
                "author": author_key(mp, r.get("author")),
                "text": r.get("text") or "",
                "url": f"{thread_url}?ctp={pos // 15 + 1}#c{cid}",
            })
        got = len(order)
        if got == 0:
            break
        start += got
    return {"status": "ok", "owner": owner, "feature": feature, "total": total,
            "fetched": len(comments), "comments": comments}


# ------------------------------------------------------------ per game

def collect_game(appid, out_root, http, args, comment_pool):
    gdir = os.path.join(out_root, str(appid))
    os.makedirs(os.path.join(gdir, "comments"), exist_ok=True)

    p = os.path.join(gdir, "events.json")
    if not os.path.exists(p) or args.refresh:
        events = fetch_events(http, appid)
        save_json(p, events)
        log(f"  [{appid}] events: {len(events)}")
    events = load_json(p)

    simple = [
        ("hist.json", f"{STORE}/appreviewhistogram/{appid}?l=english&review_score_preference=0"),
        ("app.json", f"{STORE}/api/appdetails?appids={appid}&l=english&cc=us"),
        ("steamspy.json", f"https://steamspy.com/api.php?request=appdetails&appid={appid}"),
        ("players.json", f"https://steamcharts.com/app/{appid}/chart-data.json"),
    ]
    for name, url in simple:
        p = os.path.join(gdir, name)
        if os.path.exists(p) and not args.refresh:
            continue
        st, _, txt = http.get(url, tries=3)
        try:
            obj = json.loads(txt) if st == 200 else None
        except ValueError:
            obj = None
        if obj is None:
            save_json(p, {"_unavailable": True, "status": st, "url": url})
            log(f"  [{appid}] {name}: unavailable (HTTP {st})")
        else:
            save_json(p, obj)
            log(f"  [{appid}] {name}: ok")

    if args.skip_comments:
        return events, []

    # what earlier runs already got: keep real results, retry network failures
    done_status = {}
    for fn in os.listdir(os.path.join(gdir, "comments")):
        if fn.endswith(".json"):
            try:
                done_status[fn[:-5]] = (load_json(os.path.join(gdir, "comments", fn)).get("status") or "")
            except (OSError, ValueError):
                pass
    n_ok = sum(1 for v in done_status.values() if v == "ok")
    n_gate = sum(1 for v in done_status.values() if v == "content_check")
    if n_gate >= 3 and n_ok == 0 and not args.refresh:
        log(f"  [{appid}] comments sit behind Steam's content check; skipping this game's threads")
        return events, []

    jobs = []
    # updates first, then other posts with enough discussion
    ranked = sorted(events, key=lambda e: (not is_update(e), -(e.get("rtime32_start_time") or 0)))
    for ev in ranked:
        body = ev.get("announcement_body") or {}
        topic = ev.get("forum_topic_id") or body.get("forum_topic_id")
        cc = body.get("commentcount") or 0
        if not topic or cc < args.min_comments:
            continue
        cp = os.path.join(gdir, "comments", f"{topic}.json")
        if not args.refresh and done_status.get(str(topic)) in ("ok", "content_check", "no_thread"):
            continue
        jobs.append((appid, topic, cp, ev.get("event_name")))
    return events, jobs


class Throttle:
    """Steam answers 400/403/429 when it wants a break. After a run of them, everyone pauses."""

    def __init__(self, pause):
        self.lock = threading.Lock()
        self.fails = 0
        self.pauses = 0
        self.pause = pause
        self.resume_at = 0.0
        self.gave_up = False

    def wait(self):
        while True:
            with self.lock:
                left = self.resume_at - time.time()
            if left <= 0:
                return
            time.sleep(min(left, 5))

    def report(self, status):
        throttled = str(status).startswith(("http 400", "http 403", "http 429", "http None"))
        with self.lock:
            if not throttled:
                self.fails = 0
                return
            self.fails += 1
            if self.fails >= 5 and time.time() >= self.resume_at:
                self.pauses += 1
                self.fails = 0
                if self.pauses > 6:
                    self.gave_up = True
                    return
                wait = self.pause * self.pauses
                self.resume_at = time.time() + wait
                log(f"  Steam is refusing requests; pausing {wait // 60} min (pause {self.pauses} of 6)")


def comment_job(job, args, local, throttle):
    appid, topic, cp, title = job
    if throttle.gave_up:
        return appid, title, "skipped (Steam kept refusing; run again later)", 0, None
    throttle.wait()
    if not hasattr(local, "http"):
        local.http = Http(args.delay)
    try:
        res = fetch_thread(local.http, appid, topic, args.max_comments)
    except Exception as e:  # keep going on any single failure
        res = {"status": f"error {type(e).__name__}: {e}", "comments": []}
    throttle.report(res.get("status"))
    res.update({"appid": appid, "topic": topic, "event_name": title})
    if res.get("status") in ("ok", "content_check", "no_thread") or not os.path.exists(cp):
        save_json(cp, res)
    return appid, title, res.get("status"), res.get("fetched", 0), res.get("total")


def read_games(path):
    games = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.split("#", 1)
            appid = line[0].strip()
            if appid.isdigit():
                games.append((int(appid), (line[1].strip() if len(line) > 1 else "")))
    return games


def main():
    global _log_file
    ap = argparse.ArgumentParser(description="Collect Steam data for Patch Precedent.")
    ap.add_argument("--games", default=os.path.join(HERE, "games.txt"))
    ap.add_argument("--out", default=os.path.join(HERE, "..", "data", "raw"))
    ap.add_argument("--only", type=int, help="collect a single appid")
    ap.add_argument("--skip-comments", action="store_true")
    ap.add_argument("--max-comments", type=int, default=300, help="earliest N comments per announcement")
    ap.add_argument("--min-comments", type=int, default=10, help="skip announcements with fewer comments")
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--delay", type=float, default=1.2, help="seconds between requests per worker")
    ap.add_argument("--pause", type=int, default=300, help="seconds to pause when Steam starts refusing")
    ap.add_argument("--refresh", action="store_true", help="re-download files that already exist")
    args = ap.parse_args()

    out_root = os.path.abspath(args.out)
    os.makedirs(out_root, exist_ok=True)
    _log_file = open(os.path.join(out_root, "collect.log"), "a", encoding="utf-8")

    games = read_games(args.games)
    if args.only:
        games = [g for g in games if g[0] == args.only] or [(args.only, "")]
    log(f"Patch Precedent collector: {len(games)} games -> {out_root}")

    http = Http(args.delay)
    all_jobs = []
    for appid, name in games:
        log(f"[{appid}] {name}")
        try:
            _, jobs = collect_game(appid, out_root, http, args, None)
            all_jobs.extend(jobs)
        except Exception as e:
            log(f"  [{appid}] FAILED: {e}")

    if all_jobs:
        # interleave games so every game gets its most important threads early
        by_game = {}
        for j in all_jobs:
            by_game.setdefault(j[0], []).append(j)
        queue = []
        while any(by_game.values()):
            for k in list(by_game):
                if by_game[k]:
                    queue.append(by_game[k].pop(0))
        log(f"Comment threads to fetch: {len(queue)} (earliest {args.max_comments} comments each, "
            f"{args.workers} workers)")
        local = threading.local()
        throttle = Throttle(args.pause)
        done = 0
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            futs = [pool.submit(comment_job, j, args, local, throttle) for j in queue]
            for f in as_completed(futs):
                done += 1
                appid, title, status, n, total = f.result()
                log(f"  ({done}/{len(queue)}) [{appid}] {str(title)[:60]}: {status}, {n}/{total}")

    left = 0
    for appid, _ in games:
        cdir = os.path.join(out_root, str(appid), "comments")
        if os.path.isdir(cdir):
            for fn in os.listdir(cdir):
                try:
                    if (load_json(os.path.join(cdir, fn)).get("status") or "").startswith(("http", "error")):
                        left += 1
                except (OSError, ValueError):
                    pass
    if left:
        log(f"{left} threads still failed; run this again later and it will retry only those.")
    log("All done.")
    _log_file.close()


if __name__ == "__main__":
    main()

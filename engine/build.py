"""Build the corpus from raw collector output.

raw/<appid>/{events,hist,app,steamspy,players}.json + comments/<topic>.json
  -> corpus/games.json      one record per game (name, tags, genres, dates)
  -> corpus/updates.jsonl   one record per announcement
  -> corpus/changes.jsonl   one record per single change inside an announcement
  -> corpus/months.json     monthly review counts per game
  -> corpus/players.json    daily average concurrent players per game (when available)
  -> corpus/comments/<appid>_<topic>.jsonl  compact comment threads
"""
import json
import os
import re
import statistics
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone

from textproc import parse_bbcode, blocks_to_changes
from taxonomy import classify, handling_flags

UPDATE_TYPES = {12, 13, 14}
TYPE_NAMES = {12: "small update", 13: "regular update", 14: "major update", 28: "news", 11: "special event",
              15: "game release", 20: "in-game event", 25: "other", 9: "live stream", 31: "crosspost"}


def load(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def iso(ts):
    return datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d") if ts else None


def game_record(appid, gdir):
    app = load(os.path.join(gdir, "app.json"), {}) or {}
    data = (app.get(str(appid)) or {}).get("data") or {}
    spy = load(os.path.join(gdir, "steamspy.json"), {}) or {}
    tags = spy.get("tags") if isinstance(spy.get("tags"), dict) else {}
    name = data.get("name") or spy.get("name") or str(appid)
    return {
        "appid": appid,
        "name": name,
        "developers": data.get("developers") or ([spy["developer"]] if spy.get("developer") else []),
        "publishers": data.get("publishers") or ([spy["publisher"]] if spy.get("publisher") else []),
        "release": (data.get("release_date") or {}).get("date"),
        "genres": [g.get("description") for g in data.get("genres") or [] if g.get("description")],
        "categories": [c.get("description") for c in data.get("categories") or [] if c.get("description")],
        "is_free": data.get("is_free"),
        "tags": dict(sorted(tags.items(), key=lambda kv: -kv[1])[:20]),
        "owners_estimate": spy.get("owners"),
    }


def build(raw_root, out_root, curated_tags=None, names=None):
    t0 = time.time()
    os.makedirs(os.path.join(out_root, "comments"), exist_ok=True)
    games, months, players = [], {}, {}
    n_updates = n_changes = n_comments = 0
    fu = open(os.path.join(out_root, "updates.jsonl"), "w", encoding="utf-8")
    fc = open(os.path.join(out_root, "changes.jsonl"), "w", encoding="utf-8")
    for name in sorted(os.listdir(raw_root)):
        gdir = os.path.join(raw_root, name)
        if not (name.isdigit() and os.path.isdir(gdir)):
            continue
        appid = int(name)
        events = load(os.path.join(gdir, "events.json"), []) or []
        if not events:
            continue
        g = game_record(appid, gdir)
        if g["name"] == str(appid) and names and appid in names:
            g["name"] = names[appid]
        if curated_tags and not g["tags"] and str(appid) in curated_tags:
            g["tags"] = curated_tags[str(appid)]
            g["tags_source"] = "curated"
        elif g["tags"]:
            g["tags_source"] = "steamspy"
        games.append(g)

        # monthly review histogram
        hist = (load(os.path.join(gdir, "hist.json"), {}) or {}).get("results") or {}
        months[appid] = {
            "rollup_type": hist.get("rollup_type"),
            "rows": [[iso(r["date"])[:7], r.get("recommendations_up", 0), r.get("recommendations_down", 0)]
                     for r in hist.get("rollups") or [] if r.get("date")],
            "recent_daily": [[iso(r["date"]), r.get("recommendations_up", 0), r.get("recommendations_down", 0)]
                             for r in hist.get("recent") or [] if r.get("date")],
        }

        # concurrent players: steamcharts gives [[ms, players], ...]; reduce to daily means
        pl = load(os.path.join(gdir, "players.json"), None)
        if isinstance(pl, list) and pl:
            daily = defaultdict(list)
            for row in pl:
                try:
                    daily[iso(row[0] / 1000)].append(float(row[1]))
                except (TypeError, ValueError, IndexError):
                    continue
            players[appid] = [[d, round(statistics.mean(v))] for d, v in sorted(daily.items()) if d]

        approvals = []
        for ev in events:
            body = ev.get("announcement_body") or {}
            up = ev.get("votes_up") or body.get("voteupcount") or 0
            down = ev.get("votes_down") or body.get("votedowncount") or 0
            if up + down >= 50:
                approvals.append(down / (up + down))
        median_down = statistics.median(approvals) if approvals else None
        g["median_downvote_share"] = round(median_down, 4) if median_down is not None else None

        for ev in events:
            body = ev.get("announcement_body") or {}
            gid = str(ev.get("gid"))
            ts = ev.get("rtime32_start_time") or body.get("posttime")
            topic = ev.get("forum_topic_id") or body.get("forum_topic_id")
            up = ev.get("votes_up") or body.get("voteupcount") or 0
            down = ev.get("votes_down") or body.get("votedowncount") or 0
            text = body.get("body") or ""
            changes = blocks_to_changes(parse_bbcode(text))
            etype = ev.get("event_type")
            plain = " ".join(c["text"] for c in changes)
            cfile = os.path.join(gdir, "comments", f"{topic}.json") if topic else None
            cdata = load(cfile, None) if cfile and os.path.exists(cfile) else None
            comment_status = None
            fetched = 0
            if cdata:
                comment_status = cdata.get("status")
                rows = [{"id": c["id"], "pos": c["pos"], "ts": c.get("ts"), "a": c.get("author"),
                         "text": c.get("text", ""), "url": c.get("url")} for c in cdata.get("comments") or []]
                fetched = len(rows)
                if rows:
                    with open(os.path.join(out_root, "comments", f"{appid}_{topic}.jsonl"), "w",
                              encoding="utf-8") as f:
                        for r in rows:
                            f.write(json.dumps(r, ensure_ascii=False) + "\n")
                    n_comments += fetched
            upd = {
                "gid": gid, "appid": appid, "game": g["name"], "date": iso(ts), "ts": ts,
                "title": ev.get("event_name") or body.get("headline"),
                "event_type": etype, "event_type_name": TYPE_NAMES.get(etype, str(etype)),
                "is_update": etype in UPDATE_TYPES,
                "url": f"https://store.steampowered.com/news/app/{appid}/view/{gid}",
                "topic": str(topic) if topic else None,
                "thread_url": f"https://steamcommunity.com/app/{appid}/eventcomments/{topic}/" if topic else None,
                "votes_up": up, "votes_down": down,
                "downvote_share": round(down / (up + down), 4) if up + down else None,
                "comment_total": body.get("commentcount") or 0,
                "comments_fetched": fetched, "comment_status": comment_status,
                "n_changes": len(changes),
                "handling": handling_flags(plain),
                "text_len": len(plain),
            }
            fu.write(json.dumps(upd, ensure_ascii=False) + "\n")
            n_updates += 1
            for i, c in enumerate(changes):
                kinds, direction, is_fix, is_planned = classify(c["text"], c["heading"])
                rec = {
                    "id": f"{appid}:{gid}:{i}", "appid": appid, "gid": gid, "date": upd["date"], "ts": ts,
                    "i": i, "heading": c["heading"], "group": c["group"], "text": c["text"],
                    "block": c["kind_of_block"], "kinds": kinds, "direction": direction,
                    "is_fix": is_fix, "is_planned": is_planned,
                }
                fc.write(json.dumps(rec, ensure_ascii=False) + "\n")
                n_changes += 1
    fu.close()
    fc.close()
    with open(os.path.join(out_root, "games.json"), "w", encoding="utf-8") as f:
        json.dump(games, f, ensure_ascii=False, indent=1)
    with open(os.path.join(out_root, "months.json"), "w", encoding="utf-8") as f:
        json.dump(months, f)
    with open(os.path.join(out_root, "players.json"), "w", encoding="utf-8") as f:
        json.dump(players, f)
    meta = {"built": datetime.now(timezone.utc).isoformat(timespec="seconds"), "games": len(games),
            "updates": n_updates, "changes": n_changes, "comments": n_comments,
            "seconds": round(time.time() - t0, 1)}
    with open(os.path.join(out_root, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=1)
    return meta


if __name__ == "__main__":
    raw = sys.argv[1] if len(sys.argv) > 1 else "data/raw"
    out = sys.argv[2] if len(sys.argv) > 2 else "data/corpus"
    curated = load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "curated_tags.json"), {})
    print(json.dumps(build(raw, out, curated), indent=1))

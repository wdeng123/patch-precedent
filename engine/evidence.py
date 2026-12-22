"""Assemble the evidence for chosen precedents.

For each precedent (one announcement in one game) this gathers:
  - the announcement: date, type, link, thumbs up/down vs the game's usual share
  - the matched single changes, verbatim, with their section heading
  - player comments under that announcement that mention the change
  - review sentiment and volume, month before vs month after (Steam histogram)
  - concurrent players before vs after (when steamcharts data exists)
  - other announcements in the same window (possible confounders)
  - later changes in the same game that may have walked it back
All numbers keep their denominators; nothing here is a verdict.
"""
import json
import os
import re
import statistics
from datetime import date, datetime, timedelta, timezone

from textproc import tokens, clean_comment
from taxonomy import HANDLING

DAY = 86400
WALKBACK_RE = re.compile(r"\b(?:revert\w*|roll(?:ed|ing)? back|rollback|restor\w+|undo\w*|undid|no longer|"
                         r"remov\w*|reduc\w*|lower\w*|optional|toggle|again|returned?|back to)\b", re.I)


def _d(s):
    return datetime.strptime(s, "%Y-%m-%d").date()


def _month_shift(ym, k):
    y, m = int(ym[:4]), int(ym[5:7])
    m += k
    while m > 12:
        y, m = y + 1, m - 12
    while m < 1:
        y, m = y - 1, m + 12
    return f"{y:04d}-{m:02d}"


def review_window(corpus, appid, day):
    """Month before vs first full month after. Monthly data cannot separate events in the same month."""
    rows = {}
    for r in (corpus.months.get(appid) or {}).get("rows", []):  # young games come in weekly rows: add up per month
        a = rows.get(r[0], (0, 0)); rows[r[0]] = (a[0] + r[1], a[1] + r[2])
    if not rows:
        return None
    ym = day.strftime("%Y-%m")
    before_m = _month_shift(ym, -1)
    after_m = ym if day.day <= 10 else _month_shift(ym, 1)

    def stat(m):
        up, down = rows.get(m, (0, 0))
        n = up + down
        return {"month": m, "up": up, "down": down, "n": n, "positive": round(up / n, 4) if n else None}

    b, a = stat(before_m), stat(after_m)
    series = []
    for k in range(-6, 7):
        m = _month_shift(ym, k)
        up, down = rows.get(m, (0, 0))
        series.append([m, up, down])
    out = {"before": b, "after": a, "series": series,
           "note": "monthly counts; other events in the same month are mixed in"}
    if b["positive"] is not None and a["positive"] is not None:
        out["delta_positive_pts"] = round(100 * (a["positive"] - b["positive"]), 1)
    if b["n"] and a["n"]:
        out["volume_ratio"] = round(a["n"] / b["n"], 2)
    return out


def player_window(corpus, appid, day):
    rows = corpus.players.get(appid)
    if not rows:
        return None
    pts = {_d(d): v for d, v in rows}

    def mean(lo, hi):
        vals = [pts[day + timedelta(days=k)] for k in range(lo, hi + 1) if (day + timedelta(days=k)) in pts]
        return round(statistics.mean(vals)) if vals else None

    b, a, later = mean(-14, -1), mean(0, 13), mean(28, 56)
    out = {"before_14d": b, "after_14d": a, "days_28_56": later}
    if b:
        if a is not None:
            out["after_change_pct"] = round(100 * (a - b) / b, 1)
        if later is not None:
            out["later_change_pct"] = round(100 * (later - b) / b, 1)
    return out


def comment_evidence(corpus, upd, key_tokens, limit=60):
    if not upd.get("topic"):
        return {"available": False, "reason": "no comment thread"}
    path = os.path.join(corpus.root, "comments", f"{upd['appid']}_{upd['topic']}.jsonl")
    if not os.path.exists(path):
        return {"available": False, "reason": upd.get("comment_status") or "not collected",
                "comment_total": upd.get("comment_total")}
    rows = [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]
    keys = set(key_tokens)
    hits = []
    authors = set()
    t0 = upd.get("ts") or 0
    early = 0
    for r in rows:
        r["text"] = clean_comment(r.get("text", ""))
        toks = set(tokens(r["text"]))
        if r.get("ts") and t0 and r["ts"] - t0 <= 3 * DAY:
            early += 1
        if keys & toks:
            authors.add(r.get("a"))
            hits.append({"id": r["id"], "pos": r["pos"], "date": datetime.fromtimestamp(r["ts"], tz=timezone.utc)
                         .strftime("%Y-%m-%d") if r.get("ts") else None,
                         "text": r["text"][:500], "url": r.get("url"), "matched": sorted(keys & toks)})
    return {"available": True, "comment_total": upd.get("comment_total"), "fetched": len(rows),
            "fetched_within_3_days": early, "mentioning": len(hits), "mentioning_authors": len(authors),
            "key_terms": sorted(keys), "comments": hits[:limit],
            "note": "earliest comments, oldest first; most react to reading the notes, not to playing"}


def confounders(corpus, upd, before_days=14, after_days=30):
    t = upd.get("ts") or 0
    out = []
    for u in corpus.updates.values():
        if u["appid"] != upd["appid"] or u["gid"] == upd["gid"] or not u.get("ts"):
            continue
        if t - before_days * DAY <= u["ts"] <= t + after_days * DAY:
            out.append({"date": u["date"], "title": u["title"], "type": u["event_type_name"], "url": u["url"]})
    out.sort(key=lambda x: x["date"])
    return out


GENERIC = set(tokens("increased decreased reduced added removed adjusted changed improved attack attacks damage "
                    "time range speed weapon weapons following some certain player players enemy enemies effect "
                    "effects recovery skill skills value values amount type types normal issue game general balance "
                    "adjustment adjustments change changes pvp exclusive equipment upward downward misc other "
                    "improvement improvements note notes system systems"))


def _game_df(corpus, appid):
    cache = corpus.__dict__.setdefault("_game_df", {})
    if appid not in cache:
        from collections import Counter
        df, n = Counter(), 0
        for c in corpus.changes:
            if c["appid"] == appid:
                n += 1
                df.update(set(tokens(c["text"])) | set(tokens(c.get("heading") or "")))
        cache[appid] = (df, max(n, 1))
    return cache[appid]
NAME_RE = re.compile(r"(?:\b[A-Z][\w'’\-]+(?:\s+(?:of|the|and|de|du|la|von|to)\s+[A-Z][\w'’\-]+|\s+[A-Z][\w'’\-]+)*)"
                     r"|\b[A-Z]{2,}\b")
VERBS = set("Increased Decreased Reduced Added Removed Adjusted Changed Improved Fixed The A An This These Players "
            "Player We It In On For When If All Some Now New".split())


def names_in(text):
    out = set()
    for m in NAME_RE.finditer(text or ""):
        words = [w for w in m.group(0).split() if w not in VERBS]
        if words:
            out |= set(t for t in tokens(" ".join(words)) if t not in GENERIC and len(t) > 2)
    return out


def walkbacks(corpus, upd, matched, horizon_days=540, limit=5):
    """Later changes in the same game that name the same thing and read like a reversal or softening."""
    names, keys = set(), set()
    for c in matched:
        names |= names_in(c["text"]) | names_in(c.get("group") or "") | names_in((c.get("heading") or "").split(">")[-1])
        keys |= set(t for t in corpus.distinctive(c["text"], 8) if t not in GENERIC)
    df, n = _game_df(corpus, upd["appid"])
    names = {t for t in names if df[t] / n <= 0.02}
    keys = {t for t in keys if df[t] / n <= 0.05}
    if not (names or keys):
        return []
    t0 = upd.get("ts") or 0
    cands = []
    for c in corpus.changes:
        if c["appid"] != upd["appid"] or not c.get("ts") or c["ts"] <= t0 or c["ts"] > t0 + horizon_days * DAY:
            continue
        if c.get("is_fix"):
            continue
        ctoks = set(tokens(c["text"])) | set(tokens(c.get("group") or "")) | set(tokens(c.get("heading") or ""))
        name_hit = names & ctoks
        overlap = (keys & ctoks) | name_hit
        if not name_hit or len(overlap) < 2:
            continue
        wb = bool(WALKBACK_RE.search(c["text"])) or c.get("direction") in ("revert", "loosen", "remove")
        fb = bool(HANDLING["feedback_driven"].search(c["text"]))
        if not (wb or fb):
            continue
        u = corpus.updates.get(c["gid"]) or {}
        cands.append({"date": c["date"], "days_later": round((c["ts"] - t0) / DAY), "text": c["text"][:400],
                      "heading": c.get("heading"), "update_title": u.get("title"), "url": u.get("url"),
                      "overlap": sorted(overlap), "reads_like_reversal": wb, "cites_feedback": fb,
                      "score": len(overlap) + (1 if wb else 0) + (1 if fb else 0)})
    cands.sort(key=lambda x: (-x["score"], x["days_later"]))
    return cands[:limit]


COMMENT_GENERIC = set(tokens("like keep play playing get make want need think good bad time even still really people "
                            "thing things way going one also now new just know see say said would could should "
                            "alway always heard fans due excel coupl engage uphold"))


def evidence_for(corpus, gid, query_terms=None, change_ids=None):
    upd = corpus.updates[gid]
    game = corpus.games.get(upd["appid"]) or {}
    matched = [corpus.by_id[i] for i in (change_ids or []) if i in corpus.by_id]
    key = set()
    for t in query_terms or []:
        key |= set(tokens(t))
    for c in matched:
        key |= set(corpus.distinctive(c["text"], 5))
    key -= COMMENT_GENERIC
    day = _d(upd["date"])
    median = game.get("median_downvote_share")
    share = upd.get("downvote_share")
    return {
        "gid": gid, "appid": upd["appid"], "game": upd["game"], "title": upd["title"], "date": upd["date"],
        "url": upd["url"], "thread_url": upd.get("thread_url"), "event_type": upd["event_type_name"],
        "game_tags": list((game.get("tags") or {}).keys())[:8],
        "matched": [{"id": c["id"], "heading": c.get("heading"), "group": c.get("group"), "text": c["text"],
                     "kinds": c.get("kinds"), "direction": c.get("direction")} for c in matched],
        "handling_in_announcement": upd.get("handling"),
        "announcement_votes": {"up": upd["votes_up"], "down": upd["votes_down"], "down_share": share,
                               "game_median_down_share": median,
                               "vs_game_median": round(share / median, 2) if share and median else None},
        "reviews": review_window(corpus, upd["appid"], day),
        "players": player_window(corpus, upd["appid"], day),
        "comments": comment_evidence(corpus, upd, key),
        "same_window_events": confounders(corpus, upd),
        "possible_walkbacks": walkbacks(corpus, upd, matched),
    }

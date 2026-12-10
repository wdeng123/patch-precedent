#!/usr/bin/env python3
"""Patch Precedent command line.

  python pp.py build                         raw collector output -> searchable corpus
  python pp.py search --spec spec.json       shortlist precedents for a planned change
  python pp.py search "require an account to play online" --tags "Online Co-Op,PvE"
  python pp.py evidence --search out.json --pick GID,GID   evidence for chosen precedents
  python pp.py report report_input.json --out report.html  render the report page
  python pp.py info                          what the corpus holds
  python pp.py quick "reduce weapon damage" --tags "Online Co-Op,Shooter" --open
                                             one-step report page, no Claude

Paths default to ../data relative to this file; set PP_DATA to point elsewhere.
"""
import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
DATA = os.environ.get("PP_DATA") or os.path.join(HERE, "..", "data")


def _csv(s):
    return [x.strip() for x in s.split(",") if x.strip()] if s else []


def cmd_build(a):
    import build
    curated = json.load(open(os.path.join(HERE, "curated_tags.json"), encoding="utf-8"))
    names = {}
    gt = os.path.join(HERE, "..", "collector", "games.txt")
    if os.path.exists(gt):
        for line in open(gt, encoding="utf-8"):
            left, _, note = line.partition("#")
            if left.strip().isdigit() and note.strip():
                names[int(left.strip())] = note.split(" - ")[0].strip()
    meta = build.build(a.raw or os.path.join(DATA, "raw"), a.out or os.path.join(DATA, "corpus"), curated, names)
    print(json.dumps(meta, indent=1))


def _corpus(a):
    from corpus import Corpus
    return Corpus(getattr(a, "corpus", None) or os.path.join(DATA, "corpus"))


def cmd_search(a):
    spec = json.load(open(a.spec, encoding="utf-8")) if a.spec else {}
    if a.text:
        spec["text"] = a.text
    for key, val in (("terms", a.terms), ("kinds", a.kinds), ("directions", a.dirs), ("game_tags", a.tags)):
        if val:
            spec[key] = _csv(val)
    if a.limit:
        spec["limit"] = a.limit
    res = _corpus(a).search(spec)
    out = json.dumps(res, ensure_ascii=False, indent=1)
    if a.out:
        open(a.out, "w", encoding="utf-8").write(out)
        print(f"{len(res['results'])} precedents -> {a.out}")
    if not a.out or a.show:
        for p in res["results"]:
            sim = "" if p["game_similarity"] is None else f" sim={p['game_similarity']:.2f}"
            print(f"\n[{p['score']:.2f}{sim}] {p['game']} | {p['title']} | {p['date']} | gid={p['gid']}")
            for m in p["matched"][:3]:
                print(f"    - ({m['direction']}) {m['text'][:160]}")


def cmd_evidence(a):
    from evidence import evidence_for
    c = _corpus(a)
    picks = _csv(a.pick)
    terms, change_map = [], {}
    if a.search:
        s = json.load(open(a.search, encoding="utf-8"))
        q = s.get("query") or {}
        terms = (q.get("terms") or []) + [q.get("text") or ""]
        for p in s.get("results") or []:
            change_map[p["gid"]] = [m["id"] for m in p["matched"]]
        if not picks:
            picks = [p["gid"] for p in s.get("results") or []][: a.top]
    if a.changes:
        for cid in _csv(a.changes):
            gid = cid.split(":")[1]
            change_map.setdefault(gid, [])
            if cid not in change_map[gid]:
                change_map[gid].append(cid)
    out = [evidence_for(c, gid, terms, change_map.get(gid)) for gid in picks]
    text = json.dumps(out, ensure_ascii=False, indent=1)
    if a.out:
        open(a.out, "w", encoding="utf-8").write(text)
        print(f"evidence for {len(out)} precedents -> {a.out}")
    else:
        print(text)


def cmd_report(a):
    import report
    data = json.load(open(a.input, encoding="utf-8"))
    path = report.render(data, a.out)
    print(path)


def cmd_quick(a):
    """One step, no Claude: search, gather evidence for the top precedents, render the page.

    Comparability is not judged and comments are not coded; the page says so.
    """
    import report
    from evidence import evidence_for
    from taxonomy import classify
    c = _corpus(a)
    text = a.text.strip()
    tags = _csv(a.tags)
    kinds, direction, _, _ = classify(text)
    spec = {"text": text, "terms": _csv(a.terms), "kinds": kinds,
            "directions": [direction] if direction and direction != "fix" else [],
            "game_tags": tags, "limit": max(a.top * 3, 20), "max_per_game": 2}
    res = c.search(spec)
    picks = res["results"][: a.top]
    if not picks:
        print("No precedent matched. Try other words, the way patch notes would phrase the change.")
        return
    qterms = spec["terms"] + [text]
    precedents = []
    for i, p in enumerate(picks, 1):
        e = evidence_for(c, p["gid"], qterms, [m["id"] for m in p["matched"]])
        words = sorted({w for m in p["matched"] for w in (m.get("kinds") or [])})
        e.update({"n": i, "group": p["group"], "game_similarity": p["game_similarity"],
                  "why_comparable": "Found by keyword match" + (f" ({', '.join(words)})" if words else "")
                                    + ". Not yet checked: read the change below and judge whether it is really comparable.",
                  "coding": None})
        wb = (e.get("possible_walkbacks") or [None])[0]
        e["walkback"] = ({"status": "unclear", "date": wb["date"], "days_later": wb["days_later"], "text": wb["text"],
                          "url": wb["url"], "note": "possible, not confirmed"} if wb else
                         {"status": "no", "note": "no later change found that names the same thing"})
        precedents.append(e)

    def line(e):
        av, rv = e["announcement_votes"], e.get("reviews") or {}
        bits = []
        if av.get("vs_game_median"):
            bits.append(f"thumbs-down {av['vs_game_median']}x the game's usual share")
        if rv.get("delta_positive_pts") is not None:
            bits.append(f"positive reviews {rv['delta_positive_pts']:+} pts")
        return f"{e['game']}, {e['title']} ({e['date']}): " + "; ".join(bits)

    hot = [e for e in precedents if (e["announcement_votes"].get("vs_game_median") or 0) >= 1.5
           or ((e.get("reviews") or {}).get("delta_positive_pts") or 0) <= -10]
    calm = [e for e in precedents if e not in hot and (e["announcement_votes"].get("vs_game_median") or 9) <= 0.9]
    wbs = [e for e in precedents if e["walkback"]["status"] == "unclear"]
    summary = {
        "headline": f"Automatic run: {len(precedents)} candidate precedents in "
                    f"{len({e['game'] for e in precedents})} games, found by keyword and not yet judged. "
                    "Some may not be truly comparable; for a full reading, ask Claude with the precedent skill.",
        "minefields": [{"text": line(e), "refs": [e["n"]]} for e in hot],
        "accepted": [{"text": line(e), "refs": [e["n"]]} for e in calm],
        "checklist": ["Open each precedent and check that its change is really like yours."]
                     + ([f"Read the comments under #{hot[0]['n']}, the most disliked one here."] if hot else [])
                     + ([f"Check the possible walk-back under #{wbs[0]['n']}: did the studio reverse it?"] if wbs else [])
                     + ["Ask Claude for a full report: it judges comparability, codes the comments and writes the lessons."],
        "value_read": "Numbers are proxies (review sentiment, review volume, concurrent players), never revenue, and "
                      "monthly review counts mix in everything else that happened that month.",
    }
    data = {"query": {"change": text, "game_profile": {"description": "", "tags": tags}},
            "corpus": c.meta, "summary": summary, "precedents": precedents}
    data["method"] = report.DEFAULT_METHOD + [
        "This page was made automatically, without Claude: precedents are keyword matches ranked by the engine, "
        "comments are listed but not coded, and walk-backs are only candidates."]
    out = a.out or os.path.join(HERE, "..", "reports", "last-report.html")
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    report.render(data, out)
    print(f"{len(precedents)} precedents -> {os.path.abspath(out)}")
    if a.open:
        path = os.path.abspath(out)
        if os.name == "nt":
            os.startfile(path)  # opens in the default browser on Windows
        else:
            import webbrowser
            webbrowser.open("file://" + path)


def cmd_info(a):
    c = _corpus(a)
    print(json.dumps(c.meta, indent=1))
    for g in sorted(c.games.values(), key=lambda g: g["name"]):
        n = sum(1 for u in c.updates.values() if u["appid"] == g["appid"])
        print(f"  {g['appid']:>8}  {g['name'][:40]:40}  {n:4d} announcements  tags: {', '.join(list(g['tags'])[:5])}")


def main():
    try:  # keep the Windows console from crashing on unusual characters
        sys.stdout.reconfigure(errors="replace")
    except Exception:
        pass
    ap = argparse.ArgumentParser(description="Patch Precedent")
    ap.add_argument("--corpus", help="corpus folder (default: data/corpus)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build"); b.add_argument("--raw"); b.add_argument("--out"); b.set_defaults(f=cmd_build)
    s = sub.add_parser("search")
    s.add_argument("text", nargs="?")
    s.add_argument("--spec"); s.add_argument("--terms"); s.add_argument("--kinds"); s.add_argument("--dirs")
    s.add_argument("--tags"); s.add_argument("--limit", type=int); s.add_argument("--out"); s.add_argument("--show", action="store_true")
    s.set_defaults(f=cmd_search)
    e = sub.add_parser("evidence")
    e.add_argument("--search"); e.add_argument("--pick"); e.add_argument("--changes"); e.add_argument("--top", type=int, default=10)
    e.add_argument("--out"); e.set_defaults(f=cmd_evidence)
    r = sub.add_parser("report"); r.add_argument("input"); r.add_argument("--out", default="report.html"); r.set_defaults(f=cmd_report)
    i = sub.add_parser("info"); i.set_defaults(f=cmd_info)
    q = sub.add_parser("quick", help="one-step report without Claude")
    q.add_argument("text"); q.add_argument("--tags"); q.add_argument("--terms"); q.add_argument("--top", type=int, default=8)
    q.add_argument("--out"); q.add_argument("--open", action="store_true"); q.set_defaults(f=cmd_quick)
    a = ap.parse_args()
    a.f(a)


if __name__ == "__main__":
    main()

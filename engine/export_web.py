"""Export the corpus as compact files for the web app (webapp/data/)."""
import json, os, sys, glob
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from taxonomy import KINDS, HANDLING
from textproc import clean_comment

KIND_NAMES = list(KINDS.keys())
DIRS = ["restrict", "loosen", "add", "remove", "rework", "revert", "fix"]
HANDLING_NAMES = list(HANDLING.keys())


def jsonl(p):
    with open(p, encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield json.loads(line)


def main(corpus, out, max_comments=150, max_text=300):
    os.makedirs(out, exist_ok=True)
    games = json.load(open(os.path.join(corpus, "games.json"), encoding="utf-8"))
    g_out = [{"appid": g["appid"], "name": g["name"], "tags": dict(list(g["tags"].items())[:15]),
              "median_down": g.get("median_downvote_share"), "release": g.get("release")} for g in games]
    updates = list(jsonl(os.path.join(corpus, "updates.jsonl")))
    updates.sort(key=lambda u: (u["appid"], u.get("ts") or 0))
    uidx = {u["gid"]: i for i, u in enumerate(updates)}
    u_cols = ["gid", "appid", "date", "ts", "title", "type", "is_update", "up", "down", "comments", "topic", "handling"]
    u_rows = [[u["gid"], u["appid"], u["date"], u.get("ts"), u.get("title") or "", u.get("event_type_name"),
               1 if u.get("is_update") else 0, u.get("votes_up") or 0, u.get("votes_down") or 0,
               u.get("comment_total") or 0, u.get("topic"),
               sum(1 << HANDLING_NAMES.index(h) for h in (u.get("handling") or []) if h in HANDLING_NAMES)]
              for u in updates]
    heads, hidx = [], {}
    c_rows = []
    for c in jsonl(os.path.join(corpus, "changes.jsonl")):
        h = c.get("heading") or ""
        if c.get("group"):
            h = (h + " > " if h else "") + c["group"]
        if h not in hidx:
            hidx[h] = len(heads); heads.append(h)
        kinds = sum(1 << KIND_NAMES.index(k) for k in (c.get("kinds") or []) if k in KIND_NAMES)
        d = DIRS.index(c["direction"]) + 1 if c.get("direction") in DIRS else 0
        flags = (1 if c.get("is_fix") else 0) | (2 if c.get("is_planned") else 0)
        text = c["text"] if len(c["text"]) <= 600 else c["text"][:597] + "..."
        c_rows.append([uidx[c["gid"]], hidx[h], text, kinds, d, flags])
    json.dump({"cols": u_cols, "rows": u_rows}, open(os.path.join(out, "updates.json"), "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    json.dump({"kinds": KIND_NAMES, "dirs": DIRS, "handling": HANDLING_NAMES, "heads": heads, "rows": c_rows},
              open(os.path.join(out, "changes.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    json.dump(g_out, open(os.path.join(out, "games.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    months = json.load(open(os.path.join(corpus, "months.json")))
    def by_month(rows):  # Steam returns weekly rows for young games: add them up per month
        out = {}
        for k, up, down in rows:
            a = out.setdefault(k, [0, 0]); a[0] += up; a[1] += down
        return [[k, a[0], a[1]] for k, a in sorted(out.items())]
    json.dump({k: by_month(v["rows"]) for k, v in months.items()}, open(os.path.join(out, "months.json"), "w"), separators=(",", ":"))
    players = json.load(open(os.path.join(corpus, "players.json")))
    json.dump(players, open(os.path.join(out, "players.json"), "w"), separators=(",", ":"))
    meta = json.load(open(os.path.join(corpus, "meta.json")))
    # comments, one file per game: {topic: [[pos, ts, id, text], ...]}
    per_game = defaultdict(dict)
    n_c = 0
    for p in glob.glob(os.path.join(corpus, "comments", "*.jsonl")):
        appid, topic = os.path.basename(p)[:-6].split("_", 1)
        rows = []
        for r in jsonl(p):
            if r["pos"] >= max_comments:
                continue
            t = clean_comment(r.get("text") or "")
            if not t:
                continue
            if len(t) > max_text:
                t = t[: max_text - 1] + "…"
            rows.append([r["pos"], r.get("ts"), r["id"], t])
        rows.sort()
        per_game[appid][topic] = rows
        n_c += len(rows)
    sizes = {}
    for appid, threads in per_game.items():
        fn = os.path.join(out, f"c_{appid}.json")
        json.dump(threads, open(fn, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        sizes[appid] = os.path.getsize(fn)
    meta.update({"comments_shipped": n_c, "max_comments_per_thread": max_comments,
                 "comment_files": sorted(per_game.keys())})
    json.dump(meta, open(os.path.join(out, "meta.json"), "w"), indent=1)
    total = sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out))
    print(json.dumps({"updates": len(u_rows), "changes": len(c_rows), "heads": len(heads), "comments": n_c,
                      "total_MB": round(total / 1e6, 1),
                      "files_MB": {f: round(os.path.getsize(os.path.join(out, f)) / 1e6, 2) for f in sorted(os.listdir(out))}}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "data", "corpus"),
         sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "..", "webapp", "data"))

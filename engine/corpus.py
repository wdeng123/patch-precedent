"""Load the built corpus and search it.

Search is two-stage by design:
  1. here: cheap, transparent recall (BM25 over single changes + facet bonuses),
     grouped into precedents (one announcement in one game);
  2. Claude: reads the shortlist and keeps only the changes that are really
     comparable, saying why. The skill file describes that step.
"""
import json
import math
import os
import re
from collections import Counter, defaultdict

from textproc import tokens

K1, B = 1.2, 0.75


def jsonl(path):
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield json.loads(line)


class Corpus:
    def __init__(self, root):
        self.root = root
        self.games = {g["appid"]: g for g in json.load(open(os.path.join(root, "games.json"), encoding="utf-8"))}
        self.updates = {u["gid"]: u for u in jsonl(os.path.join(root, "updates.jsonl"))}
        self.changes = list(jsonl(os.path.join(root, "changes.jsonl")))
        self.by_id = {c["id"]: c for c in self.changes}
        self.months = {int(k): v for k, v in json.load(open(os.path.join(root, "months.json"))).items()}
        pl = os.path.join(root, "players.json")
        self.players = {int(k): v for k, v in json.load(open(pl)).items()} if os.path.exists(pl) else {}
        self.meta = json.load(open(os.path.join(root, "meta.json")))
        self._index()

    # ------------------------------------------------------------ index
    def _index(self):
        self.doc_toks = []
        df = Counter()
        for c in self.changes:
            toks = tokens(c["text"]) + tokens(c.get("heading") or "")[:6] + tokens(c.get("group") or "")[:6]
            self.doc_toks.append(toks)
            df.update(set(toks))
        n = len(self.changes) or 1
        self.idf = {t: math.log(1 + (n - d + 0.5) / (d + 0.5)) for t, d in df.items()}
        self.avgdl = sum(len(t) for t in self.doc_toks) / n
        self.postings = defaultdict(list)
        for i, toks in enumerate(self.doc_toks):
            for t, f in Counter(toks).items():
                self.postings[t].append((i, f))

    def bm25(self, qtoks):
        scores = defaultdict(float)
        for t in set(qtoks):
            idf = self.idf.get(t)
            if not idf:
                continue
            for i, f in self.postings[t]:
                dl = len(self.doc_toks[i])
                scores[i] += idf * f * (K1 + 1) / (f + K1 * (1 - B + B * dl / self.avgdl))
        return scores

    def distinctive(self, text, k=6):
        toks = [t for t in set(tokens(text)) if len(t) > 2]
        toks.sort(key=lambda t: -self.idf.get(t, 0))
        return toks[:k]

    # ------------------------------------------------------- game profile
    def game_similarity(self, appid, profile_tags):
        """Cosine similarity between a game's Steam tags and the user's profile tags (0..1)."""
        if not profile_tags:
            return None
        g = self.games.get(appid) or {}
        gt = {k.lower(): v for k, v in (g.get("tags") or {}).items()}
        if not gt:
            return None
        if isinstance(profile_tags, dict):
            pt = {k.lower(): float(v) for k, v in profile_tags.items()}
        else:  # ordered list: earlier tags weigh more
            pt = {t.lower(): 1.0 - 0.04 * i for i, t in enumerate(profile_tags)}
        dot = sum(w * gt.get(t, 0) for t, w in pt.items())
        na = math.sqrt(sum(w * w for w in pt.values()))
        nb = math.sqrt(sum(w * w for w in gt.values()))
        return round(dot / (na * nb), 3) if na and nb else 0.0

    # ----------------------------------------------------------- search
    def search(self, spec):
        text = spec.get("text") or ""
        terms = spec.get("terms") or []
        qtoks = tokens(text) + [t for term in terms for t in tokens(term)]
        phrases = [p.lower() for p in terms if " " in p.strip()]
        kinds = set(spec.get("kinds") or [])
        dirs = set(spec.get("directions") or [])
        exclude = set(spec.get("exclude_appids") or [])
        include_fixes = bool(spec.get("include_fixes"))
        updates_only = bool(spec.get("updates_only"))
        raw = self.bm25(qtoks)
        if not raw:
            return {"query": spec, "results": [], "note": "no term in the query appears in the corpus"}
        top = max(raw.values())
        scored = []
        for i, s in raw.items():
            c = self.changes[i]
            if c["appid"] in exclude:
                continue
            u = self.updates.get(c["gid"]) or {}
            if updates_only and not u.get("is_update"):
                continue
            sc = s / top
            low = c["text"].lower()
            sc += min(0.4, 0.2 * sum(1 for p in phrases if p in low))
            if kinds and kinds & set(c.get("kinds") or []):
                sc += 0.25
            if dirs and c.get("direction") in dirs:
                sc += 0.15
            if c.get("is_fix") and not include_fixes:
                sc *= 0.3
            if c.get("is_planned"):
                sc *= 0.8
            scored.append((sc, i))
        scored.sort(reverse=True)

        by_update = defaultdict(list)
        for sc, i in scored[:4000]:
            by_update[self.changes[i]["gid"]].append((sc, i))
        profile = spec.get("game_tags")
        threshold = spec.get("similar_threshold", 0.45)
        precedents = []
        for gid, hits in by_update.items():
            hits.sort(reverse=True)
            best = hits[0][0]
            keep = [h for h in hits if h[0] >= 0.6 * best][:4]
            u = self.updates[gid]
            sim = self.game_similarity(u["appid"], profile)
            score = best + 0.05 * min(3, len(keep) - 1)
            precedents.append({
                "gid": gid, "appid": u["appid"], "game": u["game"], "title": u["title"], "date": u["date"],
                "url": u["url"], "event_type": u["event_type_name"], "is_update": u["is_update"],
                "score": round(score, 3), "game_similarity": sim,
                "group": ("similar_games" if (sim is not None and sim >= threshold) else
                          ("other_games" if sim is not None else "all")),
                "votes_up": u["votes_up"], "votes_down": u["votes_down"],
                "comment_total": u["comment_total"], "comments_fetched": u["comments_fetched"],
                "matched": [{"id": self.changes[i]["id"], "text": self.changes[i]["text"],
                             "heading": self.changes[i]["heading"], "kinds": self.changes[i]["kinds"],
                             "direction": self.changes[i]["direction"], "score": round(sc, 3)} for sc, i in keep],
            })
        precedents.sort(key=lambda p: -p["score"])
        per_game = spec.get("max_per_game", 3)
        limit = spec.get("limit", 30)
        out, seen = [], Counter()
        for p in precedents:
            if seen[p["appid"]] >= per_game:
                continue
            seen[p["appid"]] += 1
            out.append(p)
            if len(out) >= limit:
                break
        groups = Counter(p["group"] for p in out)
        return {"query": spec, "corpus": self.meta, "groups": groups, "results": out}

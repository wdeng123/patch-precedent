# Patch Precedent: architecture

*Working name. Version 0.1, 2026-12-09.*

## 1. What it is for

A developer is about to ship a change. Before shipping it, they describe it in one sentence ("Require a
PlayStation Network account to play on PC") and, optionally, say what kind of game theirs is. Patch
Precedent finds **comparable changes that other games already shipped**, puts games like theirs first,
and shows for each one what happened next:

- what players said and why, with links to the original posts;
- how review sentiment and activity moved around it;
- whether the studio later walked it back or softened it;
- how the studio announced and handled it (warning, opt-in, compensation, explanation).

It then sums up: the minefields, the approaches players accepted, a pre-ship checklist, and a "value"
reading for both players and the studio, with its limits stated on the page.

Nothing like this exists in the tools we surveyed (Levellr, FirstLook, AppFollow, Accord, Player XP,
Affogata, GGWP Pulse, Apify review analyzers): they all analyse a studio's *own* community.
Patch Precedent looks *across* games.

## 2. Design principles

1. **The unit is one change, not one patch.** Players unbundle patches (pilot: 21 of 104 on-topic Elden
   Ring 1.14 comments accepted one part and rejected another). Every announcement is split into single
   changes, and matching happens at that level.
2. **Evidence before verdicts.** Every claim on the page links to the post or the number it rests on.
3. **Say how strong each piece of evidence is.** There are three levels and they are never mixed:
   - *per change*: comments that name the change;
   - *per announcement*: thumbs up/down on the announcement itself;
   - *per month*: Steam's review histogram, which mixes in everything else that month.
4. **Co-occurrence is not cause.** Each precedent lists the other announcements in its window.
5. **No revenue data exists publicly.** "Value" is player sentiment and activity, and the page says so.
6. **Claude drafts, people review.** Stance and reason codes follow the project codebook
   (`notes/codebook.md` in the fleet repo) and are marked as drafts until reviewed.
7. **Privacy.** No player names are stored. Comments keep an anonymous author key, the text, the time
   and a link to the public post.
8. **Steam first, sources pluggable.** Version 1 uses Steam only. Reddit is blocked on every automated
   route we have, so it can only enter later as hand-collected or official-API data.

## 3. System overview

```
 your computer (can reach Steam)          anywhere (Claude, a laptop)                 the person
┌──────────────────────────┐   raw    ┌───────────────────────────────┐   corpus   ┌─────────────────────────┐
│ collector/collect.py     │ ───────▶ │ engine/build.py               │ ─────────▶ │ Claude skill "precedent"│
│  announcements, comments,│  JSON    │  split into single changes,   │  JSONL     │  1 parse the change     │
│  review histogram, tags, │          │  facets, per-game baselines   │            │  2 search (engine)      │
│  concurrent players      │          └───────────────────────────────┘            │  3 judge comparability  │
└──────────────────────────┘                                                       │  4 evidence (engine)    │
                                                                                   │  5 code comments        │
                                                                                   │  6 synthesise           │
                                                                                   │  7 report page (HTML)   │
                                                                                   └─────────────────────────┘
```

The split between code and Claude is deliberate. Code does what must be exact and repeatable (download,
parse, count, compare windows, find candidates). Claude does what needs reading (is this really the same
kind of change? what does this comment object to?). Every Claude judgment is shown next to the evidence
it was made from.

## 4. Data sources (verified 2026-12-09 from the built-in browser and the collector)

| What | Endpoint | Notes |
|---|---|---|
| All announcements of a game | `store.steampowered.com/events/ajaxgetpartnereventspageable/?appid=…&offset=…&count=100` | Full history (Elden Ring 98, Apex Legends 627). Type (patch / update / news), full text, thumbs up/down, comment count, comment-thread id. |
| Comments under an announcement | `steamcommunity.com/comment/ForumTopic/render/<owner>/<forum>/` | Oldest first, 100 per request, anonymous. Works for mature-rated games. We keep the earliest 300. |
| Review histogram | `store.steampowered.com/appreviewhistogram/<appid>` | Monthly recommend / not-recommend for the whole life of the game, plus the last 30 days daily. |
| Store metadata | `store.steampowered.com/api/appdetails` | Name, genres, developer, release date. |
| Community tags | `steamspy.com/api.php?request=appdetails` | Third party. Tag vote counts, used for "games like yours". Curated fallback in `engine/curated_tags.json`. |
| Concurrent players | `steamcharts.com/app/<appid>/chart-data.json` | Third party. Used for activity before and after. |
| Not usable | `store.steampowered.com/appreviews/<appid>?json=1` | Redirects to the store front from this network for every game, including unrated ones. |
| Not touched | Age-gated store pages | Bypassing the age check is not ours to do; the endpoints above do not need it. |

The collector runs on the user's machine because Claude's sandboxes (cloud and desktop VM) cannot reach
Steam. It is standard-library Python, resumable, rate-limited (4 workers, ~0.6 s between requests each).

## 5. Data model (`data/corpus/`)

| File | One record per | Key fields |
|---|---|---|
| `games.json` | game | appid, name, tags (with weights), genres, developer, median thumbs-down share |
| `updates.jsonl` | announcement | gid, date, title, type, url, votes, comment total, handling signals |
| `changes.jsonl` | single change | id `appid:gid:i`, heading path, group, text (verbatim), kinds, direction, is_fix |
| `comments/<appid>_<topic>.jsonl` | comment | position, time, anonymous author key, text, link |
| `months.json` | game × month | recommend up / down |
| `players.json` | game × day | mean concurrent players |

**Facets** (rule-based, `engine/taxonomy.py`): *kind* (balance, difficulty, economy, monetization,
progression, online, ui_ux, technical, modding, social, content, presentation, narrative) and *direction*
(restrict, loosen, add, remove, rework, revert, fix). They only help recall and filtering; the final
judgment of comparability is Claude's.

## 6. Finding precedents

Two axes, kept separate:

1. **Is it the same kind of change?** Stage 1 (code, `corpus.py`): BM25 over single changes, using the
   developer's sentence plus terms Claude adds (synonyms, the way patch notes phrase it), with bonuses
   for matching kind and direction and a penalty for plain bug fixes. Results are grouped into
   precedents (one announcement in one game), at most three per game. Stage 2 (Claude): read the
   shortlist and keep only true analogues, with a one-line reason each.
2. **Is it a game like yours?** Cosine similarity between Steam tag weights. Precedents are shown in
   two groups: games like yours, then other games. If the first group is empty, the page says so and
   the cross-genre precedents carry the answer.

## 7. Evidence per precedent (`evidence.py`)

| Signal | Level | How |
|---|---|---|
| Thumbs on the announcement | announcement | down share, and the ratio to the game's own median |
| Comments that mention the change | change | earliest 300 comments, matched on the change's key terms; Claude codes stance and reasons |
| Review sentiment | month | positive share, month before vs first full month after |
| Activity | month / day | reviews written (ratio) and concurrent players (2 weeks before vs after, and 1–2 months after) |
| Walked back? | change | later changes in the same game naming the same thing and reading like a reversal or softening; Claude confirms |
| Handling | announcement | text signals: advance notice / test branch, optional or legacy option, compensation or apology, explanation, cites feedback |
| Same window | announcement | the game's other announcements from 2 weeks before to 30 days after |

## 8. The value reading

- **Players' side:** comment stance and reasons, thumbs relative to the game's norm, review sentiment.
- **Studio's side:** activity (reviews written, concurrent players) and the cost of having to walk a
  change back.
- **Value map:** every precedent on one chart, x = sentiment change, y = activity change, ringed if it
  was walked back. A quadrant chart of proxies, labelled as such, never a revenue claim.

## 9. Interfaces

- **Claude plugin `patch-precedent`** in the student's marketplace. Its skill runs the seven steps in §3.
  The corpus ships with the plugin as compact files.
- **The report page**: one self-contained HTML file (data embedded, no network), published as an
  artifact for the case study. Filters (games like yours / other games), sorting, a value map, per-
  precedent cards, a table view, and a methods section.
- **The collector**, for adding games: one line per appid in `collector/games.txt`, then run it again.

## 10. Layout

```
patch-precedent/
  collector/   collect.py, games.txt, run-collect.cmd        runs on your machine
  engine/      pp.py (CLI), build.py, corpus.py, evidence.py, report.py, template.html,
               textproc.py, taxonomy.py, curated_tags.json
  data/raw/    collector output (local; contains public comment text)
  data/corpus/ built corpus (what the plugin ships)
  .claude-plugin/  marketplace.json + plugin.json (this repo is both)
  skills/      the "precedent" skill
  docs/        this file
```

## 11. Known limits

- Steam only; English announcement text; comments in any language but matched on English terms.
- Monthly review data cannot separate two events in the same month.
- Comments mostly react to reading the notes, not to playing the change.
- Rule-based facets misfire on unusual phrasing; they affect recall, not conclusions.
- Corpus choice shapes the answers. Batch 1 is 18 games chosen for spread of genres and change types,
  and deliberately includes games whose updates were mostly welcomed.

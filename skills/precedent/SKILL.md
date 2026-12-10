---
name: precedent
description: Look up how changes like the one a game developer is planning landed in other games (player reactions and reasons, sentiment and activity before and after, walk-backs, how it was handled) and produce a precedent report page. Use when someone describes a change they plan to make to a game and wants to know what happened when other games did something similar, what to avoid, or how to ship it.
---

# Patch Precedent

The person describes a change they plan to ship. You find comparable changes other games already shipped,
show what happened next, and sum up the minefields, what players accepted, and what to check before
shipping. You work from a prebuilt corpus of Steam data and a small Python engine; you do the reading
and judging, the engine does the searching and counting.

**Paths.** This file's folder is `skills/precedent/` inside the plugin. The engine is `engine/pp.py` and the
corpus is `data/corpus/`, both at the plugin root (two levels up from this file). Run the engine with
`python3 <plugin root>/engine/pp.py …` (on Windows `py -3`). Write working files to a scratch folder, not
into the plugin.

## 0. Before you start

- Ask at most one question, and only if the change is too vague to search ("make the game better").
  Otherwise go.
- Get the game profile if they gave one: a genre in words, Steam tags, or "like <game>". If they gave
  nothing, proceed without it (every precedent then lands in one group).
- Tell them in one line what you are about to do.

## 1. Turn the change into a search spec

Write `spec.json`. Patch notes are terse and formal ("Decreased the damage of…", "Players will now need
to link…"), so add the words patch notes would use, not only the person's words.

```json
{
  "text": "Require players to link a PlayStation Network account to play on PC",
  "terms": ["PlayStation Network", "PSN", "account", "link", "linking", "required", "sign in"],
  "kinds": ["online"],
  "directions": ["restrict", "add"],
  "game_tags": ["Online Co-Op", "Third-Person Shooter", "PvE", "Action"],
  "limit": 30, "max_per_game": 3
}
```

- `kinds`: balance, difficulty, economy, monetization, progression, online, ui_ux, technical, modding,
  social, content, presentation, narrative.
- `directions`: restrict (nerf, limit, require), loosen (buff, relax), add, remove, rework, revert, fix.
- `game_tags` use Steam's tag vocabulary ("Souls-like", "Roguelike", "Online Co-Op", "City Builder").
- Run `pp.py search --spec spec.json --out search.json --show`. If the shortlist is thin or off target,
  rewrite the terms and search again (two or three rounds is normal). Search one sub-change at a time
  when the plan bundles several.

## 2. Judge comparability (the step that matters most)

Read every shortlisted precedent's matched changes. Keep a precedent only if a developer would accept it
as "we did basically this". Same mechanism and same direction beat same keywords: a *buff* to a weapon
is not a precedent for a *nerf*; a cosmetic store item is not a precedent for a battle-pass price
change. Keep 4–10. For each kept one, write `why_comparable` in one plain sentence, and note the
change ids you rely on. Say so plainly if nothing in the corpus is comparable, and stop there with a
short answer rather than a padded report.

## 3. Gather the evidence

`pp.py evidence --search search.json --pick GID,GID,… --changes ID,ID,… --out evidence.json`

For each precedent this returns the announcement and its thumbs, the matched changes verbatim, comments
that mention the change (earliest first, with links), the review window, concurrent players when known,
other announcements in the same window, and candidate later changes that may have walked it back.

## 4. Read and code what players said

For each precedent, read the `comments` list (up to 60). Code each on-topic comment with the project
codebook:

- `stance`: support, oppose, split (accepts part of the bundle and rejects another part), none.
- `reasons` (as many as apply): readability, fairness/dodgeability, challenge, identity, tedium/fun,
  performance, accessibility, access_timing ("I missed the old version"), legitimacy, spectacle,
  workaround (rollback, downpatch, mods), design_alternative ("make it optional"), social, money/value,
  trust (broken promise, bait-and-switch), platform/account. Add a new reason only if two or more
  comments need it.
- Skip bait, jokes and off-topic comments; they are not counted.

Put the counts, the top reasons with counts, and 2–4 short quotes (each with its `url`) into `coding`.
Mark `status: "draft, coded by Claude, not reviewed"`. Never present the counts as the community's
view: they are the earliest commenters under one announcement, and the page says so.

## 5. Confirm walk-backs and handling

- Read `possible_walkbacks`. Set `walkback.status` to `yes` (reversed), `partly` (softened or made
  optional), `no` (nothing found; the change stayed), or `unclear`. Quote the later change and link it.
- Read `handling_in_announcement` and the announcement itself if needed; in `handling_note` say in one
  sentence how the studio introduced it (warning, test branch, opt-in, compensation, explanation).
- Look at `same_window_events`. If a sale, DLC launch or another big patch sits in the window, say so in
  `why_comparable` or the verdict, because the review and player numbers are then mixed.

## 6. Synthesise

Set `verdict` per precedent: `minefield` (clear backlash or walked back), `accepted`, `mixed`, or
`unclear`. Then write the summary:

- `headline`: one sentence answering "how did changes like this land?", with the count behind it
  ("Of 7 comparable changes, 4 drew backlash and 2 were walked back within two months").
- `minefields`: what went wrong, each tied to precedent numbers (`refs`).
- `accepted`: what players took well, with refs.
- `checklist`: 3–6 concrete things to do or decide before shipping, each traceable to a precedent.
- `value_read`: players' side vs the studio's side (activity, walk-back cost), in proxies, never revenue.

Plain language. No hype. Every claim traceable to a precedent number.

## 7. Render the page

Build `report_input.json`:

```json
{
  "query": {"change": "<their sentence>", "game_profile": {"description": "<their words>", "tags": ["…"]}},
  "corpus": <the "corpus" object from search.json>,
  "summary": {"headline": "…", "minefields": [{"text": "…", "refs": [1, 3]}], "accepted": […],
              "checklist": ["…"], "value_read": "…"},
  "precedents": [ <each evidence object, plus: "n", "group" (from search.json), "game_similarity",
                   "why_comparable", "verdict", "coding", "walkback", "handling_note"> ]
}
```

Number precedents in the order you want them read (games like theirs first). Then
`pp.py report report_input.json --out precedent-report.html`, and give the person the page (publish it as
an artifact if you can, otherwise send the file). In the reply: the headline, the two or three most
important minefields, and one line on how to read the page. Do not restate every precedent.

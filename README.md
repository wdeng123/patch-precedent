# Patch Precedent

Before you ship a change to your game, see how comparable changes landed in other games.

Type the change you are planning in one sentence. Patch Precedent finds similar changes other games
already shipped on Steam (games like yours first), and shows what happened next: what players said and
why (linked to the original posts), how review sentiment and activity moved, whether the studio walked
it back, and how it was announced. It ends with the minefields, what players accepted, and a checklist.

## Use it now

- **In the browser (easiest):** open https://wdeng123.github.io/patch-precedent/ . No account, no install.
  - **Search**: type the change you plan. It matches by meaning and by words, and says so when nothing is close.
  - **All updates**: every announcement on one timeline; filter by game, topic or title.
  - **Games**: monthly reviews and announcements for each of the 18 games.
  - **Check a draft**: paste your announcement; see which of five things studios do it leaves out.
  - A briefing can be shared as a link, copied as Markdown, or printed.
- **With Claude inside:** the same page opened as a claude.ai artifact also lets Claude judge which
  precedents are truly comparable, code the comments and write the lessons.
- The page's data is built with `python engine/export_web.py` (from `data/corpus` into `webapp/data/`);
  pushing to `main` republishes the site (`.github/workflows/pages.yml`).
- **Quick, on your own:** double-click `ask.cmd`, type the change in English and, if you like, your
  game's Steam tags. A report page opens in your browser. This mode ranks precedents by keyword and lists
  the comments; it does not judge comparability or code the comments.
- **Full report:** ask Claude with the `precedent` skill (this repo is the plugin). Claude keeps only
  the truly comparable precedents, codes the comments, and writes the minefields and the checklist.

## More

- How it works: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Add games: list appids in `collector/games.txt`, double-click `collector/run-collect.cmd`, then
  `python engine/pp.py build`.
- Ask: in Claude, with the plugin installed, describe the change you are planning.

Corpus batch 1: 18 games, every Steam announcement they have posted, split into single changes.

Search by meaning uses all-MiniLM-L6-v2 (Apache-2.0) through onnxruntime-web (MIT), in the visitor's
browser. The vectors are built with `engine/embeddings/`. Type: Barlow (SIL Open Font License).

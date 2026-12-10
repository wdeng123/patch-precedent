"""Render a precedent report (one self-contained HTML file) from report-input JSON."""
import html
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))

DEFAULT_METHOD = [
    "Source: Steam only. Every announcement each game posted on Steam (patch notes and news), split into single "
    "changes; the earliest comments under each announcement; Steam's monthly review counts; and, where available, "
    "concurrent players from steamcharts.com and community tags from steamspy.com.",
    "Finding precedents: keyword search over single changes (with Claude expanding the wording), then Claude keeps "
    "only changes that are actually comparable and says why. Games like yours are those whose Steam tags overlap "
    "your game's tags the most.",
    "Thumbs on the announcement are compared with that game's own usual share of thumbs-down, so a game with a "
    "grumpy community is not over-read.",
    "Review numbers are monthly: the month before vs the first full month after. Anything else that happened in "
    "those months is mixed in; the 'same window' list shows what else the studio announced.",
    "Comments are the earliest ones under each announcement. Most react to reading the notes, not to playing the "
    "change. Stance and reasons are coded by Claude with the project codebook and are drafts until a person "
    "reviews them; counts always show their denominator.",
    "'Walked back' means a later announcement from the same studio reverses or softens the same thing; candidates "
    "are found by shared wording and confirmed by reading them.",
    "There is no public revenue data. 'Value' here means player sentiment and activity, not money.",
]


def render(data, out_path):
    data = dict(data)
    data.setdefault("method", DEFAULT_METHOD)
    for i, p in enumerate(data.get("precedents") or [], 1):
        p.setdefault("n", i)
    tpl = open(os.path.join(HERE, "template.html"), encoding="utf-8").read()
    blob = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    title = html.escape((data.get("query") or {}).get("change", "report"))[:120]
    search = html.escape(("Precedent report for a planned game change: " + (data.get("query") or {}).get("change", "")
                          )[:220] + ". Lists comparable changes from other Steam games with what players said, review "
                         "sentiment before and after, whether the studio walked it back, and how it was announced, plus "
                         "a value-map scatter chart, a summary of minefields and a pre-ship checklist. Like a due-diligence "
                         "brief or a post-mortem digest for game updates.", quote=True)
    page = tpl.replace("__TITLE__", title).replace("__SEARCH__", search).replace("__DATA__", blob)
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(page)
    return out_path

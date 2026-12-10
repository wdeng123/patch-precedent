"""Rule-based facets for a single change.

These are deliberately simple and transparent: keyword lexicons over the change
text plus its section heading. They only shortlist candidates and power the
filters; Claude makes the final call on whether two changes are comparable.
"""
import re


def _rx(words):
    return re.compile(r"(?<![a-z0-9])(?:" + "|".join(words) + r")(?![a-z0-9])", re.I)


KINDS = {
    "balance": _rx([r"damage", r"dps", r"cooldowns?", r"nerf(?:ed|s)?", r"buff(?:ed|s)?", r"scaling", r"stats?",
                    r"health", r"hp", r"armou?r", r"stamina", r"recoil", r"spread", r"fire rate", r"reload",
                    r"magazine", r"ammo", r"stagger", r"poise", r"crit(?:ical)?", r"resistances?", r"weapons?",
                    r"abilit(?:y|ies)", r"perks?", r"skills?", r"talents?", r"class(?:es)?", r"heroes",
                    r"killers?", r"survivors?", r"legends?", r"builds?", r"meta", r"overpowered", r"balanc\w*",
                    r"stratagems?", r"spells?", r"gems?", r"uniques?", r"mods? (?:to|of) (?:weapons?|armou?r)"]),
    "difficulty": _rx([r"difficult\w*", r"easier", r"harder", r"boss(?:es)?", r"enem(?:y|ies)", r"aggression",
                       r"spawns?", r"spawn rates?", r"challeng\w*", r"hard mode", r"easy mode", r"story mode",
                       r"punishing", r"lethal\w*", r"accessib\w* mode"]),
    "economy": _rx([r"drop rates?", r"loot", r"rewards?", r"xp", r"experience", r"currenc(?:y|ies)", r"gold",
                    r"credits", r"costs?", r"crafting", r"craft", r"materials?", r"resources?", r"grind\w*",
                    r"farm(?:ing)?", r"vendors?", r"trad(?:e|ing)", r"market", r"income", r"payouts?", r"samples",
                    r"requisition", r"medals", r"salvage", r"scrap"]),
    "monetization": _rx([r"battle ?pass", r"premium", r"microtransactions?", r"purchas\w*", r"paid", r"pric\w+",
                         r"dlcs?", r"season pass", r"in-?game store", r"store", r"bundles?", r"coins", r"real money",
                         r"loot ?box\w*", r"monetiz\w*", r"subscription", r"super credits", r"silver", r"platinum",
                         r"refund\w*", r"expansion"]),
    "progression": _rx([r"progression", r"unlock\w*", r"level cap", r"level(?:l)?ing", r"level up", r"ranks?",
                        r"ranked", r"prestige", r"skill trees?", r"talent trees?", r"respec\w*", r"resets?", r"wipes?",
                        r"mastery", r"tiers?", r"seasons?", r"sunset\w*", r"vault\w*", r"power level", r"light level"]),
    "online": _rx([r"online", r"offline", r"servers?", r"accounts?", r"psn", r"playstation network",
                   r"account link\w*", r"link(?:ing)? (?:an? )?account", r"log ?in", r"always[- ]online",
                   r"matchmaking", r"cross-?play", r"anti-?cheat", r"easy ?anti-?cheat", r"eac", r"denuvo", r"drm",
                   r"connection", r"peer-to-peer", r"p2p", r"regions?", r"lobb(?:y|ies)", r"kernel"]),
    "ui_ux": _rx([r"ui", r"hud", r"menus?", r"interface", r"keybind\w*", r"controls?", r"controllers?",
                  r"tooltips?", r"inventory", r"quality of life", r"qol", r"settings?", r"options?", r"subtitles?",
                  r"colou?rblind", r"fonts?", r"map markers?", r"notifications?", r"tutorials?", r"onboarding"]),
    "technical": _rx([r"performance", r"fps", r"frame ?rates?", r"stutter\w*", r"crash\w*", r"memory", r"vram",
                      r"loading", r"load times?", r"graphics", r"resolution", r"dlss", r"fsr", r"ray tracing",
                      r"optimi[sz]\w*", r"saves?", r"save files?", r"stability", r"directx", r"vulkan", r"steam deck",
                      r"cpu", r"gpu", r"shader\w*"]),
    "modding": _rx([r"mods?", r"modding", r"modded", r"workshop", r"script extender", r"skse", r"f4se",
                    r"creation club", r"creations", r"mod support", r"modders?", r"downpatch\w*"]),
    "social": _rx([r"co-?op", r"multiplayer", r"pvp", r"pve", r"part(?:y|ies)", r"squads?", r"teams?", r"clans?",
                   r"guilds?", r"chat", r"friends?", r"voice chat", r"text chat", r"griefing", r"toxicity",
                   r"report\w* system", r"solo", r"matchmade"]),
    "content": _rx([r"new (?:maps?|modes?|areas?|regions?|bosses|weapons?|items?|quests?|characters?|enem(?:y|ies)|"
                    r"biomes?|missions?|levels?|planets?|ships?|outfits?|cosmetics?)", r"maps?", r"modes?",
                    r"missions?", r"quests?", r"zones?", r"biomes?", r"events?", r"cosmetics?", r"skins?"]),
    "presentation": _rx([r"visuals?", r"art style", r"textures?", r"models?", r"animations?", r"lighting",
                         r"music", r"audio", r"sounds?", r"voice[- ]?(?:over|acting|lines?)", r"vfx", r"effects?",
                         r"camera", r"cutscenes?", r"flashes", r"brightness"]),
    "narrative": _rx([r"story", r"questlines?", r"dialogues?", r"endings?", r"lore", r"companions?",
                      r"romance\w*", r"narrative", r"npcs?"]),
}

FIX_RE = re.compile(r"^(?:fixed|fixes|fix|resolved|addressed|corrected)\b|\bfixed (?:an? |the |some |several )?"
                    r"(?:issues?|bugs?|crash\w*|problems?|errors?)\b", re.I)
FIX_HEADING_RE = re.compile(r"bug ?fix|fixes|fixed|known issues", re.I)
PLANNED_HEADING_RE = re.compile(r"known issues|upcoming|coming soon|roadmap|next update|in the future|planned", re.I)

COSTLIKE = r"(?:costs?|cooldowns?|requirements?|price\w*|recovery|delay|charge time|wind-?up|startup|stamina (?:cost|consumption)|consumption|weight|spawn rates? of enem\w+)"
DIRECTIONS = [
    ("revert", re.compile(r"\b(?:revert\w*|rolled back|roll(?:ing)? back|rollback|restor\w+|undo\w*|undid|"
                          r"back to (?:the |its )?(?:original|previous|old)|return(?:ed|ing)? to (?:the |its )?"
                          r"(?:original|previous|old))\b", re.I)),
    ("restrict", re.compile(r"\b(?:increas\w*|rais\w*|higher)\b(?:(?!\band\b)[^.;,]){0,30}" + COSTLIKE, re.I)),
    ("loosen", re.compile(r"\b(?:reduc\w*|decreas\w*|lower\w*|less)\b(?:(?!\band\b)[^.;,]){0,30}" + COSTLIKE, re.I)),
    ("remove", re.compile(r"\b(?:remov\w*|disabl\w*|deprecat\w*|retir\w*|vault\w*|sunset\w*|discontinu\w*|"
                          r"no longer (?:available|possible|be able|allow\w*))\b", re.I)),
    ("restrict", re.compile(r"\b(?:reduc\w*|decreas\w*|lower\w*|nerf\w*|limit\w*|capp?\w*|restrict\w*|slower|"
                            r"weaker|shorter|requir\w*|must now|mandatory)\b", re.I)),
    ("loosen", re.compile(r"\b(?:increas\w*|rais\w*|buff\w*|improv\w*|boost\w*|faster|stronger|(?<!no )longer|"
                          r"extend\w*|expand\w*|more generous|relax\w*|no longer requir\w*|optional)\b", re.I)),
    ("add", re.compile(r"\b(?:add(?:ed|s|ing)?|introduc\w*|new)\b", re.I)),
    ("rework", re.compile(r"\b(?:rework\w*|overhaul\w*|redesign\w*|revamp\w*|replac\w*|chang\w*|adjust\w*|"
                          r"tweak\w*|updat\w*)\b", re.I)),
]

HANDLING = {
    "advance_notice": re.compile(r"\b(?:in (?:an|the) upcoming (?:update|patch)|next (?:week|update|patch|month)|"
                                 r"will be (?:changing|introduced|added|removed|coming)|we will be|we(?:'| a)re planning|"
                                 r"heads[- ]up|ahead of|preview|test server|pts|ptb|public test|beta branch|"
                                 r"experimental branch)\b", re.I),
    "optional": re.compile(r"\b(?:optional|opt[- ]?in|opt[- ]?out|toggle\w*|can now (?:choose|toggle|disable|"
                           r"turn)|setting to|in the settings|difficulty (?:option|setting)s?|you can choose|"
                           r"legacy (?:branch|version|mode)|beta branch)\b", re.I),
    "compensation": re.compile(r"\b(?:compensat\w*|refund\w*|for free|free of charge|gift\w*|make (?:this|it|things) "
                               r"right|apolog\w*|sorry|on the house|all players who|everyone who (?:owns|purchased))\b",
                               re.I),
    "explanation": re.compile(r"\b(?:because|in order to|our goal|we want(?:ed)? to|the reason|this change|"
                              r"intended to|aims? to|so that|we(?:'| ha)ve (?:heard|seen|read)|feedback|"
                              r"data shows|we noticed)\b", re.I),
    "feedback_driven": re.compile(r"\b(?:based on (?:your |community |player )?feedback|we(?:'| ha)ve heard|"
                                  r"we heard you|you asked|thanks to your feedback|listening to|after reading|"
                                  r"community feedback|player feedback)\b", re.I),
}


def classify(text, heading=""):
    """Return (kinds, direction, is_fix, is_planned)."""
    blob = f"{heading} :: {text}"
    kinds = [k for k, rx in KINDS.items() if rx.search(blob)]
    direction = None
    for name, rx in DIRECTIONS:
        if rx.search(text):
            direction = name
            break
    is_fix = bool(FIX_RE.search(text)) or (bool(FIX_HEADING_RE.search(heading or "")) and not direction)
    if FIX_RE.search(text):
        direction = "fix"
    is_planned = bool(PLANNED_HEADING_RE.search(heading or ""))
    return kinds, direction, is_fix, is_planned


def handling_flags(text):
    return sorted(k for k, rx in HANDLING.items() if rx.search(text or ""))

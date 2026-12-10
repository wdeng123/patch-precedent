"""Text handling: Steam BBCode -> structured blocks, and search tokenization."""
import html
import re

MEDIA_RES = [
    re.compile(r"\[img[^\]]*\].*?\[/img\]", re.S | re.I),
    re.compile(r"\[previewyoutube[^\]]*\].*?\[/previewyoutube\]", re.S | re.I),
    re.compile(r"\[video[^\]]*\].*?\[/video\]", re.S | re.I),
    re.compile(r"\[dynamiclink[^\]]*\].*?\[/dynamiclink\]", re.S | re.I),
    re.compile(r"\{STEAM_CLAN_IMAGE\}\S*"),
    re.compile(r"\{STEAM_APP_IMAGE\}\S*"),
]
TAG_RE = re.compile(r"\[(/?)([a-zA-Z0-9*]+)(?:[= ]([^\]]*))?\]")
STRUCT = {"h1", "h2", "h3", "h4", "h5", "*", "list", "olist", "p", "hr", "br", "tr", "table", "quote", "code"}
BOLD_ON, BOLD_OFF = "\x01", "\x02"
BULLET_RE = re.compile(r"^\s*(?:[-•‣◦⁃∙·*–—>]+|\d{1,2}[.)])\s+")
URL_RE = re.compile(r"https?://\S+")


QUOTE_RE = re.compile(r"\[quote(?:[= ][^\]]*)?\](?:(?!\[quote)[\s\S])*?\[/quote\]", re.I)
OPEN_QUOTE_RE = re.compile(r"\[quote(?:[= ][^\]]*)?\][\s\S]*$", re.I)


def clean_comment(text):
    """A player's comment as plain text: drop quoted posts (Steam's [quote=...] blocks),
    media, and markup, keep the words and line breaks they wrote themselves."""
    s = text or ""
    prev = None
    while prev != s:  # innermost quote first, so nested quotes go too
        prev, s = s, QUOTE_RE.sub(" ", s)
    s = OPEN_QUOTE_RE.sub(" ", s)  # a quote left open: everything after it is someone else's words
    for r in MEDIA_RES:
        s = r.sub(" ", s)
    s = re.sub(r"\[url=([^\]]*)\]([\s\S]*?)\[/url\]", r"\2", s, flags=re.I)
    s = TAG_RE.sub(" ", s)
    s = html.unescape(s)
    s = re.sub(r"[ \t ]+", " ", s)
    s = re.sub(r" *\n[\s]*", "\n", s)
    return s.strip()


def _clean_inline(s):
    s = s.replace(BOLD_ON, "").replace(BOLD_OFF, "")
    s = html.unescape(s)
    s = URL_RE.sub("", s)
    s = re.sub(r"[ \t ]+", " ", s)
    return s.strip()


def parse_bbcode(body):
    """Return a list of blocks: {"kind": "heading"|"item"|"para", "level", "depth", "text"}."""
    body = body or ""
    for rx in MEDIA_RES:
        body = rx.sub(" ", body)
    blocks = []
    buf = []
    heading_level = None
    list_depth = 0
    item_open = False

    def flush():
        nonlocal buf
        text = "".join(buf)
        buf = []
        if not text.strip():
            return
        if heading_level is not None:
            t = _clean_inline(text)
            if t:
                blocks.append({"kind": "heading", "level": heading_level, "depth": 0, "text": t})
            return
        lines = text.split("\n")
        if item_open:
            depth = max(list_depth, 1)
            main, subs = [], []
            for l in lines:
                c = _clean_inline(l)
                if not c:
                    continue
                if main and BULLET_RE.match(c):
                    subs.append(BULLET_RE.sub("", c, count=1).strip())
                elif subs:
                    subs[-1] += " " + c
                else:
                    main.append(c)
            first = " ".join(main)
            if first and not (subs and first.endswith(":")):
                blocks.append({"kind": "item", "level": None, "depth": depth, "text": first})
            if subs:
                label = first.rstrip(":").strip()
                if first.endswith(":"):
                    blocks.append({"kind": "label", "level": None, "depth": depth, "text": label})
                for s in subs:
                    blocks.append({"kind": "item", "level": None, "depth": depth + 1, "text": s})
            return
        for line in lines:
            raw = line.strip()
            if not raw:
                continue
            bold_only = raw.startswith(BOLD_ON) and raw.endswith(BOLD_OFF) and raw.count(BOLD_ON) == 1
            t = _clean_inline(raw)
            if not t:
                continue
            if ((bold_only and len(t) <= 80 and not t.endswith((".", "!", "?")))
                    or (len(t) <= 120 and t.endswith(":") and not BULLET_RE.match(t))):
                blocks.append({"kind": "heading", "level": 9, "depth": 0, "text": t.rstrip(":").strip()})
            elif BULLET_RE.match(t):
                lead = len(line) - len(line.lstrip())
                blocks.append({"kind": "item", "level": None, "depth": 1 + (1 if lead >= 2 else 0),
                               "text": BULLET_RE.sub("", t, count=1).strip()})
            else:
                blocks.append({"kind": "para", "level": None, "depth": 0, "text": t})

    pos = 0
    for m in TAG_RE.finditer(body):
        buf.append(body[pos:m.start()])
        pos = m.end()
        closing, tag = m.group(1) == "/", m.group(2).lower()
        if tag == "b":
            buf.append(BOLD_OFF if closing else BOLD_ON)
            continue
        if tag not in STRUCT:
            continue  # inline formatting, url, color, spoiler...: keep inner text
        if tag in ("h1", "h2", "h3", "h4", "h5"):
            flush()
            heading_level = None if closing else int(tag[1])
            continue
        if tag in ("list", "olist"):
            flush()
            item_open = False
            list_depth = max(0, list_depth - 1) if closing else list_depth + 1
            continue
        if tag == "*":
            flush()
            item_open = True
            continue
        if tag == "tr":
            flush()
            item_open = not closing
            continue
        # p, hr, br, table, quote, code
        if tag == "p" and item_open:
            if closing:
                buf.append(" ")
            continue
        flush()
    buf.append(body[pos:])
    flush()
    return blocks


def blocks_to_changes(blocks):
    """Attach heading context to item/para blocks; nested items get their parent as group."""
    heads = {}
    last_item_at_depth = {}
    out = []
    for b in blocks:
        if b["kind"] == "heading":
            lvl = b["level"]
            for k in list(heads):
                if k >= lvl:
                    del heads[k]
            heads[lvl] = b["text"]
            last_item_at_depth = {}
            continue
        text = b["text"]
        depth = b["depth"]
        if b["kind"] == "label":
            last_item_at_depth[depth] = text
            continue
        if len(text) < 8:
            continue
        group = None
        if depth > 1:
            parent = last_item_at_depth.get(depth - 1)
            if parent:
                group = parent
        if b["kind"] == "item":
            last_item_at_depth[depth] = text
        out.append({
            "heading": " > ".join(heads[k] for k in sorted(heads)),
            "group": group,
            "kind_of_block": b["kind"],
            "text": text,
        })
    return out


# ------------------------------------------------------------- search tokens

STOP = set("""a an the and or of to in on for with without by from at as is are was were be been being
this that these those it its into than then there their they them we our you your he she his her
will would can could should may might must not no yes do does did done has have had having
also only just so very more most less least much many some any all each every other such same own
when while where which who whom whose what why how about above after again against before below between
during over under until up down out off once here further both few nor too s t don now i me my
update updates patch patches version notes note fixed fix fixes issue issues bug bugs game players player""".split())

_SUFFIXES = [("ies", "y"), ("sses", "ss"), ("ness", ""), ("ments", "ment"), ("ing", ""), ("ed", ""),
             ("es", ""), ("s", "")]


def stem(w):
    if len(w) <= 4 or w.isdigit():
        return w
    for suf, rep in _SUFFIXES:
        if w.endswith(suf) and len(w) - len(suf) >= 3:
            base = w[: -len(suf)] + rep
            if suf in ("ing", "ed") and len(base) >= 2 and base[-1] == base[-2] and base[-1] not in "ls":
                base = base[:-1]
            return base
    return w


WORD_RE = re.compile(r"[a-z0-9][a-z0-9'+\-]*")


def tokens(text, keep_stop=False):
    out = []
    for w in WORD_RE.findall((text or "").lower().replace("’", "'")):
        w = w.strip("'-+")
        if not w or (not keep_stop and w in STOP):
            continue
        out.append(stem(w))
    return out

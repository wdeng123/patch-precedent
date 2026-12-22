// Patch Precedent search worker: loads the corpus, builds a BM25 index over single changes,
// answers search and evidence requests. Mirrors engine/corpus.py and engine/evidence.py.
"use strict";
const K1 = 1.2, B = 0.75, DAY = 86400;
const STOP = new Set(("a an the and or of to in on for with without by from at as is are was were be been being " +
  "this that these those it its into than then there their they them we our you your he she his her " +
  "will would can could should may might must not no yes do does did done has have had having " +
  "also only just so very more most less least much many some any all each every other such same own " +
  "when while where which who whom whose what why how about above after again against before below between " +
  "during over under until up down out off once here further both few nor too s t don now i me my " +
  "update updates patch patches version notes note fixed fix fixes issue issues bug bugs game players player").split(/\s+/));
const SUFFIXES = [["ies", "y"], ["sses", "ss"], ["ness", ""], ["ments", "ment"], ["ing", ""], ["ed", ""], ["es", ""], ["s", ""]];
function stem(w) {
  if (w.length <= 4 || /^\d+$/.test(w)) return w;
  for (const [suf, rep] of SUFFIXES) {
    if (w.endsWith(suf) && w.length - suf.length >= 3) {
      let base = w.slice(0, -suf.length) + rep;
      if ((suf === "ing" || suf === "ed") && base.length >= 2 && base[base.length - 1] === base[base.length - 2] && !"ls".includes(base[base.length - 1])) base = base.slice(0, -1);
      return base;
    }
  }
  return w;
}
const WORD = /[a-z0-9][a-z0-9'+\-]*/g;
function tokens(text, keepStop) {
  const out = [];
  const m = String(text || "").toLowerCase().replace(/’/g, "'").match(WORD) || [];
  for (let w of m) {
    w = w.replace(/^['\-+]+|['\-+]+$/g, "");
    if (!w || (!keepStop && STOP.has(w))) continue;
    out.push(stem(w));
  }
  return out;
}
const GENERIC = new Set(tokens("increased decreased reduced added removed adjusted changed improved attack attacks damage " +
  "time range speed weapon weapons following some certain player players enemy enemies effect effects recovery skill skills " +
  "value values amount type types normal issue game general balance adjustment adjustments change changes pvp exclusive " +
  "equipment upward downward misc other improvement improvements note notes system systems"));
const COMMENT_GENERIC = new Set(tokens("like keep play playing get make want need think good bad time even still really people " +
  "thing things way going one also now new just know see say said would could should alway always heard fans due"));
const NAME_RE = /(?:\b[A-Z][\w'’\-]+(?:\s+(?:of|the|and|de|du|la|von|to)\s+[A-Z][\w'’\-]+|\s+[A-Z][\w'’\-]+)*)|\b[A-Z]{2,}\b/g;
const VERBS = new Set("Increased Decreased Reduced Added Removed Adjusted Changed Improved Fixed The A An This These Players Player We It In On For When If All Some Now New".split(" "));
const WALKBACK_RE = /\b(?:revert\w*|roll(?:ed|ing)? back|rollback|restor\w+|undo\w*|undid|no longer|remov\w*|reduc\w*|lower\w*|optional|toggle|again|returned?|back to)\b/i;
const AD = /\b(wishlist|trailer|teaser|twitch drops?|merch\w*|free weekend|soundtrack|(weekend|week|mystery box|effects?|microtransaction) sale|sale\b.*(starts|now|-)|giveaway|livestream|gamescom|now available for pre)/i;
const FEEDBACK_RE = /\b(?:based on (?:your |community |player )?feedback|we(?:'|’| ha)ve heard|we heard you|you asked|thanks to your feedback|listening to|after reading|community feedback|player feedback)\b/i;

let C = null;
const commentCache = new Map();

async function fetchJSON(url, label) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(label + ": HTTP " + res.status);
  if (!res.body) return res.json();
  const reader = res.body.getReader();
  const chunks = []; let got = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    if (got - last > 500000) { last = got; postMessage({ type: "progress", label, got }); }
  }
  const buf = new Uint8Array(got); let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}

async function init(base) {
  const [games, ups, ch, months, players, meta] = await Promise.all([
    fetchJSON(base + "games.json", "games"), fetchJSON(base + "updates.json", "announcements"),
    fetchJSON(base + "changes.json", "changes"), fetchJSON(base + "months.json", "reviews"),
    fetchJSON(base + "players.json", "players"), fetchJSON(base + "meta.json", "meta")]);
  postMessage({ type: "progress", label: "index", got: 0 });
  const col = Object.fromEntries(ups.cols.map((c, i) => [c, i]));
  const U = ups.rows.map(r => ({ gid: r[col.gid], appid: r[col.appid], date: r[col.date], ts: r[col.ts], title: r[col.title],
    type: r[col.type], is_update: !!r[col.is_update], up: r[col.up], down: r[col.down], comments: r[col.comments],
    topic: r[col.topic], handling: ch.handling.filter((h, i) => r[col.handling] & (1 << i)) }));
  const byGid = new Map(U.map((u, i) => [u.gid, i]));
  const G = new Map(games.map(g => [g.appid, g]));
  const N = ch.rows.length;
  const docLen = new Uint16Array(N), postings = new Map(), df = new Map();
  for (let i = 0; i < N; i++) {
    const r = ch.rows[i];
    const toks = tokens(r[2]).concat(tokens(ch.heads[r[1]]).slice(0, 10));
    docLen[i] = Math.min(toks.length, 65535);
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    for (const [t, f] of tf) {
      let p = postings.get(t); if (!p) { p = []; postings.set(t, p); }
      p.push(i, f); df.set(t, (df.get(t) || 0) + 1);
    }
    if (i % 20000 === 0) postMessage({ type: "progress", label: "index", got: i, total: N });
  }
  let sum = 0; for (let i = 0; i < N; i++) sum += docLen[i];
  const idf = new Map();
  for (const [t, d] of df) idf.set(t, Math.log(1 + (N - d + 0.5) / (d + 0.5)));
  // per-game change lists, for walk-backs
  const byApp = new Map();
  for (let i = 0; i < N; i++) {
    const a = U[ch.rows[i][0]].appid;
    let l = byApp.get(a); if (!l) { l = []; byApp.set(a, l); } l.push(i);
  }
  // tag vocabulary, most common first
  const tagCount = new Map();
  for (const g of games) for (const t of Object.keys(g.tags || {})) tagCount.set(t, (tagCount.get(t) || 0) + 1);
  const tagList = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
  C = { G, U, byGid, ch, N, docLen, avgdl: sum / N, postings, idf, byApp, months, players, meta, gameDf: new Map() };
  return { meta, games: games.map(g => ({ appid: g.appid, name: g.name, tags: Object.keys(g.tags || {}).slice(0, 6) })), tags: tagList };
}

function kindBits(names) { let b = 0; for (const n of names || []) { const i = C.ch.kinds.indexOf(n); if (i >= 0) b |= 1 << i; } return b; }
function kindNames(bits) { return C.ch.kinds.filter((k, i) => bits & (1 << i)); }
function dirName(code) { return code ? C.ch.dirs[code - 1] : null; }
function changeObj(i) {
  const r = C.ch.rows[i], u = C.U[r[0]];
  return { id: i, gid: u.gid, appid: u.appid, date: u.date, ts: u.ts, heading: C.ch.heads[r[1]], text: r[2],
    kinds: kindNames(r[3]), direction: dirName(r[4]), is_fix: !!(r[5] & 1), is_planned: !!(r[5] & 2) };
}

function gameSimilarity(appid, profile) {
  if (!profile || !profile.length) return null;
  const g = C.G.get(appid); if (!g || !g.tags) return null;
  const gt = new Map(Object.entries(g.tags).map(([k, v]) => [k.toLowerCase(), v]));
  const pt = new Map(profile.map((t, i) => [String(t).toLowerCase(), 1 - 0.04 * i]));
  let dot = 0, na = 0, nb = 0;
  for (const [t, w] of pt) { dot += w * (gt.get(t) || 0); na += w * w; }
  for (const v of gt.values()) nb += v * v;
  return na && nb ? Math.round(1000 * dot / Math.sqrt(na * nb)) / 1000 : 0;
}

async function search(spec) {
  let sem = null;
  if (spec.semantic !== false && spec.query_en) {
    try { await loadSemantic(); sem = await meaning([spec.query_en, ...(spec.rephrased || []).slice(0, 4)]); } catch (e) { sem = null; }
  }
  const terms = spec.terms || [];
  const qtoks = tokens(spec.text).concat(...terms.map(t => tokens(t)));
  const phrases = terms.filter(p => String(p).trim().includes(" ")).map(p => String(p).toLowerCase());
  const kb = kindBits(spec.kinds), dirs = new Set((spec.directions || []).map(d => C.ch.dirs.indexOf(d) + 1));
  const exclude = new Set(spec.exclude_appids || []);
  const raw = new Map();
  for (const t of new Set(qtoks)) {
    const idf = C.idf.get(t); if (!idf) continue;
    const p = C.postings.get(t);
    for (let k = 0; k < p.length; k += 2) {
      const i = p[k], f = p[k + 1], dl = C.docLen[i];
      raw.set(i, (raw.get(i) || 0) + idf * f * (K1 + 1) / (f + K1 * (1 - B + B * dl / C.avgdl)));
    }
  }
  if (sem) for (let i = 0; i < C.N; i++) if (!raw.has(i) && sem.A[i] + .35 * Math.max(0, sem.P[C.ch.rows[i][0]]) > .27) raw.set(i, 0);
  if (!raw.size) return { results: [], note: "no word of the query appears in the corpus" };
  let top = 0; for (const v of raw.values()) if (v > top) top = v;
  top = top || 1;
  const scored = [], ads = /\b(sale|discount|shop|store|trailer|merch|cosmetic|skin|mystery box)/i.test(spec.text);
  for (const [i, s] of raw) {
    const r = C.ch.rows[i], u = C.U[r[0]];
    if (exclude.has(u.appid)) continue;
    const low = r[2].toLowerCase(), ph = phrases.filter(p => low.includes(p)).length;
    let sc;
    if (sem) {
      sc = sem.A[i] + .35 * Math.max(0, sem.P[r[0]]) + .16 * s / top + Math.min(.08, .04 * ph);
      if (kb && (kb & r[3])) sc += .03;
      if (dirs.size && dirs.has(r[4])) sc += .03;
      if (r[2].length < 26) sc *= .8;           // bare headings
      if (!ads && AD.test(u.title)) sc *= .72;  // shop and trailer posts are not changes
      if (r[5] & 1) sc *= .6;
    } else {
      sc = s / top + Math.min(.4, .2 * ph);
      if (kb && (kb & r[3])) sc += .25;
      if (dirs.size && dirs.has(r[4])) sc += .15;
      if (r[5] & 1) sc *= .3;
    }
    if (r[5] & 2) sc *= .9;
    scored.push([sc, i]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const byU = new Map();
  for (const [sc, i] of scored.slice(0, 4000)) {
    const ui = C.ch.rows[i][0];
    let l = byU.get(ui); if (!l) { l = []; byU.set(ui, l); } l.push([sc, i]);
  }
  const profile = spec.game_tags || [];
  const thr = spec.similar_threshold || 0.45;
  const precs = [];
  for (const [ui, hits] of byU) {
    hits.sort((a, b) => b[0] - a[0]);
    const best = hits[0][0];
    const keep = hits.filter(h => h[0] >= (sem ? .78 : .6) * best).slice(0, 4);
    const u = C.U[ui];
    const sim = gameSimilarity(u.appid, profile);
    precs.push({ gid: u.gid, appid: u.appid, game: C.G.get(u.appid).name, title: u.title, date: u.date, event_type: u.type,
      score: Math.round(1000 * (best + 0.05 * Math.min(3, keep.length - 1))) / 1000, game_similarity: sim,
      group: sim == null ? "all" : (sim >= thr ? "similar_games" : "other_games"),
      matched: keep.map(([sc, i]) => ({ ...changeObj(i), score: Math.round(sc * 1000) / 1000 })) });
  }
  precs.sort((a, b) => b.score - a.score);
  { const t = new Set(); for (let k = 0; k < precs.length; k++) { const id = precs[k].appid + precs[k].title.replace(/[^a-z]+/gi, "").toLowerCase().slice(0, 28); if (t.has(id)) precs.splice(k--, 1); else t.add(id); if (k > 400) break; } }
  const perGame = spec.max_per_game || 3, limit = spec.limit || 30, seen = new Map(), out = [];
  for (const p of precs) {
    if ((seen.get(p.appid) || 0) >= perGame) continue;
    seen.set(p.appid, (seen.get(p.appid) || 0) + 1); out.push(p);
    if (out.length >= limit) break;
  }
  // how the closest announcements landed, whether or not they end up in the briefing
  const near = precs.map(p => { const u = C.U[C.byGid.get(p.gid)], v = u.up + u.down, med = C.G.get(u.appid).median_down;
    return v >= 50 && med ? { gid: u.gid, game: p.game, title: u.title, date: u.date, ratio: Math.round(100 * u.down / v / med) / 100, share: u.down / v } : null; }).filter(Boolean).slice(0, 40);
  return { results: out, semantic: !!sem, near };
}

// ------------------------------------------------------------------ semantic search (English)
// all-MiniLM-L6-v2 (int8 ONNX) runs here in the browser; every single change was embedded offline and
// stored as 384 sign bits (48 bytes). A query is scored against those bits: sum of (q - mean) * (+1 or -1).
let SEM = null, semLoading = null;
// Binary files; hosts that refuse .bin/.onnx get a base64 copy named <file>.b64.txt
async function fetchBytes(url) {
  try { const r = await fetch(url); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch (e) {}
  const r = await fetch(url + ".b64.txt"); if (!r.ok) throw new Error("missing " + url);
  const bin = atob((await r.text()).trim()), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const BERT_PUNCT = /[\p{P}\p{S}]/u;
function bertTokens(text, vocab) {
  const clean = String(text || "").replace(/[\u0000\ufffd]|\p{Cc}/gu, " ").toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
  const words = [];
  for (const w of clean.split(/\s+/)) {
    if (!w) continue;
    let cur = "";
    for (const ch of w) {
      if (BERT_PUNCT.test(ch) || /[\u4e00-\u9fff]/.test(ch)) { if (cur) words.push(cur); words.push(ch); cur = ""; } else cur += ch;
    }
    if (cur) words.push(cur);
  }
  const ids = [101];
  for (const w of words) {
    if (w.length > 100) { ids.push(100); continue; }
    let start = 0; const sub = [];
    while (start < w.length) {
      let end = w.length, found = null;
      while (start < end) { const piece = (start ? "##" : "") + w.slice(start, end); if (vocab.has(piece)) { found = vocab.get(piece); break; } end--; }
      if (found == null) { sub.length = 0; sub.push(100); break; }
      sub.push(found); start = end;
    }
    ids.push(...sub);
    if (ids.length >= 127) break;
  }
  ids.length = Math.min(ids.length, 127); ids.push(102);
  return ids;
}
async function loadSemantic() {
  if (SEM) return SEM;
  if (semLoading) return semLoading;
  semLoading = (async () => {
    const root = new URL("../", C.base).href;
    postMessage({ type: "progress", label: "semantic", got: 0 });
    const [meta, bits, posts, vocabText] = await Promise.all([
      fetch(C.base + "emb.json").then(r => r.json()),
      fetchBytes(C.base + "emb.bin"), fetchBytes(C.base + "post.bin"),
      fetch(root + "model/vocab.txt").then(r => r.text())]);
    const vocab = new Map(vocabText.split("\n").map((t, i) => [t.trim(), i]));
    if (typeof ort === "undefined") importScripts(root + "vendor/ort.wasm.min.js");
    ort.env.wasm.wasmPaths = root + "vendor/"; ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(await fetchBytes(root + "model/minilm-q8.onnx"), { executionProviders: ["wasm"] });
    SEM = { meta, bits: new Uint8Array(bits), vocab, session, mean: Float32Array.from(meta.mean), posts: new Int8Array(posts.buffer, posts.byteOffset, posts.byteLength) };
    postMessage({ type: "progress", label: "semantic-ready", got: 1 });
    return SEM;
  })().catch(e => { semLoading = null; throw e; });
  return semLoading;
}
async function embedRaw(text) {
  const S = SEM, ids = bertTokens(text, S.vocab), n = ids.length;
  const t = (a) => new ort.Tensor("int64", BigInt64Array.from(a.map(BigInt)), [1, n]);
  const out = await S.session.run({ input_ids: t(ids), attention_mask: t(ids.map(() => 1)), token_type_ids: t(ids.map(() => 0)) });
  const h = out.last_hidden_state.data, q = new Float32Array(384);
  for (let i = 0; i < n; i++) for (let d = 0; d < 384; d++) q[d] += h[i * 384 + d] / n;
  let norm = 0; for (let d = 0; d < 384; d++) norm += q[d] * q[d]; norm = Math.sqrt(norm) || 1;
  for (let d = 0; d < 384; d++) q[d] /= norm;
  return q;
}
const centred = (q, mean) => { const v = new Float32Array(384); let n = 0; for (let d = 0; d < 384; d++) { v[d] = q[d] - mean[d]; n += v[d] * v[d]; } n = Math.sqrt(n) || 1; for (let d = 0; d < 384; d++) v[d] /= n; return v; };
// cosine of a query with every single change (from sign bits) and with every whole announcement (int8)
function changeSims(q) {
  const S = SEM, v = centred(q, S.mean), N = S.meta.n, B = S.bits, k = 1 / Math.sqrt(384), table = new Float32Array(48 * 256), out = new Float32Array(N);
  for (let j = 0; j < 48; j++) for (let b = 0; b < 256; b++) { let s = 0; for (let x = 0; x < 8; x++) s += (b & (128 >> x)) ? v[8 * j + x] : -v[8 * j + x]; table[j * 256 + b] = s * k; }
  for (let i = 0; i < N; i++) { let s = 0, o = i * 48; for (let j = 0; j < 48; j++) s += table[j * 256 + B[o + j]]; out[i] = s; }
  return out;
}
function postSims(q) {
  const S = SEM, v = centred(q, S.meta.post_mean), N = S.meta.post_n, P = S.posts, k = 1 / S.meta.post_scale, out = new Float32Array(N);
  for (let i = 0; i < N; i++) { let s = 0, o = i * 384; for (let d = 0; d < 384; d++) s += v[d] * P[o + d]; out[i] = s * k; }
  return out;
}
async function meaning(queries) {  // the best match over the query and its rephrasings; rephrasings count slightly less
  let A = null, P = null;
  for (let n = 0; n < queries.length; n++) {
    const q = await embedRaw(queries[n]), a = changeSims(q), p = postSims(q), w = n ? .94 : 1;
    if (!A) { A = a; P = p; continue; }
    for (let i = 0; i < a.length; i++) if (a[i] * w > A[i]) A[i] = a[i] * w;
    for (let i = 0; i < p.length; i++) if (p[i] * w > P[i]) P[i] = p[i] * w;
  }
  return { A, P };
}
async function semanticScores(text, k) {
  const s = changeSims(await embedRaw(text)); return Array.from({ length: s.length }, (_, i) => i).sort((a, b) => s[b] - s[a]).slice(0, k).map(i => [i, s[i]]);
}

// ------------------------------------------------------------------ evidence
function monthShift(ym, k) {
  let y = +ym.slice(0, 4), m = +ym.slice(5, 7) + k;
  while (m > 12) { y++; m -= 12; } while (m < 1) { y--; m += 12; }
  return y + "-" + String(m).padStart(2, "0");
}
function reviewWindow(appid, date) {
  const rows = C.months[appid] || C.months[String(appid)];
  if (!rows || !rows.length) return null;
  const map = new Map(rows.map(r => [r[0], [r[1], r[2]]]));
  const ym = date.slice(0, 7), day = +date.slice(8, 10);
  const bm = monthShift(ym, -1), am = day <= 10 ? ym : monthShift(ym, 1);
  const stat = m => { const [up, down] = map.get(m) || [0, 0], n = up + down; return { month: m, up, down, n, positive: n ? Math.round(10000 * up / n) / 10000 : null }; };
  const b = stat(bm), a = stat(am), series = [];
  for (let k = -6; k <= 6; k++) { const m = monthShift(ym, k), [up, down] = map.get(m) || [0, 0]; series.push([m, up, down]); }
  const out = { before: b, after: a, series };
  if (b.positive != null && a.positive != null) out.delta_positive_pts = Math.round(1000 * (a.positive - b.positive)) / 10;
  if (b.n && a.n) out.volume_ratio = Math.round(100 * a.n / b.n) / 100;
  return out;
}
function playerWindow(appid, date) {
  const rows = C.players[appid] || C.players[String(appid)];
  if (!rows || !rows.length) return null;
  const pts = new Map(rows.map(r => [r[0], r[1]]));
  const d0 = Date.parse(date + "T00:00:00Z");
  const mean = (lo, hi) => { const v = []; for (let k = lo; k <= hi; k++) { const d = new Date(d0 + k * 864e5).toISOString().slice(0, 10); if (pts.has(d)) v.push(pts.get(d)); } return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const b = mean(-14, -1), a = mean(0, 13), later = mean(28, 56);
  const out = { before_14d: b, after_14d: a, days_28_56: later };
  if (b) { if (a != null) out.after_change_pct = Math.round(1000 * (a - b) / b) / 10; if (later != null) out.later_change_pct = Math.round(1000 * (later - b) / b) / 10; }
  return out;
}
function distinctive(text, k) {
  const toks = [...new Set(tokens(text))].filter(t => t.length > 2);
  toks.sort((a, b) => (C.idf.get(b) || 0) - (C.idf.get(a) || 0));
  return toks.slice(0, k);
}
function namesIn(text) {
  const out = new Set();
  for (const m of String(text || "").matchAll(NAME_RE)) {
    const words = m[0].split(/\s+/).filter(w => !VERBS.has(w));
    if (words.length) for (const t of tokens(words.join(" "))) if (!GENERIC.has(t) && t.length > 2) out.add(t);
  }
  return out;
}
function gameDf(appid) {
  if (C.gameDf.has(appid)) return C.gameDf.get(appid);
  const df = new Map(), list = C.byApp.get(appid) || [];
  for (const i of list) { const r = C.ch.rows[i]; for (const t of new Set(tokens(r[2]).concat(tokens(C.ch.heads[r[1]])))) df.set(t, (df.get(t) || 0) + 1); }
  const v = { df, n: Math.max(list.length, 1) }; C.gameDf.set(appid, v); return v;
}
function walkbacks(u, matched) {
  let names = new Set(), keys = new Set();
  for (const c of matched) {
    for (const t of namesIn(c.text)) names.add(t);
    const lastHead = (c.heading || "").split(">").pop();
    for (const t of namesIn(lastHead)) names.add(t);
    for (const t of distinctive(c.text, 8)) if (!GENERIC.has(t)) keys.add(t);
  }
  const { df, n } = gameDf(u.appid);
  names = new Set([...names].filter(t => (df.get(t) || 0) / n <= 0.02));
  keys = new Set([...keys].filter(t => (df.get(t) || 0) / n <= 0.05));
  if (!names.size && !keys.size) return [];
  const t0 = u.ts || 0, out = [];
  for (const i of C.byApp.get(u.appid) || []) {
    const r = C.ch.rows[i], v = C.U[r[0]];
    if (!v.ts || v.ts <= t0 || v.ts > t0 + 540 * DAY || (r[5] & 1)) continue;
    const ctoks = new Set(tokens(r[2]).concat(tokens(C.ch.heads[r[1]])));
    const nameHit = [...names].filter(t => ctoks.has(t));
    const overlap = new Set([...[...keys].filter(t => ctoks.has(t)), ...nameHit]);
    if (!nameHit.length || overlap.size < 2) continue;
    const wb = WALKBACK_RE.test(r[2]) || [2, 4, 6].includes(r[4]);  // loosen, remove, revert
    const fb = FEEDBACK_RE.test(r[2]);
    if (!(wb || fb)) continue;
    out.push({ date: v.date, days_later: Math.round((v.ts - t0) / DAY), text: r[2].slice(0, 400), heading: C.ch.heads[r[1]],
      update_title: v.title, url: "https://store.steampowered.com/news/app/" + v.appid + "/view/" + v.gid,
      overlap: [...overlap].sort(), reads_like_reversal: wb, cites_feedback: fb, score: overlap.size + (wb ? 1 : 0) + (fb ? 1 : 0) });
  }
  out.sort((a, b) => b.score - a.score || a.days_later - b.days_later);
  return out.slice(0, 5);
}
function confounders(u) {
  const out = [];
  for (const v of C.U) {
    if (v.appid !== u.appid || v.gid === u.gid || !v.ts) continue;
    if (u.ts - 14 * DAY <= v.ts && v.ts <= u.ts + 30 * DAY)
      out.push({ date: v.date, title: v.title, type: v.type, url: "https://store.steampowered.com/news/app/" + v.appid + "/view/" + v.gid });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
async function commentsFor(u, keyTokens, limit) {
  if (!u.topic) return { available: false, reason: "no comment thread" };
  const files = C.meta.comment_files || [];
  if (!files.includes(String(u.appid))) return { available: false, reason: "comments not collected for this game", comment_total: u.comments };
  let threads = commentCache.get(u.appid);
  if (!threads) { threads = await fetchJSON(C.base + "c_" + u.appid + ".json", "comments"); commentCache.set(u.appid, threads); }
  const rows = threads[u.topic];
  if (!rows) return { available: false, reason: "not collected", comment_total: u.comments };
  const keys = new Set(keyTokens), hits = [];
  let early = 0;
  for (const [pos, ts, id, text] of rows) {
    if (ts && u.ts && ts - u.ts <= 3 * DAY) early++;
    const toks = new Set(tokens(text));
    const matched = [...keys].filter(k => toks.has(k));
    if (matched.length) hits.push({ id, pos, date: ts ? new Date(ts * 1000).toISOString().slice(0, 10) : null, text,
      url: "https://steamcommunity.com/app/" + u.appid + "/eventcomments/" + u.topic + "/?ctp=" + (Math.floor(pos / 15) + 1) + "#c" + id, matched });
  }
  return { available: true, comment_total: u.comments, fetched: rows.length, fetched_within_3_days: early, mentioning: hits.length,
    key_terms: [...keys].sort(), comments: hits.slice(0, limit),
    note: "earliest comments, oldest first; most react to reading the notes, not to playing" };
}
async function evidence(picks, terms) {
  const out = [];
  for (const p of picks) {
    const ui = C.byGid.get(p.gid); if (ui == null) continue;
    const u = C.U[ui], g = C.G.get(u.appid) || {};
    const matched = (p.change_ids || []).map(changeObj);
    const key = new Set();
    for (const t of terms || []) for (const k of tokens(t)) key.add(k);
    for (const c of matched) for (const k of distinctive(c.text, 5)) key.add(k);
    for (const k of COMMENT_GENERIC) key.delete(k);
    const share = u.up + u.down ? Math.round(10000 * u.down / (u.up + u.down)) / 10000 : null;
    const median = g.median_down;
    out.push({ gid: u.gid, appid: u.appid, game: g.name, title: u.title, date: u.date, event_type: u.type,
      url: "https://store.steampowered.com/news/app/" + u.appid + "/view/" + u.gid,
      thread_url: u.topic ? "https://steamcommunity.com/app/" + u.appid + "/eventcomments/" + u.topic + "/" : null,
      game_tags: Object.keys(g.tags || {}).slice(0, 8),
      matched: matched.map(c => ({ id: c.id, heading: c.heading, text: c.text, kinds: c.kinds, direction: c.direction })),
      handling_in_announcement: u.handling,
      announcement_votes: { up: u.up, down: u.down, down_share: share, game_median_down_share: median,
        vs_game_median: share && median ? Math.round(100 * share / median) / 100 : null },
      reviews: reviewWindow(u.appid, u.date), players: playerWindow(u.appid, u.date),
      comments: await commentsFor(u, [...key], p.comment_limit || 40),
      same_window_events: confounders(u), possible_walkbacks: walkbacks(u, matched) });
  }
  return out;
}

// ------------------------------------------------------------------ browsing and draft check
function mainKinds() {  // the two most common kinds of change in each announcement, as bits
  const n = C.U.map(() => new Uint16Array(C.ch.kinds.length));
  for (const r of C.ch.rows) for (let k = 0; k < C.ch.kinds.length; k++) if (r[3] & (1 << k)) n[r[0]][k]++;
  return n.map(a => { const o = [...a].map((v, k) => [v, k]).filter(x => x[0]).sort((x, y) => y[0] - x[0]).slice(0, 2); return o.reduce((b, x) => b | (1 << x[1]), 0); });
}
async function oneUpdate(gid) {
  const ui = C.byGid.get(gid), ids = [];
  for (let i = 0; i < C.N; i++) if (C.ch.rows[i][0] === ui) ids.push(i);
  const real = ids.filter(i => !(C.ch.rows[i][5] & 1) && C.ch.rows[i][2].length > 24);
  const picked = (real.length ? real : ids).slice(0, 6);
  const [e] = await evidence([{ gid, change_ids: picked, comment_limit: 40 }], []);
  return { ...e, n_changes: ids.length };
}
const HANDLING = {  // same patterns as engine/taxonomy.py
  advance_notice: /\b(?:in (?:an|the) upcoming (?:update|patch)|next (?:week|update|patch|month)|will be (?:changing|introduced|added|removed|coming)|we will be|we(?:'| a)re planning|heads[- ]up|ahead of|preview|test server|pts|ptb|public test|beta branch|experimental branch)\b/i,
  optional: /\b(?:optional|opt[- ]?in|opt[- ]?out|toggle\w*|can now (?:choose|toggle|disable|turn)|setting to|in the settings|difficulty (?:option|setting)s?|you can choose|legacy (?:branch|version|mode)|beta branch)\b/i,
  compensation: /\b(?:compensat\w*|refund\w*|for free|free of charge|gift\w*|make (?:this|it|things) right|apolog\w*|sorry|on the house|all players who|everyone who (?:owns|purchased))\b/i,
  explanation: /\b(?:because|in order to|our goal|we want(?:ed)? to|the reason|this change|intended to|aims? to|so that|we(?:'| ha)ve (?:heard|seen|read)|feedback|data shows|we noticed)\b/i,
  feedback_driven: /\b(?:based on (?:your |community |player )?feedback|we(?:'| ha)ve heard|we heard you|you asked|thanks to your feedback|listening to|after reading|community feedback|player feedback)\b/i };
const EXAMPLE_OF = {  // stricter wording for the examples shown to a writer
  advance_notice: /\b(?:starting (?:next|with|on)|(?:in|with) (?:the|our) next (?:update|patch|season)|will be (?:changing|removed|introduced)|public test|ahead of (?:time|the))\b/i,
  optional: /\b(?:(?:is|are|now|be|remain) (?:fully |entirely |completely )?optional|opt[- ]out|you can (?:now )?(?:choose|turn (?:this|it) off|disable)|can (?:now )?be (?:toggled|disabled|turned off))\b/i,
  compensation: /\b(?:(?:we|will) (?:be )?(?:refund|compensat)\w*|(?:receive|get|issued?) (?:a |full )*(?:refund|compensation)|we(?:'re| are) sorry|we apologi[sz]e|as (?:an apology|compensation|a thank you))\b/i,
  explanation: /\b(?:because|our goal|the reason|we noticed|data shows)\b/i,
  feedback_driven: /\b(?:based on (?:your|community|player) feedback|we(?:'| ha)ve heard|we heard you|you asked|thanks to your feedback)\b/i };
const median = a => { if (!a.length) return null; a = a.slice().sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
let handlingStats = null;
async function draftCheck(text) {
  const ratio = u => { const v = u.up + u.down, med = C.G.get(u.appid).median_down; return v >= 50 && med ? u.down / v / med : null; };
  if (!handlingStats) {
    handlingStats = {};
    for (const h of Object.keys(HANDLING)) {
      const w = [], wo = [];
      for (const u of C.U) { if (!u.is_update) continue; const r = ratio(u); if (r == null) continue; (u.handling.includes(h) ? w : wo).push(r); }
      handlingStats[h] = { with_n: w.length, without_n: wo.length, with_median: median(w), without_median: median(wo) };
    }
  }
  const norm = String(text).replace(/[\u2018\u2019]/g, "'");
  const sents = norm.split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean);
  let sem = [];
  try { await loadSemantic(); sem = await semanticScores(norm.slice(0, 600), 40000); } catch (e) { sem = []; }
  const order = sem.length ? sem.map(x => x[0]) : Array.from({ length: C.N }, (_, i) => i);
  const out = {};
  for (const [h, rx] of Object.entries(HANDLING)) {
    const ex = [], games = new Set();
    for (const i of order) {
      const r = C.ch.rows[i], t = r[2]; if (t.length < 50 || t.length > 260 || (r[5] & 1)) continue;
      if (!EXAMPLE_OF[h].test(t.replace(/[\u2018\u2019]/g, "'"))) continue;
      const u = C.U[r[0]], q = ratio(u); if (AD.test(u.title) || /twitch/i.test(t)) continue; if (q == null || q > 1.2 || games.has(u.appid)) continue;
      games.add(u.appid);
      ex.push({ text: t, game: C.G.get(u.appid).name, date: u.date, title: u.title, gid: u.gid, url: "https://store.steampowered.com/news/app/" + u.appid + "/view/" + u.gid });
      if (ex.length >= 2) break;
    }
    out[h] = { found: sents.filter(x => rx.test(x)).slice(0, 3), examples: ex, stats: handlingStats[h] };
  }
  return out;
}

onmessage = async (e) => {
  const m = e.data;
  try {
    let result;
    if (m.type === "init") { result = await init(m.base); C.base = m.base; }
    else if (m.type === "search") result = await search(m.spec);
    else if (m.type === "semantic") { await loadSemantic(); result = true; }
    else if (m.type === "evidence") result = await evidence(m.picks, m.terms);
    else if (m.type === "kinds") result = { kinds: C.ch.kinds, bits: mainKinds() };
    else if (m.type === "update") result = await oneUpdate(m.gid);
    else if (m.type === "draft") result = await draftCheck(m.text);
    postMessage({ id: m.id, result });
  } catch (err) { postMessage({ id: m.id, error: String(err && err.message || err) }); }
};

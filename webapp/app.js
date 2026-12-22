"use strict";
{
const $ = id => document.getElementById(id);
const el = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v; else if (k === "style") e.setAttribute("style", v);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  }
  for (const k of kids.flat(Infinity)) { if (k == null || k === false) continue; e.appendChild(typeof k === "string" || typeof k === "number" ? document.createTextNode(String(k)) : k); }
  return e;
};
const safeUrl = u => (typeof u === "string" && u.startsWith("https://")) ? u : null;
const link = (u, text) => safeUrl(u) ? el("a", { href: u, target: "_blank", rel: "noopener" }, text) : el("span", {}, text);
const fmt = n => n == null ? "–" : Number(n).toLocaleString("en-US");
const pct = (x, d = 0) => x == null ? "–" : (100 * x).toFixed(d) + "%";
const signed = (x, u = "") => x == null ? "–" : (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x) + u;
const KINDS = ["balance","difficulty","economy","monetization","progression","online","ui_ux","technical","modding","social","content","presentation","narrative"];
const DIRS = ["restrict","loosen","add","remove","rework","revert"];
const EXAMPLES = ["Require players to link a PlayStation account", "Nerf the most popular weapon", "Sell mods for real money", "Add kernel-level anti-cheat"];
const SITE = "https://wdeng123.github.io/patch-precedent/";
const STEP_NAMES = ["Understand your change", "Search every single change", "Keep only true precedents", "Gather the record", "Read what players said", "Write the lessons"];

// ------------------------------------------------------------- understanding a change without Claude
// [pattern, English terms patch notes use, kinds, directions]
const LEX = [
  [/削弱|砍一刀|砍了|\bnerf/i, ["nerf", "nerfed", "reduced", "decreased", "lowered"], ["balance"], ["restrict"]],
  [/加强|增强|\bbuff/i, ["buff", "buffed", "increased", "improved"], ["balance"], ["loosen"]],
  [/\b(reduce|decrease|lower)/i, ["reduced", "decreased", "lowered"], [], ["restrict"]],
  [/伤害|\bdamage/i, ["damage"], ["balance"], []],
  [/武器|枪|\bweapon|\bgun/i, ["weapon", "weapons"], ["balance"], []],
  [/最常用|最强|热门|most.used|\bmeta\b/i, ["most used", "popular", "meta"], [], []],
  [/血量|生命值|\bhealth|\bhp\b/i, ["health"], ["balance"], []],
  [/护甲|\barmou?r/i, ["armor"], ["balance"], []],
  [/冷却|\bcooldown/i, ["cooldown"], ["balance"], []],
  [/技能|\babilit/i, ["ability", "abilities"], ["balance"], []],
  [/体力|耐力|\bstamina/i, ["stamina"], ["balance"], []],
  [/难度|太难|变难|\bdifficult|\bharder/i, ["difficulty", "harder", "challenge"], ["difficulty"], []],
  [/变简单|降低难度|更简单|\beasier/i, ["easier", "difficulty reduced"], ["difficulty"], ["loosen"]],
  [/首领|\bboss/i, ["boss", "bosses"], ["difficulty"], []],
  [/账号|帐号|账户|\baccount/i, ["account"], ["online"], []],
  [/绑定|关联|\blink/i, ["link", "linking", "account linking"], ["online"], []],
  [/索尼|\bpsn\b|playstation/i, ["PlayStation Network", "PSN"], ["online"], []],
  [/强制|必须|要求|\brequire|\bmandatory|\bforce/i, ["required", "mandatory", "requirement"], [], ["restrict"]],
  [/可选|自愿|\boptional/i, ["optional"], [], ["loosen"]],
  [/离线|\boffline/i, ["offline mode", "offline"], ["online"], []],
  [/联网|在线|always.?online|\bonline/i, ["online", "always online", "internet connection"], ["online"], []],
  [/移除|删除|删掉|去掉|下架|取消|\bremov/i, ["removed", "remove", "no longer"], [], ["remove"]],
  [/新增|加入|添加|增加一个|\badd/i, ["added", "new"], [], ["add"]],
  [/涨价|提价|(raise|increase|higher).{0,20}price|price.{0,12}(increase|hike)/i, ["price", "price increase", "pricing"], ["monetization"], ["restrict"]],
  [/价格|定价|售价|\bpric/i, ["price", "pricing"], ["monetization"], []],
  [/资料片|扩展包|\bdlc\b|\bexpansion/i, ["DLC", "expansion"], ["monetization", "content"], []],
  [/通行证|battle ?pass|season ?pass/i, ["battle pass", "season pass"], ["monetization", "progression"], []],
  [/真钱|氪金|付费|内购|微交易|real money|microtransaction|premium currency/i, ["real money", "premium currency", "microtransactions", "paid"], ["monetization"], []],
  [/开箱|抽卡|战利品箱|loot ?box|gacha/i, ["loot box", "gacha"], ["monetization"], []],
  [/皮肤|外观|装扮|\bcosmetic|\bskin/i, ["cosmetic", "skin"], ["monetization"], []],
  [/掉落|爆率|drop rate|\bloot\b/i, ["drop rate", "drops", "loot"], ["economy"], []],
  [/经济|货币|金币|\beconomy|\bcurrenc/i, ["economy", "currency"], ["economy"], []],
  [/经验|升级|等级|进度|\bxp\b|\bprogression|\blevel/i, ["xp", "experience", "progression", "level"], ["progression"], []],
  [/刷|肝|\bgrind/i, ["grind", "grinding"], ["progression"], []],
  [/匹配|\bmatchmak/i, ["matchmaking"], ["online"], []],
  [/服务器|\bserver/i, ["server", "servers"], ["online", "technical"], []],
  [/反作弊|外挂|作弊|anti.?cheat|\bcheat/i, ["anti-cheat", "cheating", "cheaters"], ["online", "technical"], []],
  [/跨平台|cross.?play|cross.?platform/i, ["cross-play", "crossplay", "cross-platform"], ["online"], []],
  [/存档|\bsave file|\bsaves\b/i, ["save", "save file"], ["technical"], []],
  [/模组|\bmods?\b|\bmodding/i, ["mods", "modding"], ["modding"], []],
  [/性能|优化|帧数|卡顿|\bperformance|\bfps\b/i, ["performance", "fps", "optimization"], ["technical"], []],
  [/界面|菜单|\bui\b|\bmenu|\binterface/i, ["UI", "menu", "interface"], ["ui_ux"], []],
  [/剧情|故事|\bstory|\bnarrative/i, ["story", "narrative"], ["narrative"], []],
  [/结局|\bending/i, ["ending", "endings", "epilogue", "final cutscene"], ["narrative"], []],
  [/角色|人物|伙伴|同伴|\bcharacter|\bcompanion/i, ["character", "characters", "companion", "companions"], ["narrative", "content"], []],
  [/坏结局|悲剧|死亡|死掉|杀死|\bdeath|\bdies|\bkilled|tragic|bad ending/i, ["death", "dies", "killed", "fate", "bad ending"], ["narrative"], []],
  [/对话|台词|\bdialogue/i, ["dialogue", "dialog", "lines"], ["narrative"], []],
  [/选择|分支|\bchoice|\bbranch/i, ["choice", "choices", "branching"], ["narrative"], []],
  [/聊天|社交|公会|好友|\bchat\b|\bguild/i, ["chat", "social", "guild"], ["social"], []],
  [/对战|\bpvp\b/i, ["PvP"], ["balance"], []],
  [/回滚|撤回|改回|恢复原样|\brevert|\brollback|roll back/i, ["reverted", "rollback", "restored"], [], ["revert"]],
  [/重做|重制|\brework|\boverhaul/i, ["rework", "reworked", "overhaul"], [], ["rework"]],
];
const GENRES = [[/射击|\bshooter|\bfps\b/i, ["Shooter", "FPS"]], [/合作|联机|co-?op/i, ["Online Co-Op", "Co-op"]], [/\bpve\b/i, ["PvE"]], [/对战|\bpvp\b/i, ["PvP"]],
  [/肉鸽|roguelike|roguelite/i, ["Roguelike", "Roguelite"]], [/魂系|类魂|souls/i, ["Souls-like"]], [/角色扮演|\brpg/i, ["RPG"]], [/开放世界|open world/i, ["Open World"]],
  [/生存|\bsurvival/i, ["Survival"]], [/策略|\bstrategy/i, ["Strategy"]], [/城建|城市建造|模拟经营|city.?build/i, ["City Builder", "Simulation"]], [/种田|\bfarming/i, ["Farming Sim"]],
  [/刷宝|looter/i, ["Looter Shooter", "Loot"]], [/沙盒|sandbox/i, ["Sandbox"]], [/多人|multiplayer/i, ["Multiplayer"]], [/单人|单机|single.?player/i, ["Singleplayer"]],
  [/免费|free.to.play/i, ["Free to Play"]], [/科幻|sci-?fi/i, ["Sci-fi"]], [/奇幻|fantasy/i, ["Fantasy"]], [/恐怖|horror/i, ["Horror"]], [/银河城|metroidvania/i, ["Metroidvania"]]];
const ZH_GAMES = [[/地狱潜兵|绝地潜兵/, "HELLDIVERS"], [/艾尔登|老头环|法环/, "ELDEN RING"], [/赛博朋克/, "Cyberpunk"], [/星露谷/, "Stardew"], [/博德之门/, "Baldur"], [/辐射/, "Fallout"],
  [/无人深空/, "No Man"], [/命运2|天命2/, "Destiny"], [/盗贼之海|贼海/, "Sea of Thieves"], [/深岩银河/, "Deep Rock"], [/雨中冒险/, "Risk of Rain"], [/天际线/, "Cities"],
  [/黎明杀机/, "Dead by Daylight"], [/流放之路/, "Path of Exile"], [/收获日/, "PAYDAY"], [/全面战争|战锤/, "Total War"], [/丝之歌|空洞骑士/, "Silksong"]];
const OPPOSITE = { restrict: "loosen", loosen: "restrict", add: "remove", remove: "add" };
function understandLocal(text, desc, info) {
  const terms = [], kinds = new Set(), dirs = new Set();
  for (const [re, t, k, d] of LEX) if (re.test(text)) { terms.push(...t); k.forEach(x => kinds.add(x)); d.forEach(x => dirs.add(x)); }
  if (dirs.has("loosen") && /削弱|nerf|reduce|lower|decrease/i.test(text) && !/加强|buff|easier|optional/i.test(text)) dirs.delete("loosen");
  const ascii = text.replace(/[^\x00-\x7F]+/g, " ").trim();
  const tagSet = new Set((info && info.tags) || []), tags = new Set();
  for (const [re, t] of GENRES) if (re.test(desc)) t.forEach(x => tagSet.has(x) && tags.add(x));
  const low = desc.toLowerCase();
  for (const g of (info && info.games) || []) {
    const key = g.name.toLowerCase().replace(/[™®:]/g, "").split(/\s+/).slice(0, 2).join(" ");
    const zh = ZH_GAMES.find(([re, n]) => re.test(desc) && g.name.toLowerCase().startsWith(n.toLowerCase()));
    if ((key.length > 3 && low.replace(/[™®:]/g, "").includes(key)) || zh) (g.tags || []).forEach(x => tags.add(x));
  }
  let said = SAYINGS.filter(([re]) => re.test(text) || re.test(terms.join(" "))); if (said.length > 1) said = said.filter(x => !/game will be increasing/.test(x[1][0])); said.forEach(x => terms.push(...x[2]));
  const uniq = [...new Set(terms)];
  return { rephrased: said.flatMap(x => x[1]).slice(0, 4), text: [ascii, ...uniq].join(" ").trim() || text, english: ascii && ascii.length > 8 ? ascii : uniq.slice(0, 6).join(", "),
    terms: uniq, kinds: [...kinds], directions: [...dirs], game_tags: [...tags].slice(0, 10) };
}
// how the industry talks about some plans, in words that patch notes and announcements use
const SAYINGS = [
  [/(sell|paid|pay for|charge|money).*\bmods?\b|\bmods?\b.*(sell|paid|money|price)/i, ["Creation Club now live: paid creations", "Buy community-made content with credits"], ["Creation Club", "creations"]],
  [/battle ?pass|season ?pass/i, ["Changes to how you buy the battle pass", "New battle pass pricing and premium currency"], ["battle pass"]],
  [/(raise|increase|higher|hike).*price|price.*(raise|increase|hike|higher)/i, ["The price of the game will be increasing"], ["price increase"]],
  [/loot ?box|gacha|random.*(paid|buy|box)/i, ["Buy a mystery box for a random cosmetic"], ["mystery box"]],
  [/\bnerf|(reduce|lower|decrease).*(damage|weapon|gun)/i, ["Reduced the weapon's damage and rate of fire", "Weapon balance changes: we are lowering this weapon's power"], []],
  [/\bbuff|(increase|raise).*(damage|weapon|gun)/i, ["Increased the weapon's damage", "Weapon balance changes: underused weapons made stronger"], []],
  [/anti.?cheat|kernel/i, ["We are changing our anti-cheat system"], ["anti-cheat"]],
  [/harder|(raise|increase|higher).*difficult/i, ["Increased the difficulty; enemies hit harder"], ["difficulty"]],
  [/easier|(lower|reduce).*difficult/i, ["Reduced the difficulty; enemies are weaker", "Added an easier difficulty option"], ["difficulty"]],
  [/offline/i, ["Offline mode is not possible; an internet connection is required", "Update on offline mode"], ["offline mode"]],
  [/link.*account|account.*(link|requir)|\bpsn\b/i, ["Players will be required to link an external account to play"], ["account linking"]],
  [/(kill|die|death|dead).*(companion|character)|(companion|character).*(die|death|dead|kill)/i, ["A companion can now die in the story", "New death scene for a main character"], []],
  [/(bad|evil|tragic|sad|dark).*ending/i, ["New evil endings with cinematic scenes"], ["ending"]],
  [/(remove|delete|cut|vault|retire).*(content|mission|map|level|weapon)/i, ["Older missions and destinations will leave the game", "Content will be removed from the game"], ["vault", "no longer available"]],
  [/cross.?play/i, ["Cross-play is now supported between platforms"], ["cross-play"]],
  [/grind|(slow|reduce).*(xp|progress|drop)/i, ["Reduced rewards and experience gained", "Drop rates have been lowered"], []],
  [/respec|reset.*(skill|progress|stat)|wipe/i, ["Character progress will be reset", "You can now reset your skill points"], []],
  [/server.*(shut|clos|down)|end of (service|support)/i, ["Servers will shut down; this is the final update"], ["end of support"]],
  [/\bai\b|generative/i, ["Content made with generative AI"], ["AI"]],
  [/\bads?\b|advert/i, ["Adverts shown inside the game"], []],
];
const BOILER = /twitch drops?|sold separately|internet access|terms of (service|use)|\beula\b|privacy policy|wishlist|follow us|join (our|the) discord|livestream|stream schedule/i;
function quickPick(results, spec) {
  const want = new Set(spec.directions || []), bad = new Set([...want].map(d => OPPOSITE[d]).filter(Boolean));
  const ok = results.map(p => {
    const lines = p.matched.filter(m => !BOILER.test(m.text));
    if (!lines.length) return null;
    const same = lines.filter(m => want.has(m.direction)).length, against = lines.filter(m => bad.has(m.direction)).length;
    // the opposite direction is often the walk-back of the same change: rank it lower, do not drop it
    return { p: { ...p, matched: lines }, score: Math.max(...lines.map(m => m.score)) * (against && !same ? .94 : 1) };
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  if (!ok.length) return ok;
  const top = ok[0].score, close = ok.filter(x => x.score >= .76 * top).slice(0, 8);  // stop where the matches get weak, not at a fixed count
  return close.length >= 2 ? close : ok.slice(0, 2);
}

// ------------------------------------------------------------- status bar
let corpusLine = "Loading the corpus…";
function setStatus(text, mode) { $("corpus").textContent = text; $("led").className = "led " + (mode || ""); }

// ------------------------------------------------------------- worker
let worker, reqId = 0, initDone = false; const pending = new Map();
function startWorker() { try { worker = new Worker(new URL("worker.js", location.href)); } catch (e) { worker = null; } return worker; }
async function startWorkerFromBlob() {
  const src = await (await fetch(new URL("worker.js", location.href))).text();
  worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
}
function wire() {
  worker.onmessage = e => {
    const m = e.data;
    if (m.type === "progress") { progress(m); return; }
    const p = pending.get(m.id); if (!p) return; pending.delete(m.id);
    m.error ? p.rej(new Error(m.error)) : p.res(m.result);
  };
}
function call(type, payload) {
  return new Promise((res, rej) => { const id = ++reqId; pending.set(id, { res, rej }); worker.postMessage({ id, type, ...payload }); });
}
let semState = "off";
function progress(m) {
  if (m.label === "semantic") { semState = "loading"; if (!running) setStatus("Ready. Loading meaning search…", "busy"); return; }
  if (m.label === "semantic-ready") { semState = "on"; corpusLine = "Ready, searching by meaning and by words"; if (!running) setStatus(corpusLine, "on"); return; }
  if (initDone) return;
  setStatus(m.label === "index" ? (m.total ? `Building the search index, ${Math.round(100 * m.got / m.total)}%` : "Building the search index") : `Loading ${m.label}, ${(m.got / 1e6).toFixed(1)} MB`, "busy");
}
let corpusInfo = null;
const ready = (async () => {
  if (!startWorker()) await startWorkerFromBlob();
  wire();
  const info = await call("init", { base: new URL("data/", location.href).href });
  corpusInfo = info; initDone = true;
  corpusLine = "Ready, searching by words";
  setStatus(corpusLine, "on");
  drawTags(info.tags);
  $("go").disabled = false; $("go").textContent = "Find precedents";
  call("semantic", {}).catch(() => { semState = "failed"; setStatus(corpusLine, "on"); });
  return info;
})().catch(e => { setStatus("Could not load the data: " + e.message, ""); $("go").textContent = "Data unavailable"; notice("The data did not load. Check your connection and reload the page."); throw e; });

// ------------------------------------------------------------- tags & examples
const selected = new Set();
function drawTags(tags) {
  const box = $("tags"); box.replaceChildren();
  tags.slice(0, 70).forEach(t => {
    const b = el("button", { class: "chip", type: "button", "aria-pressed": "false" }, t);
    b.addEventListener("click", () => { const on = !selected.has(t); on ? selected.add(t) : selected.delete(t); b.setAttribute("aria-pressed", String(on)); gameLabel(); });
    box.appendChild(b);
  });
}
function gameLabel() {
  const d = $("desc").value.trim(), t = [...selected].join(", "), x = [d, t].filter(Boolean).join(", ");
  $("tagSum").textContent = x ? "Your game: " + trim(x, 44) : "Add your game";
}
$("desc").addEventListener("input", gameLabel);
document.addEventListener("click", e => { if ($("tagbox").open && !$("tagbox").contains(e.target)) $("tagbox").open = false; });
$("tagbox").addEventListener("keydown", e => { if (e.key === "Escape") { $("tagbox").open = false; $("tagSum").focus(); } });
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
function drawExamples() {
  const past = (store.get("pp-recent") || []).filter(x => typeof x === "string").slice(0, 2);
  const list = [...past, ...EXAMPLES.filter(x => !past.includes(x))].slice(0, 4);
  $("examples").replaceChildren(...list.map(x => el("button", { class: "lnk", type: "button", onclick: () => { $("q").value = x; grow(); run(); } }, trim(x, 60))));
}
const grow = () => { const q = $("q"); q.style.height = "auto"; q.style.height = Math.min(150, q.scrollHeight) + "px"; };
$("q").addEventListener("input", grow);
drawExamples();

// ------------------------------------------------------------- Claude
let sample = null;
const claudeReady = (window.claude && typeof window.claude.use === "function")
  ? Promise.race([window.claude.use("sample").then(s => (sample = s, s)).catch(() => null), new Promise(r => setTimeout(() => r(null), 4000))]) : Promise.resolve(null);
claudeReady.then(s => {
  if (s) { $("claudeState").textContent = "one to two minutes"; return; }
  $("useClaude").checked = false; $("useClaude").disabled = true; $("useClaude").closest(".switch").hidden = true;
});
const CLAUDE_COPY = {
  not_granted: "Claude was not allowed for this page, so this is the quick version.",
  sampling_disabled: "Claude is not available for this account, so this is the quick version.",
  rate_limited: "Claude is busy or your usage limit is reached; this is the quick version. Try again later.",
  session_expired: "Your Claude session expired; sign in again for the full report.",
  invalid_json: "Claude's answer could not be read; this part uses the quick version.",
  refused: "Claude declined this request; this part uses the quick version.",
  cancelled: "Stopped.",
};
const claudeMsg = e => CLAUDE_COPY[e && e.code] || "Claude could not finish this step; this part uses the quick version.";
let ctl = null;
async function ask(prompt, tier) { ctl = new AbortController(); return sample.json(prompt, { modelTier: tier, signal: ctl.signal }); }

// ------------------------------------------------------------- steps
let trace = [];
$("segs").replaceChildren(...STEP_NAMES.map(() => el("i")));
function initSteps() {
  $("notice").hidden = true; $("notice").replaceChildren(); trace = STEP_NAMES.map(() => ({ state: "", detail: "" }));
  $("prog").hidden = false; $("under").hidden = true; [...$("segs").children].forEach(i => i.className = "");
}
function step(i, state, detail) {
  trace[i].state = state; if (detail != null) trace[i].detail = detail;
  $("segs").children[i].className = state;
  if (state === "active") { $("progT").textContent = STEP_NAMES[i]; $("progD").textContent = trace[i].detail; setStatus(`Step ${i + 1} of 6`, "busy"); }
  else $("progD").textContent = trace[i].detail;
}
function notice(msg) { const n = $("notice"); n.hidden = false; n.appendChild(el("div", {}, msg)); }

// ------------------------------------------------------------- pipeline
let running = false, stopped = false;
$("form").addEventListener("submit", e => { e.preventDefault(); run(); });
$("q").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); run(); } });
$("stop").addEventListener("click", () => { stopped = true; ctl && ctl.abort(); });

async function run() {
  if (running) return;
  const text = $("q").value.trim(); if (!text) { $("q").focus(); return; }
  const desc = $("desc").value.trim();
  const tags = [...selected];
  store.set("pp-recent", [text, ...(store.get("pp-recent") || []).filter(x => x !== text)].slice(0, 5));
  $("tagbox").open = false; if (location.hash !== "#home" && !location.hash.startsWith("#q=")) history.replaceState(null, "", "#home"); route();
  running = true; stopped = false; $("go").disabled = true;
  initSteps();
  try {
    await ready;
    if ($("useClaude").checked) await Promise.race([claudeReady, new Promise(r => setTimeout(r, 12000))]);
    let full = !!(sample && $("useClaude").checked);
    step(0, "active", full ? "Claude is turning your words into patch-note wording…" : "");
    let spec = { text, terms: [], kinds: [], directions: [], game_tags: tags, english: text };
    if (full) {
      try {
        const r = await ask(parsePrompt(text, desc, tags), "quick");
        spec = { text: String(r.english || text), english: String(r.english || text),
          terms: (Array.isArray(r.terms) ? r.terms : []).map(String).slice(0, 20),
          kinds: (Array.isArray(r.kinds) ? r.kinds : []).filter(k => KINDS.includes(k)),
          directions: (Array.isArray(r.directions) ? r.directions : []).filter(d => DIRS.includes(d)),
          game_tags: tags.length ? tags : (Array.isArray(r.tags) ? r.tags.map(String).slice(0, 8) : []) };
        step(0, "done", spec.english + (spec.terms.length ? "  ·  " + spec.terms.slice(0, 6).join(", ") : ""));
      } catch (e) { if (stopped) throw e; full = false; notice(claudeMsg(e)); step(0, "done", "Using your words as typed."); }
    } else {
      const loc = understandLocal(text, desc, corpusInfo);
      spec = { ...loc, game_tags: tags.length ? tags : loc.game_tags };
      if (!loc.terms.length && /[^\x00-\x7F]/.test(text)) notice("Some words were not recognised. Try English, or simpler words such as 削弱 / 加强 / 移除 / 账号绑定 / 涨价.");
      step(0, "done", (loc.terms.length ? "Searching for: " + loc.terms.slice(0, 8).join(", ") : "Using your words as typed.") + (spec.game_tags.length && !tags.length ? "  ·  your game read as: " + spec.game_tags.slice(0, 4).join(", ") : ""));
    }
    if (stopped) throw { code: "cancelled" };
    step(1, "active");
    const ascii = text.replace(/[^\x00-\x7F]+/g, " ").trim();
    const queryEn = full ? spec.english : (ascii.length >= 8 ? ascii : (spec.terms || []).slice(0, 8).join(", "));
    if (semState === "loading") step(1, "active", "Loading the language model (first time only)…");
    const res = await call("search", { spec: { ...spec, query_en: queryEn, limit: full ? 30 : 16, max_per_game: full ? 3 : 2 } });
    step(1, "done", `${res.results.length} candidate announcements from ${new Set(res.results.map(r => r.appid)).size} games` + (res.semantic ? ", matched by meaning and keywords" : ", matched by keywords"));
    if (!res.results.length) { renderNone(text, "No announcement in the corpus uses these words. Try describing the change the way patch notes would."); return; }
    step(2, "active", full ? "Claude is reading the candidates…" : "");
    let picks = null;
    if (full) {
      try {
        const r = await ask(judgePrompt(spec, text, res.results), "default");
        const keep = Array.isArray(r && r.keep) ? r.keep : [];
        picks = keep.map(k => {
          const p = res.results[Number(k.id) - 1]; if (!p) return null;
          const lines = (Array.isArray(k.lines) && k.lines.length ? k.lines : p.matched.map((_, i) => i)).map(Number).filter(i => p.matched[i]);
          return { p, why: String(k.why || ""), change_ids: lines.map(i => p.matched[i].id) };
        }).filter(Boolean).slice(0, 8);
        step(2, "done", picks.length ? `${picks.length} kept as true precedents` : "None of the candidates is really comparable.");
        if (!picks.length) { renderNone(text, "Claude read every candidate and found none that is really the same kind of change. The corpus has 18 games so far."); return; }
      } catch (e) { if (stopped) throw e; full = false; notice(claudeMsg(e)); picks = null; }
    }
    if (!picks) {
      const qp = quickPick(res.results, spec);
      if (!qp.length) { renderNone(text, "Every match was legal text or went the other way. Try describing the change differently."); return; }
      picks = qp.map(({ p }) => ({ p, why: "", change_ids: p.matched.map(m => m.id) }));
      step(2, "done", `${picks.length} kept; weak matches and legal text dropped`);
    }
    if (stopped) throw { code: "cancelled" };
    step(3, "active", "Thumbs, reviews, players, later changes, comments…");
    const ev = await call("evidence", { picks: picks.map(x => ({ gid: x.p.gid, change_ids: x.change_ids, comment_limit: 40 })), terms: spec.terms.concat([spec.english]) });
    const precs = ev.map((e, i) => ({ ...e, n: i + 1, group: picks[i].p.group, game_similarity: picks[i].p.game_similarity, why_comparable: picks[i].why }));
    step(3, "done", `${precs.length} precedents, ${precs.reduce((s, p) => s + ((p.comments && p.comments.comments) || []).length, 0)} comments that mention the change`);
    step(4, "active", full ? "Claude is coding the comments with the project codebook…" : "");
    if (full) {
      try {
        const r = await ask(codePrompt(spec, precs, text), "default");
        applyCoding(precs, Array.isArray(r) ? r : (r && r.precedents) || []);
        step(4, "done", "Draft codes: not yet reviewed by a person");
      } catch (e) { if (stopped) throw e; full = false; notice(claudeMsg(e)); quickCoding(precs); step(4, "done", "Comments listed, not coded"); }
    } else { quickCoding(precs); step(4, "done", "Comments that mention the change, listed with links"); }
    if (stopped) throw { code: "cancelled" };
    step(5, "active", full ? "Claude is writing the minefields and the checklist…" : "");
    let summary = null;
    if (full) {
      try { summary = await ask(summaryPrompt(spec, text, desc, precs), "default"); step(5, "done", "Written by Claude from the precedents above"); }
      catch (e) { if (stopped) throw e; notice(claudeMsg(e)); }
    }
    if (!summary || typeof summary !== "object") { summary = quickSummary(precs, res.semantic && res.results[0].score < .7); step(5, "done", `${precs.filter(p => p.signal === "signal_bad").length} of ${precs.length} show backlash signs in the numbers`); }
    renderReport({ query: { change: text, english: spec.english, game_profile: { description: desc, tags: spec.game_tags } },
      summary, precedents: precs, full, near: res.near, trace: trace.map(t => t.detail) }, { scroll: true });
  } catch (e) {
    if (e && e.code === "cancelled") notice("Stopped.");
    else notice("Something went wrong: " + (e && (e.message || e.code) || e));
  } finally {
    running = false; $("go").disabled = !initDone; $("prog").hidden = true; $("under").hidden = false; drawExamples();
    setStatus(corpusLine, initDone ? "on" : "busy");
  }
}

// ------------------------------------------------------------- prompts
function parsePrompt(text, desc, tags) {
  return `You help a game developer search a corpus of Steam patch notes and announcements (all in English) for precedents of a change they plan.

Planned change, as they wrote it (any language): """${text}"""
Their game, as they described it (may be empty): """${desc}"""
Steam tags they picked (may be empty): ${JSON.stringify(tags)}

Reply with only a JSON object, no other text:
{"english": "the planned change restated as one plain English sentence",
 "terms": ["8 to 15 short English words or phrases that patch notes would use for this change: the mechanic, the object, synonyms, and how notes phrase the direction, e.g. \\"reduced damage\\", \\"nerf\\", \\"account linking\\", \\"no longer required\\""],
 "kinds": ["any of: balance, difficulty, economy, monetization, progression, online, ui_ux, technical, modding, social, content, presentation, narrative"],
 "directions": ["any of: restrict, loosen, add, remove, rework, revert"],
 "tags": ["up to 8 Steam store tags for their game in Steam's own wording, e.g. Online Co-Op, Souls-like, Roguelike, City Builder; empty if nothing is known"]}`;
}
function judgePrompt(spec, text, results) {
  const lines = results.map((p, i) => `[${i + 1}] ${p.game} · "${p.title}" · ${p.date}\n` +
    p.matched.map((m, j) => `   line ${j}: ${m.heading ? "(" + m.heading.slice(0, 80) + ") " : ""}${m.text.slice(0, 260)}`).join("\n")).join("\n");
  return `A game developer plans this change: "${spec.english}" (as they wrote it: "${text}").

Below are candidate precedents found by keyword search in Steam announcements: an id, the game, the announcement title, its date, and the lines that matched.

Keep only candidates a developer would accept as "a game did basically this": the same mechanism and the same direction. A buff is not a precedent for a nerf; a cosmetic store item is not a precedent for a battle-pass price change; a boilerplate line (legal text, a reminder, a Twitch drop) is not a precedent. Prefer the announcement where the change was introduced, explained or reversed. Keep 0 to 8, best first, at most 2 per game.

Reply with only a JSON object: {"keep": [{"id": 3, "why": "one plain sentence on why it is comparable, mentioning what the game did", "lines": [0, 2]}]}
"lines" are the line numbers of that candidate you rely on.

Candidates:
${lines}`;
}
function codePrompt(spec, precs, original) {
  const blocks = precs.map(p => {
    const av = p.announcement_votes || {}, rv = p.reviews || {};
    const cm = (p.comments && p.comments.comments) || [];
    const wb = p.possible_walkbacks || [];
    return `PRECEDENT ${p.n}: ${p.game} · "${p.title}" · ${p.date}
Change: ${p.matched.map(m => m.text.slice(0, 300)).join(" / ")}
Thumbs on the announcement: ${av.down_share != null ? (100 * av.down_share).toFixed(1) + "% down" : "unknown"}${av.vs_game_median ? " (" + av.vs_game_median + "x the game's usual share)" : ""}. Reviews: ${rv.before ? pct(rv.before.positive) + " -> " + pct(rv.after.positive) + " positive" : "unknown"}.
Signals in the announcement text: ${(p.handling_in_announcement || []).join(", ") || "none"}
Comments (earliest first, ${cm.length} that mention the change):
${cm.map((c, i) => ` c${i + 1}: ${c.text.replace(/\s+/g, " ").slice(0, 280)}`).join("\n") || " (none collected)"}
Possible later walk-backs in the same game:
${wb.map((w, i) => ` w${i + 1} (${w.date}, ${w.days_later} days later): ${w.text.replace(/\s+/g, " ").slice(0, 240)}`).join("\n") || " (none found)"}`;
  }).join("\n\n");
  return `You are coding Steam players' comments about game changes for a research tool. The developer plans: "${spec.english}".

Codebook:
- stance of each on-topic comment toward the change: support, oppose, split (accepts one part of the update and rejects another), none (on topic but no stance). Skip bait, jokes and off-topic comments: they are not counted.
- reasons, as many as apply, as short plain labels reused across precedents, for example: fairness, challenge, tedium or fun, performance, accessibility, "I missed the old version", legitimacy, money or value, trust (broken promise, changed after purchase), platform or account, privacy, workaround (rollback, mods), "make it optional", safety.
- verdict per precedent: minefield (clear backlash, or walked back), accepted (mostly welcomed), mixed, unclear (too little evidence).
- walkback: yes (a later change reversed it), partly (softened or made optional), no (nothing reversed it), unclear. Use the numbered walk-back candidates; most are unrelated, so say no unless one really reverses or softens this change.

Write the reason labels and the handling sentence in the same language as the developer's own words: """${original}""".
Reply with only a JSON array, one object per precedent:
[{"id": 1, "verdict": "minefield", "coded": 40, "support": 3, "split": 2, "oppose": 25, "none": 10,
  "reasons": [{"label": "platform or account", "n": 12}],
  "quotes": [{"c": 4, "stance": "oppose", "reason": "privacy"}],
  "walkback": {"status": "yes", "w": 1},
  "handling": "one sentence on how the studio introduced it: warning, test branch, opt-in, compensation, explanation"}]
"quotes" are 2 to 4 comment numbers that represent the main positions, both sides if both exist. "coded" counts the on-topic comments you coded; support+split+oppose+none must equal it.

${blocks}`;
}
function summaryPrompt(spec, text, desc, precs) {
  const lines = precs.map(p => {
    const cd = p.coding || {}, av = p.announcement_votes || {}, rv = p.reviews || {}, pl = p.players || {};
    return `#${p.n} ${p.game}: "${p.title}" (${p.date}). Verdict: ${p.verdict || "unclear"}. Why comparable: ${p.why_comparable}
   Players: ${cd.n_coded ? `${cd.support} support, ${cd.split} split, ${cd.oppose} oppose, ${cd.none} no stance of ${cd.n_coded} coded; top reasons: ${(cd.reasons || []).map(r => r.label + " (" + r.n + ")").join(", ")}` : "comments not coded"}.
   Thumbs-down share ${av.down_share != null ? (100 * av.down_share).toFixed(1) + "%" : "?"}${av.vs_game_median ? ", " + av.vs_game_median + "x the game's norm" : ""}. Reviews ${rv.before ? pct(rv.before.positive) + " -> " + pct(rv.after.positive) : "?"}; review volume x${rv.volume_ratio ?? "?"}; concurrent players ${pl.after_change_pct != null ? signed(pl.after_change_pct, "%") : "?"} two weeks after${pl.later_change_pct != null ? ", " + signed(pl.later_change_pct, "%") + " at 1-2 months" : ""}.
   Walked back: ${(p.walkback && p.walkback.status) || "unclear"}${p.walkback && p.walkback.days_later != null ? " after " + p.walkback.days_later + " days" : ""}. How it was introduced: ${p.handling_note || "-"}. Other announcements in the same window: ${(p.same_window_events || []).length}.`;
  }).join("\n");
  return `A game developer plans this change: "${spec.english}" (as they wrote it: "${text}"). Their game: "${desc || (spec.game_tags || []).join(", ") || "not given"}".

These comparable precedents from other Steam games were found, with what happened:
${lines}

Write the lesson for the developer. Reply with only a JSON object:
{"headline": "one sentence answering how changes like this landed, with the count behind it",
 "minefields": [{"text": "what went wrong and why, concretely", "refs": [1, 2]}],
 "accepted": [{"text": "what players took well", "refs": [3]}],
 "checklist": ["3 to 6 concrete things to do or decide before shipping, each traceable to a precedent"],
 "value_read": "two or three sentences: the players' side vs the studio's side, using only the numbers above, saying these are proxies and not revenue, and naming any confounders"}
Use 1 to 4 minefields and 0 to 3 accepted items. Plain language, no hype; every claim must trace to a precedent number. Write in the same language the developer used.`;
}

// ------------------------------------------------------------- coding results
function trim(s, n) { s = String(s || "").replace(/\[\/?[a-z*]+[^\]]*\]/gi, "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n).replace(/\s\S*$/, "") + "…" : s; }
function applyCoding(precs, arr) {
  const byId = new Map(arr.filter(x => x && typeof x === "object").map(x => [Number(x.id), x]));
  for (const p of precs) {
    const r = byId.get(p.n); const cm = (p.comments && p.comments.comments) || [];
    if (!r) { quickCodingOne(p); continue; }
    const num = v => Math.max(0, Math.round(Number(v) || 0));
    const support = num(r.support), split = num(r.split), oppose = num(r.oppose), none = num(r.none);
    const coded = support + split + oppose + none;
    p.verdict = ["minefield", "mixed", "accepted", "unclear"].includes(r.verdict) ? r.verdict : "unclear";
    p.coding = coded ? { n_coded: coded, support, split, oppose, none, status: "draft, coded by Claude, not reviewed",
      reasons: (Array.isArray(r.reasons) ? r.reasons : []).slice(0, 6).map(x => ({ label: String(x.label || ""), n: num(x.n) })).filter(x => x.label),
      quotes: (Array.isArray(r.quotes) ? r.quotes : []).map(q => { const c = cm[num(q.c) - 1]; return c ? { text: trim(c.text, 220), url: c.url, stance: String(q.stance || ""), reason: String(q.reason || "") } : null; }).filter(Boolean).slice(0, 4) } : null;
    const wb = r.walkback || {}, cands = p.possible_walkbacks || [];
    const st = ["yes", "partly", "no", "unclear"].includes(wb.status) ? wb.status : "unclear";
    const w = cands[num(wb.w) - 1];
    p.walkback = { status: st, note: st === "no" ? "nothing later reversed it" : "" };
    if (w && (st === "yes" || st === "partly")) Object.assign(p.walkback, { date: w.date, days_later: w.days_later, text: w.text, url: w.url });
    p.handling_note = String(r.handling || "");
  }
}
function signalOf(p) {
  const av = p.announcement_votes || {}, rv = p.reviews || {}, ratio = av.vs_game_median, d = rv.delta_positive_pts;
  if ((ratio != null && ratio >= 1.5) || (d != null && d <= -10)) return "signal_bad";
  if (ratio != null && ratio <= 0.9 && (d == null || d > -5)) return "signal_calm";
  return "signal_none";
}
function quickCodingOne(p) {
  p.coding = null; p.verdict = null; p.signal = signalOf(p);
  const w = (p.possible_walkbacks || [])[0];
  p.walkback = w ? { status: "unclear", date: w.date, days_later: w.days_later, text: w.text, url: w.url, note: "possible, not confirmed" } : { status: "no", note: "no later change names the same thing" };
}
function quickCoding(precs) { precs.forEach(quickCodingOne); }
function quickSummary(precs, weak) {
  const line = p => { const av = p.announcement_votes || {}, rv = p.reviews || {}, b = [];
    if (av.down_share != null) b.push(`${pct(av.down_share)} voted the post down` + (av.vs_game_median >= 1.5 ? `, ${av.vs_game_median.toFixed(1)} times the usual for that game` : ""));
    if (rv.delta_positive_pts != null && Math.abs(rv.delta_positive_pts) >= 3) b.push(`positive reviews ${rv.delta_positive_pts < 0 ? "fell" : "rose"} ${Math.abs(Math.round(rv.delta_positive_pts))} points`);
    return `${p.game.replace(/[™®]/g, "")}, “${trim(p.title, 60)}” (${p.date.slice(0, 4)}): ${b.join("; ") || "no vote data"}.`; };
  const hot = precs.filter(p => p.signal === "signal_bad"), calm = precs.filter(p => p.signal === "signal_calm"), wbs = precs.filter(p => p.walkback && p.walkback.text), g = new Set(precs.map(p => p.game)).size;
  const n = precs.length, lead = weak ? `No close match in these 18 games. The nearest ${n} are below, so check that each one is really your kind of change.`
    : `${n} announcements in ${g} game${g > 1 ? "s" : ""} come close to your change.`;
  const land = hot.length ? ` ${hot.length === n ? (n > 1 ? "All of them show" : "It shows") : hot.length + (hot.length > 1 ? " show" : " shows")} signs of backlash: far more thumbs-down than usual, or falling reviews.` : ` None of them shows clear signs of backlash.`;
  const check = ["Read each precedent below and drop the ones that are not really your change."];
  const talk = hot.filter(p => p.comments && (p.comments.comments || []).length);
  if (hot.length) check.push({ text: talk.length ? "Read the comments on this disliked one. List the reasons players gave, and answer each in your own announcement." : "Open the most disliked one on Steam and read why players objected.", refs: [(talk.length ? talk : hot).slice().sort((a, b) => ((b.announcement_votes || {}).vs_game_median || 0) - ((a.announcement_votes || {}).vs_game_median || 0))[0].n] });
  if (wbs.length) check.push({ text: "See whether the studio later reversed it, and how long that took.", refs: wbs.slice(0, 2).map(p => p.n) });
  if (calm.length) check.push({ text: "Compare how a calmly received one was introduced: notice, reason, choice.", refs: [calm[0].n] });
  check.push("Paste your own announcement into Check a draft before you post it.");
  return { headline: lead + land, minefields: hot.map(p => ({ text: line(p), refs: [p.n] })), accepted: calm.map(p => ({ text: line(p), refs: [p.n] })), checklist: check,
    value_read: "Votes, reviews and player counts stand in for value. They are not revenue, and monthly review counts mix in everything else that happened that month." };
}

// ------------------------------------------------------------- shared bits
const tip = $("tip");
const showTip = (evt, rows) => { tip.replaceChildren(...rows); tip.style.display = "block"; tip.style.left = Math.max(8, Math.min(innerWidth - 310, evt.clientX + 14)) + "px"; tip.style.top = Math.min(innerHeight - 110, evt.clientY + 16) + "px"; };
const hideTip = () => { tip.style.display = "none"; };
const NS = "http://www.w3.org/2000/svg";
const svgEl = (t, a, text) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a || {})) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
const VERDICT = { minefield: "Backlash", mixed: "Mixed", accepted: "Accepted", unclear: "Unclear", signal_bad: "Backlash signs", signal_calm: "Calm", signal_none: "No clear signal" };
const VCLASS = { minefield: "minefield", accepted: "accepted", mixed: "mixed", unclear: "unclear", signal_bad: "minefield", signal_calm: "accepted", signal_none: "unclear" };
const vkey = p => p.verdict || p.signal || null;
const walked = p => p.walkback && (p.walkback.status === "yes" || p.walkback.status === "partly");
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const nice = d => { const [y, m, dd] = String(d).split("-"); return `${+dd} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`; };
const clean = n => String(n).replace(/[™®]/g, "").replace(": 2026 Edition", "");
let toastT; function toast(t) { $("toast").textContent = t; $("toast").classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.remove("on"), 2200); }
async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); return; } catch (e) {}
  const t = el("textarea", { style: "position:fixed;opacity:0" }); t.value = text; document.body.appendChild(t); t.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch (e) {} t.remove(); toast(ok ? done : "Copying is blocked here. Select the text and copy it by hand.");
}

// ------------------------------------------------------------- the field: every announcement as a line
let ALL = [], GAMES = [];
const T0 = Date.UTC(2015, 7, 1), T1 = Date.UTC(2027, 0, 15);
class Field {
  constructor(canvas, o) {
    this.c = canvas; this.o = o; this.items = []; this.hot = null; this.marks = null; this.t = 1;
    canvas.parentElement.addEventListener("pointermove", e => this.move(e));
    canvas.parentElement.addEventListener("pointerleave", () => { if (o.tips) { this.hot = null; hideTip(); this.draw(); } canvas.style.cursor = ""; });
    canvas.addEventListener("click", e => { const h = this.at(e); if (h) openUpdate(h.gid); });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }
  geo() { const w = this.c.clientWidth, h = this.c.clientHeight, base = h - (this.o.foot || 26), top = this.o.scale(h); return { w, h, base, k: top, l: this.o.pad, r: w - this.o.pad }; }
  x(ts, g) { return g.l + (ts * 1000 - T0) / (T1 - T0) * (g.r - g.l); }
  intro() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { this.draw(); return; }
    const s = performance.now(), f = n => { this.t = Math.min(1, (n - s) / 1100); this.draw(); if (this.t < 1) requestAnimationFrame(f); }; requestAnimationFrame(f);
    setTimeout(() => { if (this.t < 1) { this.t = 1; this.draw(); } }, 1600);
  }
  draw() {
    const g = this.geo(); if (!g.w) return;
    const d = Math.min(2, devicePixelRatio || 1), c = this.c; if (c.width !== Math.round(g.w * d) || c.height !== Math.round(g.h * d)) { c.width = Math.round(g.w * d); c.height = Math.round(g.h * d); }
    const x = c.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, g.w, g.h);
    const hot = css("--hot"), stem = css("--stem"), ink = css("--ink"), ink3 = css("--ink3"), rule = css("--rule"), cool = css("--cool"), paper = css("--bg");
    x.font = "400 14px Barlow, Arial, sans-serif"; x.textBaseline = "alphabetic";
    for (const s of [.25, .5, .75]) { const y = Math.round(g.base - s * g.k) + .5; x.strokeStyle = rule; x.beginPath(); x.moveTo(g.l, y); x.lineTo(g.r, y); x.stroke(); if (this.o.scaleLabels) { x.fillStyle = ink3; x.textAlign = "left"; x.fillText(s * 100 + "%", g.l, y - 4); } }
    const marks = this.marks, ease = t => 1 - Math.pow(1 - t, 3), sweep = g.l + (g.r - g.l) * this.t * 1.25, many = this.items.length > 1500;
    for (const pass of [0, 1]) for (const it of this.items) {
      const isHot = it.ratio >= 1.5; if ((pass === 1) !== isHot) continue;
      const px = this.x(it.ts, g); const grow = this.t >= 1 ? 1 : Math.max(0, Math.min(1, (sweep - px) / 160)); if (!grow) continue;
      x.globalAlpha = marks ? .13 : isHot ? (many ? Math.min(.95, .1 + .13 * it.ratio) : .85) : (many ? .34 : .7);
      x.fillStyle = isHot ? hot : stem; const hh = it.share * g.k * ease(grow), lw = many ? 1.1 : 1.8; x.fillRect(px - lw / 2, g.base - hh, lw, hh);
    }
    x.globalAlpha = 1; x.fillStyle = ink; x.fillRect(g.l, g.base, g.r - g.l, 1.5);
    x.fillStyle = ink3; x.textAlign = "center"; const step = g.w < 560 ? 2 : 1;
    for (let y = 2016; y <= 2026; y += step) { const px = g.l + (Date.UTC(y, 0, 1) - T0) / (T1 - T0) * (g.r - g.l); x.fillRect(px, g.base, 1, 5); x.fillText(y, px, g.base + 18); }
    if (marks) for (const m of marks) {
      const px = this.x(m.ts, g), hh = m.share * g.k; x.fillStyle = m.cls === "minefield" ? hot : m.cls === "accepted" ? cool : ink; x.fillRect(px - 2, g.base - hh, 4, hh);
      x.font = '600 19px "Barlow Condensed", Arial, sans-serif'; x.textAlign = "center"; const t = String(m.n), ty = g.base - hh - 8; x.lineWidth = 4; x.strokeStyle = paper; x.strokeText(t, px, ty); x.fillText(t, px, ty);
    }
    const h = this.hot;
    if (h && this.t >= 1) {
      const px = this.x(h.ts, g), top = g.base - h.share * g.k, col = h.ratio >= 1.5 ? hot : cool; x.fillStyle = col; x.fillRect(px - 1.75, top, 3.5, g.base - top);
      x.save(); x.translate(px, top); x.rotate(Math.PI / 4); x.fillRect(-5, -5, 10, 10); x.restore();
      if (this.o.leader) { const a = this.o.leader(); if (a) { x.strokeStyle = ink; x.lineWidth = 1; x.beginPath(); const ex = Math.max(a.l, Math.min(a.r, px)); x.moveTo(ex, a.b + 10); if (Math.abs(ex - px) > 1) { x.lineTo(ex, a.b + 24); x.lineTo(px, a.b + 24); } const stop = top - (marks && marks.some(m => m.gid === h.gid) ? 30 : 9); if (stop > a.b + 24) x.lineTo(px, stop); x.stroke(); } }
    }
  }
  at(e) {
    const g = this.geo(), r = this.c.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top; if (my < g.base - g.k - 20 || my > g.base + 22) return null;
    let best = null, bd = 1e9; for (const it of this.items) { const dx = Math.abs(this.x(it.ts, g) - mx); if (dx > 14) continue; const ty = g.base - it.share * g.k, dy = my < ty ? ty - my : (my - ty) * .35; const dd = dx * 3 + dy; if (dd < bd) { bd = dd; best = it; } } return bd < 90 ? best : null;
  }
  move(e) {
    if (e.target !== this.c) return; const h = this.at(e); this.c.style.cursor = h ? "pointer" : ""; if (!h || h === this.hot) { if (h && this.o.tips) this.tipFor(e, h); return; }
    this.hot = h; if (this.o.onhot) this.o.onhot(h); if (this.o.tips) this.tipFor(e, h); this.draw();
  }
  tipFor(e, h) { showTip(e, [el("strong", {}, pct(h.share) + " thumbs-down, " + times(h.ratio)), el("div", {}, clean(h.game) + ", " + nice(h.date)), el("div", {}, h.title)]); }
}
const times = r => r >= 1 ? `${r >= 10 ? Math.round(r) : r.toFixed(1)}× its usual` : `below its usual`;
function setReadout(h) {
  $("readout").hidden = false; $("readout").classList.toggle("calm", h.ratio < 1.5);
  $("ro-n").textContent = pct(h.share); $("ro-g").textContent = clean(h.game); $("ro-t").textContent = trim(h.title, 70);
  $("ro-m").textContent = `${nice(h.date)}, ${fmt(h.up + h.down)} votes, ${times(h.ratio)}`; $("readout").onclick = () => openUpdate(h.gid);
}
const field = new Field($("field"), { pad: 14, foot: innerWidth < 760 ? 52 : 50, scale: h => innerWidth <= 900 ? 215 : Math.min(400, h * .46), scaleLabels: true, onhot: setReadout,
  leader: () => { if (innerWidth <= 900 || $("readout").hidden) return null; const a = $("readout").getBoundingClientRect(), b = $("field").getBoundingClientRect(); return { l: a.left - b.left, r: a.right - b.left, b: a.bottom - b.top }; } });
const field2 = new Field($("field2"), { pad: 0, scale: () => 262, tips: true, scaleLabels: true });
(async () => {
  const [u, g] = await Promise.all(["updates", "games"].map(f => fetch(`data/${f}.json`).then(r => r.json())));
  GAMES = g; const G = new Map(g.map(x => [x.appid, x])), c = Object.fromEntries(u.cols.map((k, i) => [k, i]));
  ALL = u.rows.map((r, i) => { const up = r[c.up] || 0, down = r[c.down] || 0, m = G.get(r[c.appid]).median_down; return { i, gid: r[c.gid], appid: r[c.appid], game: G.get(r[c.appid]).name, date: r[c.date], ts: r[c.ts], title: r[c.title], up, down, share: up + down ? down / (up + down) : 0, ratio: up + down && m ? down / (up + down) / m : 0 }; }).filter(x => x.up + x.down >= 50 && x.ts);
  try { await Promise.race([Promise.all([document.fonts.load("400 14px Barlow"), document.fonts.load('600 19px "Barlow Condensed"')]), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}
  field.items = ALL; field.hot = ALL.reduce((a, b) => b.share > a.share ? b : a); setReadout(field.hot);
  $("fieldcap").textContent = `${fmt(ALL.length)} real Steam announcements from ${g.length} games. Each line is one, as tall as its share of thumbs-down. ${matchMedia("(hover: none)").matches ? "Tap" : "Point at"} one to read it.`;
  field.intro(); $("u-game").append(...g.slice().sort((a, b) => clean(a.name).localeCompare(clean(b.name))).map(x => el("option", { value: x.appid }, clean(x.name)))); booted(); route();
})().catch(e => console.error("field:", e));
let booted; const fieldReady = new Promise(r => { booted = r; });

// ------------------------------------------------------------- briefing
let D = null, current = "all", sel = null;
const hasGroups = () => D && D.precedents.some(p => p.group === "similar_games" || p.group === "other_games");
const jump = n => { if (current !== "all") { current = "all"; renderPrecs(); } pick(n); $("r-rail").scrollIntoView({ behavior: "smooth", block: "start" }); };
const byGid = gid => ALL.find(x => x.gid === gid);

function renderNone(text, msg) {
  D = null; $("report").hidden = false; field.marks = null; field.draw();
  $("r-kind").textContent = "Briefing"; $("r-q").textContent = text; $("r-profile").textContent = ""; $("r-headline").textContent = msg;
  ["r-tally", "r-rail", "r-detail", "r-table", "r-method", "r-trace"].forEach(id => $(id).replaceChildren());
  for (const n of $("report").querySelectorAll(".sech,.md,.scroll,.method,#r-lessons,#r-odds,.acts,#r-value")) n.hidden = true;
  $("report").scrollIntoView({ behavior: "smooth" });
}
function renderReport(data, opts = {}) {
  D = data; current = "all"; sel = data.precedents[0] && data.precedents[0].n;
  for (const n of $("report").querySelectorAll(".sech,.md,.scroll,.method,#r-lessons,.acts,#r-value")) n.hidden = false;
  $("report").hidden = false; const ex = !!opts.example;
  $("r-kind").textContent = ex ? "Example briefing: the Helldivers 2 account-linking case, coded by Claude from player comments" : data.full ? "Briefing" : "Quick briefing, from numbers only";
  $("r-q").textContent = data.query.change;
  const prof = data.query.game_profile || {}, bits = [];
  if (data.query.english && data.query.english !== data.query.change && data.query.english.toLowerCase() !== data.query.change.toLowerCase()) bits.push("Read as: " + data.query.english);
  if (prof.description || (prof.tags || []).length) bits.push("For: " + [prof.description, (prof.tags || []).slice(0, 6).join(", ")].filter(Boolean).join("; "));
  $("r-profile").textContent = bits.join(". ");
  const S = data.summary || {}; $("r-headline").textContent = String(S.headline || "");
  drawTally(); drawOdds(data.near);
  const refs = it => (Array.isArray(it.refs) ? it.refs : []).map(n => el("a", { class: "ref", href: "#", onclick: ev => { ev.preventDefault(); jump(n); } }, "See " + n));
  const fill = (id, items, check, none) => { const ul = $(id); ul.replaceChildren();
    if (!Array.isArray(items) || !items.length) { ul.appendChild(el("li", { class: "empty", style: "padding-left:0" }, none)); return; }
    items.forEach(it => { const li = typeof it === "string" ? el("li", {}, it) : el("li", {}, String(it.text || ""), refs(it));
      if (check) { li.setAttribute("role", "checkbox"); li.setAttribute("aria-checked", "false"); li.tabIndex = 0;
        const flip = () => { const on = li.classList.toggle("on"); li.setAttribute("aria-checked", String(on)); };
        li.addEventListener("click", e => { if (e.target.tagName !== "A") flip(); }); li.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); } }); }
      ul.appendChild(li); }); };
  fill("r-mine", S.minefields, false, "None of these shows clear backlash."); fill("r-ok", S.accepted, false, "None of these was clearly welcomed."); fill("r-check", S.checklist, true, "Nothing to check.");
  $("r-value").textContent = String(S.value_read || "");
  $("r-seg").hidden = !hasGroups(); renderPrecs(); renderTable();
  const tr = data.trace || []; $("r-trace").replaceChildren(...tr.map((t, i) => el("li", {}, el("b", {}, STEP_NAMES[i] + ". "), t || ""))); $("r-trace").hidden = !tr.length;
  const method = [
    "Everything comes from Steam: each game's announcements, split into single changes; the earliest comments under each one; monthly review counts. Concurrent players come from steamcharts.com, tags from steamspy.com.",
    data.full ? "Search matches your words and their meaning, then Claude kept only changes that are really comparable and said why." : "Search matches your words and their meaning. This quick version cannot judge whether a match is truly comparable, so read each one.",
    "Thumbs on an announcement are compared with that game's usual post, so a grumpy community is not over-read.",
    "Review counts are monthly: the month before against the month after. Anything else that happened in those months is mixed in, so a drop is not proof that this change caused it.",
    data.full ? "Stance and reasons are Claude's draft codes. No person has reviewed them. Most early comments react to reading the notes, not to playing." : "Comments are the earliest under each announcement, listed and not coded.",
    "A walk-back is a later announcement from the same studio that reverses or softens the same thing.",
    "No public revenue data exists. Reviews, review volume and player counts are stand-ins for value, not money."];
  $("r-method").replaceChildren(...method.map(m => el("li", {}, m)));
  fieldReady.then(() => { if (D !== data || ex) return; field.marks = data.precedents.map(p => { const u = byGid(p.gid); return u && { ...u, n: p.n, cls: VCLASS[vkey(p)] }; }).filter(Boolean); if (field.marks[0]) { field.hot = field.items.find(u => u.gid === field.marks[0].gid) || field.hot; setReadout(field.hot); } field.draw(); });
  if (opts.scroll) $("report").scrollIntoView({ behavior: "smooth" });
}
function drawTally() {
  const c = { hot: 0, mid: 0, cool: 0 }; D.precedents.forEach(p => { const v = VCLASS[vkey(p)]; c[v === "minefield" ? "hot" : v === "accepted" ? "cool" : "mid"]++; });
  const full = D.precedents.some(p => p.verdict);
  $("r-tally").replaceChildren(...[["hot", full ? "met backlash" : "show backlash signs"], ["mid", full ? "mixed or unclear" : "show no clear signal"], ["cool", full ? "were accepted" : "landed calmly"]].map(([k, l]) => el("div", { class: k }, el("b", {}, c[k]), el("span", {}, l))));
}
function drawOdds(near) {
  const host = $("r-odds"); host.replaceChildren(); host.hidden = true; if (!near || near.length < 15 || !ALL.length) return; host.hidden = false;
  const bad = near.filter(x => x.ratio >= 1.5).length, base = ALL.filter(x => x.ratio >= 1.5).length / ALL.length, share = bad / near.length;
  host.appendChild(el("p", {}, el("b", {}, `Of the ${near.length} announcements closest to your change, ${bad} (${Math.round(100 * share)}%) were disliked at least 1.5 times as much as that game's usual post.`), ` Across all ${fmt(ALL.length)} announcements it is ${Math.round(100 * base)}%.`));
  const W = Math.max(300, host.clientWidth || 1200), H = 118, L = 8, R = W - 8, lo = -2.4, hi = 3.8, X = r => L + (Math.max(lo, Math.min(hi, Math.log2(Math.max(r, .05)))) - lo) / (hi - lo) * (R - L), b = 84;
  const s = svgEl("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${bad} of ${near.length} closest announcements were disliked at least 1.5 times as much as usual` }), stack = [];
  s.appendChild(svgEl("rect", { x: X(1.5), y: 8, width: R - X(1.5), height: b - 8, fill: css("--hot-w") }));
  s.appendChild(svgEl("line", { x1: L, x2: R, y1: b, y2: b, stroke: "var(--ink)", "stroke-width": 1.5 }));
  for (const [r, t] of (W < 560 ? [[.25, "¼×"], [1, "usual"], [4, "4×"]] : [[.25, "¼ of usual"], [.5, "½"], [1, "the game's usual thumbs-down"], [2, "2×"], [4, "4×"], [8, "8×"]])) { s.appendChild(svgEl("line", { x1: X(r), x2: X(r), y1: b, y2: b + 6, stroke: "var(--ink)" })); s.appendChild(svgEl("text", { x: X(r), y: b + 24, "text-anchor": "middle" }, t)); }
  near.slice().sort((a, c) => a.ratio - c.ratio).forEach(n => { const x = X(n.ratio); let l = 0; while (stack.some(q => q[1] === l && Math.abs(q[0] - x) < 13)) l++; stack.push([x, l]);
    const y = b - 10 - Math.min(l, 5) * 13, m = svgEl("rect", { x: x - 5, y: y - 5, width: 10, height: 10, transform: `rotate(45 ${x} ${y})`, fill: n.ratio >= 1.5 ? "var(--hot)" : "var(--cool)", style: "cursor:pointer", tabindex: 0, role: "button", "aria-label": `${clean(n.game)}, ${n.title}` });
    m.addEventListener("pointermove", e => showTip(e, [el("strong", {}, pct(n.share) + " thumbs-down, " + times(n.ratio)), el("div", {}, clean(n.game) + ", " + nice(n.date)), el("div", {}, n.title)])); m.addEventListener("pointerleave", hideTip); m.addEventListener("click", () => openUpdate(n.gid)); m.addEventListener("keydown", e => { if (e.key === "Enter") openUpdate(n.gid); }); s.appendChild(m); });
  host.appendChild(s); host.appendChild(el("p", { class: "note" }, "Each diamond is one announcement. The vote is on the whole post, not only on the matching change."));
}
function listed() { return D.precedents.filter(p => current === "all" || p.group === current); }
function renderPrecs() {
  document.querySelectorAll("#r-seg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.filter === current)));
  const list = listed(), rail = $("r-rail"); rail.replaceChildren();
  if (!list.length) { rail.appendChild(el("p", { class: "empty", style: "padding:14px 0" }, "No game like yours in the data has a comparable change.")); $("r-detail").replaceChildren(); return; }
  if (!list.some(p => p.n === sel)) sel = list[0].n;
  const order = current === "all" && hasGroups() ? ["similar_games", "other_games"] : [null];
  order.forEach(g => { const items = g ? list.filter(p => p.group === g) : list; if (!items.length) return; if (g) rail.appendChild(el("div", { class: "grp" }, g === "similar_games" ? "Games like yours" : "Other games"));
    items.forEach(p => { const v = vkey(p), sh = (p.announcement_votes || {}).down_share;
      rail.appendChild(el("button", { type: "button", role: "tab", class: VCLASS[v] || "", "aria-selected": String(p.n === sel), "data-n": p.n, title: sh != null ? pct(sh) + " thumbs-down" : null, onclick: () => pick(p.n) },
        el("span", { class: "meter " + (VCLASS[v] || "") }, el("i", { style: `height:${Math.round(44 * (sh || 0))}px` })), el("b", {}, p.n + ". " + clean(p.game)), el("span", { class: "s" }, el("em", {}, VERDICT[v] || "Not judged"), ", " + p.date.slice(0, 4) + (walked(p) ? ", walked back" : "")))); }); });
  $("r-detail").replaceChildren(card(D.precedents.find(p => p.n === sel)));
}
function pick(n) { sel = n; if (!$("r-rail").querySelector(`[data-n="${n}"]`)) renderPrecs();
  $("r-rail").querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", String(+b.dataset.n === n))); $("r-detail").replaceChildren(card(D.precedents.find(p => p.n === n)));
  document.querySelectorAll("#r-seg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.filter === current))); const b = $("r-rail").querySelector(`[data-n="${n}"]`); if (b && innerWidth <= 900) b.scrollIntoView({ block: "nearest", inline: "center" }); }
$("r-rail").addEventListener("keydown", e => { if (!/Arrow(Up|Down|Left|Right)/.test(e.key) || !D) return; e.preventDefault(); const l = [...$("r-rail").querySelectorAll("button")].map(b => +b.dataset.n), i = l.indexOf(sel) + (/Down|Right/.test(e.key) ? 1 : -1); if (l[i] != null) { pick(l[i]); $("r-rail").querySelector(`[data-n="${l[i]}"]`).focus(); } });
document.querySelectorAll("#r-seg button").forEach(b => b.addEventListener("click", () => { current = b.dataset.filter; renderPrecs(); }));

function reviewChart(p) {
  const s = (p.reviews && p.reviews.series) || [], vals = s.map(r => r[1] + r[2] >= 10 ? r[1] / (r[1] + r[2]) : null), ok = vals.filter(v => v != null);
  if (ok.length < 3) return el("p", { class: "empty" }, "Not enough monthly reviews around this date.");
  const sm = innerWidth < 700, W = sm ? 360 : 760, H = sm ? 190 : 200, m = { l: 44, r: 12, t: 14, b: 30 }, lo = Math.max(0, Math.floor((Math.min(...ok) - .04) * 10) / 10), hi = Math.min(1, Math.ceil((Math.max(...ok) + .02) * 10) / 10);
  const X = i => m.l + i / (s.length - 1) * (W - m.l - m.r), Y = v => m.t + (hi - v) / (hi - lo || 1) * (H - m.t - m.b), mid = Math.floor(s.length / 2);
  const g = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Share of positive Steam reviews by month, six months either side of the update", style: "width:100%;height:auto;display:block" });
  const ticks = []; for (let v = lo; v <= hi + .001; v += (hi - lo) > .5 ? .2 : .1) ticks.push(v);
  ticks.forEach(v => { g.appendChild(svgEl("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: "var(--rule)" })); g.appendChild(svgEl("text", { x: m.l - 8, y: Y(v) + 5, "text-anchor": "end" }, Math.round(v * 100) + "%")); });
  g.appendChild(svgEl("line", { x1: X(mid), x2: X(mid), y1: m.t - 6, y2: H - m.b, stroke: "var(--hot)", "stroke-width": 1.5, "stroke-dasharray": "4 4" }));
  const mon = k => { const [y, mm] = k.split("-"); return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][mm - 1] + " " + y; };
  [[0, "start"], [mid, "middle"], [s.length - 1, "end"]].forEach(([i, a]) => g.appendChild(svgEl("text", { x: X(i), y: H - 8, "text-anchor": a, style: i === mid ? "fill:var(--hot-t);font-weight:600" : null }, i === mid ? "Update, " + mon(s[i][0]) : mon(s[i][0]))));
  let d = "", prev = false; vals.forEach((v, i) => { if (v == null) { prev = false; return; } d += (prev ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1); prev = true; });
  g.appendChild(svgEl("path", { d, fill: "none", stroke: "var(--ink)", "stroke-width": 2.5, "stroke-linejoin": "round" }));
  vals.forEach((v, i) => { if (v != null) g.appendChild(svgEl("circle", { cx: X(i), cy: Y(v), r: 4, fill: "var(--paper)", stroke: "var(--ink)", "stroke-width": 2 })); });
  const hit = svgEl("rect", { x: m.l - 10, y: 0, width: W - m.l, height: H, fill: "transparent" });
  hit.addEventListener("pointermove", e => { const r = g.getBoundingClientRect(), i = Math.max(0, Math.min(s.length - 1, Math.round(((e.clientX - r.left) / r.width * W - m.l) / (W - m.l - m.r) * (s.length - 1)))); showTip(e, [el("strong", {}, vals[i] == null ? "Too few reviews" : pct(vals[i]) + " positive"), el("div", {}, `${mon(s[i][0])}, ${fmt(s[i][1] + s[i][2])} reviews`)]); }); hit.addEventListener("pointerleave", hideTip); g.appendChild(hit); return g;
}
const stat = (l, v, s, cls) => el("div", { class: "stat" }, el("div", { class: "l" }, l), el("div", { class: "v" + (cls ? " " + cls : "") }, v), el("div", { class: "s" }, s || ""));
function playersOf(p) { const pl = p.players || {}; return pl.after_change_pct != null ? [pl.after_change_pct, "two weeks after against two before"] : pl.later_change_pct != null ? [pl.later_change_pct, "weeks 4 to 8 after against the two before"] : null; }
const LAB = { support: "Welcomed", split: "Split", oppose: "Rejected", none: "No stance" };
function card(p, single) {
  const v = vkey(p), box = el("article", { class: "rec" });
  box.appendChild(el("div", { class: "dh" }, el("span", { class: "g" }, clean(p.game)), v && !single ? el("span", { class: "badge " + VCLASS[v] }, VERDICT[v]) : null));
  box.appendChild(el("div", { class: "dm" }, link(p.url, p.title), el("span", { class: "nw" }, nice(p.date)), p.game_similarity ? el("span", {}, Math.round(100 * p.game_similarity) + "% tag match with your game") : null));
  if (p.why_comparable && D && (D.full || !p.signal)) box.appendChild(el("p", { class: "why" }, p.why_comparable));
  const av = p.announcement_votes || {}, rv = p.reviews || {}, wb = p.walkback || {}, pp = playersOf(p), hasR = rv.before && rv.before.positive != null && rv.after.positive != null;
  box.appendChild(el("div", { class: "stats" },
    stat("Voted the post down", av.down_share == null ? "–" : pct(av.down_share), av.vs_game_median ? `${times(av.vs_game_median)} share, ${fmt(av.up + av.down)} votes` : "", av.vs_game_median >= 1.5 ? "bad" : null),
    stat("Positive reviews", hasR ? pct(rv.before.positive) + " → " + pct(rv.after.positive) : rv.after && rv.after.positive != null ? pct(rv.after.positive) : "–", hasR ? `the month before to the month after` : rv.after && rv.after.positive != null ? "after; no reviews before" : "No monthly data", rv.delta_positive_pts <= -5 ? "bad" : rv.delta_positive_pts >= 5 ? "good" : null),
    pp ? stat("Players online", signed(pp[0], "%"), pp[1], pp[0] <= -15 ? "bad" : pp[0] >= 15 ? "good" : null) : stat("Reviews written", rv.volume_ratio ? "×" + rv.volume_ratio : "–", rv.before ? `${fmt(rv.before.n)} before, ${fmt(rv.after.n)} after` : ""),
    single ? stat("Changes in this post", fmt(p.n_changes), "single lines") : stat("Walked back later", ({ yes: "Yes", partly: "Partly", no: "No", unclear: wb.text ? "Maybe" : "–" })[wb.status] || "–", wb.days_later != null ? `${fmt(wb.days_later)} days later${wb.status === "unclear" ? ", not confirmed" : ""}` : wb.status === "no" ? "no later post reverses it" : (wb.note || ""), walked(p) ? "bad" : null)));
  const groups = []; (p.matched || []).forEach(m => { const h = m.heading || ""; let g = groups.find(x => x.h === h); if (!g) groups.push(g = { h, items: [] }); g.items.push(m.text); });
  if (groups.length) { box.appendChild(el("h4", {}, single ? "From the announcement" : "What they shipped")); box.appendChild(el("ul", { class: "lines" }, groups.map(g => g.items.map((t, i) => el("li", {}, g.h && !i ? el("span", { class: "hd" }, g.h.split(">").pop().trim().replace(/^[•\-*\s]+/, "")) : null, trim(t, 460)))))); }
  box.appendChild(el("h4", {}, "Positive reviews, six months either side")); box.appendChild(reviewChart(p));
  box.appendChild(el("h4", {}, "What players said")); const cd = p.coding, cm = p.comments || {};
  if (cd && cd.n_coded) {
    const parts = [["support", "background:var(--cool)"], ["split", null], ["oppose", "background:var(--hot)"], ["none", "background:var(--mute)"]].filter(([k]) => cd[k]);
    box.appendChild(el("div", { class: "stance", role: "img", "aria-label": parts.map(([k]) => LAB[k] + " " + cd[k]).join(", ") }, parts.map(([k, c]) => el("div", { class: c ? null : "stripes", style: `flex:${cd[k]};${c || ""}` }))));
    box.appendChild(el("div", { class: "sl" }, parts.map(([k, c]) => el("span", {}, el("i", { class: "sw" + (c ? "" : " stripes"), style: c }), `${LAB[k]} ${cd[k]}`))));
    if (cd.reasons && cd.reasons.length) { const mx = Math.max(...cd.reasons.map(r => r.n)); box.appendChild(el("ul", { class: "reasons" }, cd.reasons.slice(0, 8).map(r => el("li", {}, el("span", {}, r.label), el("b", {}, r.n), el("i", { style: `width:${Math.max(3, 100 * r.n / mx)}%` }))))); }
    if (cd.quotes && cd.quotes.length) box.appendChild(el("ul", { class: "quotes" }, cd.quotes.map(q => el("li", {}, q.text, el("div", { class: "qm" }, q.stance ? el("span", { class: "st " + q.stance }, LAB[q.stance] || q.stance) : null, q.reason ? el("span", {}, q.reason) : null, link(q.url, "Open the comment"))))));
    box.appendChild(el("p", { class: "draft" }, `${cd.n_coded} comments that mention this change, coded by Claude and not reviewed by a person.` + (cm.fetched ? ` They come from the earliest ${fmt(cm.fetched)} of ${fmt(cm.comment_total)} comments.` : "")));
  } else if (cm.available && (cm.comments || []).length) {
    box.appendChild(el("p", { class: "draft", style: "margin-top:0" }, `${fmt(cm.mentioning)} of the earliest ${fmt(cm.fetched)} comments use words from this change.`));
    const more = n => el("ul", { class: "quotes" }, cm.comments.slice(0, n).map(q => el("li", {}, trim(q.text, 260), el("div", { class: "qm" }, link(q.url, "Open the comment"))))); let ul = more(5); box.appendChild(ul);
    if (cm.comments.length > 5) { const b = el("button", { class: "plain", type: "button", onclick: () => { const u = more(40); ul.replaceWith(u); b.remove(); } }, `Show ${Math.min(40, cm.comments.length) - 5} more`); box.appendChild(b); }
  } else box.appendChild(el("p", { class: "empty" }, /for this game/.test(cm.reason || "") ? "Comments for this game were not collected." : cm.reason === "not collected" ? "This comment thread was not collected. Open the post on Steam to read it." : cm.available ? "No early comment uses words from this change." : "This announcement has no comment thread in the data."));
  const HL = { advance_notice: "Gave notice ahead", optional: "Offered a choice", compensation: "Compensated or apologised", explanation: "Explained why", feedback_driven: "Cited player feedback" }, hand = p.handling_in_announcement || [];
  box.appendChild(el("h4", {}, "How the studio introduced it")); box.appendChild(hand.length ? el("ul", { class: "had" }, hand.map(h => el("li", {}, HL[h] || h))) : el("p", { class: "empty" }, "The post gives no notice, reason, choice or compensation."));
  if (p.handling_note) box.appendChild(el("p", { class: "why", style: "margin-top:8px" }, p.handling_note));
  if (wb.text) box.appendChild(el("details", { class: "more", open: walked(p) ? "" : null }, el("summary", {}, (wb.status === "unclear" ? "A later change that may have reversed it" : "The change that reversed it") + (wb.date ? ", " + nice(wb.date) : "")), el("p", { style: "margin:8px 0" }, wb.text), link(wb.url, "Open that announcement")));
  const sw = p.same_window_events || [];
  if (sw.length) box.appendChild(el("details", { class: "more" }, el("summary", {}, `${sw.length} other post${sw.length > 1 ? "s" : ""} around the same time that could also explain the numbers`), el("ul", {}, sw.slice(0, 30).map(e => el("li", {}, link(e.url, e.title), ", " + nice(e.date))))));
  return box;
}
function renderTable() {
  const t = $("r-table"); t.replaceChildren(); const maxP = Math.max(.3, ...D.precedents.map(p => (p.announcement_votes || {}).down_share || 0));
  t.appendChild(el("thead", {}, el("tr", {}, ["Game", "Verdict", "Voted down", "Positive reviews, before and after", "Players online", "Reviews written", "Walked back"].map(h => el("th", { scope: "col" }, h)))));
  const body = el("tbody"); t.appendChild(body);
  D.precedents.forEach(p => { const v = vkey(p), av = p.announcement_votes || {}, rv = p.reviews || {}, pp = playersOf(p), wb = p.walkback || {}, bad = VCLASS[v] === "minefield", col = bad ? "var(--hot)" : VCLASS[v] === "accepted" ? "var(--cool)" : "var(--stem)";
    const a = svgEl("svg", { width: 150, height: 22, "aria-hidden": "true" }); if (av.down_share != null) { a.appendChild(svgEl("rect", { x: 0, y: 5, width: Math.max(2, 96 * av.down_share / maxP), height: 12, fill: col })); a.appendChild(svgEl("text", { x: Math.max(2, 96 * av.down_share / maxP) + 7, y: 16, style: "fill:var(--ink)" }, pct(av.down_share))); }
    const b = svgEl("svg", { width: 230, height: 34, "aria-hidden": "true" }), X = q => 14 + q * 200, bp = rv.before && rv.before.positive, ap = rv.after && rv.after.positive; b.appendChild(svgEl("line", { x1: X(0), x2: X(1), y1: 24, y2: 24, stroke: "var(--rule2)" }));
    if (bp != null && ap != null) { const c = ap < bp - .05 ? "var(--hot)" : ap > bp + .05 ? "var(--cool)" : "var(--ink)"; b.appendChild(svgEl("line", { x1: X(bp), x2: X(ap), y1: 24, y2: 24, stroke: c, "stroke-width": 4 })); b.appendChild(svgEl("circle", { cx: X(bp), cy: 24, r: 5, fill: "var(--bg)", stroke: c, "stroke-width": 2 })); b.appendChild(svgEl("circle", { cx: X(ap), cy: 24, r: 5.5, fill: c })); b.appendChild(svgEl("text", { x: Math.min(142, Math.max(0, X((ap + bp) / 2) - 40)), y: 12, style: "fill:var(--ink)" }, `${pct(bp)} → ${pct(ap)}`)); }
    else b.appendChild(svgEl("text", { x: 14, y: 14 }, ap != null ? pct(ap) + " after, none before" : "no data"));
    body.appendChild(el("tr", { "data-n": p.n, onclick: () => jump(p.n) }, el("td", {}, el("b", {}, p.n + ". " + clean(p.game)), el("span", {}, trim(p.title, 54) + ", " + p.date.slice(0, 4))), el("td", { style: bad ? "color:var(--hot-t)" : VCLASS[v] === "accepted" ? "color:var(--cool-t)" : null }, VERDICT[v] || "Not judged"), el("td", {}, a), el("td", {}, b),
      el("td", { class: "num" }, pp ? signed(pp[0], "%") : "–"), el("td", { class: "num" }, rv.volume_ratio ? "×" + rv.volume_ratio : "–"), el("td", {}, ({ yes: "Yes", partly: "Partly", no: "No", unclear: wb.text ? "Maybe" : "–" })[wb.status] || "–"))); });
}
// export
function toMarkdown() {
  const S = D.summary || {}, it = x => typeof x === "string" ? x : x.text + ((x.refs || []).length ? ` (${x.refs.map(n => "#" + n).join(", ")})` : ""), L = [];
  L.push(`# Precedents for: ${D.query.change}`, "", S.headline || "", "", "## Where it went wrong", ...(S.minefields || []).map(x => "- " + it(x)), "", "## What players accepted", ...(S.accepted || []).map(x => "- " + it(x)), "", "## Before you ship", ...(S.checklist || []).map(x => "- [ ] " + it(x)), "", "## The precedents", "", "| # | Game | Announcement | Date | Verdict | Voted down | Positive reviews | Walked back |", "|---|---|---|---|---|---|---|---|");
  D.precedents.forEach(p => { const av = p.announcement_votes || {}, rv = p.reviews || {}; L.push(`| ${p.n} | ${clean(p.game)} | [${p.title.replace(/[|[\]]/g, " ")}](${p.url}) | ${p.date} | ${VERDICT[vkey(p)] || ""} | ${pct(av.down_share)} | ${rv.before && rv.before.positive != null && rv.after.positive != null ? pct(rv.before.positive) + " to " + pct(rv.after.positive) : "–"} | ${(p.walkback || {}).text ? (p.walkback.status === "unclear" ? "maybe" : p.walkback.status) : (p.walkback || {}).status || ""} |`); });
  L.push("", D.full ? "Comment codes are Claude's drafts, not reviewed by a person." : "Quick version: matched by search, not judged by a person or by Claude.", `Source: Steam, via Patch Precedent (${SITE}).`); return L.join("\n");
}
$("a-link").addEventListener("click", () => { const g = (D.query.game_profile || {}).description; copy(SITE + "#q=" + encodeURIComponent(D.query.change) + (g ? "&g=" + encodeURIComponent(g) : ""), "Link copied"); });
$("a-md").addEventListener("click", () => copy(toMarkdown(), "Briefing copied as Markdown"));
$("a-print").addEventListener("click", () => window.print());
addEventListener("beforeprint", () => { if (D) $("r-detail").replaceChildren(...D.precedents.map(p => card(p))); });
addEventListener("afterprint", () => { if (D) renderPrecs(); });

// ------------------------------------------------------------- one announcement in a side sheet
async function openUpdate(gid) {
  hideTip(); const d = $("sheet"), u = byGid(gid); $("sheetIn").replaceChildren(el("p", { class: "empty" }, `Loading ${u ? u.title : "the record"}…`)); if (!d.open) d.showModal(); d.scrollTop = 0;
  try { await ready; const p = await call("update", { gid }); $("sheetIn").replaceChildren(card(p, true)); } catch (e) { $("sheetIn").replaceChildren(el("p", { class: "empty" }, "This record did not load. Close it and try again.")); }
}
$("sheetX").addEventListener("click", () => $("sheet").close());
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) $("sheet").close(); });

// ------------------------------------------------------------- all updates
let KB = null, uShown = 40, uList = [];
const KIND_NAMES = { balance: "Balance", difficulty: "Difficulty", economy: "In-game economy", monetization: "Money and store", progression: "Progression", online: "Online and accounts", ui_ux: "Interface", technical: "Technical", modding: "Mods", social: "Social", content: "New content", presentation: "Look and sound", narrative: "Story" };
async function openUpdates() {
  await fieldReady; filterUpdates();
  if (!KB) { await ready; KB = await call("kinds"); if ($("u-kind").options.length === 1) $("u-kind").append(...KB.kinds.map((k, i) => el("option", { value: i }, KIND_NAMES[k] || k))); }
}
function filterUpdates() {
  const g = $("u-game").value, k = $("u-kind").value, q = $("u-q").value.trim().toLowerCase(), s = $("u-sort").value; uShown = 40;
  const l = ALL.filter(x => (!g || x.appid === +g) && (!k || !KB || KB.bits[x.i] & (1 << +k)) && (!q || x.title.toLowerCase().includes(q)));
  field2.items = l; field2.hot = null; field2.draw();
  uList = l.slice().sort((a, b) => s === "date" ? b.ts - a.ts : s === "share" ? b.share - a.share : s === "liked" ? a.ratio - b.ratio || b.up - a.up : b.ratio - a.ratio);
  const hot = l.filter(x => x.ratio >= 1.5).length; $("u-count").textContent = l.length ? `${fmt(l.length)} announcements; ${fmt(hot)} (${Math.round(100 * hot / l.length)}%) disliked at least 1.5 times as much as usual. Posts with fewer than 50 votes are left out.` : "No announcement matches. Widen the filters or change the title words.";
  drawUpdates();
}
function drawUpdates() {
  $("u-list").replaceChildren(...uList.slice(0, uShown).map(x => el("li", {}, el("button", { type: "button", class: x.ratio >= 1.5 ? "hot" : "cool", onclick: () => openUpdate(x.gid) }, el("span", { class: "p" }, pct(x.share)), el("span", { class: "gm" }, clean(x.game)), el("span", { class: "tt" }, x.title), el("span", { class: "x" }, times(x.ratio) + " share"), el("span", { class: "d nw" }, nice(x.date))))));
  $("u-more").hidden = uShown >= uList.length;
}
["u-game", "u-kind", "u-sort"].forEach(id => $(id).addEventListener("change", filterUpdates)); $("u-q").addEventListener("input", filterUpdates);
$("u-more").addEventListener("click", () => { uShown += 40; drawUpdates(); });

// ------------------------------------------------------------- games
let gamesDrawn = false;
async function openGames() {
  if (gamesDrawn) return; gamesDrawn = true; await fieldReady; const M = await (await fetch("data/months.json")).json();
  const W = 390, H = 170, top = 12, mid = 104, base = 146, X = ms => (ms - T0) / (T1 - T0) * W, Y = v => top + (1 - v) * (mid - top);
  $("g-grid").replaceChildren(...GAMES.slice().sort((a, b) => clean(a.name).localeCompare(clean(b.name))).map(g => {
    const own = ALL.filter(x => x.appid === g.appid), rows = (M[g.appid] || []).filter(r => r[1] + r[2] >= 20 && Date.UTC(+r[0].slice(0, 4), +r[0].slice(5) - 1, 15) >= T0), worst = own.reduce((a, b) => b.ratio > a.ratio ? b : a), s = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${clean(g.name)}: positive reviews by month and its announcements` });
    [[1, "100%"], [.5, "50%"], [0, "0"]].forEach(([v, t]) => { s.appendChild(svgEl("line", { x1: 0, x2: W, y1: Y(v), y2: Y(v), stroke: "var(--rule)" })); if (v) s.appendChild(svgEl("text", { x: 0, y: Y(v) + 13, style: "font-size:12px" }, t)); });
    let d = "", last = null; rows.forEach(r => { const ms = Date.UTC(+r[0].slice(0, 4), +r[0].slice(5) - 1, 15); d += (last && ms - last < 1e10 ? "L" : "M") + X(ms).toFixed(1) + "," + Y(r[1] / (r[1] + r[2])).toFixed(1); last = ms; }); s.appendChild(svgEl("path", { d, fill: "none", stroke: "var(--ink)", "stroke-width": 1.8, "stroke-linejoin": "round" }));
    const stems = hot => own.filter(x => (x.ratio >= 1.5) === hot).map(x => { const px = X(x.ts * 1000).toFixed(1); return `M${px},${base}v-${(Math.max(1.5, x.share * 38)).toFixed(1)}`; }).join("");
    s.appendChild(svgEl("path", { d: stems(false), stroke: "var(--stem)", "stroke-width": 1, opacity: .6 })); s.appendChild(svgEl("path", { d: stems(true), stroke: "var(--hot)", "stroke-width": 1.2 }));
    s.appendChild(svgEl("line", { x1: 0, x2: W, y1: base, y2: base, stroke: "var(--ink)" })); [2016, 2020, 2024].forEach(y => s.appendChild(svgEl("text", { x: X(Date.UTC(y, 0, 1)), y: H - 7, style: "font-size:12px" }, y)));
    return el("button", { class: "gcard", type: "button", onclick: () => { $("u-game").value = g.appid; $("u-kind").value = ""; $("u-q").value = ""; location.hash = "#updates"; filterUpdates(); } }, el("b", {}, clean(g.name)), el("span", {}, `Usual post: ${pct(g.median_down)} thumbs-down, over ${fmt(own.length)} posts`), s, el("span", {}, `Most disliked: ${trim(worst.title, 52)}, ${pct(worst.share)}`));
  }));
}

// ------------------------------------------------------------- draft check
const SIGNALS = [["advance_notice", "Give notice ahead", "Say when it happens, or let players try it on a test branch first."], ["explanation", "Explain why", "Say what problem the change solves."], ["optional", "Offer a choice", "A setting, an opt-out, or the old version kept somewhere."], ["compensation", "Make up for it", "A refund, a gift or an apology for people who lose something."], ["feedback_driven", "Cite player feedback", "Show that the change answers something players said."]];
const D_EX = "Starting with next month's update, all players on PC will need to link an account to keep playing. We are making this change because it helps us ban cheaters faster. If you do not link an account by June 4, you will no longer be able to log in.";
$("d-ex").addEventListener("click", () => { $("d-text").value = D_EX; $("d-text").focus(); });
$("d-form").addEventListener("submit", async e => {
  e.preventDefault(); const text = $("d-text").value.trim(); if (!text) { $("d-text").focus(); return; }
  $("d-go").disabled = true; $("d-go").textContent = "Checking…"; const out = $("d-out");
  try {
    await ready; const r = await call("draft", { text }), got = SIGNALS.filter(s => r[s[0]].found.length).length;
    out.replaceChildren(el("div", { class: "dres" }, el("p", { class: "headline", style: "padding:20px 0 6px" }, `Your draft does ${got} of the 5.`), SIGNALS.map(([k, name, tipText]) => { const x = r[k], yes = !!x.found.length, st = x.stats;
      return el("section", {}, el("div", {}, el("h2", {}, name), el("span", { class: "state " + (yes ? "yes" : "no") }, yes ? "Found in your draft" : "Not found")), el("div", {}, yes ? x.found.map(f => el("p", {}, el("q", {}, trim(f, 300)))) : [el("p", {}, tipText + " How other games put it:"), x.examples.map(q => el("p", {}, "“" + trim(q.text, 260) + "” ", el("span", { style: "color:var(--ink3)" }, clean(q.game) + ", " + nice(q.date) + ". "), link(q.url, "Open")))],
        el("p", { class: "note" }, `Updates that do this: median thumbs-down ${st.with_median.toFixed(2)}× the game's usual (${fmt(st.with_n)} posts). Updates that do not: ${st.without_median.toFixed(2)}× (${fmt(st.without_n)}).`))); }),
      el("p", { class: "note" }, "This looks for wording, so it can miss a point you made in other words. The medians differ only a little and do not prove that the wording caused the reaction.")));
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) { out.replaceChildren(el("p", { class: "empty" }, "The check did not run: " + (err.message || err) + ". Reload the page and try again.")); }
  $("d-go").disabled = false; $("d-go").textContent = "Check the draft";
});

// ------------------------------------------------------------- views, theme, opening state
let shown = null;
function route() {
  const h = location.hash.slice(1), v = ["updates", "games", "draft"].includes(h) ? h : "home"; if (v === shown) return; const first = shown == null; shown = v;
  for (const x of ["home", "updates", "games", "draft"]) $("v-" + x).hidden = x !== v;
  document.querySelectorAll(".nav a").forEach(a => a.dataset.view === v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (!first) scrollTo(0, 0); if (v === "updates") openUpdates(); if (v === "games") openGames(); if (v === "home") field.draw();
}
addEventListener("hashchange", () => { if (location.hash.startsWith("#q=")) fromLink(); else route(); });
document.querySelector(".mark").addEventListener("click", () => scrollTo({ top: 0, behavior: "smooth" }));
function setTheme(t) { document.documentElement.dataset.theme = t; document.querySelector('meta[name="theme-color"]').content = css("--bg"); field.draw(); field2.draw(); if (D) { drawOdds(D.near); } }
setTheme(store.get("pp-theme") === "dark" ? "dark" : "light");
$("theme").addEventListener("click", () => { const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; store.set("pp-theme", t); setTheme(t); });
let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => D && drawOdds(D.near), 150); });
function fromLink() { const p = new URLSearchParams(location.hash.slice(1)); const q = p.get("q"); route(); if (!q) return false; $("q").value = q; $("desc").value = p.get("g") || ""; gameLabel(); grow(); ready.then(() => call("semantic", {}).catch(() => {})).then(run); return true; }
route();
if (!location.hash.startsWith("#q=") || !fromLink())
  fetch("data/example.json").then(r => r.ok ? r.json() : null).then(async x => { if (!x || D || running) return; x.full = true; renderReport(x, { example: true });
    try { await ready; const l = understandLocal(x.query.english || x.query.change, "", corpusInfo); const r = await call("search", { spec: { ...l, query_en: x.query.english || x.query.change, limit: 5, max_per_game: 2 } }); await fieldReady; if (D === x) { x.near = r.near; drawOdds(r.near); } } catch (e) {}
  }).catch(e => console.error("example briefing:", e));

}

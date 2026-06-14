// build.mjs — sources.json を読み、各情報源を取得して dist/index.html を生成する
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Parser from "rss-parser";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const DIST = path.join(ROOT, "dist");

const UA =
  "Mozilla/5.0 (compatible; ai-news-daily/1.0; +https://github.com/)";
const rssParser = new Parser({
  timeout: 20000,
  headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml, */*" },
});

const config = JSON.parse(fs.readFileSync(path.join(ROOT, "sources.json"), "utf-8"));

// 任意の AI ダイジェスト（Claude ルーティンが生成）。無ければ無視。
let digest = null;
const digestPath = path.join(ROOT, "digest.json");
if (fs.existsSync(digestPath)) {
  try {
    digest = JSON.parse(fs.readFileSync(digestPath, "utf-8"));
  } catch (e) {
    console.warn("digest.json の読み込みに失敗:", e.message);
  }
}

const MAX = config.maxItemsPerSource ?? 8;

// ---- 取得ヘルパー --------------------------------------------------------
async function fetchJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function matchFilter(text, filter) {
  if (!filter) return true;
  try {
    return new RegExp(filter, "i").test(text || "");
  } catch {
    return true;
  }
}

function toDate(v) {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

// ---- ソース種別ごとの取得 -------------------------------------------------
async function fetchSource(src) {
  switch (src.type) {
    case "rss": {
      const feed = await rssParser.parseURL(src.url);
      return (feed.items || [])
        .filter((it) => matchFilter(`${it.title} ${it.contentSnippet || ""}`, src.filter))
        .map((it) => ({
          title: it.title?.trim() || "(無題)",
          link: it.link,
          date: toDate(it.isoDate || it.pubDate),
          summary: (it.contentSnippet || it.content || "").replace(/\s+/g, " ").trim().slice(0, 180),
        }));
    }
    case "hackernews": {
      const data = await fetchJson(src.url);
      return (data.hits || []).map((h) => ({
        title: h.title,
        link: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        date: toDate(h.created_at),
        summary: `▲ ${h.points} points / 💬 ${h.num_comments} comments`,
      }));
    }
    case "zenn": {
      const data = await fetchJson(src.url);
      return (data.articles || []).map((a) => ({
        title: a.title,
        link: `https://zenn.dev${a.path}`,
        date: toDate(a.published_at),
        summary: `❤️ ${a.liked_count} / by ${a.user?.username ?? ""}`,
      }));
    }
    case "qiita": {
      const data = await fetchJson(src.url);
      return (Array.isArray(data) ? data : []).map((q) => ({
        title: q.title,
        link: q.url,
        date: toDate(q.created_at),
        summary: `👍 ${q.likes_count} / 🗂 ${(q.tags || []).map((t) => t.name).slice(0, 3).join(", ")}`,
      }));
    }
    case "reddit": {
      const data = await fetchJson(src.url);
      return (data.data?.children || []).map((c) => c.data).map((p) => ({
        title: p.title,
        link: `https://www.reddit.com${p.permalink}`,
        date: toDate(p.created_utc * 1000),
        summary: `▲ ${p.ups} / 💬 ${p.num_comments}`,
      }));
    }
    case "link":
      return null; // リンクカードのみ。取得しない。
    default:
      throw new Error(`未知のtype: ${src.type}`);
  }
}

// ---- メイン --------------------------------------------------------------
const enabled = config.sources.filter((s) => s.enabled);
const results = await Promise.allSettled(
  enabled.map(async (src) => {
    if (src.type === "link") return { src, items: null, ok: true };
    const items = await fetchSource(src);
    items.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
    return { src, items: items.slice(0, MAX), ok: true };
  })
);

const collected = results.map((r, i) => {
  if (r.status === "fulfilled") return r.value;
  return { src: enabled[i], items: [], ok: false, error: r.reason?.message || "取得失敗" };
});

for (const c of collected) {
  const tag = c.ok ? (c.items ? `${c.items.length}件` : "リンク") : `失敗(${c.error})`;
  console.log(`- ${c.src.name}: ${tag}`);
}

// ---- HTML 生成 -----------------------------------------------------------
const tz = config.timezone || "Asia/Tokyo";
const now = new Date();
const fmtDateTime = new Intl.DateTimeFormat("ja-JP", {
  timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", weekday: "short",
}).format(now);

function relTime(d) {
  if (!d) return "";
  const diff = (now - d) / 1000;
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))}分前`;
  if (diff < 86400) return `${Math.round(diff / 3600)}時間前`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)}日前`;
  return new Intl.DateTimeFormat("ja-JP", { timeZone: tz, month: "2-digit", day: "2-digit" }).format(d);
}

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const byCat = (catId) => collected.filter((c) => c.src.category === catId);

function renderItems(items) {
  if (!items.length) return `<p class="empty">記事がありません</p>`;
  return `<ul class="items">${items
    .map(
      (it) => `<li>
        <a href="${esc(it.link)}" target="_blank" rel="noopener">${esc(it.title)}</a>
        <div class="meta">${esc(it.summary || "")}${it.date ? `<span class="time">${esc(relTime(it.date))}</span>` : ""}</div>
      </li>`
    )
    .join("")}</ul>`;
}

function renderSourceCard(c) {
  const head = `<div class="card-head"><h3>${esc(c.src.name)}</h3>${
    !c.ok ? `<span class="badge err">取得失敗</span>` : ""
  }</div>`;
  if (c.src.type === "link") {
    return `<article class="card link-card"><a href="${esc(c.src.url)}" target="_blank" rel="noopener">${esc(c.src.name)} →</a></article>`;
  }
  return `<article class="card">${head}${renderItems(c.items || [])}</article>`;
}

function renderDigest() {
  if (!digest || !digest.html && !digest.items && !digest.markdown) return "";
  let inner = "";
  if (digest.html) inner = digest.html;
  else if (Array.isArray(digest.items))
    inner = `<ul class="digest-list">${digest.items
      .map((d) => `<li><strong>${esc(d.headline || d.title || "")}</strong>${d.summary ? `<p>${esc(d.summary)}</p>` : ""}${d.link ? ` <a href="${esc(d.link)}" target="_blank" rel="noopener">→</a>` : ""}</li>`)
      .join("")}</ul>`;
  const updated = digest.generatedAt ? `<span class="digest-time">更新: ${esc(digest.generatedAt)}</span>` : "";
  return `<section class="digest">
      <div class="digest-head"><h2>🤖 今日のAIダイジェスト</h2>${updated}</div>
      <div class="digest-body">${inner}</div>
    </section>`;
}

function renderCategory(cat) {
  if (cat.id === "digest") return ""; // ダイジェストは別枠で先頭に
  const cards = byCat(cat.id);
  if (!cards.length) return "";
  if (cat.id === "x-links") {
    return `<section class="category"><h2>${esc(cat.label)}</h2>
      <div class="link-grid">${cards.map(renderSourceCard).join("")}</div></section>`;
  }
  return `<section class="category"><h2>${esc(cat.label)}</h2>
    <div class="grid">${cards.map(renderSourceCard).join("")}</div></section>`;
}

const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>${esc(config.title || "AI Morning News")}</title>
<style>
:root{
  --bg:#0f1115; --bg2:#161a22; --card:#1b2029; --line:#262c38;
  --fg:#e7ecf3; --muted:#93a0b4; --accent:#7c9cff; --accent2:#a880ff; --err:#ff6b6b;
}
@media (prefers-color-scheme: light){
  :root{ --bg:#f5f7fb; --bg2:#fff; --card:#fff; --line:#e3e8f0; --fg:#1a2230; --muted:#5d6b80; --accent:#3b5bdb; --accent2:#7048e8; }
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font-family:-apple-system,"Segoe UI",Roboto,"Hiragino Kaku Gothic ProN","Noto Sans JP",Meiryo,sans-serif;line-height:1.6}
.wrap{max-width:1180px;margin:0 auto;padding:20px 16px 80px}
header{position:sticky;top:0;z-index:10;background:linear-gradient(180deg,var(--bg) 70%,transparent);padding:14px 0 10px;margin-bottom:8px}
.title{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
h1{font-size:1.5rem;margin:0;background:linear-gradient(90deg,var(--accent),var(--accent2));-webkit-background-clip:text;background-clip:text;color:transparent}
.sub{color:var(--muted);font-size:.85rem}
.updated{color:var(--muted);font-size:.8rem;margin-top:2px}
.digest{background:linear-gradient(135deg,rgba(124,156,255,.12),rgba(168,128,255,.12));border:1px solid var(--line);border-radius:16px;padding:18px 20px;margin:14px 0 26px}
.digest-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap}
.digest h2{margin:0 0 6px;font-size:1.15rem}
.digest-time{color:var(--muted);font-size:.78rem}
.digest-body{font-size:.95rem}
.digest-list{margin:6px 0 0;padding-left:18px}
.digest-list li{margin:8px 0}
.digest-list p{margin:2px 0;color:var(--muted);font-size:.88rem}
.category{margin:26px 0}
.category>h2{font-size:1.05rem;border-left:4px solid var(--accent);padding-left:10px;margin:0 0 12px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px}
.link-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.card-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}
.card-head h3{font-size:.98rem;margin:0}
.badge.err{background:rgba(255,107,107,.15);color:var(--err);font-size:.7rem;padding:2px 8px;border-radius:999px}
.items{list-style:none;margin:0;padding:0}
.items li{padding:8px 0;border-top:1px solid var(--line)}
.items li:first-child{border-top:none}
.items a{color:var(--fg);text-decoration:none;font-weight:600;font-size:.9rem}
.items a:hover{color:var(--accent)}
.meta{color:var(--muted);font-size:.76rem;margin-top:2px;display:flex;justify-content:space-between;gap:8px}
.time{white-space:nowrap;opacity:.85}
.empty{color:var(--muted);font-size:.82rem;margin:4px 0}
.link-card{display:flex;align-items:center;justify-content:center;text-align:center;padding:16px}
.link-card a{color:var(--accent);text-decoration:none;font-weight:600;font-size:.9rem}
footer{margin-top:40px;color:var(--muted);font-size:.78rem;text-align:center}
footer a{color:var(--accent)}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="title"><h1>${esc(config.title || "AI Morning News")}</h1><span class="sub">${esc(config.subtitle || "")}</span></div>
    <div class="updated">最終更新: ${esc(fmtDateTime)}</div>
  </header>
  ${renderDigest()}
  ${config.categories.map(renderCategory).join("")}
  <footer>
    自動生成: ${esc(fmtDateTime)} ／ 情報源は <code>sources.json</code> で管理（<code>npm run config</code> で編集画面）<br>
    Powered by GitHub Actions + GitHub Pages
  </footer>
</div>
</body>
</html>`;

fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, "index.html"), html, "utf-8");
// .nojekyll: GitHub Pages が _ 始まりファイルを無視しないように
fs.writeFileSync(path.join(DIST, ".nojekyll"), "", "utf-8");
console.log(`\n✅ dist/index.html を生成しました (${new Date().toISOString()})`);

// fetch-data.mjs — sources.json を読み、各情報源を取得して public/data.json を出力する
// （HTML描画は Vite + React 側で行う）
// 認証が必要なソース:
//   Reddit  … REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET (無料Redditアプリ / OAuth)
//   X(Twitter) … X_BEARER_TOKEN (X API v2 / 従量課金)
// 認証情報が無い場合は、そのソースはリンク表示にフォールバックする。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Parser from "rss-parser";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 ai-news-daily/2.0";
const rssParser = new Parser({
  timeout: 20000,
  headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml, */*" },
});

const config = JSON.parse(fs.readFileSync(path.join(ROOT, "sources.json"), "utf-8"));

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

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers } });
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

function toISO(v) {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d) ? null : d.toISOString();
}

// ---- Reddit OAuth (application-only) ----
let _redditToken = null;
let _redditTried = false;
async function getRedditToken() {
  if (_redditTried) return _redditToken;
  _redditTried = true;
  const id = process.env.REDDIT_CLIENT_ID;
  const secret = process.env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) return null;
  const auth = Buffer.from(`${id}:${secret}`).toString("base64");
  const res = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": UA,
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new Error(`reddit auth HTTP ${res.status}`);
  _redditToken = (await res.json()).access_token;
  return _redditToken;
}

// ---- X(Twitter) API v2 ----
async function fetchTwitter(username) {
  const token = process.env.X_BEARER_TOKEN;
  if (!token) return null; // リンク表示にフォールバック
  const h = { Authorization: `Bearer ${token}` };
  const u = await fetchJson(`https://api.twitter.com/2/users/by/username/${username}`, h);
  const uid = u.data?.id;
  if (!uid) throw new Error("user id 取得失敗");
  const data = await fetchJson(
    `https://api.twitter.com/2/users/${uid}/tweets?max_results=5&exclude=retweets,replies&tweet.fields=created_at`,
    h
  );
  return (data.data || []).map((tw) => {
    const text = (tw.text || "").replace(/\s+/g, " ").trim();
    return {
      title: text.length > 90 ? text.slice(0, 90) + "…" : text,
      link: `https://x.com/${username}/status/${tw.id}`,
      date: toISO(tw.created_at),
      summary: text.slice(0, 180),
    };
  });
}

async function fetchSource(src) {
  switch (src.type) {
    case "rss": {
      const feed = await rssParser.parseURL(src.url);
      return (feed.items || [])
        .filter((it) => matchFilter(`${it.title} ${it.contentSnippet || ""}`, src.filter))
        .map((it) => ({
          title: it.title?.trim() || "(無題)",
          link: it.link,
          date: toISO(it.isoDate || it.pubDate),
          summary: (it.contentSnippet || it.content || "").replace(/\s+/g, " ").trim().slice(0, 180),
        }));
    }
    case "hackernews": {
      const data = await fetchJson(src.url);
      return (data.hits || []).map((h) => ({
        title: h.title,
        link: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        date: toISO(h.created_at),
        summary: `▲ ${h.points} points / 💬 ${h.num_comments} comments`,
      }));
    }
    case "zenn": {
      const data = await fetchJson(src.url);
      return (data.articles || []).map((a) => ({
        title: a.title,
        link: `https://zenn.dev${a.path}`,
        date: toISO(a.published_at),
        summary: `❤️ ${a.liked_count} / by ${a.user?.username ?? ""}`,
      }));
    }
    case "qiita": {
      const data = await fetchJson(src.url);
      return (Array.isArray(data) ? data : []).map((q) => ({
        title: q.title,
        link: q.url,
        date: toISO(q.created_at),
        summary: `👍 ${q.likes_count} / 🗂 ${(q.tags || []).map((t) => t.name).slice(0, 3).join(", ")}`,
      }));
    }
    case "reddit": {
      const token = await getRedditToken();
      if (!token) {
        console.warn(`  (${src.name}: Reddit認証情報が無いためリンク表示にフォールバック)`);
        return null;
      }
      const t = src.t || "day";
      const data = await fetchJson(
        `https://oauth.reddit.com/r/${src.subreddit}/top?t=${t}&limit=15`,
        { Authorization: `Bearer ${token}` }
      );
      return (data.data?.children || []).map((c) => c.data).map((p) => ({
        title: p.title,
        link: `https://www.reddit.com${p.permalink}`,
        date: toISO(p.created_utc * 1000),
        summary: `▲ ${p.ups} / 💬 ${p.num_comments}`,
      }));
    }
    case "twitter":
      return fetchTwitter(src.username);
    case "link":
      return null;
    default:
      throw new Error(`未知のtype: ${src.type}`);
  }
}

const enabled = config.sources.filter((s) => s.enabled);
const results = await Promise.allSettled(
  enabled.map(async (src) => {
    const items = await fetchSource(src);
    if (items === null) return { src, items: null, ok: true }; // リンク表示
    items.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    return { src, items: items.slice(0, MAX), ok: true };
  })
);

const sources = results.map((r, i) => {
  const src = enabled[i];
  const base = { id: src.id, name: src.name, category: src.category, type: src.type, url: src.url };
  if (r.status === "fulfilled") {
    return { ...base, ok: true, items: r.value.items };
  }
  return { ...base, ok: false, error: r.reason?.message || "取得失敗", items: [] };
});

for (const s of sources) {
  const tag = s.ok ? (s.items ? `${s.items.length}件` : "リンク") : `失敗(${s.error})`;
  console.log(`- ${s.name}: ${tag}`);
}

const data = {
  title: config.title || "AI Morning News",
  subtitle: config.subtitle || "",
  generatedAt: new Date().toISOString(),
  timezone: config.timezone || "Asia/Tokyo",
  categories: config.categories || [],
  digest,
  sources,
};

fs.mkdirSync(PUBLIC, { recursive: true });
fs.writeFileSync(path.join(PUBLIC, "data.json"), JSON.stringify(data), "utf-8");
console.log(`\n✅ public/data.json を生成しました (${data.generatedAt})`);

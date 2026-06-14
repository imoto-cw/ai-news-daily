import { useEffect, useMemo, useState } from "react";
import { formatDateTime, relTime } from "./lib/format.js";

const DATA_URL = `${import.meta.env.BASE_URL}data.json`;

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState("");
  const [activeCat, setActiveCat] = useState("all");
  const [dark, setDark] = useState(() =>
    document.documentElement.classList.contains("dark")
  );

  useEffect(() => {
    fetch(DATA_URL, { cache: "no-cache" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add("dark");
    else root.classList.remove("dark");
    try {
      localStorage.setItem("theme", dark ? "dark" : "light");
    } catch (e) {}
  }, [dark]);

  if (error) {
    return (
      <Centered>
        <p className="text-rose-500">データの読み込みに失敗しました: {error}</p>
      </Centered>
    );
  }
  if (!data) {
    return (
      <Centered>
        <div className="animate-pulse text-slate-400">読み込み中…</div>
      </Centered>
    );
  }

  const q = query.trim().toLowerCase();
  const visibleCats = data.categories.filter((c) => c.id !== "digest");

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        data={data}
        dark={dark}
        setDark={setDark}
        query={query}
        setQuery={setQuery}
        cats={visibleCats}
        activeCat={activeCat}
        setActiveCat={setActiveCat}
      />

      <main className="mx-auto max-w-6xl px-4 pb-24 pt-4">
        {data.digest?.items?.length ? <Digest digest={data.digest} /> : null}

        {visibleCats
          .filter((c) => activeCat === "all" || activeCat === c.id)
          .map((cat) => (
            <CategorySection
              key={cat.id}
              cat={cat}
              sources={data.sources.filter((s) => s.category === cat.id)}
              query={q}
            />
          ))}

        <Footer data={data} />
      </main>
    </div>
  );
}

function Centered({ children }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
      {children}
    </div>
  );
}

function Header({ data, dark, setDark, query, setQuery, cats, activeCat, setActiveCat }) {
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-slate-50/80 backdrop-blur-md dark:border-slate-800/70 dark:bg-slate-950/80">
      <div className="mx-auto max-w-6xl px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="bg-gradient-to-r from-indigo-500 to-violet-500 bg-clip-text text-2xl font-bold text-transparent">
              {data.title}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">{data.subtitle}</p>
            <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
              最終更新: {formatDateTime(data.generatedAt)}
            </p>
          </div>
          <button
            onClick={() => setDark((v) => !v)}
            className="shrink-0 rounded-full border border-slate-300 p-2 text-lg leading-none transition hover:bg-slate-200 dark:border-slate-700 dark:hover:bg-slate-800"
            aria-label="テーマ切替"
            title="ライト/ダーク切替"
          >
            {dark ? "☀️" : "🌙"}
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="🔍 記事を検索…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-400/30 dark:border-slate-700 dark:bg-slate-900"
          />
          <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <Chip active={activeCat === "all"} onClick={() => setActiveCat("all")}>
              すべて
            </Chip>
            {cats.map((c) => (
              <Chip key={c.id} active={activeCat === c.id} onClick={() => setActiveCat(c.id)}>
                {c.label}
              </Chip>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}

function Chip({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={
        "whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition " +
        (active
          ? "bg-indigo-500 text-white shadow-sm"
          : "bg-slate-200 text-slate-600 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700")
      }
    >
      {children}
    </button>
  );
}

function Digest({ digest }) {
  return (
    <section className="mb-8 mt-2 rounded-2xl border border-indigo-200/60 bg-gradient-to-br from-indigo-500/10 to-violet-500/10 p-5 dark:border-indigo-500/20">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">🤖 今日のAIダイジェスト</h2>
        {digest.generatedAt ? (
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            更新: {digest.generatedAt}
          </span>
        ) : null}
      </div>
      <ol className="space-y-3">
        {digest.items.map((d, i) => (
          <li key={i} className="flex gap-3">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-xs font-bold text-white">
              {i + 1}
            </span>
            <div>
              <p className="font-semibold leading-snug">
                {d.link ? (
                  <a
                    href={d.link}
                    target="_blank"
                    rel="noopener"
                    className="hover:text-indigo-500 hover:underline"
                  >
                    {d.headline || d.title}
                  </a>
                ) : (
                  d.headline || d.title
                )}
              </p>
              {d.summary ? (
                <p className="text-sm text-slate-600 dark:text-slate-400">{d.summary}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function CategorySection({ cat, sources, query }) {
  // 検索フィルタ適用後に表示する内容を計算
  const prepared = sources
    .map((s) => {
      // items が null = リンク表示（link型 / 認証情報のない twitter・reddit）
      const linkMode = s.items == null;
      if (linkMode) {
        const hit = !query || s.name.toLowerCase().includes(query);
        return { ...s, _items: null, _linkMode: true, _show: hit };
      }
      const items = (s.items || []).filter(
        (it) =>
          !query ||
          (it.title || "").toLowerCase().includes(query) ||
          (it.summary || "").toLowerCase().includes(query)
      );
      return { ...s, _items: items, _linkMode: false, _show: items.length > 0 || (!query && !s.ok) };
    })
    .filter((s) => s._show);

  if (!prepared.length) return null;

  const cards = prepared.filter((s) => !s._linkMode);
  const links = prepared.filter((s) => s._linkMode);

  return (
    <section className="mb-8">
      <h2 className="mb-3 border-l-4 border-indigo-500 pl-2.5 text-base font-bold">
        {cat.label}
      </h2>
      {cards.length > 0 ? (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {cards.map((s) => (
            <SourceCard key={s.id} source={s} />
          ))}
        </div>
      ) : null}
      {links.length > 0 ? (
        <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
          {links.map((s) => (
            <a
              key={s.id}
              href={s.url}
              target="_blank"
              rel="noopener"
              className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-center text-sm font-medium text-indigo-600 transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:text-indigo-400"
            >
              {s.name} →
            </a>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function SourceCard({ source }) {
  const items = source._items;
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {source.url ? (
            <a
              href={source.url}
              target="_blank"
              rel="noopener"
              className="hover:text-indigo-500"
            >
              {source.name}
            </a>
          ) : (
            source.name
          )}
        </h3>
        {!source.ok ? (
          <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-500">
            取得失敗
          </span>
        ) : null}
      </div>
      {items?.length ? (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((it, i) => (
            <li key={i} className="py-2 first:pt-0 last:pb-0">
              <a
                href={it.link}
                target="_blank"
                rel="noopener"
                className="text-sm font-semibold leading-snug hover:text-indigo-500"
              >
                {it.title}
              </a>
              <div className="mt-0.5 flex items-start justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="line-clamp-2">{it.summary}</span>
                {it.date ? (
                  <span className="shrink-0 whitespace-nowrap opacity-80">
                    {relTime(it.date)}
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : source.url ? (
        <a
          href={source.url}
          target="_blank"
          rel="noopener"
          className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
        >
          プロフィール / サイトを開く →
        </a>
      ) : (
        <p className="text-xs text-slate-400">記事がありません</p>
      )}
    </article>
  );
}

function Footer({ data }) {
  return (
    <footer className="mt-10 border-t border-slate-200 pt-6 text-center text-xs text-slate-400 dark:border-slate-800 dark:text-slate-500">
      <p>
        自動生成: {formatDateTime(data.generatedAt)} ／ 情報源は{" "}
        <code className="rounded bg-slate-200 px-1 dark:bg-slate-800">sources.json</code>{" "}
        で管理（<code className="rounded bg-slate-200 px-1 dark:bg-slate-800">npm run config</code> で編集画面）
      </p>
      <p className="mt-1">Vite + React + Tailwind CSS ／ GitHub Actions + GitHub Pages</p>
    </footer>
  );
}

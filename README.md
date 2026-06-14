# AI Morning News 🌅

毎朝のAI最新情報を自動取得し、**Vite + React + Tailwind CSS** の見やすいダッシュボードとして **GitHub Pages** に公開する仕組み。
スマホ・PCどこからでもURLを開くだけで最新のAIニュースが読めます（カテゴリ絞り込み・検索・ダーク切替つき）。

## 仕組み

```
sources.json ─┐
              ├→ fetch-data.mjs → public/data.json ┐
digest.json ──┘                                    ├→ vite build → dist/ → GitHub Pages（公開URL）
                          React + Tailwind アプリ ──┘
                        ▲
   GitHub Actions (毎朝 07:00 JST cron) が自動でビルド＆公開
   Claude ルーティン (毎朝) が digest.json を更新（AI要約）
```

- **fetch-data.mjs** … `sources.json` の各情報源（RSS / API）を取得して `public/data.json` を出力
- **src/** … React アプリ。`data.json` を読み込み Tailwind で描画（カテゴリ絞り込み・検索・ダーク切替）
- **sources.json** … 情報源の一覧。`enabled` でON/OFF。カテゴリ・URLを管理
- **digest.json** … 毎朝のAIダイジェスト（Claudeルーティンが自動更新）
- **.github/workflows/build.yml** … 毎朝クラウドで取得→ビルド→公開（PC不要・無料）
- **config-server.mjs** … `npm run config` でローカルに設定画面を起動して情報源を編集

## 使い方

### ローカルで確認

```powershell
npm install
npm run dev       # 取得 → Vite 開発サーバー (http://localhost:5173/ai-news-daily/)
npm run build     # 本番ビルド (dist/ に出力)
npm run preview   # 本番ビルドをローカル確認
```

### 情報源を編集（設定画面）

```powershell
npm run config    # http://localhost:4321 が開く
```

チェックでON/OFF、名前・URLの編集、追加・削除ができます。
「🚀 保存してGitHubへ反映」で公開ページにも反映されます（数分後）。

`sources.json` を直接エディタで編集してもOK。スマホからは GitHub の Web 上で `sources.json` を編集できます。

## 対応している情報源タイプ

| type | 説明 |
|------|------|
| `rss` | RSS/Atomフィード（ニュース・ブログ・YouTubeチャンネル等）。`filter` に正規表現を書くとタイトル/本文で絞り込み |
| `hackernews` | Hacker News (Algolia API) |
| `zenn` | Zenn API |
| `qiita` | Qiita API v2 |
| `reddit` | Reddit JSON API（※クラウドのIPからは403になりやすくデフォルトOFF） |
| `link` | リンクカードのみ（XアカウントなどRSSが無いもの） |

## 公開URL

設定後、`https://imoto-cw.github.io/ai-news-daily/` で閲覧できます。
スマホのホーム画面に追加しておくと毎朝ワンタップで開けます。

// config-server.mjs — ローカルで設定画面を起動し、sources.json を編集してGitHubへ反映する
// 使い方: npm run config  → ブラウザで http://localhost:4321 が開く
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCES = path.join(__dirname, "sources.json");
const PORT = 4321;

const read = () => JSON.parse(fs.readFileSync(SOURCES, "utf-8"));
const sh = (cmd) =>
  new Promise((resolve) => exec(cmd, { cwd: __dirname }, (err, out, errout) => resolve({ ok: !err, out: (out || "") + (errout || "") })));

const page = (cfg) => `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>情報源の設定</title>
<style>
:root{color-scheme:dark light}
body{font-family:-apple-system,"Segoe UI","Noto Sans JP",Meiryo,sans-serif;max-width:880px;margin:0 auto;padding:24px;background:#0f1115;color:#e7ecf3}
h1{font-size:1.3rem}h2{font-size:1rem;margin-top:24px;border-left:4px solid #7c9cff;padding-left:8px}
.src{display:flex;align-items:center;gap:10px;padding:8px;border-bottom:1px solid #262c38}
.src input[type=text]{flex:1;min-width:0}
input[type=text]{background:#1b2029;border:1px solid #262c38;color:#e7ecf3;border-radius:6px;padding:6px 8px}
.name{font-weight:600;min-width:150px}
.url{flex:1;color:#93a0b4;font-size:.8rem;word-break:break-all}
button{background:#3b5bdb;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:.95rem;cursor:pointer}
button.sec{background:#262c38}
.bar{position:sticky;bottom:0;background:#0f1115;padding:16px 0;display:flex;gap:10px;border-top:1px solid #262c38;margin-top:20px}
.add{margin:10px 0;display:flex;gap:8px;flex-wrap:wrap}
.add input,.add select{background:#1b2029;border:1px solid #262c38;color:#e7ecf3;border-radius:6px;padding:6px 8px}
#msg{color:#7c9cff;font-size:.85rem}
.note{color:#ff9f6b;font-size:.75rem}
</style></head><body>
<h1>📡 情報源の設定 <span style="font-size:.8rem;color:#93a0b4">sources.json</span></h1>
<p style="color:#93a0b4;font-size:.85rem">チェックでON/OFF、名前・URLは直接編集できます。下部の「保存」でファイルへ、「保存してGitHubへ反映」で公開ページにも反映されます（数分後）。</p>
<form id="f">
${cfg.categories
  .filter((c) => c.id !== "digest")
  .map(
    (cat) => `<h2>${cat.label}</h2>` +
      cfg.sources
        .map((s, i) => ({ s, i }))
        .filter((x) => x.s.category === cat.id)
        .map(
          ({ s, i }) => `<div class="src">
            <input type="checkbox" data-i="${i}" data-k="enabled" ${s.enabled ? "checked" : ""}>
            <input type="text" class="name" data-i="${i}" data-k="name" value="${(s.name || "").replace(/"/g, "&quot;")}">
            <input type="text" class="url" data-i="${i}" data-k="url" value="${(s.url || "").replace(/"/g, "&quot;")}">
            <button type="button" class="sec" onclick="del(${i})">削除</button>
            ${s.note ? `<div class="note">${s.note}</div>` : ""}
          </div>`
        )
        .join("")
  )
  .join("")}
</form>
<h2>＋ 新しい情報源を追加</h2>
<div class="add">
  <input id="n-name" type="text" placeholder="名前">
  <input id="n-url" type="text" placeholder="URL (RSS/フィード)" style="min-width:280px">
  <select id="n-cat">${cfg.categories.filter((c) => c.id !== "digest").map((c) => `<option value="${c.id}">${c.label}</option>`).join("")}</select>
  <select id="n-type"><option value="rss">rss</option><option value="hackernews">hackernews</option><option value="zenn">zenn</option><option value="qiita">qiita</option><option value="reddit">reddit</option><option value="link">link</option></select>
  <button type="button" onclick="add()">追加</button>
</div>
<div class="bar">
  <button onclick="save(false)">💾 保存</button>
  <button onclick="save(true)">🚀 保存してGitHubへ反映</button>
  <span id="msg"></span>
</div>
<script>
let cfg = ${JSON.stringify(cfg)};
document.getElementById('f').addEventListener('input', e=>{
  const t=e.target, i=+t.dataset.i, k=t.dataset.k; if(i==null||!k)return;
  cfg.sources[i][k] = t.type==='checkbox'? t.checked : t.value;
});
function del(i){ cfg.sources.splice(i,1); render(); }
function add(){
  const name=n_name.value.trim(), url=n_url.value.trim();
  if(!name||!url){alert('名前とURLを入力してください');return;}
  const id=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,30)+'-'+Math.floor(Math.random()*1e4);
  cfg.sources.push({id,name,category:n_cat.value,type:n_type.value,url,enabled:true});
  render();
}
function render(){ document.body.dataset.dirty=1; location.reload(); /* 簡易: 保存後に再取得 */ }
async function save(push){
  msg.textContent='保存中...';
  const r=await fetch('/save',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cfg,push})});
  const d=await r.json();
  msg.textContent=d.message;
}
// add/del は即時にサーバ保存して反映
async function render(){
  await fetch('/save',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cfg,push:false,silent:true})});
  location.reload();
}
</script>
</body></html>`;

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(page(read()));
    return;
  }
  if (req.method === "POST" && req.url === "/save") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      try {
        const { cfg, push, silent } = JSON.parse(body);
        fs.writeFileSync(SOURCES, JSON.stringify(cfg, null, 2) + "\n", "utf-8");
        let message = "✅ sources.json に保存しました";
        if (push) {
          const a = await sh("git add sources.json");
          const c = await sh('git commit -m "chore: update sources via config UI"');
          const p = await sh("git push");
          message = p.ok ? "🚀 GitHubへ反映しました（数分後に公開ページ更新）" : "保存済み。push失敗: " + p.out.slice(0, 200);
        }
        if (silent) message = "saved";
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, message }));
      } catch (e) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: false, message: "エラー: " + e.message }));
      }
    });
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

server.listen(PORT, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`⚙️  設定画面: ${url}`);
  exec(`start ${url}`); // Windows でブラウザを開く
});

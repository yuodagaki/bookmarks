# サイトURLブックマーカー

ブラウザやSNSで踏んだリンク先URLをブックマークしてリスト化するアプリ。詳細仕様は [.claude/CLAUDE.md](.claude/CLAUDE.md) と [.claude/knowladge/architecture.md](.claude/knowladge/architecture.md) を参照。

## 構成

- `index.html` / `js/` : フロントエンド（ビルド不要のVanilla JS + Tailwind CDN）。GitHub Pagesでの配信を想定。
- `worker/` : サイト情報（OGP/favicon）取得用の Cloudflare Worker（プロキシAPI）。各ユーザーが自分のCloudflareアカウントに個別デプロイする。

## 1. フロントエンドのローカル動作確認

ES Modules を使っているため `file://` で直接開くと動作しません。簡易HTTPサーバー経由で開いてください。

```bash
cd /Users/yuuodagaki/Works/bookmarks
python3 -m http.server 8080
# ブラウザで http://localhost:8080 を開く
```

## 2. フロントエンドのデプロイ（GitHub Pages）

1. このリポジトリをGitHubにpushする。
2. リポジトリの Settings → Pages で、公開元ブランチ/ディレクトリ（例: `main` の `/`）を指定する。
3. 公開URL（例: `https://<username>.github.io/<repo>/`）を後述のWorkerの `ALLOWED_ORIGIN` に設定する。

## 3. Workerのデプロイ（Cloudflare Workers）

Worker はサイト情報を取得できない任意の第三者に無断で使われないよう、トークン認証必須の構成になっています。**自分専用のインスタンスとして各自デプロイしてください。**

```bash
cd worker
npm install -g wrangler   # 未導入の場合
wrangler login

# 自分専用のAPIトークンを設定（好きな文字列でよい。推測されにくいランダム文字列を推奨）
wrangler secret put API_TOKEN

# wrangler.toml の ALLOWED_ORIGIN を、手順2で確認したGitHub PagesのURLに書き換えてからデプロイ
wrangler deploy
```

デプロイ後に払い出される `https://bookmarks-proxy.<your-subdomain>.workers.dev` のようなURLと、`API_TOKEN` に設定した値を、アプリ画面右上の「⚙ 設定」から入力してください。

## 4. 運用上の注意

- ブックマークリストとWorker接続設定（ベースURL/トークン）は**ブラウザのメモリ上にのみ**保持され、ページをリロードすると消えます。
- 継続利用するには「エクスポート」で `your-bookmarks.yml` を保存し、次回利用時に「インポート」で復元してください。
- `your-bookmarks.yml` にはWorkerのAPIトークンが平文で含まれます。パスワードと同様に扱い、公開リポジトリへのコミットや第三者への共有は避けてください。万一漏洩した場合は `wrangler secret put API_TOKEN` で再発行すれば無効化できます。

# アーキテクチャ設計書

## 1. 全体構成

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│  Frontend (GitHub Pages)     │        │  Backend Proxy               │
│  index.html + JS + Tailwind  │  fetch │  (Cloudflare Workers)         │
│  - Vanilla JS / ビルド不要    │ ─────▶ │  - OGP/favicon スクレイピング  │
│  - 状態はメモリ上のみ          │ ◀───── │  - CORSレスポンス              │
└─────────────────────────────┘  JSON  └──────────────────────────────┘
        │        ▲
        │ export │ import
        ▼        │
   your-bookmarks.yml (ローカルファイル、ダウンロード/アップロード)
```

- **フロントエンド**: GitHub Pages で配信する静的サイト。ビルドステップなし。`index.html` 1枚 + JS モジュール数本。Tailwind CSS は CDN 経由で読み込む。
- **バックエンド**: Cloudflare Workers 上にホストする軽量プロキシAPI。役割はOGP/favicon抽出のみで、永続データストアは持たない（アプリの「データを保持しない」というポリシーに準拠）。**このアプリ本体は特定のWorkerインスタンスを同梱・ハードコードしない。** 各ユーザーが自分自身のCloudflareアカウントにWorkerをデプロイし、そのベースURLと認証トークンをアプリの設定画面から入力して利用する（詳細は2.8節）。これにより、公開リポジトリのソースコードを読めば誰でも同一のプロキシを無制限に叩ける、という状態を避ける。
- **データ永続化**: アプリ内では行わない。ブックマークリスト・Worker接続設定（ベースURL/トークン）はいずれもブラウザのメモリ（JS変数）上にのみ存在し、リロードで消える。唯一の永続化手段はユーザーによる yml エクスポート/インポート（ブックマークとWorker設定を同一ファイルにまとめて出力する）。

## 2. フロントエンド設計

### 2.1 ファイル構成

```
/
├── index.html
├── css/
│   └── (Tailwind は CDN 読み込みのため基本不要。カスタムCSSが必要な場合のみ追加)
└── js/
    ├── app.js            # エントリポイント、初期化・イベントバインド
    ├── state.js           # インメモリの状態管理（bookmarks配列, tags集合, apiConfig）
    ├── siteInfoClient.js  # バックエンドプロキシへのfetch呼び出し（apiConfigを利用）
    ├── apiConfigForm.js   # Worker接続設定（ベースURL/トークン）の入力モーダル
    ├── bookmarkList.js    # リスト描画・フィルタ・ソート
    ├── bookmarkForm.js    # 追加・編集モーダルの制御
    ├── tagFilter.js       # タグ一覧描画・フィルタUI
    └── ymlIO.js           # yml エクスポート/インポート（js-yaml等をCDN経由で利用）
```

### 2.2 状態管理（state.js）

ビルド不要の Vanilla JS のため、状態はモジュールスコープの配列＋シンプルな pub/sub（`CustomEvent` や単純なコールバック配列）で管理する。フレームワークは導入しない。

```js
// state.js のイメージ
let bookmarks = [];   // Bookmarkオブジェクトの配列。並び順=登録順（新しいものが先頭 = unshift）
let knownTags = new Set(); // これまでに使われた全タグ（セッション内で再利用するため）
let apiConfig = { workerBaseUrl: "", apiToken: "" }; // Worker接続設定。未設定なら空文字

function addBookmark(bookmark) { ... }  // 重複URLチェックを行い、あれば例外/falseを返す
function updateBookmark(id, patch) { ... }
function removeBookmark(id) { ... }
function replaceAll(bookmarksFromYml) { ... } // yml import時に全件置き換え
function setApiConfig(workerBaseUrl, apiToken) { ... }
function isApiConfigured() { return Boolean(apiConfig.workerBaseUrl && apiConfig.apiToken); }
```

- ページリロードで `bookmarks` / `knownTags` / `apiConfig` はすべて初期化される（意図的な仕様。ブックマークとWorker接続設定は同じライフサイクルで扱う）。
- 各 Bookmark には内部管理用の `id`（UUID等、フロントで採番。ymlには出力しない）を持たせ、DOM操作・編集・削除の特定に使う。

### 2.3 Bookmark データモデル（ランタイム）

```ts
type Bookmark = {
  id: string;            // フロント内部のみで使用（ymlには含めない）
  url: string;
  title: string;
  description: string;   // 200字以内
  thumbnail: string;     // 画像URL。取得不可時はfaviconURL
  thumbnailType: "og_image" | "favicon"; // UI上の表示分岐用
  tags: string[];
  addedAt: string;        // ISO8601
};
```

### 2.4 サイト情報取得フロー（追加時）

0. `state.isApiConfigured()` が `false` の場合、「追加」実行時にWorker接続設定モーダル（2.8節）を先に表示し、入力完了するまで追加処理を進めない。
1. ユーザーがURLを入力し「追加」を選択。
2. クライアント側で `new URL(input)` によるバリデーション（http/https以外は却下）。
3. 重複チェック: `state.bookmarks` に同一URL（正規化して比較。末尾スラッシュ・クエリの単純比較程度）が存在する場合、警告モーダルを表示し登録をキャンセルする。
4. バックエンドプロキシ `GET {apiConfig.workerBaseUrl}/api/fetch-meta?url=<encoded>` を、ヘッダー `Authorization: Bearer {apiConfig.apiToken}` を付けて呼び出す。
5. レスポンスを元に Bookmark を組み立てモーダルに反映（編集可能なプレビュー状態）。
6. ユーザーがタグを付与し「保存」で `state.addBookmark()` 実行 → リスト再描画。

### 2.5 リスト表示・フィルタ

- デフォルトソート: `addedAt` 降順（新しい順）。
- タグフィルタ: 複数選択可（AND条件）。選択中タグは `tagFilter.js` が保持し、`bookmarkList.js` の描画時にフィルタ適用。
- タイトル/URLクリックで `target="_blank" rel="noopener noreferrer"` により別タブ遷移。
- サムネイル表示: `thumbnailType === "favicon"` の場合はサイズを小さめ・背景付きで表示するなど、OGP画像と視覚的に区別する。

### 2.6 編集・削除

- 編集: モーダルでタイトル・説明・サムネイルURL・タグを編集可能（URL自体は編集不可、変更したい場合は削除して再登録）。
- 削除: 確認ダイアログ（`confirm()` またはカスタムモーダル）を挟んでから `state.removeBookmark()`。

### 2.7 yml エクスポート/インポート（ymlIO.js）

- YAMLパーサーは CDN経由で `js-yaml` を読み込んで利用する（ビルド不要の制約を満たすため）。
- **エクスポート**: `state.bookmarks` と `state.apiConfig` を1つのファイルにまとめ、以下のスキーマで `Blob` + `<a download>` により `your-bookmarks.yml` としてダウンロードさせる。`id` はランタイム専用のため出力しない。

```yaml
version: 1
apiConfig:
  workerBaseUrl: "https://your-worker.example.workers.dev"
  apiToken: "xxxxxxxxxxxxxxxx"
bookmarks:
  - url: "https://example.com/article"
    title: "サンプル記事"
    description: "説明文（200字以内に切り詰め済み）"
    thumbnail: "https://example.com/ogp.png"
    thumbnailType: "og_image"
    tags: ["tech", "後で読む"]
    addedAt: "2026-07-05T10:00:00.000Z"
```

- **エクスポート前の警告**: `apiToken` を含む機微情報がファイルに書き出されるため、エクスポート実行前に「このファイルにはWorkerへの接続情報（トークン含む）が含まれます。第三者と共有・公開リポジトリへのコミットはしないでください」という確認ダイアログを必ず表示する。
- **インポート**: `<input type="file" accept=".yml,.yaml">` でファイル選択 → パース → スキーマバリデーション（必須フィールド欠如時はエラー表示・中断）→ **現在メモリ上の `bookmarks` と `apiConfig` を全件置き換え**（`state.replaceAll()` / `state.setApiConfig()`）。インポート時に各ブックマークへ新規 `id` を採番し直す。
- 不正なyml（構造不一致、`version` 非対応）の場合はエラーメッセージを表示しインポートを中止する。
- `apiConfig` フィールドが存在しない旧形式のymlも許容し、その場合は追加時にWorker接続設定モーダル（2.8節）を促す。

### 2.8 API設定管理（apiConfigForm.js）

- 画面上部（歯車アイコン等）から常時開ける設定モーダルで、`workerBaseUrl` と `apiToken` の2項目を入力・編集できる。
- 未設定の状態で「追加」を実行した場合は、この設定モーダルを自動的に開き、入力完了を促す（2.4節の0番）。
- 入力値はそのまま `state.setApiConfig()` でメモリ上に保持されるのみで、localStorage等ブラウザの永続ストレージには一切書き込まない。ページをリロードすれば消える（ブックマークと同じライフサイクル）。
- ここで入力した値を永続化したい場合は、2.7節のyml エクスポートで `bookmarks` と一緒に保存し、次回セッションでyml インポートすることで両方まとめて復元する、という運用をユーザーに促す（アプリ自身はこの情報を保持しない、という要件を満たす）。

## 3. バックエンド設計（Cloudflare Workers）

### 3.1 役割・提供形態

ブラウザからは CORS 制約により任意サイトのHTMLを直接取得できないため、サーバーサイドで対象URLを取得し、OGPメタ情報を抽出して返す薄いプロキシとして機能する。**リクエストされたデータはWorker内でも保存しない**（ログのみ、ステートレス）。

本アプリのリポジトリには Worker のソースコード（`worker/` 配下、`wrangler.toml` 含む）のみを同梱し、共有の公開インスタンスとしては運用しない。**各ユーザーが自分のCloudflareアカウントに個別デプロイし、自分専用のトークンを発行して使う**。これによりリソース消費・悪用の責任範囲がユーザー自身のアカウント内に閉じる。README にデプロイ手順（`wrangler secret put API_TOKEN` でトークン設定 → `wrangler deploy`）を記載する。

### 3.2 API仕様

```
GET /api/fetch-meta?url=<encoded target URL>
Header: Authorization: Bearer <API_TOKEN>

成功時 200:
{
  "title": string,
  "description": string,   // 200字丁度に切り詰め済み（末尾は "…" 等を付与）
  "thumbnail": string | null,  // og:image が取得できればそのURL
  "thumbnailType": "og_image" | "favicon" | "none",
  "faviconUrl": string | null  // thumbnailType="favicon"時にthumbnailと同値
}

失敗時 4xx/5xx:
{
  "error": "INVALID_URL" | "FETCH_FAILED" | "TIMEOUT" | "BLOCKED_HOST" | "UNAUTHORIZED"
}
```

- リクエストを受けたら最初に `Authorization: Bearer <token>` を検証し、Workerにデプロイ時設定した `API_TOKEN`（Cloudflare Secretsで管理、コードにハードコードしない）と一致しなければ即座に `401 UNAUTHORIZED` を返す（後続のfetch処理は一切行わない）。
- 総当たり対策として、Cloudflareのレート制限機能（例: 同一IPから1分間に一定回数以上の401で一時ブロック）の設定を推奨事項としてREADMEに明記する。

### 3.3 抽出ロジック

1. クエリの `url` を検証: `http`/`https` スキームのみ許可。
2. **SSRF対策**（重要）: 名前解決結果が以下に該当する場合はリクエストを拒否し `BLOCKED_HOST` を返す。
   - ループバック (`127.0.0.0/8`, `::1`)
   - プライベートIP (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`)
   - リンクローカル (`169.254.0.0/16` … クラウドメタデータエンドポイント対策)
3. `fetch(targetUrl, { redirect: "follow", signal: AbortSignal.timeout(5000) })` で取得（タイムアウト5秒程度）。
4. レスポンスの `Content-Type` が `text/html` でない場合は `FETCH_FAILED` を返す。
5. Cloudflare Workers の `HTMLRewriter` を使い、`<head>` 内の以下タグをストリーミングパースする（大きなHTMLでも全文バッファ不要）。
   - `meta[property="og:title"]` → なければ `<title>`
   - `meta[property="og:description"]` / `meta[name="description"]`
   - `meta[property="og:image"]`（相対URLは対象ページのオリジンで絶対URL化）
   - `link[rel="icon"]` / `link[rel="shortcut icon"]`（なければ `/favicon.ico` をフォールバック候補とする）
6. `description` はUTF-8のコードポイント単位で200字に truncate。
7. `og:image` が取得できなければ `thumbnailType: "favicon"` としてfaviconURLを返す。favicon自体も取得できない場合は `"none"`（フロント側でプレースホルダー表示）。

### 3.4 CORS

- レスポンスヘッダーに `Access-Control-Allow-Origin: https://<username>.github.io` を設定（本アプリの本番GitHub Pagesオリジンに限定。開発時は環境変数でlocalhostも許可）。この値は各ユーザーがデプロイ時に `wrangler.toml` 等で自分のフロントエンド配信先に合わせて設定する。
- `OPTIONS` プリフライトに対応。
- トークン不一致で401を返す場合もCORSヘッダー自体は付与し、ブラウザ側でエラー内容を判別できるようにする。

### 3.5 デプロイ

- ユーザー自身が `wrangler` を用いて自分のCloudflareアカウント（無料枠）にデプロイする。手順の概略:
  1. `worker/` ディレクトリを取得し `wrangler secret put API_TOKEN` で自分専用のトークンを設定。
  2. `wrangler deploy` で自分の `*.workers.dev` サブドメインにデプロイ。
  3. 発行されたベースURLと設定したトークンを、アプリの設定モーダル（2.8節）に入力する。
- アプリ本体（フロントエンドのJS/HTML）にはWorkerのベースURLもトークンもハードコードしない。

## 4. エラーハンドリング方針

| ケース | フロントの挙動 |
|---|---|
| Worker未設定で「追加」実行 | API設定モーダルを表示し、入力完了まで追加処理をブロック |
| URL形式不正 | 送信前にクライアントバリデーションで弾く |
| 重複URL | 警告モーダルを表示し登録をキャンセル |
| プロキシAPIタイムアウト/失敗 | エラートーストを表示。タイトル等は空欄のまま手動入力モーダルへフォールバック |
| UNAUTHORIZED（401） | 「Worker接続設定（ベースURL/トークン）を確認してください」と表示し、設定モーダルを再表示 |
| BLOCKED_HOST | 「このURLは取得できません」と表示し登録不可 |
| yml読込時のスキーマ不正 | インポート中止、エラーメッセージ表示。既存リストは変更しない |

## 5. セキュリティ考慮事項

- インポートしたyml由来の `title` / `description` / `tags` をDOMに挿入する際は必ずテキストノードとして挿入する（`textContent`）か、サニタイズしてから `innerHTML` を使う。生の `innerHTML` 直挿しはXSSリスクとなるため禁止。
- Worker側のSSRF対策（3.3-2参照）は必須実装とする。
- Worker はユーザー個別デプロイ・トークン認証必須の前提だが、トークン総当たり対策として簡易レートリミット（Cloudflareのレート制限機能、またはIPベースの簡易カウンタ）の導入を推奨。
- `your-bookmarks.yml` には `apiConfig.apiToken` という機微情報が平文で含まれる。エクスポート時の確認ダイアログ（2.7節）に加え、README上でも「このファイルはパスワードと同様に扱い、公開リポジトリへのコミットや第三者への共有を避けること」を明記する。万一トークンが漏洩した場合はWorker側で `wrangler secret put API_TOKEN` により再発行すれば無効化できる。

## 6. 非機能要件

- 対応ブラウザ: 最新版 Chrome / Edge / Safari / Firefox（Evergreen前提、IE等は非対応）。
- レスポンシブ対応: モバイル幅でもリスト・タグフィルタ・追加モーダルが利用可能なレイアウトとする（Tailwindのブレークポイントで対応）。
- ビルドプロセスなし: `index.html` をそのまま GitHub Pages で公開すれば動作すること。

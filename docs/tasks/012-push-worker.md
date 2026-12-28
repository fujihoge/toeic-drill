# 012: 毎朝 7:30 に合図の push を送る Worker を作る

- 状態: PR #54
- ブランチ: `feat/012-push-worker`
- 関連: `docs/tasks/016-morning-notification.md`（受け取る側。このタスクでは作らない）

## 目的

毎朝 7:30（日本時間）に、アプリへ通知の合図を送る小さなサーバー（Cloudflare Workers）を作る。

## 背景

- 利用者は 1 人。Android の Chrome で GitHub Pages（`https://fujihoge.github.io/toeic-drill/`）を開いて使う。
- Web ページは自分で時刻を決めて通知を出せないため、外の送り元から Web Push を送る。送り元は Cloudflare Workers（無料枠）の定時実行にする。
- **メニューの中身は外に出さない。** Worker は「朝になった」という**中身の無い push** だけを送る。通知の文は、受け取ったサービスワーカーが端末の中のメニューから作る。Worker が持つのは通知の宛先（購読情報）だけ。中身が無いので push の暗号化は要らず、VAPID の署名だけでよい。
- サービスワーカーは `localStorage` を読めない。アプリが Cache Storage に写しを置き、サービスワーカーはそれを読む。
- サービスワーカーは別ファイルでないと登録できない（ブラウザの決まり）。「`index.html` 1 ファイルだけ」の決まりの例外として `sw.js` を足す。Worker のコードは公開ページでは使わない別物なので `worker/` に置く。
- リポジトリは公開。秘密の値（VAPID の秘密鍵・登録コード）はリポジトリ・PR・ログに書かない。
- Worker の公開（デプロイ）と、公開後の URL・公開鍵の記入は、このタスクの後で保守側が行う。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `worker/src/index.js`（新規） | 宛先の登録・削除・テスト送信、定時の送信 |
| `worker/wrangler.toml`（新規） | 名前・定時実行・KV の設定 |
| `worker/tools/generate-secrets.mjs`（新規） | VAPID の鍵と登録コードを作る |
| `worker/test/worker.test.mjs`（新規） | `node --test` で動く試験 |
| `worker/README.md`（新規） | 公開の手順 |
| `.gitignore`（新規） | `worker/.secrets/`・`worker/.wrangler/`・`node_modules/` |

## やること

### 1. Worker（`worker/src/index.js`）

依存パッケージなし。Web Crypto と `fetch` だけで書く。ES Modules 形式（`fetch` と `scheduled` を `export default`）。

設定と秘密の値（`env`）:

| 名前 | 種類 | 中身 |
|---|---|---|
| `SUBSCRIPTIONS` | KV | キー = 宛先 `endpoint` の SHA-256（16 進）、値 = `{ "endpoint": "…", "createdAt": "…" }` |
| `VAPID_PRIVATE_JWK` | secret | P-256 の秘密鍵（JWK の JSON 文字列） |
| `VAPID_PUBLIC_KEY` | vars | 公開鍵（非圧縮 65 バイトの base64url） |
| `REGISTER_TOKEN` | secret | 登録コード |
| `ALLOWED_ORIGIN` | vars | `https://fujihoge.github.io` |

受け口:

| 受け口 | 動き | 応答 |
|---|---|---|
| `PUT /subscription` 本文 `{ "endpoint": "…" }` | 登録（同じ宛先は上書き） | 204 |
| `DELETE /subscription` 本文同じ | 削除（無くても成功扱い） | 204 |
| `POST /test` 本文同じ | **登録済みの**その宛先へ 1 通だけ送る | 送れたら 204、未登録は 404、送り先が拒んだら 502 |
| `OPTIONS` （上の 2 つのパス） | CORS の事前確認 | 204 |

- すべて（`OPTIONS` を除く）`Authorization: Bearer <登録コード>` が要る。違えば 401。比べるときは両方の SHA-256 を取り、全バイトを見てから判定する（途中で打ち切らない）。`REGISTER_TOKEN` が空・未設定なら常に 401。
- `Access-Control-Allow-Origin` は `ALLOWED_ORIGIN` の固定値。`*` にしない。許す方法は `PUT, DELETE, POST, OPTIONS`、ヘッダーは `Authorization, Content-Type`。エラーの応答にも付ける。
- `endpoint` の検査: 文字列で 2048 文字以下、`https:`、ホスト名が `fcm.googleapis.com` と完全に一致、ポート・ユーザー名・パスワードの指定なし。外れたら 400。本文が 4096 バイトを超えたら 413、JSON でなければ 400。
- 登録は 10 件まで。超える新しい宛先は 409（既存の上書きはできる）。
- 知らないパスは 404、方法が違えば 405。例外の中身や秘密の値を応答・ログに出さない。宛先もログに出さない（件数と応答の番号だけ）。

送信:

- `POST <endpoint>`、本文なし。ヘッダーは `TTL: 14400`、`Urgency: high`、`Topic: today`、`Authorization: vapid t=<JWT>, k=<VAPID_PUBLIC_KEY>`。
- JWT は ES256。`aud` は endpoint の origin、`exp` は送信時刻 + 12 時間、`sub` は `https://github.com/fujihoge/toeic-drill`（メールアドレスを書かない）。署名は Web Crypto の出力（r と s をつないだ 64 バイト）をそのまま base64url にする。
- 404 か 410 が返った宛先は KV から消す。ほかの失敗（例外を含む）では消さず、残りの宛先への送信を続ける。同じ回の中で送り直しはしない。
- `scheduled` は KV の全宛先（`list` の続きも含む）へ送る。処理は `await` するか `ctx.waitUntil` に渡す。

### 2. `worker/wrangler.toml`

- `name = "toeic-drill-push"`、`main = "src/index.js"`、`compatibility_date = "2026-12-01"`。
- `[triggers] crons = ["30 22 * * *"]`。Cloudflare の時刻は UTC で、22:30 UTC が日本時間の翌朝 7:30。このことをコメントに書く。
- `[vars]` に `ALLOWED_ORIGIN` と、空の `VAPID_PUBLIC_KEY`。KV の `id` は `REPLACE_WITH_KV_ID` と置く。

### 3. `worker/tools/generate-secrets.mjs`

- Node.js 18 以上・依存なし。`worker/.secrets/vapid-private.json`（JWK）と `worker/.secrets/register-token.txt`（登録コード）を作り、**公開鍵だけ**を標準出力に出す。
- 出力先は**スクリプトの場所を基準にした** `../.secrets/`（実行したフォルダを基準にしない）。
- 登録コードは `crypto` の乱数で作る 16 文字。文字は `abcdefghjkmnpqrstuvwxyz23456789`（見間違えやすい字を除いたもの）から偏りなく選ぶ。末尾に改行を付けない。
- どちらかのファイルがすでにあれば、上書きせずに終了コード 1 で止まる。秘密の値は標準出力にも標準エラーにも出さない。

### 4. `worker/README.md`

公開の手順を順番に書く: `generate-secrets.mjs` を流す → `npx wrangler login` → KV を作って `id` を書く → 公開鍵を `wrangler.toml` に書く → `wrangler deploy` → 秘密の値 2 つを `wrangler secret put` でファイルから渡す → `index.html` の `PUSH_CONFIG` に URL と公開鍵を書く → スマホで通知を ON にしてテスト（404 になったら、登録が行き渡るまで 1 分ほど待つ）。止め方（`wrangler delete`）も書く。

## やらないこと

- `index.html`・`sw.js`・`claude向け引継ぎ資料.md` に触らない（016 で行う）。
- Worker を公開しない。Cloudflare にログインしない。
- メニュー・回答・学習の記録を Worker に送らない。push に中身を付けない。
- 秘密の値・本物の宛先をコード・試験・README・PR に書かない。試験の鍵はその場で作る。
- `package.json`・依存パッケージ・ビルドツールを足さない。
- 認証・宛先の検査を、試験のために緩めたり外したりしない。機械で確かめる操作を省かない。

## 受入条件

- [ ] `PUT`・`DELETE`・`POST /test` のすべてで、登録コードなし・違うコード・`REGISTER_TOKEN` 未設定のどれでも 401 で、KV も `fetch` も使われない
- [ ] `fcm.googleapis.com` 以外の宛先、`https:` 以外、ポートやユーザー名付き、長すぎる宛先を 400 で断る
- [ ] CORS の許可が `ALLOWED_ORIGIN` だけで、エラーの応答にも付く
- [ ] 登録コード・秘密鍵・宛先が、応答にもログにも出ない
- [ ] 送信に本文が無く、ヘッダーが「送信」のとおり。JWT の署名が公開鍵で検証でき、`aud`・`exp`・`sub` が正しい
- [ ] 404・410 の宛先だけ消え、1 件の失敗でほかの送信が止まらない
- [ ] 11 件目の新しい宛先は 409、既存の宛先の上書きは 204
- [ ] 定時実行の設定が `30 22 * * *`
- [ ] `generate-secrets.mjs` は公開鍵だけを画面に出し、既存のファイルを上書きしない。`.secrets/` が git に入らない
- [ ] `worker/README.md` に公開と停止の手順がある
- [ ] 下の「機械で確かめる操作」がすべて合格

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 他人が登録しようとする | 登録コードが無いので断られる |
| 宛先の 1 つが無効 | それだけ消え、ほかには届く |

## 機械で確かめる操作

`node --test worker/test/worker.test.mjs` で流す。KV は `Map` で作った偽物、`fetch` は差し替え、鍵はその場で作る。結果（各行の合否）を PR の本文に書く。

| 操作 | 判定 | 手段 |
|---|---|---|
| `PUT /subscription`・`DELETE /subscription`・`POST /test` のそれぞれを、`Authorization` なし / 違うコード / `REGISTER_TOKEN` 未設定（`Bearer ` と `Bearer undefined` も）で呼ぶ | すべて 401。KV の読み書きと `fetch` が 0 回 | node --test |
| 全試験の間 `console.*` を捕まえ、応答の本文も集める | 登録コード・秘密鍵の `d`・宛先の文字列がどこにも無い | node --test |
| 宛先を `https://example.com/x`、`http://fcm.googleapis.com/x`、`https://fcm.googleapis.com.evil.test/x`、`https://u:p@fcm.googleapis.com/x`、`https://fcm.googleapis.com:8443/x`、`https://fcm.googleapis.com/` で始まる 2049 文字にして `PUT` | すべて 400、KV の件数 0。同じ形の 2048 文字は 204 | node --test |
| 5000 バイトの本文 / JSON でない本文 | 413 / 400 | node --test |
| 正しい宛先を 2 回 `PUT` し、`DELETE` を 2 回 | すべて 204、件数は 1 → 1 → 0 → 0 | node --test |
| 10 件登録して 11 件目、続けて 1 件目を再登録 | 409、204 | node --test |
| 401・400・204 の応答と `OPTIONS` | `Access-Control-Allow-Origin` が `https://fujihoge.github.io` | node --test |
| 未登録の宛先で `POST /test` / 登録済みで `POST /test` | 404 で `fetch` 0 回 / 204 で `fetch` 1 回 | node --test |
| 送信の中身を調べる | 本文なし、`TTL` `14400`、`Urgency` `high`、`Topic` `today`。JWT の署名が公開鍵で検証でき、`aud` が `https://fcm.googleapis.com`、`exp` が現在から 24 時間以内、`sub` が `https://github.com/fujihoge/toeic-drill`、`k` が `VAPID_PUBLIC_KEY` と同じ | node --test |
| 4 件の宛先に順に 201・410・500・例外を返して `scheduled` を呼ぶ | `fetch` 4 回、410 の宛先だけ消える | node --test |
| KV の `list` が 2 ページに分かれる偽物で `scheduled` | 全件に送る | node --test |
| 一時フォルダに写した `generate-secrets.mjs` を 2 回流す | 別のフォルダから流しても、写したスクリプトの隣の `.secrets/` にできる。1 回目は 0 で終わり、標準出力は公開鍵（87 文字）1 行だけで、標準エラーに秘密の値が無い。登録コードは指定の文字だけの 16 文字。2 回目は 1 で終わり、ファイルが変わらない | node --test |
| `git check-ignore worker/.secrets/vapid-private.json` | 終了コード 0 | コマンド |

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・既存の保存データの形の変更が必要になったら、
実装を止めて `docs/questions/012-<件名>.md` に書くこと。

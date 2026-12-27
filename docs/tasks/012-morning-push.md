# 012: 毎朝 7:30 に「今日のメニュー」をスマホへ通知する

- 状態: 未着手
- ブランチ: `feat/012-morning-push`
- 関連: `docs/tasks/011-today-menu.md`（先にマージされていること。`#today`・`#menu-panel`・`toeic_weekly_menu_v1` を使う）

## 目的

毎朝 7:30（日本時間）に、アプリからの通知として「今日のメニュー」をスマホに出す。
通知を押すと、アプリが開いて今日の最初の項目がそのまま始まるようにする。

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
| `sw.js`（新規） | push を受けて通知を出す、通知を押したらアプリを開く |
| `index.html` | `PUSH_CONFIG`、サービスワーカーの登録、メニューの写しの保存、`#menu-panel` の「朝の通知」欄 |
| `worker/src/index.js`（新規） | 宛先の登録・削除・テスト送信、定時の送信 |
| `worker/wrangler.toml`（新規） | 名前・定時実行・KV の設定 |
| `worker/tools/generate-secrets.mjs`（新規） | VAPID の鍵と登録コードを作る |
| `worker/test/worker.test.mjs`（新規） | `node --test` で動く試験 |
| `worker/README.md`（新規） | 公開の手順 |
| `.gitignore`（新規） | `worker/.secrets/`・`worker/.wrangler/`・`node_modules/` |
| `claude向け引継ぎ資料.md` | 通知の節、`sw.js` の例外、新しい `localStorage` キー |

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

### 5. `sw.js`

- `install` で `skipWaiting()`、`activate` で `clients.claim()`。**`fetch` の処理を書かない**（ページのキャッシュを持たない。古い画面が残る事故を防ぐため）。
- `push`: Cache Storage の `toeic-menu-v1` から `./__menu__` を読み、端末の現地日付で今日の文を選んで、必ず 1 つ通知を出す。

  | 状態 | 題名 | 本文 |
  |---|---|---|
  | 今日の項目がある | 今日のTOEICメニュー | 項目名を「・」でつないだもの（下の写しの `label`） |
  | 今日が休み | 今日のTOEICメニュー | 今日は休みの日です |
  | 写しが無い・壊れている・期間の外 | TOEICメニュー | 今週のメニューがまだ入っていません |

  `tag` は `toeic-today`、`renotify: true`、`lang: 'ja'`。
- `notificationclick`: 通知を閉じ、このアプリ（サービスワーカーの `scope` で始まる URL）を開いている画面があれば前に出して `{ type: 'open-today' }` を `postMessage` で送る。無ければ `./#today` を新しく開く。`event.waitUntil` で包む。

### 6. `index.html`

- `const PUSH_CONFIG = { workerUrl: '', publicKey: '' };` を保存キーの近くに置く。値は空のままにする（公開後に保守側が入れる）。
- **メニューの写し**: メニューを登録したときと起動時に、`{ version: 1, start, days: [{ label }] }` を Cache Storage の `toeic-menu-v1` / `./__menu__` に置く。`label` はその日の項目名（011 の項目名）を「・」でつないだもの、休みの日は空文字。続きの Extra 番号は「Extra X19〜X24」のようにまとめる（連番 3 つ以上）。メニューが無ければ写しを消す。Cache Storage が使えない環境では何もしない。
- **`#menu-panel` の「朝の通知」欄** `#push-section`:
  - 次のどれかに当たれば `data-state="unavailable"` とし、理由を 1 行出してボタンを出さない: `PUSH_CONFIG` のどちらかが空（「通知は準備中です」）、`serviceWorker`・`PushManager`・`Notification` のどれかが無い、`https:` でも `localhost` でもない（「このブラウザでは通知を使えません」）。
  - `data-state="off"`: 登録コードの欄 `#input-push-token`（`type="password"`、`autocomplete="off"`）と `#btn-push-on`「毎朝7:30に通知する」。
  - `data-state="on"`: 「毎朝 7:30 に通知します」、`#btn-push-test`「テスト通知を送る」、`#btn-push-off`「通知を止める」。
  - `data-state="blocked"`（`Notification.permission` が `denied`）: Chrome のサイトの設定で通知を許可するよう案内する。
- **ON**: ボタンを押したその場で `Notification.requestPermission()` → `navigator.serviceWorker.register('./sw.js')` と `ready` → `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` → `PUT /subscription`。成功してから `on` にする。`PUT` が失敗したら購読を取り消して `off` に戻し、401 なら「登録コードが違います」、ほかは「通知を登録できませんでした」とトーストを出す。処理中はボタンを押せなくする。
- **テスト**: `POST /test` を送り、204 なら「テスト通知を送りました」、404 なら「登録の反映を待っています。1分ほどして、もう一度押してください」、ほかは「テスト通知を送れませんでした」とトーストを出す。処理中はボタンを押せなくする。
- **OFF**: `DELETE /subscription` を試し、結果にかかわらず端末の購読を取り消して `off` にする（購読を取り消せば通知は届かず、残った宛先は次の送信で 410 になって消えるため）。
- **保存**: 新しいキー `toeic_push_v1` に `{ version: 1, token, endpoint }`。バックアップに含めない。OFF で消す。
- **起動時**: `toeic_push_v1` があり許可が `granted` なら、サービスワーカーを登録し直し、今の購読の `endpoint` が保存と違えば（購読が無ければ作り直して）`PUT` し直す。失敗しても画面は止めず、次の起動でまた試す。
- **受け取り**: サービスワーカーからの `{ type: 'open-today' }` で、011 の `#today` と同じ動きをする。

### 7. `claude向け引継ぎ資料.md`

通知の節（全体の流れ、Worker が持つのは宛先だけであること、時刻の変え方、`PUSH_CONFIG`）、「単一ファイル完結」の例外として `sw.js`、`localStorage` の表に `toeic_push_v1`（バックアップ対象外）を足す。

## やらないこと

- Worker を公開しない。Cloudflare にログインしない。`PUSH_CONFIG` に値を入れない。
- メニュー・回答・学習の記録を Worker に送らない。push に中身を付けない。
- 秘密の値・本物の宛先をコード・試験・README・PR に書かない。試験の鍵はその場で作る。
- `sw.js` でページやファイルをキャッシュしない。`manifest` を足さない（Android の Chrome の通知には要らない）。
- 通知の時刻を選ぶ画面、1 日 2 回以上の通知、iPhone への対応を作らない。
- 起動時に許可を求めない（求めるのはボタンを押したときだけ）。
- `package.json`・依存パッケージ・ビルドツールを足さない。既存の `localStorage` キーとバックアップの形を変えない。
- 認証・宛先の検査を、試験のために緩めたり外したりしない。機械で確かめる操作を省かない。

## 受入条件

- [ ] `PUT`・`DELETE`・`POST /test` のすべてで、登録コードなし・違うコード・`REGISTER_TOKEN` 未設定のどれでも 401 で、KV も `fetch` も使われない
- [ ] `fcm.googleapis.com` 以外の宛先、`https:` 以外、ポートやユーザー名付き、長すぎる宛先を 400 で断る
- [ ] CORS の許可が `ALLOWED_ORIGIN` だけで、エラーの応答にも付く
- [ ] 登録コード・秘密鍵・宛先が、応答にもログにも出ない
- [ ] テスト通知の成功と失敗が画面で分かる
- [ ] 送信に本文が無く、ヘッダーが「送信」のとおり。JWT の署名が公開鍵で検証でき、`aud`・`exp`・`sub` が正しい
- [ ] 404・410 の宛先だけ消え、1 件の失敗でほかの送信が止まらない
- [ ] 11 件目の新しい宛先は 409、既存の宛先の上書きは 204
- [ ] 定時実行の設定が `30 22 * * *`
- [ ] `generate-secrets.mjs` は公開鍵だけを画面に出し、既存のファイルを上書きしない。`.secrets/` が git に入らない
- [ ] 通知の文が 3 つの状態で「5. `sw.js`」のとおりに出る
- [ ] 通知を押すと、開いている画面があればそこで、無ければ新しい画面で今日の項目が開く
- [ ] `PUSH_CONFIG` が空のとき「通知は準備中です」と出て、許可を求めず、エラーも出ない
- [ ] 登録に失敗したとき `off` に戻り、端末の購読が残らない
- [ ] `toeic_push_v1` がバックアップに含まれず、OFF で消える
- [ ] `sw.js` に `fetch` の処理が無い
- [ ] `claude向け引継ぎ資料.md` と `worker/README.md` がある
- [ ] 下の「機械で確かめる操作」がすべて合格

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 朝の通知 | 今日の項目名が出る。押すと最初の項目が始まる |
| メニューの入れ忘れ | 「まだ入っていません」と出て気づける |
| 他人が登録しようとする | 登録コードが無いので断られる |

本物の端末での通知の見え方と到着時刻は、公開後に人が確かめる。

## 機械で確かめる操作

Worker は `node --test worker/test/worker.test.mjs`。KV は `Map` で作った偽物、`fetch` は差し替え、鍵はその場で作る。
画面は Playwright（Chromium）で `http://localhost:<port>/` から開く（サービスワーカーは `file://` で動かない）。通知は `context.grantPermissions(['notifications'])` で許可し、`timezoneId` は `Asia/Tokyo`。サービスワーカーにも日本時間が効くよう、ブラウザは `env` に `TZ: 'Asia/Tokyo'` を入れて起動する。`Notification.permission` が `denied` のままになるときは、`channel: 'chromium'`（新しい headless）か画面ありで起動する。結果（各行の合否）を PR の本文に書く。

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
| `PUSH_CONFIG` が空のまま `#menu-panel` を開く | `#push-section` が `unavailable`、「通知は準備中です」。`#btn-push-on` が見えない | E2E |
| 3/2 に 011 の試験用リンクを登録し、Cache Storage の写しを読む | `days[1].label` が `前置詞：時（期限・継続・期間・時点）・Extra X18・Extra X40`、`days[2].label` が `Extra X19〜X24` で終わる | E2E |
| `sw.js` を登録し、CDP の `ServiceWorker.deliverPushMessage` で push を送る（写しあり / 今日が休み / 写しなし） | `registration.getNotifications()` が 1 件で、題名と本文が表のとおり | E2E |
| 写しの期間は、試験を流す日の現地日付から作る（サービスワーカーの時計は固定できないため） | 上の行の前提 | E2E |
| サービスワーカーの中で `clients.matchAll`・`clients.openWindow` を差し替え、`notificationclick` を起こす（開いている画面あり / なし / 別のアプリの画面だけ） | ありは `focus` と `{ type: 'open-today' }` の `postMessage`。なしと別のアプリだけのときは `./#today` を指す URL で `openWindow`。どれも通知が閉じる | E2E |
| `page.evaluate` で `{ type: 'open-today' }` を受け取る処理を呼ぶ（`navigator.serviceWorker` に `MessageEvent` を送る） | 今日の最初の項目が開く | E2E |
| `index.html` の写しで `PUSH_CONFIG` に試験用の値を入れ、`pushManager.subscribe` を差し替え、`PUT` に 204 を返して ON | `on` になり、`toeic_push_v1` に `endpoint` がある。`PUT` の本文のキーは `endpoint` だけ | E2E |
| 同じく `PUT` に 401 を返して ON | `off` のまま、`#toast` に「登録コードが違います」、購読の `unsubscribe` が呼ばれ、`toeic_push_v1` が無い | E2E |
| ON の状態でバックアップを書き出し、続けて OFF | JSON に登録コードと `endpoint` が無い。OFF の後 `toeic_push_v1` が無い | E2E |
| ON の状態で `#btn-push-test` と `#btn-push-off` を押す（`/test` は 204・404・502 を順に返す） | `POST /test` と `DELETE /subscription` が、登録コード入りの `Authorization` と `endpoint` だけの本文で送られる。トーストが応答ごとの文になる | E2E |
| 起動しただけのとき | `Notification.requestPermission` が呼ばれない | E2E |
| `sw.js` から `fetch` イベントの登録（引用符の種類を問わない）と `onfetch` を探す | 0 件 | grep |
| `git check-ignore worker/.secrets/vapid-private.json` | 終了コード 0 | コマンド |
| `node tools/check-questions.mjs` | 終了コード 0 | コマンド |

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・既存の保存データの形の変更が必要になったら、
実装を止めて `docs/questions/012-<件名>.md` に書くこと。

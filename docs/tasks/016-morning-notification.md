# 016: 毎朝の合図を受けて「今日のメニュー」を通知し、押すとすぐ始まるようにする

- 状態: PR #58
- ブランチ: `feat/016-morning-notification`
- 関連: `docs/tasks/012-push-worker.md`（送る側と受け口の決まり）、`docs/tasks/014-menu-import.md`・`docs/tasks/015-today-bar.md`（先にマージされていること。`#menu-panel`・`menuItemLabel`・`openToday()`・`toeic_weekly_menu_v1` を使う）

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
| `claude向け引継ぎ資料.md` | 通知の節、`sw.js` の例外、新しい `localStorage` キー |

## やること

Worker の受け口（`PUT`・`DELETE` `/subscription`、`POST /test`、`Authorization: Bearer <登録コード>`、本文は `{ "endpoint": "…" }` だけ）は 012 のとおり。

### 1. `sw.js`

- `install` で `skipWaiting()`、`activate` で `clients.claim()`。**`fetch` の処理を書かない**（ページのキャッシュを持たない。古い画面が残る事故を防ぐため）。
- `push`: Cache Storage の `toeic-menu-v1` から `./__menu__` を読み、端末の現地日付で今日の文を選んで、必ず 1 つ通知を出す。

  | 状態 | 題名 | 本文 |
  |---|---|---|
  | 今日の項目がある | 今日のTOEICメニュー | 項目名を「・」でつないだもの（下の写しの `label`） |
  | 今日が休み | 今日のTOEICメニュー | 今日は休みの日です |
  | 写しが無い・壊れている・期間の外 | TOEICメニュー | 今週のメニューがまだ入っていません |

  `tag` は `toeic-today`、`renotify: true`、`lang: 'ja'`。
- `notificationclick`: 通知を閉じ、このアプリ（サービスワーカーの `scope` で始まる URL）を開いている画面（`clients.matchAll({ type: "window", includeUncontrolled: true })` で探す）があれば前に出して `{ type: 'open-today' }` を `postMessage` で送る。無ければ `./#today` を新しく開く。`event.waitUntil` で包む。

### 2. `index.html`

- `const PUSH_CONFIG = { workerUrl: '', publicKey: '' };` を保存キーの近くに置く。値は空のままにする（公開後に保守側が入れる）。
- **メニューの写し**: メニューを登録したときと起動時に、`{ version: 1, start, days: [{ label }] }` を Cache Storage の `toeic-menu-v1` / `./__menu__` に置く。`label` はその日の項目名（`menuItemLabel`）を「・」でつないだもの、休みの日は空文字。続きの Extra 番号は「Extra X19〜X24」のようにまとめる（連番 3 つ以上）。メニューが無ければ写しを消す。Cache Storage が使えない環境では何もしない。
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
- **受け取り**: サービスワーカーからの `{ type: 'open-today' }` で、015 の `openToday()` と同じ動きをする。

### 3. `claude向け引継ぎ資料.md`

通知の節（全体の流れ、Worker が持つのは宛先だけであること、時刻の変え方、`PUSH_CONFIG`）、「単一ファイル完結」の例外として `sw.js`、`localStorage` の表に `toeic_push_v1`（バックアップ対象外）を足す。

## やらないこと

- `worker/` の中を変えない。`PUSH_CONFIG` に値を入れない。
- メニュー・回答・学習の記録を Worker に送らない。push に中身を付けない。
- 秘密の値・本物の宛先をコード・試験・README・PR に書かない。試験の鍵はその場で作る。
- `sw.js` でページやファイルをキャッシュしない。`manifest` を足さない（Android の Chrome の通知には要らない）。
- 通知の時刻を選ぶ画面、1 日 2 回以上の通知、iPhone への対応を作らない。
- 起動時に許可を求めない（求めるのはボタンを押したときだけ）。
- `package.json`・依存パッケージ・ビルドツールを足さない。既存の `localStorage` キーとバックアップの形を変えない。
- 試験を通すために判定を緩めない。

## 受入条件

- [ ] テスト通知の成功と失敗が画面で分かる
- [ ] 通知の文が 3 つの状態で「1. `sw.js`」のとおりに出る
- [ ] 通知を押すと、開いている画面があればそこで、無ければ新しい画面で今日の項目が開く
- [ ] `PUSH_CONFIG` が空のとき「通知は準備中です」と出て、許可を求めず、エラーも出ない
- [ ] 登録に失敗したとき `off` に戻り、端末の購読が残らない
- [ ] `toeic_push_v1` がバックアップに含まれず、OFF で消える
- [ ] `sw.js` に `fetch` の処理が無い
- [ ] `claude向け引継ぎ資料.md` に「やること」3 の追記がある
- [ ] 下の「機械で確かめる操作」のうち、コマンドと grep の行が合格（E2E の行はレビューで確かめる）

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 朝の通知 | 今日の項目名が出る。押すと最初の項目が始まる |
| メニューの入れ忘れ | 「まだ入っていません」と出て気づける |

本物の端末での通知の見え方と到着時刻は、公開後に人が確かめる。

## 機械で確かめる操作

画面の操作（手段が E2E の行）は**レビュー側が流す。実装担当は流さなくてよい**（実装の時間が足りなくなるため）。PR の本文には、コマンドと grep の行の結果だけを書き、E2E の行は「レビューで確認」と書く。
レビュー側は Playwright（Chromium）で `http://localhost:<port>/` から開く（サービスワーカーは `file://` で動かない）。通知は `context.grantPermissions(['notifications'])` で許可し、`timezoneId` は `Asia/Tokyo`。サービスワーカーにも日本時間が効くよう、ブラウザは `env` に `TZ: 'Asia/Tokyo'` を入れて起動する。`Notification.permission` が `denied` のままになるときは、`channel: 'chromium'`（新しい headless）か画面ありで起動する。

| 操作 | 判定 | 手段 |
|---|---|---|
| `PUSH_CONFIG` が空のまま `#menu-panel` を開く | `#push-section` が `unavailable`、「通知は準備中です」。`#btn-push-on` が見えない | E2E |
| 3/2 に 014 の試験用リンクを登録し、Cache Storage の写しを読む | `days[1].label` が `前置詞：時（期限・継続・期間・時点）・Extra X18・Extra X40`、`days[2].label` が `Extra X19〜X24` で終わる | E2E |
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
| `node tools/check-questions.mjs` | 終了コード 0 | コマンド |

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・既存の保存データの形の変更が必要になったら、
実装を止めて `docs/questions/016-<件名>.md` に書くこと。

# 017: 並び替えの画面を足す（模試の弱点 16 問）

- 状態: PR #47
- ブランチ: `feat/017-reorder-screen`
- 関連: `docs/tasks/013-reorder-data.md`（先にマージされていること）、`docs/tasks/018-reorder-mistakes.md`（この上に、アプリで間違えた問題を足す。このタスクでは作らない）

（元の 013 を 013・017・018 に分けた 2 本目。）

## 目的

Part 5 に「並び替え」の形式を足し、模試で落とした論点の 16 問（`P5_REORDER.mock`）を、語句を並べて解けるようにする。答えの記号を覚えるのではなく、文の形と語のつながりを身につけるため。

## 背景

- アプリは `index.html` 1 ファイルだけ（Tailwind CDN＋インライン JS、ビルドなし）。決まりは `claude向け引継ぎ資料.md`（既存の `localStorage` キー名は変えない、色は 6 系統のクラスのみで値を直書きしない、文字 11px 以上）。
- 013 で `P5_REORDER`（`mock[]` は `id` / `topic` / `ja` / `chunks` / `answer` / `decoy` / `explanation` / `alts`）が入っている。
- 018 で本編・Extra の問題も同じ画面に出す。出題 1 件を `getReorderItem(id)`（出どころの表示名・論点・和訳・`chunks`・`alts`・正解の語・使わない語・解説をまとめて返す）で作り、画面と判定はその戻り値だけを使うこと。
- Part 5 の形式は `p5Mode`（`'main'` / `'extra'`）と `switchP5Mode()` で切り替える。ボタンは `#p5-mode-switch [data-p5-mode]`、画面は `#p5-main-view` / `#p5-extra-view`。`renderCurrentView()` と `isExtraActive()` が形式を見て描き分ける。
- `!isExtraActive()` を「本編の表示中」の意味で使い、`renderCurrentQuestion()` を呼ぶ箇所がある（問題の追加・初期デッキへの復元）。形式が 3 つになると誤りになる。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | 並び替えの画面と記録 |
| `claude向け引継ぎ資料.md` | 「現在の実装仕様」に節を足し、`localStorage` の表に新しいキーを足す |

## やること

### 1. 出題の中身

- 並べる語句は、`chunks` の空所を**正解の語**で埋めたもの全部と、同じ語句の空所を**使わない語**で埋めたもの 1 つ（合計 `chunks.length + 1` 個）。
- 使わない語は `decoy`。
- 並びは表示のたびにシャッフルする。正しい順のまま出さない。
- 正解の判定: 置いた語句の並びが、使わない語句を除いた `chunks` の順、または `alts` のどれかと一致すること。

### 2. 記録

- 新しいキー `toeic_p5_reorder_v1` に `{ "version": 1, "items": { "r01": { "clearedAt": 1798412540000 } } }` を保存する。
- 読み出すときに形が壊れていたら空として扱う。`P5_REORDER.mock` に無い ID は捨て、`clearedAt` が正の有限の数でなければ `null` とする。
- `clearedAt` が入っているものを「できた」、それ以外（記録が無いものも）を「残り」とする。
- 「正誤履歴のみリセット」（`#btn-reset-all-progress`）では `items` も空にする。

### 3. 画面

- `#p5-mode-switch` に 3 つ目のボタン `[data-p5-mode="reorder"]`「並び替え (`<span id="reorder-count-left">`残りの数`</span>`)」を足す。残りの数は、できたとき・リセットで更新する。
- `#p5-reorder-view` を足し、`switchP5Mode('reorder')` で表示する。他の 2 つの画面は隠す。本編のタイマーは止め、`#timer-display` は `--` にする。
- 上に絞り込み `.reorder-filter-btn[data-filter]` を置き、それぞれ件数を出す。`all`「残り」（最初の選択）と `cleared`「できた」の 2 つ（018 で増やす）。
- 全体の順番は `P5_REORDER.mock` のデータ順。絞り込みはこの順のまま抜き出す。
- 問題カード `#reorder-card`（`data-item-id` に ID）:
  - `#reorder-source`: 「模試の弱点」。`#reorder-topic`: `topic`。ただし答え合わせの前から見せると答えの形が分かるので、`#reorder-topic` は**終わってから**出す。
  - `#reorder-ja`: 和訳。最初から見せる（語順を 1 つに決めるため）。
  - 案内文「和訳に合うように語句を並べてください（使わない語句が 1 つあります）」。
  - `#reorder-answer`: 置いた語句の欄。空のときは「下の語句を順に押してください」。
  - `#reorder-pool`: まだ置いていない語句の欄。
  - 語句は `<button type="button" data-chunk>`。欄の語句を押すと答えの末尾へ、答えの語句を押すと元の欄（元の位置）へ戻る。押したあともキーボードのフォーカスを失わない（同じ欄に残る次の語句、無ければ「答え合わせ」か「全部戻す」へ移す）。
  - `#btn-reorder-clear`「全部戻す」、`#btn-reorder-check`「答え合わせ」（`chunks.length` 個ちょうど置いたときだけ押せる）、`#btn-reorder-reveal`「答えを見る」。
- 答え合わせ:
  - **正解**: `#reorder-result`（`data-state="correct"`、`role="status"`）に「正解！」。終わりの状態にする。
  - **不正解**: `data-state="wrong"`。先頭から何個目まで合っているかを「左から N 個目までは合っています」（0 個なら「最初の語句から見直してみましょう」）と出す。`alts` がある問題は、いちばん長く合う並びで数える。続けて直して、もう一度答え合わせできる。語句を動かしたらこの表示を消す。
  - **答えを見る**: `data-state="revealed"` で終わりの状態にする。
- 終わりの状態: 語句とチェックのボタンを押せなくし、`#reorder-explanation` に、完成した英文（空所の語を太字。`chunks` の順）、「使わない語句: ～」、解説 `explanation` を出す。`#btn-reorder-next`「次へ」と `#btn-reorder-again`「もう一度」を出す。
- 「できた」の決め方: 問題を表示してから**1 回目の答え合わせで正解**したときだけ `clearedAt` に今の時刻を入れる。1 回目が不正解、または答え合わせの前に「答えを見る」を押したときは `clearedAt: null`（「できた」から出した問題も残りに戻る）。2 回目以降の正解では変えない。`r..` で `clearedAt: null` にするときは記録を消してよい。
- `#btn-reorder-skip`「あとで」: 終わる前に次の問題へ進む。記録は変えない。
- 次の問題: 今の絞り込みのうち、全体の順番で今の問題より後ろの最初のもの。無ければ先頭。「できた」になった問題は残りから外れるが、「次へ」を押すまで画面は変えない。
- 絞り込みに 1 問も無いとき: カードを隠し、`#reorder-empty` に「残りはありません」（`cleared` のときは「まだありません」）を出す。
- 並び替えの画面を開き直したとき、終わっていない問題があれば続きから、終わっていれば次の問題を出す。ページを再読み込みしたときは先頭からでよい。
- リセットの後は、今の問題がまだ絞り込みにあるかを確かめて描き直す。

### 4. ほかの機能との関係

- 並び替えの表示中は、演習のショートカット（`a`〜`d`、`1`〜`4`、`h`、`j`、Enter での次へ）で隠れている本編・Extra に答えが入らないこと。並び替え専用のショートカットは作らない（ボタンの通常の Enter・Space は効く）。
- `getActiveAiContext()` は並び替えの表示中は `null` を返し、AI の欄は Extra で問題が無いときと同じ表示にする。`#btn-ask-selection`（選択して AI に聞く）も出さない。
- 「背景」に書いた `!isExtraActive()` の箇所は、本編の表示中だけ `renderCurrentQuestion()` を呼ぶように直す。
- 015 の「今日のメニュー」・チートシートの「関連問題を解く」は、並び替えの表示中からでも、今までどおり本編・Extra の問題を開く。

### 5. 見た目

- 明るい・暗い表示の両方で読めること。幅 390px で横にはみ出さないこと。長い語句は折り返す。
- 語句と新しいボタンは高さ 40px 以上（`min-height: 40px` をスタイルで付ける）。
- 語句・和訳・解説は `textContent` で入れる。

## やらないこと

- アプリで間違えた問題の取り込みとバックアップへの追加を作らない（018 で行う）。
- 本編・Extra の回答・累計・正答率に、並び替えの結果を入れない。`progress` / `extraProgress` の形を変えない。
- 既存の問題文・選択肢・`rev`、`P5_REORDER` の中身を変えない。
- 英作文、虫食いへの戻し、何日後に出すかの制御、通知との連携を作らない。
- ドラッグ操作、新しい全画面パネル、ヘッダーのボタン、ライブラリ・CDN・ビルドツール・ファイルの分割を足さない。
- 色の値の直書き、6 系統以外の色クラス、`window.confirm` / `alert` / `prompt` を使わない。
- テストを通すために判定や既存の検査を緩めない。

## 受入条件

- [ ] 16 問が、記録が無くても最初から「残り」に出る
- [ ] 16 問すべてが `chunks` の順で正解になり、`alts` の並びも正解になる
- [ ] 1 回目で正解したときだけ「できた」になり、不正解・答えを見るでは残る
- [ ] 不正解のときに合っている個数が出て、続けて直せる
- [ ] 論点は終わってから出る。終わると完成文・使わない語句・解説が出る
- [ ] 本編・Extra の回答・累計・保存の形が、並び替えの操作で変わらない
- [ ] 並び替えの表示中にショートカットで本編・Extra に答えが入らず、タイマーも動かない
- [ ] 並び替えの表示中に `getActiveAiContext()` が `null` で、`#btn-ask-selection` が出ない
- [ ] 「正誤履歴のみリセット」で並び替えの記録も空になる
- [ ] 新しい `localStorage` キーは `toeic_p5_reorder_v1` だけ
- [ ] 幅 390px で横にはみ出さず、語句と新しいボタンの高さが 40px 以上
- [ ] `claude向け引継ぎ資料.md` の追記がある
- [ ] 下の「機械で確かめる操作」のうち、コマンドと grep の行が合格（E2E の行はレビューで確かめる）

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 途中で別の形式に移って戻る | 置いた語句が残っている |
| 全部できた | 「残りはありません」と出て、「できた」から解き直せる |

## 機械で確かめる操作

画面の操作（手段が E2E の行）は**レビュー側が流す。実装担当は流さなくてよい**（実装の時間が足りなくなるため）。PR の本文には、コマンドと grep の行の結果だけを書き、E2E の行は「レビューで確認」と書く。
レビュー側は Playwright（Chromium）で `index.html` を `file://` で開く。断りが無ければ各操作の前に `localStorage.clear()` して読み込み直す。正しい並びは、ページの中の `P5_REORDER` から作り、`[data-chunk]` を文字列で探して押す。

| 操作 | 判定 | 手段 |
|---|---|---|
| 初めて開く | `#reorder-count-left` が `16`。並び替えを開くと `#reorder-card` の `data-item-id` が `r01`、`#reorder-pool [data-chunk]` が 7 個、`#reorder-topic` が見えない | E2E |
| r01 を正しく並べて答え合わせ | `#reorder-result` が `correct`、完成文に `Once the last truck leaves the site, the night supervisor locks the main gate.`、使わない語句に `locking`、`#reorder-count-left` が `15`、「次へ」で `r02` | E2E |
| r01 で `locks` の代わりに `locking` を置いて答え合わせ | `wrong` で「左から 4 個目までは合っています」。直して正解しても `clearedAt` が入らず、残りは `16` | E2E |
| r01 で「答えを見る」 | `revealed`、残りは `16`、語句のボタンが `disabled` | E2E |
| r01 で 5 個だけ置く / 6 個置く / 7 個すべて置く | `#btn-reorder-check` が `disabled` / 押せる / `disabled` | E2E |
| `cleared` から出した r01 を 1 回目で間違える | `clearedAt` が無くなり、残りに戻る | E2E |
| 16 問すべてを `chunks` の順で答える / r06 を `alts` の並びで答える | すべて `correct` / `correct`。16 問とも 1 回目で正解すると `#reorder-empty` が見える | E2E |
| `r01` に答える前後で本編・Extra の保存を比べる | `toeic_p5_byok_progress_v1` と `toeic_p5_byok_extra_progress_v1` が変わらない | E2E |
| 並び替えの表示中に、フォーカスを `body` にして `a`・`1`・`h`・`j`・`Enter` | 本編・Extra の回答が増えず、`#timer-display` が `--` のまま。デッキに JSON で 1 問追加したあとも `--` のまま | E2E |
| 2 個置いてから本編に切り替え、並び替えに戻る | 同じ問題で、置いた 2 個が残っている | E2E |
| 並び替えの表示中に、チートシートの「関連問題を解く」 | `#p5-reorder-view` が `hidden` になり、該当の問題が開く | E2E |
| `#btn-reset-all-progress` | `items` が空、残りが `16` | E2E |
| `toeic_p5_reorder_v1` に `not json`、`{"version":1,"items":5}`、`{"version":1,"items":{"zzz":{},"r01":{"clearedAt":1}}}` をそれぞれ入れて開く | エラーなし。最後の例は残りが `15` | E2E |
| 幅 390px で r01 の、答える前と後を表示 | `document.documentElement.scrollWidth <= 390`、語句と新しいボタンの高さが 40 以上 | E2E |
| 全操作を通して | `pageerror` と `console` の `error` が 0 件（CDN の読み込み失敗を除く） | E2E |
| `node tools/check-questions.mjs` | 終了コード 0 | コマンド |
| `git diff main -- index.html` の追加行 | `#[0-9a-fA-F]{3,8}\b` の色指定・`rgb(`・`hsl(`・`confirm(`・`alert(`・`prompt(` が無い | grep |

注: `cdn.tailwindcss.com` に届かない環境では `hidden` クラスに見た目が付かない。「見える」はその要素と親に `hidden` クラスが無いことで判定してよい。幅の判定だけは Tailwind が効く環境で確かめる。

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・既存の保存データの形の変更が必要になったら、
実装を止めて `docs/questions/017-<件名>.md` に書くこと。

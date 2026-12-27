# 013: Part 5 の間違いを「並び替え」で解き直す

- 状態: 未着手
- ブランチ: `feat/013-p5-reorder`
- 関連: `docs/tasks/data/013-reorder.json`（問題データの正本）、`docs/tasks/014-menu-import.md`・`docs/tasks/015-today-bar.md`・`docs/tasks/016-morning-notification.md`（先に実装される。壊さない）

## 目的

Part 5 で間違えた問題を、同じ虫食いではなく「語句の並び替え」で解き直せるようにする。答えの記号を覚えるのではなく、文の形と語のつながりを身につけるため。
出す問題は、(1) アプリの中で間違えた Part 5・Extra の問題と、(2) 模試で落とした論点に合わせて作った 16 問の 2 種類。

## 背景

- アプリは `index.html` 1 ファイルだけ（Tailwind CDN＋インライン JS、ビルドなし）。決まりは `claude向け引継ぎ資料.md`（既存の `localStorage` キー名は変えない、色は 6 系統のクラスのみで値を直書きしない、文字 11px 以上）。
- Part 5 の形式は `p5Mode`（`'main'` / `'extra'`）と `switchP5Mode()` で切り替える。ボタンは `#p5-mode-switch [data-p5-mode]`、画面は `#p5-main-view` / `#p5-extra-view`。`renderCurrentView()` と `isExtraActive()` が形式を見て描き分ける。
- 本編の回答は `handleAnswer()` → `progress.answers[id]`、Extra は `handleExtraAnswer()` → `extraProgress.answers[id]`。どちらも `{ selected, isCorrect, rev, … }`。「解き直す」を押すと回答が消えるので、間違えた事実は今は残らない。
- 起動は `init()`（`loadAllState()` → `removeOutdatedAnswers()` → 描画）。復元は `importBackupJson()`、書き出しは `exportBackupJson()`、リセットは `#btn-reset-all-progress`。
- `!isExtraActive()` を「本編の表示中」の意味で使い、`renderCurrentQuestion()` を呼ぶ箇所がある（問題の追加・初期デッキへの復元）。形式が 3 つになると誤りになる。
- 公式問題集の問題文は著作権のためアプリに入れない。データの `mock`（`r01`〜`r16`）は論点だけを合わせた自作の文である。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | 並び替えのデータ・画面・記録・バックアップ |
| `tools/check-questions.mjs` | 並び替えデータの検査を足す |
| `claude向け引継ぎ資料.md` | 「現在の実装仕様」に節を足す。`localStorage` の表に新しいキーを足す。問題を足す・直すときの決まりに「並び替えのデータも足す・直す」を足す |
| `docs/plan/question-maintenance.md` | 「流れ」の 2 に、問題を足すときは並び替えのデータも足すことを 1 行足す |

## やること

### 1. データ

`docs/tasks/data/013-reorder.json` の中身を、`EXTRA_P5_QUESTIONS` の定義の直後に `const P5_REORDER = {…};` としてそのまま入れる（値を書き換えない）。

- `questions[<問題ID>]`: 本編 `q1`〜`q20` と Extra `x01`〜`x72` の全 92 問。
  - `chunks`: 正しい順に並べた語句。半角空白でつなぐと、元の問題文（本編は `question`、Extra は `sentence`）と一致する。空所 `_______` を含む語句がちょうど 1 つある（`_______,` のように句読点が付くものもある）。
  - `alts`（ある問題だけ）: ほかにも正解とする並び。`chunks` の添字の配列。
  - `ja`（本編だけ）: 和訳。Extra は元の問題の `ja` を使う。
- `mock[]`: 16 問。`id` / `topic` / `ja` / `chunks` / `answer`（空所に入る語）/ `decoy`（使わない語）/ `explanation` / `alts`。

### 2. 出題の中身

- 並べる語句は、`chunks` の空所を**正解の語**で埋めたもの全部と、同じ語句の空所を**使わない語**で埋めたもの 1 つ（合計 `chunks.length + 1` 個）。
- 使わない語は、アプリで間違えた問題では**そのとき選んだ誤答**（`options[picked]`）、模試の問題では `decoy`。
- 並びは表示のたびにシャッフルする。正しい順のまま出さない。
- 正解の判定: 置いた語句の並びが、使わない語句を除いた `chunks` の順、または `alts` のどれかと一致すること。

### 3. 記録

- 新しいキー `toeic_p5_reorder_v1` に `{ "version": 1, "items": { "x18": { "picked": 0, "rev": 1, "missedAt": 1798412540000, "clearedAt": null }, "r01": { "clearedAt": 1798412540000 } } }` を保存する。
- **間違えた問題を足す**: 本編・Extra で不正解になったとき、`P5_REORDER.questions` にある問題なら `picked`（選んだ番号）・`rev`（`getRevision(q.rev)`）・`missedAt`（今の時刻）・`clearedAt: null` で上書きする。正解したときは何もしない（`items` から消さない）。解き直しで回答を消しても `items` は残す。
- **今ある間違いを取り込む**: 起動時（`removeOutdatedAnswers()` の後）とバックアップ復元の後に、`progress.answers` / `extraProgress.answers` の不正解のうち `items` に無いものを、`missedAt: 0` で足す。すでに `items` にあるものは変えない（「できた」が戻らないように）。
- 読み出すときに形が壊れていたら空として扱う。1 件ごとにも確かめ、問題が無い・`rev` が今と違う・`picked` が整数でない・範囲の外・`picked` が正解の番号、のどれかなら、その 1 件だけ捨てる。`missedAt` が 0 以上の有限の数でなければ 0、`clearedAt` が正の有限の数でなければ `null` とする。`r..` は `P5_REORDER.mock` にある ID だけ残す。
- `clearedAt` が入っているものを「できた」、それ以外を「残り」とする。`r..` は記録が無ければ「残り」。
- 書き出すバックアップに `reorder`（上と同じ形）を足す。復元では、`reorder` があれば上の確かめをして置き換え、無ければ今の記録を残す。その後に「今ある間違いを取り込む」を行う。
- 「正誤履歴のみリセット」では `items` も空にする。

### 4. 画面

- `#p5-mode-switch` に 3 つ目のボタン `[data-p5-mode="reorder"]`「並び替え (`<span id="reorder-count-left">`残りの数`</span>`)」を足す。残りの数は、間違えたとき・できたとき・取り込み・復元・リセットで更新する。
- `#p5-reorder-view` を足し、`switchP5Mode('reorder')` で表示する。他の 2 つの画面は隠す。本編のタイマーは止め、`#timer-display` は `--` にする。
- 上に絞り込み `.reorder-filter-btn[data-filter]` を 4 つ置き、それぞれ件数を出す。
  - `all`「残り」（最初の選択）、`missed`「アプリの間違い」（残りのうち q・x）、`mock`「模試の弱点」（残りのうち r）、`cleared`「できた」
- 全体の順番: 間違えた問題を `missedAt` の古い順（同じなら本編 → Extra のデータ順）、その後に模試の 16 問をデータ順。絞り込みはこの順のまま抜き出す。
- 問題カード `#reorder-card`（`data-item-id` に ID）:
  - `#reorder-source`: q は「Part 5 Q12」、x は「Extra X18」、r は「模試の弱点」。`#reorder-topic`: q は `category`、x は `type`、r は `topic`。ただし答え合わせの前から見せると答えの形が分かるので、`#reorder-topic` は**終わってから**出す。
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
- 終わりの状態: 語句とチェックのボタンを押せなくし、`#reorder-explanation` に、完成した英文（空所の語を太字。`chunks` の順）、「使わない語句: ～」、解説（q は `corePoint`、x と r は `explanation`）を出す。q・x は `renderExplanationCheatsheetLinks()` でチートシートのボタンも出す（`#reorder-cheatsheet-links`）。`#btn-reorder-next`「次へ」と `#btn-reorder-again`「もう一度」を出す。
- 「できた」の決め方: 問題を表示してから**1 回目の答え合わせで正解**したときだけ `clearedAt` に今の時刻を入れる。1 回目が不正解、または答え合わせの前に「答えを見る」を押したときは `clearedAt: null`（「できた」から出した問題も残りに戻る）。2 回目以降の正解では変えない。`r..` で `clearedAt: null` にするときは記録を消してよい。
- `#btn-reorder-skip`「あとで」: 終わる前に次の問題へ進む。記録は変えない。
- 次の問題: 今の絞り込みのうち、全体の順番で今の問題より後ろの最初のもの。無ければ先頭。「できた」になった問題は残りから外れるが、「次へ」を押すまで画面は変えない。
- 絞り込みに 1 問も無いとき: カードを隠し、`#reorder-empty` に「残りはありません」（`cleared` のときは「まだありません」）を出す。
- 並び替えの画面を開き直したとき、終わっていない問題があれば続きから、終わっていれば次の問題を出す。ページを再読み込みしたときは先頭からでよい。
- 復元・リセット・デッキの変更の後は、今の問題がまだ絞り込みにあるかを確かめて描き直す。

### 5. ほかの機能との関係

- 並び替えの表示中は、演習のショートカット（`a`〜`d`、`1`〜`4`、`h`、`j`、Enter での次へ）で隠れている本編・Extra に答えが入らないこと。並び替え専用のショートカットは作らない（ボタンの通常の Enter・Space は効く）。
- `getActiveAiContext()` は並び替えの表示中は `null` を返し、AI の欄は Extra で問題が無いときと同じ表示にする。`#btn-ask-selection`（選択して AI に聞く）も出さない。
- 「背景」に書いた `!isExtraActive()` の箇所は、本編の表示中だけ `renderCurrentQuestion()` を呼ぶように直す。
- 015 の「今日のメニュー」・チートシートの「関連問題を解く」は、並び替えの表示中からでも、今までどおり本編・Extra の問題を開く。

### 6. 検査スクリプト

`tools/check-questions.mjs` に足す（`P5_REORDER` も読み出す。定義が無ければ違反として報告する）。違反は今と同じ形式で出し、終了コード 1。

- `DEFAULT_QUESTIONS` と `EXTRA_P5_QUESTIONS` の全問に `questions[<id>]` があり、逆に余分な ID が無い。
- `chunks` は 4〜7 個の空でない文字列で、`_______` を含むものがちょうど 1 つ。q・x は半角空白でつなぐと問題文と一致する。
- 空所を除いた `chunks` どうし、および空所の語句を各選択肢（`mock` は `answer` と `decoy`）で埋めたものとの間に、同じ文字列が無い。
- `alts` があれば、各要素が `0`〜`chunks.length-1` の並べ替えで、`chunks` の順そのものではない。
- `ja` は本編の `questions` と `mock` で空でない文字列。`mock` の `topic`・`answer`・`decoy`・`explanation` も空でなく、`answer` と `decoy` が違い、`id` は既存の `checkId` に通す（ほかの問題と重ならない）。
- 合格時の `OK:` の行の末尾に `/ 並び替え <questions の数> 問＋模試 <mock の数> 問` を足す。

### 7. 見た目

- 明るい・暗い表示の両方で読めること。幅 390px で横にはみ出さないこと。長い語句は折り返す。
- 語句と新しいボタンは高さ 40px 以上（`min-height: 40px` をスタイルで付ける）。
- 語句・和訳・解説は `textContent` で入れる。

## やらないこと

- 英作文、虫食いへの戻し、何日後に出すかの制御、通知との連携を作らない（次の段階で決める）。
- 本編・Extra の回答・累計・正答率に、並び替えの結果を入れない。`progress` / `extraProgress` の形を変えない。
- 既存の問題文・選択肢・`rev`、`013-reorder.json` の中身を変えない。データに誤りがあると思ったら「判断が必要になったら」に従う。
- ドラッグ操作、新しい全画面パネル、ヘッダーのボタン、ライブラリ・CDN・ビルドツール・ファイルの分割を足さない。
- 色の値の直書き、6 系統以外の色クラス、`window.confirm` / `alert` / `prompt` を使わない。
- テストを通すために判定や既存の検査を緩めない。機械で確かめる操作を省かない。

## 受入条件

- [ ] `P5_REORDER` が `docs/tasks/data/013-reorder.json` と同じ中身（JSON として一致）
- [ ] 本編・Extra で間違えると並び替えに入り、使わない語句がそのとき選んだ誤答になる
- [ ] 前からある不正解が起動時と復元後に取り込まれ、「できた」ものは戻らない
- [ ] 模試の 16 問が、記録が無くても最初から「残り」に出る
- [ ] 全 108 問が、`chunks` の順で正解になる。`alts` の並びも正解になる
- [ ] 1 回目で正解したときだけ「できた」になり、不正解・答えを見るでは残る
- [ ] 不正解のときに合っている個数が出て、続けて直せる
- [ ] 論点は終わってから出る。終わると完成文・使わない語句・解説が出る
- [ ] 本編・Extra の回答・累計・保存の形が、並び替えの操作で変わらない
- [ ] 並び替えの表示中にショートカットで本編・Extra に答えが入らず、タイマーも動かない
- [ ] 並び替えの表示中に `getActiveAiContext()` が `null` で、`#btn-ask-selection` が出ない
- [ ] バックアップに `reorder` が入り、復元できる。`reorder` の無い古いバックアップも復元できる
- [ ] 「正誤履歴のみリセット」で並び替えの記録も空になる
- [ ] 新しい `localStorage` キーは `toeic_p5_reorder_v1` だけ
- [ ] 幅 390px で横にはみ出さず、語句と新しいボタンの高さが 40px 以上
- [ ] 検査スクリプトが上の違反を見つけ、今のデータで合格する
- [ ] `claude向け引継ぎ資料.md` と `docs/plan/question-maintenance.md` の追記がある
- [ ] 下の「機械で確かめる操作」がすべて合格

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 間違えた直後に並び替えを開く | その問題が残りに入っていて、自分が選んだ誤答が混ざっている |
| 途中で別の形式に移って戻る | 置いた語句が残っている |
| 全部できた | 「残りはありません」と出て、「できた」から解き直せる |

## 機械で確かめる操作

Playwright（Chromium）で `index.html` を `file://` で開いて確かめる。結果（各行の合否）を PR の本文に書く。
断りが無ければ各操作の前に `localStorage.clear()` して読み込み直す。正しい並びは、ページの中の `P5_REORDER` から作り、`[data-chunk]` を文字列で探して押す。

| 操作 | 判定 | 手段 |
|---|---|---|
| 初めて開く | `#reorder-count-left` が `16`。並び替えを開くと `#reorder-card` の `data-item-id` が `r01`、`#reorder-pool [data-chunk]` が 7 個、`#reorder-topic` が見えない | E2E |
| r01 を正しく並べて答え合わせ | `#reorder-result` が `correct`、完成文に `Once the last truck leaves the site, the night supervisor locks the main gate.`、使わない語句に `locking`、`#reorder-count-left` が `15`、「次へ」で `r02` | E2E |
| r01 で `locks` の代わりに `locking` を置いて答え合わせ | `wrong` で「左から 4 個目までは合っています」。直して正解しても `clearedAt` が入らず、残りは `16` | E2E |
| r01 で「答えを見る」 | `revealed`、残りは `16`、語句のボタンが `disabled` | E2E |
| r01 で 5 個だけ置く / 6 個置く / 7 個すべて置く | `#btn-reorder-check` が `disabled` / 押せる / `disabled` | E2E |
| Extra の x18 で `during`（番号 1）を選ぶ | `items.x18.picked` が 1。並び替えの先頭が `x18` で、語句に `during` と `until` があり、`by` と `unless` が無い | E2E |
| 本編 q1 で誤答し、`#btn-p5-retry` のあと正解する | `items.q1` が残り、`clearedAt` が `null` | E2E |
| `toeic_p5_byok_extra_progress_v1` に x18 の不正解、`toeic_p5_byok_progress_v1` に q3 の不正解と q4 の正解を入れて開く | `items` に `x18` と `q3` があり `q4` が無い。順番は `q3`、`x18`、`r01` | E2E |
| 上の状態で x18 を 1 回目で正解し、再読み込み | `x18` の `clearedAt` が残り、残りに出ない。`cleared` の絞り込みに出る。続けて Extra で x18 を解き直して別の誤答を選ぶと残りに戻り、`picked` が新しい誤答になる | E2E |
| `cleared` から出した問題を 1 回目で間違える | `clearedAt` が `null` になる | E2E |
| q・x の 92 問を不正解として取り込み、108 問すべてを `chunks` の順で答える | すべて `correct` | E2E |
| `alts` のある問題（x21・x22・x23・x25・r06）を `alts` の並びで答える | すべて `correct` | E2E |
| `r01` に答える前後で本編・Extra の保存を比べる | `toeic_p5_byok_progress_v1` と `toeic_p5_byok_extra_progress_v1` が変わらない | E2E |
| 並び替えの表示中に、フォーカスを `body` にして `a`・`1`・`h`・`j`・`Enter` | 本編・Extra の回答が増えず、`#timer-display` が `--` のまま。デッキに JSON で 1 問追加したあとも `--` のまま | E2E |
| 2 個置いてから本編に切り替え、並び替えに戻る | 同じ問題で、置いた 2 個が残っている | E2E |
| 並び替えの表示中に、チートシートの「関連問題を解く」 | `#p5-reorder-view` が `hidden` になり、該当の問題が開く | E2E |
| r01 をできた状態でバックアップを書き出し、`localStorage.clear()` のあと復元 | トップレベルに `reorder` が増えただけで、復元後に残りが `15`。`reorder` を除いたファイルを復元してもエラーにならず、今の記録が残る | E2E |
| `#btn-reset-all-progress` | `items` が空、残りが `16` | E2E |
| `toeic_p5_reorder_v1` に `not json`、`{"version":1,"items":5}`、`{"version":1,"items":{"x18":{"picked":9,"rev":1},"x17":{"picked":1,"rev":99},"zzz":{},"r01":{"clearedAt":1}}}` をそれぞれ入れて開く | エラーなし。最後の例は残りが `15` で `x18`・`x17`・`zzz` が無い | E2E |
| 幅 390px で、q4（不正解として取り込む）と r01 の、答える前と後を表示 | `document.documentElement.scrollWidth <= 390`、語句と新しいボタンの高さが 40 以上 | E2E |
| 全操作を通して | `pageerror` と `console` の `error` が 0 件（CDN の読み込み失敗を除く） | E2E |
| `node tools/check-questions.mjs` | 終了コード 0、`並び替え 92 問＋模試 16 問` を含む | コマンド |
| `index.html` の写しで、(a) x18 の `chunks` の 1 語を変える、(b) x19 の項目を消す、(c) r01 の `decoy` を `locks` にする、(d) x21 の `alts` に重複した添字を入れる | それぞれ終了コード 1 で、該当の ID が出る | コマンド |
| `P5_REORDER` と `docs/tasks/data/013-reorder.json` を JSON にして比べる | 一致 | コマンド |
| `git diff main -- index.html` の追加行 | `#[0-9a-fA-F]{3,8}\b` の色指定・`rgb(`・`hsl(`・`confirm(`・`alert(`・`prompt(` が無い | grep |

注: `cdn.tailwindcss.com` に届かない環境では `hidden` クラスに見た目が付かない。「見える」はその要素と親に `hidden` クラスが無いことで判定してよい。幅の判定だけは Tailwind が効く環境で確かめ、できなければその旨を PR に書く。

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・既存の保存データの形の変更が必要になったら、
実装を止めて `docs/questions/013-<件名>.md` に書くこと。

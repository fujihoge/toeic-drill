# 018: アプリで間違えた Part 5 の問題を、並び替えに自動で入れる

- 状態: PR #49
- ブランチ: `feat/018-reorder-mistakes`
- 関連: `docs/tasks/017-reorder-screen.md`（先にマージされていること）

（元の 013 を 013・017・018 に分けた 3 本目。）

## 目的

本編 Part 5 と Extra で間違えた問題が、自動で「並び替え」に入るようにする。使わない語句には、そのとき自分が選んだ誤答を出す。記録はバックアップにも入れる。

## 背景

- アプリは `index.html` 1 ファイルだけ（Tailwind CDN＋インライン JS、ビルドなし）。決まりは `claude向け引継ぎ資料.md`（既存の `localStorage` キー名は変えない、色は 6 系統のクラスのみで値を直書きしない、文字 11px 以上）。
- 013 で `P5_REORDER.questions[<問題ID>]`（`chunks`、ある問題だけ `alts`、本編だけ `ja`）が入っている。017 で並び替えの画面・判定・記録ができている。作り直さず、`getReorderItem(id)` を q・x にも対応させる。
- 本編の回答は `handleAnswer()` → `progress.answers[id]`、Extra は `handleExtraAnswer()` → `extraProgress.answers[id]`。どちらも `{ selected, isCorrect, rev, … }`。「解き直す」を押すと回答が消えるので、間違えた事実は今は残らない。
- 起動は `init()`（`loadAllState()` → `removeOutdatedAnswers()` → 描画）。復元は `importBackupJson()`、書き出しは `exportBackupJson()`。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | 間違えた問題の記録・取り込み、絞り込み、バックアップ |
| `claude向け引継ぎ資料.md` | 並び替えの節と `localStorage` の表を今の動きに直す |

## やること

### 1. 出題の中身

- 正解の語は `options[answer]`、使わない語は**そのとき選んだ誤答** `options[picked]`。
- 和訳は、本編は `P5_REORDER.questions[id].ja`、Extra は元の問題の `ja`。
- `#reorder-source` は q が「Part 5 Q12」、x が「Extra X18」。`#reorder-topic` は q が `category`、x が `type`。解説は q が `corePoint`、x が `explanation`。
- 終わりの状態では、`renderExplanationCheatsheetLinks()` でチートシートのボタンも出す（`#reorder-cheatsheet-links`。r の問題では隠す）。

### 2. 記録

- 017 で作ったキー `toeic_p5_reorder_v1` の `items` に、本編・Extra の問題も入れる。形は `{ "version": 1, "items": { "x18": { "picked": 0, "rev": 1, "missedAt": 1798412540000, "clearedAt": null }, "r01": { "clearedAt": 1798412540000 } } }` とする。
- **間違えた問題を足す**: 本編・Extra で不正解になったとき、`P5_REORDER.questions` にある問題なら `picked`（選んだ番号）・`rev`（`getRevision(q.rev)`）・`missedAt`（今の時刻）・`clearedAt: null` で上書きする。正解したときは何もしない（`items` から消さない）。解き直しで回答を消しても `items` は残す。
- **今ある間違いを取り込む**: 起動時（`removeOutdatedAnswers()` の後）とバックアップ復元の後に、`progress.answers` / `extraProgress.answers` の不正解のうち `items` に無いものを、`missedAt: 0` で足す。すでに `items` にあるものは変えない（「できた」が戻らないように）。
- 読み出すときに形が壊れていたら空として扱う。1 件ごとにも確かめ、問題が無い・`rev` が今と違う・`picked` が整数でない・範囲の外・`picked` が正解の番号、のどれかなら、その 1 件だけ捨てる。`missedAt` が 0 以上の有限の数でなければ 0、`clearedAt` が正の有限の数でなければ `null` とする。`r..` は `P5_REORDER.mock` にある ID だけ残す。
- `clearedAt` が入っているものを「できた」、それ以外を「残り」とする。`r..` は記録が無ければ「残り」。
- 書き出すバックアップに `reorder`（上と同じ形）を足す。復元では、`reorder` があれば上の確かめをして置き換え、無ければ今の記録を残す。その後に「今ある間違いを取り込む」を行う。

### 3. 絞り込みと順番

- 上に絞り込み `.reorder-filter-btn[data-filter]` を 4 つ置き、それぞれ件数を出す。
  - `all`「残り」（最初の選択）、`missed`「アプリの間違い」（残りのうち q・x）、`mock`「模試の弱点」（残りのうち r）、`cleared`「できた」
- 全体の順番: 間違えた問題を `missedAt` の古い順（同じなら本編 → Extra のデータ順）、その後に模試の 16 問をデータ順。絞り込みはこの順のまま抜き出す。
- 残りの数（`#reorder-count-left`）は、間違えたとき・取り込み・復元でも更新する。
- 復元の後は、今の問題がまだ絞り込みにあるかを確かめて描き直す。
- 答え合わせ・「答えを見る」で終わりの状態になったら、`#reorder-result` が見える位置まで `scrollIntoView` でスクロールする（スマホでは結果と「次へ」が画面の下に隠れるため）。
- 幅 390px で横にはみ出さないこと。新しいボタンは高さ 40px 以上。

## やらないこと

- 017 の判定・「できた」の決め方・画面の作りを変えない（上に書いたスクロールを除く）。
- 本編・Extra の回答・累計・正答率に、並び替えの結果を入れない。`progress` / `extraProgress` の形を変えない。
- 既存の問題文・選択肢・`rev`、`P5_REORDER` の中身を変えない。
- 英作文、虫食いへの戻し、何日後に出すかの制御、通知との連携を作らない。
- ドラッグ操作、新しい全画面パネル、ヘッダーのボタン、ライブラリ・CDN・ビルドツール・ファイルの分割を足さない。
- 色の値の直書き、6 系統以外の色クラス、`window.confirm` / `alert` / `prompt` を使わない。
- テストを通すために判定や既存の検査を緩めない。

## 受入条件

- [ ] 本編・Extra で間違えると並び替えに入り、使わない語句がそのとき選んだ誤答になる
- [ ] 前からある不正解が起動時と復元後に取り込まれ、「できた」ものは戻らない
- [ ] q・x の 92 問が `chunks` の順で正解になり、`alts` の並びも正解になる
- [ ] 4 つの絞り込みの中身・件数・順番が「3.」のとおり
- [ ] バックアップに `reorder` が入り、復元できる。`reorder` の無い古いバックアップも復元できる
- [ ] 壊れた記録は、その 1 件だけ捨てられる
- [ ] 本編・Extra の回答・累計・保存の形が変わらない
- [ ] 新しい `localStorage` キーを足さない
- [ ] 終わりの状態になると、結果が見える位置までスクロールする
- [ ] 幅 390px で横にはみ出さず、新しいボタンの高さが 40px 以上
- [ ] `claude向け引継ぎ資料.md` の追記がある
- [ ] 下の「機械で確かめる操作」のうち、コマンドと grep の行が合格（E2E の行はレビューで確かめる）

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 間違えた直後に並び替えを開く | その問題が残りに入っていて、自分が選んだ誤答が混ざっている |
| 解き直して正解する | 並び替えには残っている |

## 機械で確かめる操作

画面の操作（手段が E2E の行）は**レビュー側が流す。実装担当は流さなくてよい**（実装の時間が足りなくなるため）。PR の本文には、コマンドと grep の行の結果だけを書き、E2E の行は「レビューで確認」と書く。
レビュー側は Playwright（Chromium）で `index.html` を `file://` で開く。断りが無ければ各操作の前に `localStorage.clear()` して読み込み直す。正しい並びは、ページの中の `P5_REORDER` から作り、`[data-chunk]` を文字列で探して押す。

| 操作 | 判定 | 手段 |
|---|---|---|
| Extra の x18 で `during`（番号 1）を選ぶ | `items.x18.picked` が 1。並び替えの先頭が `x18` で、語句に `during` と `until` があり、`by` と `unless` が無い | E2E |
| 本編 q1 で誤答し、`#btn-p5-retry` のあと正解する | `items.q1` が残り、`clearedAt` が `null` | E2E |
| `toeic_p5_byok_extra_progress_v1` に x18 の不正解、`toeic_p5_byok_progress_v1` に q3 の不正解と q4 の正解を入れて開く | `items` に `x18` と `q3` があり `q4` が無い。順番は `q3`、`x18`、`r01` | E2E |
| 上の状態で x18 を 1 回目で正解し、再読み込み | `x18` の `clearedAt` が残り、残りに出ない。`cleared` の絞り込みに出る。続けて Extra で x18 を解き直して別の誤答を選ぶと残りに戻り、`picked` が新しい誤答になる | E2E |
| q・x の 92 問を不正解として取り込み、すべてを `chunks` の順で答える | すべて `correct` | E2E |
| x21・x22・x23・x25 を `alts` の並びで答える | すべて `correct` | E2E |
| q3・x18 の不正解を取り込み、r01 をできた状態にして 4 つの絞り込みを見る | `all` 17、`missed` 2、`mock` 15、`cleared` 1 | E2E |
| r01 をできた状態でバックアップを書き出し、`localStorage.clear()` のあと復元 | トップレベルに `reorder` が増えただけで、復元後に残りが `15`。`reorder` を除いたファイルを復元してもエラーにならず、今の記録が残る | E2E |
| `toeic_p5_reorder_v1` に `not json`、`{"version":1,"items":5}`、`{"version":1,"items":{"x18":{"picked":9,"rev":1},"x17":{"picked":1,"rev":99},"zzz":{},"r01":{"clearedAt":1}}}` をそれぞれ入れて開く | エラーなし。最後の例は残りが `15` で `x18`・`x17`・`zzz` が無い | E2E |
| 幅 390px で、q4（不正解として取り込む）と r01 の、答える前と後を表示 | `document.documentElement.scrollWidth <= 390`、語句と新しいボタンの高さが 40 以上 | E2E |
| 幅 390px・高さ 844px で q4 に正解する | 1 秒後に `#reorder-result` が画面の中に見える | E2E |
| 全操作を通して | `pageerror` と `console` の `error` が 0 件（CDN の読み込み失敗を除く） | E2E |
| `node tools/check-questions.mjs` | 終了コード 0 | コマンド |
| `git diff main -- index.html` の追加行 | `#[0-9a-fA-F]{3,8}\b` の色指定・`rgb(`・`hsl(`・`confirm(`・`alert(`・`prompt(` が無い | grep |

注: `cdn.tailwindcss.com` に届かない環境では `hidden` クラスに見た目が付かない。「見える」はその要素と親に `hidden` クラスが無いことで判定してよい。幅の判定だけは Tailwind が効く環境で確かめる。

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・既存の保存データの形の変更が必要になったら、
実装を止めて `docs/questions/018-<件名>.md` に書くこと。

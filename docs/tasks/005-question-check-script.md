# 005: 問題データの形式を機械で検査するスクリプトと CI を足す

- 状態: PR #17
- ブランチ: `feat/005-question-check-script`
- 関連: `docs/plan/question-maintenance.md`、`docs/tasks/004-question-data-update.md`

## 目的

これから問題を AI（外注リグ）で書き足していくため、`index.html` の問題データの形式の誤り（正解番号の範囲外・ID の重複・空欄の書き忘れなど）を、人やモデルの目に頼らず機械で弾けるようにする。

## 背景

- 問題データは `index.html` の 2 つ目の `<script>`（`<!-- ==================== APPLICATION SCRIPT ==================== -->` の直後）の先頭にある。`const DEFAULT_QUESTIONS`・`const EXTRA_P5_QUESTIONS`・`const PART6_SETS`・`const PART7_SETS` が並び、その後ろの `// ==================== STORAGE KEYS ====================` の行から下がアプリの処理。この区間には DOM に触る処理が無い（2026-12-07 時点で確認）。
- 004 が入ると、同じ区間に `const RETIRED_QUESTION_IDS = [...]` と、問題の任意の項目 `rev` が増える。004 がまだ入っていなくても動くようにする。
- 今のデータ（本編 15 問・Extra 32 問・Part 6 4 セット 16 問・Part 7 5 セット 20 問、ID は全部で 92 個）は、下の「やること」2 の規則をすべて満たす（2026-12-07 時点で確認）。
- リポジトリに `package.json` も `.github/` も無い。ビルドの道具は入れない決まり（引継ぎ資料 1 章）。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `tools/check-questions.mjs` | 新規。問題データの検査 |
| `.github/workflows/check-questions.yml` | 新規。PR と main への push で検査を走らせる |
| `claude向け引継ぎ資料.md` | 検査の使い方を 1 節足す |

## やること

1. **`tools/check-questions.mjs` を作る。** Node.js 18 以上の標準モジュール（`fs`・`path`・`vm`）だけを使う。npm のパッケージを使わない。
   - 使い方: `node tools/check-questions.mjs [index.html のパス]`。パスを省いたら、スクリプトから見て `../index.html`。
   - `index.html` の文字列から、`<!-- ==================== APPLICATION SCRIPT` の後の最初の `<script>` の直後から、`// ==================== STORAGE KEYS` の直前までを切り出す。どちらかの目印が見つからなければ、その旨を出して終了コード 2。
   - 切り出した文字列の後ろに、4 つの定数と（定義されていれば）`RETIRED_QUESTION_IDS` を返す式を足し、`vm.runInNewContext` で評価して取り出す（`typeof RETIRED_QUESTION_IDS !== 'undefined' ? RETIRED_QUESTION_IDS : []`）。評価で例外が出たら、その内容を出して終了コード 2。
2. **次の規則を検査する。** 違反は 1 件 1 行で `<ID または場所>: <何が違うか>` の形で標準出力に出し、全部出し終えてから終了する。
   - 共通（本編・Extra・Part 6/7 の小問）
     - `id` は空でない文字列で、`^[a-z0-9_]+$` に合う。
     - `options` は 4 つの空でない文字列。前後の空白を除いて同じものが無い。
     - `answer` は 0〜3 の整数。
     - `rev` があれば 1 以上の整数。
   - ID の重複: 本編・Extra・セット・小問のすべての `id` を通して重複が無い。
   - 本編（`DEFAULT_QUESTIONS`）
     - `category`・`question`・`corePoint` が空でない文字列。`question` に `_______`（アンダースコア 7 個）を含む。
     - `slashReading.en` と `slashReading.ja` が空でない文字列。
     - `optionAnalysis` が 4 つの空でない文字列。
     - `miniQuiz` があること。`question`（`_______` を含む）・`translation`・`explanation` が空でない文字列、`options` は共通の規則どおり、`optionTranslations` が 4 つの空でない文字列、`answer` が 0〜3 の整数。
   - Extra（`EXTRA_P5_QUESTIONS`）: `type`・`ja`・`sentence`・`hint`・`explanation` が空でない文字列。`sentence` に `_______` を含む。
   - Part 6/7（`PART6_SETS`・`PART7_SETS`）
     - セットの `part` が、`PART6_SETS` なら `part6`、`PART7_SETS` なら `part7`。`title` が空でない文字列。
     - `docs` が 1 つ以上で、各 `body` が空でない文字列。`translations` が配列で、長さが `docs` と同じ。
     - `questions` が 1 つ以上。各小問の `prompt`・`corePoint` が空でない文字列、`optionAnalysis` が 4 つの空でない文字列。
     - Part 6 の小問は `blankNum` が 1 以上の整数で、そのセットのどれかの `docs[].body` に `[<blankNum>]` が含まれる。
   - `RETIRED_QUESTION_IDS`: 配列で、どの要素も `DEFAULT_QUESTIONS` の `id` に無い。
3. **結果の出し方。** 違反が無ければ `OK: 本編 N 問 / Extra N 問 / Part 6 N セット N 問 / Part 7 N セット N 問` を 1 行出して終了コード 0。違反があれば最後に `NG: N 件` を出して終了コード 1。
4. **CI を足す。** `.github/workflows/check-questions.yml` を作る。
   - `pull_request`（`index.html`・`tools/**`・このワークフローが変わったとき）と `main` への `push` で動く。
   - `ubuntu-latest`、`actions/checkout@v4`、`actions/setup-node@v4`（`node-version: 20`）、`node tools/check-questions.mjs` を走らせる。npm の install はしない。
5. **引継ぎ資料に 1 節足す。** 「問題データの検査」: 使い方、終了コードの意味、CI で PR ごとに走ること、問題を足したら必ず通すこと。`docs/plan/question-maintenance.md` を指す。

## やらないこと

- `index.html` を変えない（問題データもアプリの処理も）。
- `package.json`・`node_modules`・npm のパッケージを足さない。ビルドの手順を作らない。
- 問題を足す・直すことはしない。今のデータに違反が見つかったら、直さずに PR の本文に書く。
- 規則を緩めて通すことをしない（規則を減らす・違反を無視する・終了コードを 0 にする、など）。
- 英文の自然さや正解の妥当性のような、機械で決められないものは検査しない（Claude のレビューで見る）。

## 受入条件

- [ ] `node tools/check-questions.mjs` が今の `index.html` で `OK: 本編 15 問 / Extra 32 問 / Part 6 4 セット 16 問 / Part 7 5 セット 20 問` を出し、終了コード 0（004 が先に入って問題数が変わっていなければこのまま）
- [ ] 「機械で確かめる操作」の壊した写しが、それぞれ書いたとおりの ID を含む行を出し、終了コード 1
- [ ] 目印が無い・評価で例外が出るときは終了コード 2
- [ ] `RETIRED_QUESTION_IDS` が無い `index.html` でも、ある `index.html` でも動く
- [ ] Node.js の標準モジュールしか使っていない（`import` / `require` が `fs`・`path`・`vm`・`url`・`node:` 付きのものだけ）
- [ ] `.github/workflows/check-questions.yml` があり、PR でこの検査のジョブが成功している
- [ ] `index.html` に差分が無い
- [ ] `claude向け引継ぎ資料.md` に「問題データの検査」の節がある

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 今のデータ | OK・終了コード 0 |
| 各規則の違反 | その ID を含む行が出て、終了コード 1 |
| 違反が複数 | 途中で止まらず全部出る |
| 目印なし・構文エラー | 終了コード 2 |
| CI | PR で成功する |

## 機械で確かめる操作

テストの中で、一時フォルダに `index.html` の写しを作り、文字列を置き換えてから `node tools/check-questions.mjs <写しのパス>` を走らせる（リポジトリの `index.html` は変えない）。結果（各行の合否）を PR の本文に書く。

| 写しの作り方 | 判定 | 手段 |
|---|---|---|
| そのまま | 出力が `OK:` で始まり、終了コード 0 | node |
| `id: "q2",` → `id: "q1",` | `q1` と「重複」を含む行。終了コード 1 | node |
| `"id": "x01",` の後ろの最初の `"answer": 0,` → `"answer": 4,` | `x01` を含む行。終了コード 1 | node |
| `options: ["are", "be", "were", "being"],` → `options: ["are", "be", "were", "be"],` | `q1` を含む行。終了コード 1 | node |
| `options: ["are", "be", "were", "being"],` → `options: ["are", "be", "were"],` | `q1` を含む行。終了コード 1 | node |
| `"_______ the shipment arrived two days late` → `"The shipment arrived two days late` | `x01` を含む行。終了コード 1 | node |
| `id: "p6_s1_q1",\n            blankNum: 1,` の `blankNum: 1` → `blankNum: 9` | `p6_s1_q1` を含む行。終了コード 1 | node |
| `id: "q3",` → `id: "q3", rev: 0,` | `q3` を含む行。終了コード 1 | node |
| 上の `q1` 重複と `x01` の answer を同時に | 両方の行が出て、最後が `NG: 2 件` 以上。終了コード 1 | node |
| `// ==================== STORAGE KEYS` を消す | 終了コード 2 | node |
| `const DEFAULT_QUESTIONS = [` → `const DEFAULT_QUESTIONS = [[` | 終了コード 2 | node |
| `RETIRED_QUESTION_IDS` を `["q1"]` にする（`const RETIRED_QUESTION_IDS = [];` があればそれを置き換え、無ければ `const DEFAULT_QUESTIONS = [` の前に `const RETIRED_QUESTION_IDS = ["q1"];` を足す） | `q1` と `RETIRED_QUESTION_IDS` を含む行。終了コード 1 | node |
| 同じやり方で `RETIRED_QUESTION_IDS` を `["q99"]` にする | 終了コード 0 | node |
| `git diff main -- index.html` | 差分なし | git |
| PR の Checks | `check-questions` のジョブが成功 | GitHub |

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・保存データの形の変更が必要になったら、
実装を止めて `docs/questions/005-<件名>.md` に書くこと。

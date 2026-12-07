# 004: 内蔵問題の修正・追加・削除を、学習履歴を消さずに反映する

- 状態: PR #15
- ブランチ: `feat/004-question-data-update`
- 関連: `claude向け引継ぎ資料.md`（「問題データ構造」「localStorage キー設計」）

## 目的

リポジトリで内蔵問題（Part 5 本編・Extra・Part 6/7）を直したり足したり外したりしたとき、次にアプリを開いた端末へ確実に反映する。
回答履歴・AI チャット・自分で追加した問題は消さない。正解や選択肢を変えた問題だけは、古い回答を外して解き直せるようにする。

## 背景

- Part 5 本編の内蔵問題は `DEFAULT_QUESTIONS`（`q1`〜`q15`）。初回に `toeic_p5_byok_questions_v1` へデッキごと保存され、以後は保存したデッキを使う。
- 起動時の `mergeDefaultQuestions(savedList)` は、(1) 保存デッキに無い内蔵問題を末尾に足す、(2) 類題の `translation` / `optionTranslations` が無ければ補う、の 2 つだけをする。**問題文・選択肢・正解・解説を直しても、一度開いた端末には古い内容が残る。** 内蔵問題を外しても、保存デッキから消えない。
- Extra（`EXTRA_P5_QUESTIONS`、`x01`〜）と Part 6/7（`PART6_SETS` / `PART7_SETS`、小問 ID は `p6_s1_q1` など）は毎回コードから読むので、内容の修正はすでに反映される。ただし正解や選択肢を変えたとき、保存済みの回答（`selected` の番号・`isCorrect`）が新しい内容と食い違う。
- 回答の保存先:
  - 本編と Part 6/7: `toeic_p5_byok_progress_v1` の `answers[id] = { selected, isCorrect, timeMs }`（`selectOption` 付近と Part 6/7 の回答処理）
  - Extra: `toeic_p5_byok_extra_progress_v1` の `answers[id] = { selected, isCorrect, hintUsed }`。読み込みは `normalizeExtraProgress()` が項目を選んで作り直す。
- 「この問題を解き直す」は、その問題の回答だけを `delete` し、累計（`totalAnswered` など）は減らさない。古い回答を外すときもこれと同じ扱いにする。
- 「問題を追加する」（JSON 貼り付け）で足した問題は `id: custom_<時刻>_<番号>` で、保存デッキの先頭に入る。
- バックアップの復元 `importBackupJson()` は `data.questions` をそのまま `questions` に入れて保存する。
- localStorage のキー名は変えない（引継ぎ資料 4 章）。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | `mergeDefaultQuestions()` の拡張、`RETIRED_QUESTION_IDS` の追加、回答への `rev` の記録、古い回答を外す処理、更新の通知 |
| `claude向け引継ぎ資料.md` | 「問題を直す・足す・外すときの決まり」を足し、`mergeDefaultQuestions()` の説明と 5 章の記述を新しい挙動に直す |

## やること

1. **問題に版番号 `rev` を持てるようにする。** 内蔵問題（本編・Extra・Part 6/7 の小問）は、任意の整数 `rev` を持てる。無いときは `1` とみなす。今ある問題には `rev` を書き足さない。
2. **内蔵問題は、保存デッキの中身をコードの内容で置き換える。** `mergeDefaultQuestions(savedList)` を次のように直す。
   - 保存デッキの各問題について、`id` が `DEFAULT_QUESTIONS` にあれば、その要素を `DEFAULT_QUESTIONS` の問題オブジェクトに置き換える（項目を混ぜず、まるごと置き換える）。並び順は保存デッキのまま。
   - `id` が `RETIRED_QUESTION_IDS`（下の 3）にある問題は、保存デッキから外す。
   - それ以外（`custom_*` など）はそのまま残す。
   - 保存デッキに無い内蔵問題は、今までどおり末尾に足す（`RETIRED_QUESTION_IDS` にあるものは足さない）。
   - 結果が保存デッキと違うとき（`JSON.stringify` で比べる）だけ `toeic_p5_byok_questions_v1` に書き戻す。
   - 類題訳を補う今の処理は、まるごと置き換えに含まれるので消してよい。
3. **外した内蔵問題の一覧を置く。** `DEFAULT_QUESTIONS` の近くに `const RETIRED_QUESTION_IDS = [];` を置き、「内蔵問題を外すときは、ここに ID を足す。ID は使い回さない」と注記する。今は空。
4. **回答に `rev` を記録する。** 本編・Part 6/7・Extra で回答を保存するとき、記録に `rev: <その問題の rev（無ければ 1）>` を足す。`normalizeExtraProgress()` は `rev` を残す（整数でなければ捨て、`1` とみなす）。
5. **版の合わない回答を外す。** 次の関数を 1 つ作り、起動時（読み込みの後、最初の描画の前）とバックアップの復元後に呼ぶ。
   - 現在の問題（`questions`、`EXTRA_P5_QUESTIONS`、`PART6_SETS` / `PART7_SETS` の小問）を `id → rev` の表にする。
   - `progress.answers` と `extraProgress.answers` の各記録で、`id` が表にあり、記録の `rev`（無ければ 1）が問題の `rev` と違うものを `delete` する。累計は減らさない。
   - `id` が表に無い記録（外した問題・消した追加問題など）は触らない。
   - 1 件でも外したら保存し、外した件数を返す。
6. **バックアップの復元でも同じにする。** `importBackupJson()` で `data.questions` を入れるとき、`mergeDefaultQuestions(data.questions)` を通してから保存する。そのあと 5 を呼ぶ。
7. **更新を知らせる。** 起動時に 2 で内蔵問題の中身が 1 問以上変わったか、5 で回答を 1 件以上外したら、トースト（既存の `showToast`）を 1 回出す。
   - 文言: 回答を外したときは `内蔵問題を更新しました（解き直しになった問題: N問）`、外していないときは `内蔵問題を更新しました`。
   - 初回起動（保存デッキが無い）では出さない。何も変わらないときも出さない。
8. **引継ぎ資料を直す。** 「問題を直す・足す・外すときの決まり」を足す。
   - 文言・解説・訳の修正 → その場で直すだけ。
   - 選択肢・正解を変える → その問題の `rev` を 1 上げる（書いていなければ `rev: 2` を足す）。その問題の回答だけが外れ、解き直しになる。
   - 問題を足す → 新しい ID で足す。
   - 内蔵問題を外す（本編）→ `DEFAULT_QUESTIONS` から消し、`RETIRED_QUESTION_IDS` に ID を足す。
   - ID は使い回さない。

## やらないこと

- localStorage のキー名を変えない。新しいキーを足さない。
- 問題データを別ファイル（JSON の取得など）に分けない。`index.html` 1 枚のまま。
- 既存の問題の内容を直さない。既存の問題に `rev` を書き足さない。
- AI チャット履歴（`toeic_p5_byok_chats_v1`）は、版が変わっても消さない。
- 累計（`totalAnswered` / `totalCorrect` / `totalTimeMs`）を減らさない、作り直さない。
- 自分で追加した問題（`custom_*`）の中身を変えない、外さない。
- 「デフォルト問題に戻す」ボタン（`btn-restore-default-deck`）の挙動は変えない。
- AI による問題の生成は、この仕様に含めない。
- テストを通すために `rev` の比較や置き換えを止める、テストを消す・飛ばす、ことはしない。

## 受入条件

- [ ] 保存デッキの内蔵問題の中身が古いとき、起動後の `questions` と `toeic_p5_byok_questions_v1` の該当問題が `DEFAULT_QUESTIONS` と同じ内容になる。並び順は保存デッキのまま
- [ ] 保存デッキの `custom_*` の問題は、中身も位置もそのまま残る
- [ ] 保存デッキに無い内蔵問題は末尾に足される
- [ ] `RETIRED_QUESTION_IDS` に入れた ID の問題は保存デッキから外れ、末尾にも足されない。その ID の回答記録は残る
- [ ] 本編・Part 6/7・Extra で回答した記録に、その問題の `rev`（無ければ 1）が入る
- [ ] 問題の `rev` が記録の `rev`（無ければ 1）と違う回答は、起動時に外れて未解答として表示される。累計は減らない。同じものは残る
- [ ] Extra の記録で `rev` が残る（`normalizeExtraProgress()` を通っても消えない）
- [ ] バックアップの復元でも、内蔵問題の置き換え・外した問題の除去・版の合わない回答の除去が起きる
- [ ] 内蔵問題が変わった・回答を外したときだけトーストが出る。文言は「やること」7 のとおり。初回起動と変化なしでは出ない
- [ ] 今の内蔵データ（`rev` なし）で、今ある回答記録（`rev` なし）は 1 件も外れない
- [ ] AI チャット履歴は変わらない
- [ ] 001〜003 の挙動（回答状態の復元・番号ストリップ・解き直し・Extra のヒントと日本語訳・バックアップ）が今までどおり
- [ ] ブラウザのコンソールにエラーが出ない
- [ ] `claude向け引継ぎ資料.md` に「問題を直す・足す・外すときの決まり」があり、`mergeDefaultQuestions()` の説明が新しい挙動になっている

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 古い保存デッキ | 内蔵問題の中身がコードの内容になる |
| 追加問題 | そのまま残る |
| 外した問題 | デッキから消え、回答記録は残る |
| `rev` を上げた問題 | 回答が外れて解き直しになり、累計は変わらない |
| `rev` が同じ問題 | 回答が残り、回答済みとして表示される |
| バックアップ復元 | 起動時と同じ整え方がされる |
| 通知 | 変化があるときだけ 1 回 |

## 機械で確かめる操作

Playwright（Chromium）で `index.html` を `file://` で開いて確かめる。結果（各行の合否）を PR の本文に書く。
各操作は、`localStorage.clear()` → 下の「用意」を `localStorage` に入れる → 読み込み直す、の順で行う。

`rev` と `RETIRED_QUESTION_IDS` を変えた場合は、**テストの中で一時フォルダに `index.html` の写しを作り、文字列を置き換えて開く**（リポジトリの `index.html` は変えない）。置き換えは次の 2 つ。
- 写し R: `id: "q2",` を `id: "q2", rev: 2,` に、`id: "p6_s1_q1",` を `id: "p6_s1_q1", rev: 2,` に、`"id": "x01",` を `"id": "x01", "rev": 2,` に置き換える。
- 写し T: `const RETIRED_QUESTION_IDS = [];` を `const RETIRED_QUESTION_IDS = ["q3"];` に置き換える。

用意 A（古いデッキ）: `toeic_p5_byok_questions_v1` に、`DEFAULT_QUESTIONS` を `JSON.stringify` したものから `q1` の `question` を `"OLD TEXT _______."`、`q2` の `answer` を `3` に変え、`q15` を除き、先頭に追加問題 `{ id: "custom_1_0", category: "AI生成問題", question: "Custom _______ test.", options: ["a","b","c","d"], answer: 0, corePoint: "x", slashReading: { en: "x", ja: "x" }, optionAnalysis: [], miniQuiz: null }` を置いた配列を入れる（`DEFAULT_QUESTIONS` はページ内の `window` から読めなければ、一度開いて `localStorage` に保存されたデッキを取ってから作る）。

用意 B（回答あり）: 用意 A に加えて、`toeic_p5_byok_progress_v1` に `{ answers: { q1: { selected: 1, isCorrect: true, timeMs: 1000 }, q2: { selected: 1, isCorrect: true, timeMs: 1000 }, p6_s1_q1: { selected: 0, isCorrect: false, timeMs: 1000 } }, totalAnswered: 3, totalCorrect: 2, totalTimeMs: 3000 }`、`toeic_p5_byok_extra_progress_v1` に `{ answers: { x01: { selected: 0, isCorrect: true, hintUsed: false }, x02: { selected: 0, isCorrect: false, hintUsed: true } } }`、`toeic_p5_byok_chats_v1` に `{ q2: [ { role: "user", text: "hi" } ] }` を入れる。

| 操作 | 判定 | 手段 |
|---|---|---|
| 用意なしで開く | トーストが出ない。`toeic_p5_byok_questions_v1` の長さが 15 | E2E |
| 用意 A で開く | 保存デッキの先頭が `custom_1_0`、続いて `q1`〜`q14`、最後が `q15`。`q1` の `question` が `The regulatory agency demanded that all safety inspection logs _______ archived electronically for at least five years.`、`q2` の `answer` が `DEFAULT_QUESTIONS` の値。トーストに `内蔵問題を更新しました` を含み、`解き直し` を含まない | E2E |
| 用意 A で開いたあと、もう一度読み込み直す（`localStorage` はそのまま） | トーストが出ない。保存デッキが変わらない | E2E |
| 用意 B で開く（元の `index.html`） | `progress.answers` の `q1`・`q2`・`p6_s1_q1` と Extra の `x01`・`x02` がすべて残る。`totalAnswered` が 3 | E2E |
| 用意 B で写し R を開く | `toeic_p5_byok_progress_v1` の `answers` に `q2` と `p6_s1_q1` が無く、`q1` は残る。`totalAnswered` が 3、`totalCorrect` が 2。Extra の `answers` に `x01` が無く、`x02` は残る。トーストに `解き直しになった問題: 3問` を含む。`toeic_p5_byok_chats_v1` が用意のまま | E2E |
| 写し R で、番号ストリップから `q2` を開く | 未解答の表示（状態ピルが「未解答」）で、選択肢を押せる | E2E |
| 写し R で `q2` に答える | `progress.answers.q2.rev` が 2。読み込み直しても `q2` の回答が残る | E2E |
| 写し R で Extra の `x01` に答える | `toeic_p5_byok_extra_progress_v1` の `x01.rev` が 2。読み込み直しても残る | E2E |
| 元の `index.html` で `q3` に答える | `progress.answers.q3.rev` が 1 | E2E |
| 用意 B で `q3` の回答を足してから写し T を開く | 保存デッキに `q3` が無い。`progress.answers.q3` は残る | E2E |
| 写し R で、用意 B の内容（questions・progress・extraProgress）をバックアップ JSON にしてファイル選択から復元する | 復元後の `toeic_p5_byok_questions_v1` で `q1` の `question` が今の内容、`custom_1_0` が残る。`progress.answers` に `q2` が無い | E2E |
| すべての操作の間 | `pageerror` と `console` の `error` が 0 件 | E2E |

注: `cdn.tailwindcss.com` に届かない環境では Tailwind の見た目は付かないが、上の判定はそのまま確かめられる。

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・保存データの形の変更（この仕様に書いた `rev` の追加を除く）が必要になったら、
実装を止めて `docs/questions/004-<件名>.md` に書くこと。

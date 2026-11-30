# 001: Part 5 の回答済み問題を記憶どおりに表示する

- 状態: PR #4
- ブランチ: `feat/001-p5-answered-state`
- 関連: なし（背景はこの仕様の「背景」に書く）

## 目的

Part 5 で一度答えた問題に戻ったとき、前回の回答（選んだ選択肢・正誤・解説）をそのまま表示し、未解答の問題と見た目で区別できるようにする。
あわせて、Part 5 の全問題の回答状態を一覧で見られる番号ストリップを足す。

## 背景

- アプリは `index.html` 1 ファイルだけ（Tailwind CDN＋インライン JS、ビルドなし）。この形は崩さない。
- 回答はすでに `localStorage` の `toeic_p5_byok_progress_v1` に保存されている。
  `progress = { answers: { [questionId]: { selected, isCorrect, timeMs } }, totalAnswered, totalCorrect, totalTimeMs }`（`index.html` の `let progress = …` 付近、`saveProgress()`）。
  **データの形もキー名も変えない。** 保存の仕組みは足さなくてよい。
- Part 6/7 は `renderCurrentPassageSet()` がすでに `progress.answers` を見て、解答済みの設問を「✓ 正解 / ✕ 不正解 / 未解答」のピル・正誤の色・解説つきで描き直している。Part 5 もこれと同じ考え方にそろえる。
- **Part 5 の問題点（今回直すもの）:**
  1. `renderCurrentQuestion()` は `progress.answers` を見ない。解答済みの問題に戻ると未解答のように表示され、解説も隠れる。
  2. その状態でもう一度答えると `handleAnswer()` が `progress.answers[q.id]` を上書きし、`totalAnswered` などを二重に数える。
  3. 「未解答」フィルターで答えたあと「次へ」（`goNext()`）を押すと、答えた問題が一覧から抜けて添字がずれるため、1 問飛ばされる。
- 回答後の表示（選択肢の色付け・正誤バナー・解答時間・核心解説・スラッシュリーディング・選択肢分析・類題・スマホの固定ジャンプバー・`updateSpoilerBadge()`）は、いま `handleAnswer()` の中にまとめて書かれている。
- AI チューターのネタバレ防止は `isAnsweredCurrent` を見ている（`getActiveAiContext()` の `allSolved`、`buildSystemPrompt` 付近）。キーボード操作（A–D / 1–4 で解答、Enter で次へ）も `isAnsweredCurrent` を見ている。
- 配色は monolith の決まりに従う。`tailwind.config` で `white / slate / indigo / emerald / rose / amber` を `--c-*` 変数に読み替えているので、**この 6 系統のクラスだけを使い、色の値（`#xxx`・`rgb()`）を直書きしない。** 文字は 11px 以上（`text-[11px]` 以上）。暗い表示は OS 設定に追従し、同じクラスで自動的に切り替わる。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | Part 5 の描画（`renderCurrentQuestion` / `handleAnswer`）、ナビゲーション（`goNext` / `goPrev`）、Part 5 ビューの HTML（状態ピル・番号ストリップ・解き直すボタン）、イベント登録（`init` 内） |
| `claude向け引継ぎ資料.md` | 「現在の実装仕様」の Part 5 の説明に、回答状態の復元・番号ストリップ・解き直すボタンを数行で追記 |

## やること

1. **回答後の表示を関数に切り出す。**
   `handleAnswer()` の「回答後の画面を描く部分」を `renderAnsweredState(q, rec)`（`rec` は `progress.answers[q.id]` と同じ形）に移す。
   `handleAnswer()` は「`progress` を更新して保存 → `renderAnsweredState()` を呼ぶ」だけにする。解答時間の表示は `rec.timeMs` から作る。
2. **戻ったときに復元する。**
   `renderCurrentQuestion()` で、`progress.answers[q.id]` があれば:
   - タイマーを動かさない（`startTimer()` を呼ばず、`stopTimer()` を呼ぶ）
   - `isAnsweredCurrent = true`、`currentSelectedOption = rec.selected`
   - `renderAnsweredState(q, rec)` で、選択肢の色付け・正誤バナー・解説パネル・類題・スマホの固定ジャンプバーを、答えた直後と同じ見た目で出す
   - `renderChatForQuestion()` は `isAnsweredCurrent` を決めた**あと**に呼ぶ（AI のネタバレ防止が「解説モード」になるように）
   無ければ、今までどおり未解答の表示にする。
3. **二重記録を防ぐ。** `handleAnswer()` の先頭で、`progress.answers[q.id]` がすでにあれば何もせず戻る（Part 6/7 の `handlePassageAnswer` と同じ）。
4. **問題カードに状態ピルを出す。** `#question-category` の隣に `id="p5-answer-status"` の要素を置き、Part 6/7 の `statusPill` と同じクラス・文言で出す。
   - 正解: `✓ 正解`（emerald）/ 不正解: `✕ 不正解`（rose）/ 未解答: `未解答`（slate）
   - 要素に `data-state="correct" | "wrong" | "unanswered"` を付ける。答えた直後にも更新する。
5. **番号ストリップを足す。** Part 5 のフィルター行の下（`#p5-mobile-sticky-bar` より上）に `id="p5-question-strip"` を置き、`questions` の全問を**フィルターに関係なく元の順番で**、番号ボタン（`Q1`, `Q2`, …）として並べる。
   - 各ボタン: `data-q-id="<問題ID>"`、`data-state="correct" | "wrong" | "unanswered"`、`aria-label="Q<番号> <正解|不正解|未解答>"`
   - 見た目: 正解は emerald、不正解は rose、未解答は白地＋slate の枠。表示中の問題は `aria-current="true"` を付け、indigo の太い枠（`ring-2 ring-indigo-600` など）で分かるようにする。色だけに頼らず、正解に `✓`・不正解に `✕` を番号の横に添える。
   - 横にはみ出す数になったら横スクロール（`overflow-x-auto`）。スマホで 1 行に収まらなくても崩れないこと。タップしやすいよう高さ 28px 以上。
   - クリックでその問題へ移動する。その問題が今のフィルターの一覧に無ければ、フィルターを `all` に切り替えてから移動する。
   - 描き直しは `renderCurrentQuestion()` と `updateStatsAndFiltersUI()` の流れで行い、答えた直後・フィルター切替・解き直し・データ復元（`importBackupJson` 系）・全リセット（`btn-reset-all-progress`）・初期 15 問に戻す、のあとに最新の状態になっていること。
6. **解き直すボタンを足す。** 解説パネル（`#explanation-panel`）の下部に `id="btn-p5-retry"`、文言「この問題を解き直す」のボタンを置く（見た目は Part 6/7 の `#btn-passage-reset-set` にそろえる）。
   - 押すと `delete progress.answers[q.id]` → `saveProgress()` → `updateStatsAndFiltersUI()` → 未解答として描き直し（タイマー再開）→ トースト「この問題の解答状態をリセットしました」。
   - `totalAnswered / totalCorrect / totalTimeMs` は**減らさない**（Part 6/7 の解き直しと同じ。累計は「これまでに解いた回数」として扱う）。
7. **「未解答」フィルターでの 1 問飛ばしを直す。** `goNext()` / `goPrev()` は「今表示している問題の ID」を基準に次・前を決める。
   今の問題が一覧から消えている（答えて「未解答」から外れた）ときは、`goNext()` は同じ添字の問題（＝もともと次だった問題）を、`goPrev()` は 1 つ前の問題を出す。一覧の端では今までどおり先頭・末尾へ回り込む。一覧が空なら空の表示。
8. `claude向け引継ぎ資料.md` の Part 5 の説明に、上の 2・4・5・6 を短く追記する。

## やらないこと

- `localStorage` のキー名・`progress` のデータの形・バックアップ JSON の形を変えない。新しいキーを足さない。
- 類題（miniQuiz）の回答は保存しない。復元したときの類題は、今までどおり未回答の状態で出す。
- Part 6/7 の画面・処理は変えない（すでに回答状態を復元している）。共通の部品に手を入れる必要が出たら、Part 6/7 の見た目と動きが変わらないことを確かめる。
- 累計（正答率・平均秒数）の計算方法を変えない。
- 色の値を直書きしない。新しい色系統（`green`・`red` など 6 系統以外）を使わない。`<style>` の monolith の区画（tokens.css を貼った部分）を書き換えない。
- ファイルを分けない・ビルドツールや `package.json` を足さない・CDN を増やさない。
- AI モデル名（`gemini-4-hydrogen`）・API キーの扱いに触れない。
- 既存の機能（フィルター・キーボード操作・テキスト選択からの「AIに聞く」・スマホ下部タブ・コピー・データ管理）を消したり止めたりしない。

## 受入条件

- [ ] Part 5 で答えた問題に「次へ」「前へ」・番号ストリップ・再読み込みのどれで戻っても、選んだ選択肢（不正解なら rose、正解の選択肢は emerald）・正誤バナー・解答時間・解説パネルが、答えた直後と同じに表示される
- [ ] 復元した問題では選択肢ボタンがすべて `disabled` で、クリックしても A–D / 1–4 キーを押しても `progress` が変わらない（`totalAnswered` が増えない）
- [ ] 復元した問題ではタイマーが動かず、Enter で次の問題へ進む
- [ ] 復元した問題では AI チューターのバッジが「解説モード」になる
- [ ] `#p5-answer-status` が、正解・不正解・未解答に応じて `data-state` と文言（`✓ 正解` / `✕ 不正解` / `未解答`）を出し、答えた直後にも切り替わる
- [ ] `#p5-question-strip` に `questions.length` 個のボタンがあり、各ボタンの `data-state` が `progress.answers` と一致する。フィルターを「未解答」「要復習」にしても個数は変わらない
- [ ] 表示中の問題のボタンだけに `aria-current="true"` が付く
- [ ] 番号ストリップのボタンを押すとその問題へ移動する。今のフィルターに無い問題なら、フィルターが「すべて」に切り替わってから移動する
- [ ] 「この問題を解き直す」を押すと、その問題が未解答の表示に戻り（タイマー再開・解説非表示・ピルとストリップが「未解答」）、もう一度答えられる。`progress.answers` からその ID だけが消え、累計は減らない
- [ ] 「未解答」フィルターで問題を答えて「次へ」を押すと、もともと次だった問題が出る（1 問飛ばない）
- [ ] 既存の保存データ（このタスク前に作られた `toeic_p5_byok_progress_v1`）をそのまま読み込んで、上の表示が正しく出る
- [ ] 追加・変更した部分に色の値（`#` で始まる 3〜8 桁の 16 進・`rgb(`・`hsl(`）の直書きがなく、使った色クラスは `white / slate / indigo / emerald / rose / amber` だけ
- [ ] Part 6/7 の表示・解答・解き直しが変更前と同じに動く
- [ ] ブラウザのコンソールにエラーが出ない
- [ ] `claude向け引継ぎ資料.md` に追記がある

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 正解した問題に戻る | 正解の選択肢が emerald、バナー「正解！」、解説・類題が表示、ピル `✓ 正解` |
| 不正解の問題に戻る | 選んだ選択肢が rose、正解が emerald、バナー「不正解 — 正解は…」、ピル `✕ 不正解` |
| 再読み込み後 | 上の 2 つが再読み込み後も同じ |
| 復元した問題で再回答を試す | クリック・キーとも反応せず、累計が変わらない |
| 解き直す | 未解答に戻り再回答でき、新しい回答が保存される。累計は減らず、再回答で 1 増える |
| 番号ストリップ | 全問並ぶ・状態の色と ✓/✕・表示中の枠・クリックで移動・フィルター外なら「すべて」へ |
| 未解答フィルターで次へ | 1 問飛ばない。最後の未解答を答えたあと次へ → 空の表示 |
| 暗い表示（OS をダーク） | ピル・ストリップ・ボタンが読める（人の目で確認） |
| スマホ幅（390px） | ストリップが横スクロールし、レイアウトが崩れない |
| Part 6/7 | 変更前と同じ |

## 機械で確かめる操作

Playwright（Chromium）で `index.html` を `file://` で開いて確かめる。スクリプトはリポジトリに入れなくてよい（入れる場合も `package.json` は足さない）。結果（各行の合否）を PR の本文に書く。
各操作の前に `localStorage.clear()` してから読み込み直す（初期 15 問・回答なしの状態）。

| 操作 | 判定 | 手段 |
|---|---|---|
| Q1 で正解の選択肢を押す → 「次へ」→「前へ」 | `#p5-answer-status[data-state="correct"]`、`#options-grid .option-btn` が 4 つとも `disabled`、`#explanation-panel` が `hidden` クラスを持たない | E2E |
| 上のあとページを再読み込み | 同じ判定がそのまま成り立つ。`#p5-question-strip [data-q-id="q1"]` の `data-state` が `correct` | E2E |
| Q2 で不正解の選択肢を押す → 再読み込み → Q2 へ移動 | `#p5-answer-status[data-state="wrong"]`、ストリップの `q2` が `wrong` | E2E |
| 復元した Q1 で `a`〜`d` と `1`〜`4` のキーを押す | `JSON.parse(localStorage.toeic_p5_byok_progress_v1).totalAnswered` が押す前と同じ | E2E |
| 復元した Q1 で Enter | `#question-counter` が `Q 2 / 15` | E2E |
| 復元した Q1 の AI バッジ | `#ai-spoiler-badge` の文字が `解説モード` | E2E |
| Q1 で「この問題を解き直す」 | `progress.answers.q1` が無い、`totalAnswered` は押す前と同じ、`#p5-answer-status[data-state="unanswered"]`、選択肢が `disabled` でない、`#explanation-panel` が `hidden` | E2E |
| 解き直したあと Q1 をもう一度答える | `totalAnswered` が 1 増え、`progress.answers.q1` がある | E2E |
| ストリップのボタン数 | `#p5-question-strip [data-q-id]` が 15 個。フィルター「未解答」「要復習」でも 15 個 | E2E |
| ストリップの現在位置 | `[aria-current="true"]` がちょうど 1 個で、その `data-q-id` が表示中の問題 | E2E |
| 「要復習」フィルター中にストリップで未解答の Q5 を押す | `[data-filter="all"]` が `bg-indigo-600` クラスを持ち、`#question-id-badge` が `Q5` | E2E |
| 「未解答」フィルターで Q1 を答えて「次へ」 | `#question-id-badge` が `Q2`（`Q3` ではない） | E2E |
| 「未解答」フィルターで 15 問すべて答えたあと「次へ」 | `#empty-state` が `hidden` を持たない | E2E |
| 事前に `toeic_p5_byok_progress_v1` へ `{"answers":{"q3":{"selected":0,"isCorrect":false,"timeMs":5000}},"totalAnswered":1,"totalCorrect":0,"totalTimeMs":5000}` を入れて読み込み → Q3 へ | `#p5-answer-status[data-state="wrong"]`、ストリップの `q3` が `wrong` | E2E |
| Part 6 タブ → 設問を 1 つ答える → 「このセットを解き直す」 | 答えた設問に `✓ 正解` か `✕ 不正解` が出て、解き直しで `未解答` に戻る | E2E |
| すべての操作の間 | `page.on('pageerror')` と `console` の `error` が 0 件 | E2E |
| `git diff main -- index.html` の追加行 | `#[0-9a-fA-F]{3,8}\b`・`rgb(`・`hsl(` に当たる行が無い（問題データ内の SVG を除く） | grep |

注: クラウドなど `cdn.tailwindcss.com` に届かない環境では、Tailwind の見た目は付かないが、上の判定（属性・クラス名・`localStorage`）はそのまま確かめられる。

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・保存データの形の変更が必要になったら、
実装を止めて `docs/questions/001-<件名>.md` に書くこと。

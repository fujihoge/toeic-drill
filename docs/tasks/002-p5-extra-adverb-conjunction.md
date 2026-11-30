# 002: Part 5 に副詞・接続詞の Extra ドリルを足す

- 状態: PR #7
- ブランチ: `feat/002-p5-extra-adverb-conjunction`
- 関連: `docs/tasks/001-p5-answered-state.md`（回答状態の復元・番号ストリップ・解き直す。この仕様はその仕組みをまねる）、問題データ `docs/tasks/data/002-extra-questions.json`

## 目的

Part 5 で、副詞・接続詞（接続副詞・前置詞との区別を含む）を知らないことによる不正解が多い。
これらの語を覚えるための穴埋めドリル「Extra」を Part 5 の中に足す。日本語訳を見て文の意味をつかみ、空所に入る語を選び、迷ったらヒントを見る。
本編の Part 5 と同じく「すべて / 未解答 / 要復習」で切り替えられるようにする。

## 背景

- **前提: PR #4（タスク 001）が main にマージされていること。** この仕様は、001 で入った `renderP5AnswerStatus()`・`renderP5QuestionStrip()`・`#p5-question-strip`・`#btn-p5-retry`・`currentQuestionId` を基準に書いている。マージ前の main には無い。
- アプリは `index.html` 1 ファイルだけ（Tailwind CDN＋インライン JS、ビルドなし）。この形は崩さない。
- 本編 Part 5 の組み込み 15 問（`DEFAULT_QUESTIONS`）のうち、接続詞・前置詞の区別が問われるもの（q2 If/Had、q6 Once、q12 Notwithstanding と Even though / Whereas / Provided that、q15 as soon as）が 4 問あり、他の問題の誤答の選択肢にも接続詞が多い。純粋な副詞の問題は無い。
- 本編 Part 5 の画面は `#part5-view` の中にある（フィルター行・番号ストリップ・スマホ固定ジャンプバー・問題カード・解説パネル）。表示の切り替えは `activePart`（`part5 | part6 | part7`）と `switchPart()` / `renderCurrentView()`。
- 本編の回答は `localStorage` の `toeic_p5_byok_progress_v1` に `{ answers, totalAnswered, totalCorrect, totalTimeMs }` で保存され、`answers` は `questions` の ID で引く。ヘッダーの正答率・平均秒数はこの累計から出す。
- キーボード操作は `document.addEventListener('keydown', …)`（`init()` の末尾付近）で、`activePart === 'part5'` のとき A–D / 1–4 で `handleAnswer()`、解答後の Enter で `goNext()`。
- AI チューターの対象は `getActiveAiContext()` が決め、`buildSystemPrompt(ctx)`・ネタバレ防止バッジ（`ctx.type === 'part5'` で文言を分けている箇所）・送信処理（`ctx.type === 'part5'` を見ている箇所）が `ctx.type` を見ている。会話は `chatHistories[threadId]` に入る。
- バックアップは `exportBackupJson()` / `importBackupJson()`。全回答リセットは `#btn-reset-all-progress`。
- 配色は monolith の決まりに従う。`tailwind.config` で `white / slate / indigo / emerald / rose / amber` を `--c-*` 変数に読み替えているので、**この 6 系統のクラスだけを使い、色の値（`#xxx`・`rgb()`）を直書きしない。** 文字は 11px 以上。暗い表示は OS 設定に追従し、同じクラスで自動的に切り替わる。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | Extra の問題データ（定数）、Part 5 ビューの切替スイッチと Extra の HTML、Extra の描画・回答・ナビゲーション・保存、キーボード操作、AI チューターの対象、バックアップ・全リセット |
| `claude向け引継ぎ資料.md` | 「現在の実装仕様」に Extra の説明（画面・保存キー・データの追加方法）を数行で追記 |

`docs/tasks/data/002-extra-questions.json` は**読むだけ**で変えない。

## やること

1. **問題データを入れる。** `docs/tasks/data/002-extra-questions.json` の配列を、`DEFAULT_QUESTIONS` の近くに `const EXTRA_P5_QUESTIONS = [ … ];` として**中身を変えずに**貼る（32 問）。
   各問の形: `{ id, type, ja, sentence, options[4], answer, hint, explanation }`。`id` は `x01`〜`x32`、`sentence` の空所は `_______`（下線 7 文字）がちょうど 1 つ。
   本編の `questions` には混ぜない（`LS_QUESTIONS` にも保存しない。データ追加・初期 15 問に戻す・バックアップの `questions` に影響させない）。
2. **保存の仕組みを足す。** 新しいキー `toeic_p5_byok_extra_progress_v1`（定数 `LS_EXTRA_PROGRESS`）に
   `extraProgress = { answers: { [id]: { selected, isCorrect, hintUsed } } }` を保存する。`saveExtraProgress()` を足し、起動時に読み込む（壊れた値・無い場合は `{ answers: {} }`）。
   本編の `progress`（`totalAnswered` などの累計）は**変えない**。ヘッダーの正答率・平均秒数に Extra は数えない。
3. **Part 5 の中に切替スイッチを置く。** `#part5-view` の先頭に `id="p5-mode-switch"` を置き、ボタン 2 つ:
   `data-p5-mode="main"`「本番形式」、`data-p5-mode="extra"`「Extra 副詞・接続詞」。選ばれている方は `bg-indigo-600 text-white` と `aria-pressed="true"`、他方は白地＋slate の枠と `aria-pressed="false"`（Part タブ `.part-tab-btn` の見た目にそろえる）。
   既存の本編の中身（フィルター行〜解説パネル・スマホ固定ジャンプバーまで）を `id="p5-main-view"` で包み、Extra は `id="p5-extra-view"` に作る。切り替えで片方に `hidden` を付ける。
   状態は変数 `p5Mode = 'main' | 'extra'`（初期値 `main`、保存しない）。Part 6/7 に移って戻ってきたときは、直前の `p5Mode` のまま。
4. **Extra の画面を作る**（`#p5-extra-view` の中、上から順に）。
   - フィルター行: `.p5x-filter-btn`（`data-filter="all" | "unanswered" | "mistakes"`）「すべて (`#p5x-count-all`)」「未解答 (`#p5x-count-unanswered`)」「要復習 (`#p5x-count-mistakes`)」。見た目と選択色は本編の `.filter-btn` と同じ（要復習が選ばれたら rose、それ以外は indigo）。右側に前後ボタン `#btn-p5x-prev` / `#btn-p5x-next` と `#p5x-counter`（`X 1 / 32` の形。分母は今のフィルターの件数）。
     要復習 = 回答済みで不正解のもの。未解答 = `extraProgress.answers` に無いもの。
   - 番号ストリップ `#p5x-question-strip`: 本編の `#p5-question-strip` と同じ作り。`EXTRA_P5_QUESTIONS` の全問を**フィルターに関係なく元の順番で**、`X1`〜`X32` のボタンにする。各ボタンに `data-q-id`・`data-state="correct" | "wrong" | "unanswered"`・`aria-label="X<番号> <正解|不正解|未解答>"`、正解は emerald＋`✓`、不正解は rose＋`✕`、表示中は `aria-current="true"` と indigo の太い枠。横スクロール、高さ 28px 以上。押すとその問題へ。今のフィルターに無ければフィルターを `all` にしてから移動。
   - 問題カード（上から）:
     1. 見出し行: `#p5x-type`（`type` の文字。slate のピル）と `#p5x-answer-status`（本編 `#p5-answer-status` と同じ文言・クラス・`data-state`）。
     2. **日本語訳** `#p5x-translation`: `ja` を全文、常に表示する（答える前から見える）。本文より少し小さく、slate の文字。
     3. **英文** `#p5x-sentence`: `sentence` を表示。空所 `_______` は下線つきの空欄として見せる。回答後は空欄に正解の語を入れ、emerald の文字で強調する。HTML はエスケープしてから空所だけ置き換える（`escapeHtml` を使う）。
     4. 選択肢 `#p5x-options` の中に `.p5x-option-btn` を 4 つ（`(A) Although` の形）。本編 `.option-btn` と同じ見た目。回答後はすべて `disabled`、正解は emerald、選んだ不正解は rose。
     5. **ヒント**: ボタン `#btn-p5x-hint`「ヒントを見る」と、最初は `hidden` の `#p5x-hint`（amber の淡い地＋文字。`hint` を表示）。押すと `#p5x-hint` の `hidden` を外し、ボタンの文言を「ヒントを隠す」に変える（もう一度押すと隠す）。ボタンには `aria-expanded` を付ける。問題を移ると隠れた状態に戻る。
        未解答のうちにヒントを開いたら、その問題の「ヒントを使った」印をメモリ上に持ち、回答時に `hintUsed: true` として保存する。
     6. 回答後に出すもの: 正誤バナー `#p5x-result`（`data-state="correct" | "wrong"`、正解は「正解！」、不正解は「不正解 — 正解は (X) 語」。`hintUsed` なら末尾に「（ヒントあり）」）、解説 `#p5x-explanation`（`explanation`）、「次へ」ボタン `#btn-p5x-next-after`、「この問題を解き直す」ボタン `#btn-p5x-retry`（見た目は本編の `#btn-p5-retry` にそろえる）。未解答の間はすべて `hidden`。
   - 空の表示 `#p5x-empty-state`: 今のフィルターに問題が無いとき、問題カードの代わりに出す（例:「未解答の問題はありません」「要復習の問題はありません」）。
5. **回答・復元・解き直し**（本編 001 と同じ考え方）。
   - 回答 `handleExtraAnswer(idx)`: すでに `extraProgress.answers[id]` があれば何もしない。無ければ `{ selected: idx, isCorrect: idx === answer, hintUsed }` を保存し、回答後の表示に切り替え、カウント・ストリップを更新する。
   - 戻ったとき・再読み込みのとき: 回答済みなら、回答直後と同じ表示（選択肢の色・`disabled`・空欄に正解・バナー・解説・ボタン）で出す。
   - 解き直す: `delete extraProgress.answers[id]` → 保存 → 未解答として描き直し → トースト「この問題の解答状態をリセットしました」。
   - 前へ・次へは「今表示している問題の ID」を基準に決める（001 の `goNext` / `goPrev` と同じ。未解答フィルターで答えて次へを押しても 1 問飛ばない。端では回り込む。一覧が空なら空の表示）。
6. **タイマー。** Extra は時間を計らない。Extra を表示するときは `stopTimer()` を呼び、`#timer-display` を `--` にする。本番形式に戻ったら、今までどおり `renderCurrentQuestion()` に任せる。
7. **キーボード操作。** `activePart === 'part5'` かつ `p5Mode === 'extra'` のとき: 未解答なら A–D / 1–4 で `handleExtraAnswer`、H でヒントの開閉、回答済みなら Enter で次へ。このとき本編の `handleAnswer()` / `goNext()` は呼ばない。入力欄にフォーカスがあるとき・モーダルが開いているときに反応しないのは今までどおり。
8. **AI チューター。** Extra 表示中は、表示中の Extra の問題を対象にする。
   - `getActiveAiContext()`: `{ type: 'part5extra', threadId: <id>, label: 'Extra X<番号>', data: <問題>, allSolved: <回答済みか> }` を返す。
   - `buildSystemPrompt(ctx)`: `part5extra` 用に、日本語訳・英文・選択肢・正解・ヒント・解説を渡す。ネタバレ防止は本編 Part 5 と同じ書き方（未回答なら正解を直接言わない、回答済みなら解説してよい）。
   - `ctx.type === 'part5'` で分けている箇所（バッジの文言・送信処理・クイックチップ）では、`part5extra` を `part5` と同じ扱いにする。
   - 本番形式とExtraを切り替えたら、チャット欄をその対象の会話に描き直す（`renderChatForQuestion()` 相当）。
9. **バックアップ・リセット。**
   - `exportBackupJson()` の出力に `extraProgress` を足す（API キーは今までどおり入れない）。
   - `importBackupJson()` は `data.extraProgress` がオブジェクトなら `{ answers: data.extraProgress.answers || {} }` として取り込んで保存する。無い（古いバックアップ）なら今の `extraProgress` をそのまま残す。
   - `#btn-reset-all-progress` は Extra の回答も消す（`extraProgress = { answers: {} }` を保存）。「初期 15 問に戻す」は Extra に触れない。
   - いずれのあとも、Extra のカウント・ストリップ・表示中の問題を最新にする。
10. `claude向け引継ぎ資料.md` に、Extra の画面・保存キー `toeic_p5_byok_extra_progress_v1`・問題を足すときは `EXTRA_P5_QUESTIONS` に同じ形で足すこと、を短く追記する。

## やらないこと

- 既存の `localStorage` キーの名前・`progress` の形・`questions` の形を変えない。足すキーは `toeic_p5_byok_extra_progress_v1` の 1 つだけ。
- 問題データ（`002-extra-questions.json` の中身）を書き換えない・足さない・減らさない・並べ替えない。誤りに気づいたら直さずに PR 本文に書く。
- Extra の回答を本編の累計（`totalAnswered` / `totalCorrect` / `totalTimeMs`）・正答率・平均秒数・本編のフィルター件数・Part タブの件数に入れない。
- Extra の問題を「データ追加（JSON 貼り付け）」から足せるようにはしない。種類（`type`）での絞り込みは作らない。
- AI で Extra の問題を作る機能は作らない。
- 本編 Part 5・Part 6/7 の表示と動きを変えない（001 で入った復元・番号ストリップ・解き直しを含む）。
- 色の値を直書きしない。6 系統以外の色クラスを使わない。`<style>` の monolith の区画を書き換えない。
- ファイルを分けない・ビルドツールや `package.json` を足さない・CDN を増やさない。
- AI モデル名（`gemini-4-hydrogen`）・API キーの扱いに触れない。
- 既存の機能（フィルター・キーボード操作・テキスト選択からの「AIに聞く」・スマホ下部タブ・コピー・データ管理）を消したり止めたりしない。
- テストを通すために判定を緩めたり、機械で確かめる操作を省いたりしない。通らないものは通らないと PR 本文に書く。

## 受入条件

- [ ] `EXTRA_P5_QUESTIONS` が `docs/tasks/data/002-extra-questions.json` と同じ中身（32 問、各項目・順番が一致）
- [ ] Part 5 に `#p5-mode-switch` があり、「本番形式」「Extra 副詞・接続詞」で `#p5-main-view` と `#p5-extra-view` が切り替わる。選ばれた方だけ `aria-pressed="true"`
- [ ] Extra の問題カードで、日本語訳 `#p5x-translation` が英文 `#p5x-sentence` より上にあり、答える前から `ja` の全文が見える
- [ ] `#btn-p5x-hint` を押すと `#p5x-hint` に `hint` が出て、もう一度押すと隠れる。問題を移ると隠れた状態に戻る
- [ ] 回答すると、選択肢がすべて `disabled`、正解が emerald・選んだ不正解が rose、空欄に正解の語、バナー・解説・「次へ」「解き直す」が出る。保存値は `{ selected, isCorrect, hintUsed }`
- [ ] ヒントを開いてから答えると `hintUsed: true`、開かずに答えると `false`。`hintUsed` のときバナーに「（ヒントあり）」
- [ ] 回答済みの問題に、前へ・次へ・番号ストリップ・再読み込み・モード切替のどれで戻っても、回答直後と同じ表示になり、もう一度答えられない（クリックでもキーでも保存値が変わらない）
- [ ] フィルター「すべて / 未解答 / 要復習」の件数と一覧が `extraProgress.answers` と一致し、要復習は不正解だけ
- [ ] `#p5x-question-strip` に 32 個のボタンがあり、フィルターを変えても 32 個のまま。`data-state` が保存値と一致し、表示中の 1 個だけ `aria-current="true"`
- [ ] ストリップで今のフィルターに無い問題を押すと、フィルターが「すべて」になってから移動する
- [ ] 解き直すと、その ID だけ `extraProgress.answers` から消え、未解答の表示に戻る
- [ ] 未解答フィルターで答えて次へを押すと、もともと次だった問題が出る（1 問飛ばない）。全部答えたあと次へで `#p5x-empty-state` が出る
- [ ] Extra で答えても、`toeic_p5_byok_progress_v1` の中身・ヘッダーの正答率・本編のフィルター件数が変わらない
- [ ] Extra 表示中はタイマーが止まり `#timer-display` が `--`
- [ ] Extra 表示中の A–D / 1–4 / H / Enter が Extra に効き、本編の回答・移動は起きない
- [ ] Extra 表示中、AI チューターの対象が表示中の Extra の問題になり、未回答なら「ネタバレ防止中」、回答済みなら「解説モード」
- [ ] バックアップに `extraProgress` が入り、API キーは入らない。`extraProgress` 入りのバックアップを読み込むと Extra の回答が戻る。`extraProgress` の無い古いバックアップを読み込んでも Extra の回答は消えない
- [ ] 全回答リセットで Extra の回答も消える。初期 15 問に戻すでは消えない
- [ ] 本編 Part 5（001 の復元・ストリップ・解き直しを含む）と Part 6/7 が変更前と同じに動く
- [ ] 追加・変更した部分に色の値の直書きがなく、色クラスは 6 系統だけ。文字は 11px 以上
- [ ] ブラウザのコンソールにエラーが出ない
- [ ] `claude向け引継ぎ資料.md` に追記がある

## テスト観点

| 観点 | 期待結果 |
|---|---|
| Extra に切り替え | 本番形式が隠れ、X1 が出る。日本語訳が上、英文と選択肢が下 |
| ヒント | 開く・閉じる・問題を移ると閉じる |
| 正解・不正解 | 色・空欄に正解・バナー・解説。ヒントありの表示 |
| 戻る・再読み込み | 回答直後と同じ表示、再回答できない |
| フィルター | 件数と一覧が正しい。要復習は不正解だけ |
| 番号ストリップ | 32 個・状態の色と ✓/✕・表示中の枠・フィルター外なら「すべて」へ |
| 解き直す | 未解答に戻り再回答できる |
| 本編との分離 | 本編の累計・正答率・件数が動かない |
| キーボード | Extra では Extra に効く。本番形式に戻すと本編に効く |
| AI チューター | 対象とバッジが Extra の問題に合う |
| バックアップ・リセット | 書き出し・読み込み（新旧）・全リセット・初期 15 問に戻す |
| 暗い表示（OS をダーク） | 訳・英文・ヒント・ボタンが読める（人の目で確認） |
| スマホ幅（390px） | 切替スイッチ・ストリップ・選択肢が崩れない（人の目で確認＋はみ出しの機械確認） |
| Part 5 本編・Part 6/7 | 変更前と同じ |

## 機械で確かめる操作

Playwright（Chromium）で `index.html` を `file://` で開いて確かめる。スクリプトはリポジトリに入れなくてよい（入れる場合も `package.json` は足さない）。結果（各行の合否）を PR の本文に書く。
各操作の前に `localStorage.clear()` してから読み込み直す（初期状態・回答なし）。「Extra を開く」は `[data-p5-mode="extra"]` を押すこと。
以下、`EP` は `JSON.parse(localStorage.toeic_p5_byok_extra_progress_v1 || '{"answers":{}}')`、`P` は `JSON.parse(localStorage.toeic_p5_byok_progress_v1)` を指す。

| 操作 | 判定 | 手段 |
|---|---|---|
| ページ内の `EXTRA_P5_QUESTIONS` を JSON にしてデータファイルと比べる | `JSON.stringify` が一致（32 件） | E2E |
| Extra を開く | `#p5-main-view` が `hidden` を持ち、`#p5-extra-view` が持たない。`[data-p5-mode="extra"]` が `aria-pressed="true"`。`#p5x-counter` が `X 1 / 32` | E2E |
| Extra を開いた直後の X1 | `#p5x-translation` の文字が x01 の `ja` と一致。`#p5x-translation` の `getBoundingClientRect().top` が `#p5x-sentence` より小さい。`#p5x-hint` が `hidden` を持つ | E2E |
| `#btn-p5x-hint` を押す → もう一度押す | 1 回目: `#p5x-hint` が `hidden` を持たず、文字が x01 の `hint` と一致、`aria-expanded="true"`。2 回目: `hidden` を持つ | E2E |
| X1 でヒントを開いてから正解（x01 は `answer: 0`）を押す | `EP.answers.x01` が `{selected:0,isCorrect:true,hintUsed:true}`。`.p5x-option-btn` 4 つとも `disabled`。`#p5x-result[data-state="correct"]` の文字に「（ヒントあり）」を含む。`#p5x-sentence` の文字に `Although` を含み `_______` を含まない | E2E |
| X2 でヒントを開かずに誤答（x02 の正解は index 2。index 0 を押す） | `EP.answers.x02` が `{selected:0,isCorrect:false,hintUsed:false}`。`#p5x-result[data-state="wrong"]`、`#p5x-answer-status[data-state="wrong"]` | E2E |
| 上のあと再読み込み → Extra を開く → X2 へ | `#p5x-answer-status[data-state="wrong"]`、選択肢 4 つとも `disabled`、ストリップの `[data-q-id="x02"]` が `data-state="wrong"` | E2E |
| 回答済みの X1 で `a`〜`d`・`1`〜`4` を押し、選択肢もクリック | `EP.answers.x01` が押す前と同じ | E2E |
| X1・X2 回答後のフィルター件数 | `#p5x-count-all` 32、`#p5x-count-unanswered` 30、`#p5x-count-mistakes` 1 | E2E |
| ストリップのボタン数 | `#p5x-question-strip [data-q-id]` が 32 個。フィルター「未解答」「要復習」でも 32 個。`[aria-current="true"]` がちょうど 1 個で表示中の問題 | E2E |
| 「要復習」フィルター中にストリップで X5 を押す | `.p5x-filter-btn[data-filter="all"]` が `bg-indigo-600` を持ち、`#p5x-counter` が `X 5 / 32` | E2E |
| 「未解答」フィルターで X1 を答えて「次へ」 | 表示中が x02（ストリップの `aria-current` が `x02`） | E2E |
| 「未解答」フィルターで 32 問すべて答えたあと「次へ」 | `#p5x-empty-state` が `hidden` を持たない | E2E |
| X1 を答えたあと「この問題を解き直す」 | `EP.answers.x01` が無い、`#p5x-answer-status[data-state="unanswered"]`、選択肢が `disabled` でない、`#p5x-result` が `hidden` | E2E |
| Extra で 3 問答える | `localStorage.toeic_p5_byok_progress_v1` が答える前と同じ文字列（無かったなら無いまま）。`#count-unanswered` が 15 のまま | E2E |
| Extra を開く | `#timer-display` の文字が `--` | E2E |
| Extra で `h` を押す → 未解答の問題で `b` を押す → Enter | `h` で `#p5x-hint` が開く。`b` で `EP` に 1 件増え、`P` は変わらない。Enter で表示中の Extra の問題が次へ進む | E2E |
| Extra の未回答の問題で AI バッジを見る → 答えて見る | `#ai-spoiler-badge` が `ネタバレ防止中` → `解説モード` | E2E |
| 本番形式に戻して Q1 を答える | `P.answers.q1` がある。`#p5-answer-status` が `correct` か `wrong`（001 の動きのまま） | E2E |
| Extra で X1 を答えたあと、`exportBackupJson()` の出力を取る（ダウンロードを捕まえる） | JSON に `extraProgress.answers.x01` がある。`apiKey` という文字列を含まない | E2E |
| `{"progress":{"answers":{},"totalAnswered":0,"totalCorrect":0,"totalTimeMs":0},"extraProgress":{"answers":{"x03":{"selected":0,"isCorrect":false,"hintUsed":false}}}}` をファイルにして `#input-import-backup` に渡して読み込む | `EP.answers.x03` があり、ストリップの `x03` が `wrong` | E2E |
| X1 を答えたあと `{"progress":{"answers":{},"totalAnswered":0,"totalCorrect":0,"totalTimeMs":0}}`（`extraProgress` 無し）を読み込む | `EP.answers.x01` が残っている | E2E |
| X1 を答えたあと `#btn-reset-all-progress` | `EP.answers` が空、`#p5x-count-unanswered` が 32 | E2E |
| X1 を答えたあと「初期 15 問に戻す」 | `EP.answers.x01` が残っている | E2E |
| Part 6 タブ → 設問を 1 つ答える → Part 5 タブに戻る | Part 6 の設問に `✓ 正解` か `✕ 不正解`。Part 5 に戻ると直前のモード（Extra なら Extra）のまま | E2E |
| 幅 390px で Extra を開く | `document.documentElement.scrollWidth <= 390`（横にはみ出さない） | E2E |
| すべての操作の間 | `page.on('pageerror')` と `console` の `error` が 0 件 | E2E |
| `git diff main -- index.html` の追加行 | `#[0-9a-fA-F]{3,8}\b`・`rgb(`・`hsl(` に当たる行が無い（既存の SVG の `d=` 属性を除く）。`text-[10px]` 以下が無い | grep |

注: 「初期 15 問に戻す」は既存の `#btn-restore-default-deck`（「初期15問のみに戻す」）を押す。`cdn.tailwindcss.com` に届かない環境では Tailwind の見た目は付かないが、上の判定（属性・クラス名・`localStorage`）はそのまま確かめられる。

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・保存データの形の変更（上に書いた 1 キーの追加以外）が必要になったら、
実装を止めて `docs/questions/002-<件名>.md` に書くこと。

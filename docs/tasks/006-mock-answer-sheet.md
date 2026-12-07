# 006: 公式問題集の模試結果を、スマホで少しずつ入力して JSON で書き出す

- 状態: PR #20
- ブランチ: `feat/006-mock-answer-sheet`
- 関連: なし

## 目的

公式問題集の模試（TOEIC L&R、200 問）を、時間のあるときに少しずつ解いて、スマホで自分の答えをタップで記録できるようにする。
記録は端末に残り続け、あとで正解を入れて採点でき、JSON で書き出して Claude に苦手分析を頼める。

## 背景

- アプリは単一の `index.html`（Tailwind CDN＋バニラ JS、ビルドなし）。決まりは `claude向け引継ぎ資料.md`。
- ヘッダー右側にボタンが並ぶ（`#btn-open-data-modal`「データ管理」など。スマホでは文字を隠しアイコンだけ）。モーダルは `#api-modal`・`#data-modal` で、`hidden` クラスの付け外しで開閉する。
- 全体のキーボード操作は `init()` 内の `document.addEventListener('keydown', …)`（5559 行あたり）。モーダルが開いているときは `return` している。
- コピーは `copyTextToClipboard(text, toastMessage)`（Clipboard API＋`execCommand` のフォールバック）、お知らせは `showToast()`、ファイル書き出しは `exportBackupJson()` と同じ Blob＋`<a download>` のやり方がある。
- バックアップ（`exportBackupJson()` / `importBackupJson()`）は `questions`・`progress`・`extraProgress`・`chatHistories`・`usageStats` を持つ。`apiKey` は絶対に入れない。
- 既存の `localStorage` キー名は変えない。新しい記録は新しいキーに置く。
- 配色は monolith の決まり（`white / slate / indigo / emerald / rose / amber` のクラスだけ、色の値の直書きなし、文字 11px 以上）。スマホの使い勝手（下部タブ、選択→質問ボタン、チャット入力）を壊さない。
- TOEIC L&R の問題番号と Part の範囲（固定）:

  | Part | 番号 | 選択肢 |
  |---|---|---|
  | 1 | 1–6 | A–D |
  | 2 | 7–31 | **A–C** |
  | 3 | 32–70 | A–D |
  | 4 | 71–100 | A–D |
  | 5 | 101–130 | A–D |
  | 6 | 131–146 | A–D |
  | 7 | 147–200 | A–D |

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | 模試記録の画面（全画面パネル）、保存、書き出し、バックアップへの追加 |
| `claude向け引継ぎ資料.md` | 模試記録の説明と、`localStorage` キー表に新しいキーを足す |

## やること

1. **開く入口。** ヘッダーの `#btn-open-data-modal` の左に `id="btn-open-mock"` のボタンを置く。文字は「模試記録」（スマホ幅では `#btn-open-data-modal` と同じくアイコンだけでよいが、`title` と `aria-label` に「模試記録」）。
2. **全画面パネル。** `id="mock-panel"` を `fixed inset-0` の全画面の層として置く（最初は `hidden`）。中身だけが縦にスクロールする。上端に見出し「模試記録」と閉じるボタン `#btn-close-mock`。`Esc` でも閉じる。
   開いている間は、既存の全体キーボード操作（Part 5 の `1`〜`4`・`Enter`・`h`・`j` など）が反応しないようにする（`keydown` の先頭で `#mock-panel` が開いていたら `return`）。
3. **模試（テスト）を選ぶ・作る・名前を付ける・消す。**
   - `<select id="mock-test-select">` で記録中の模試を切り替える。選択肢の文字は模試の名前。
   - `#btn-mock-new`「新しい模試」で新しい模試を作り、それを選ぶ。既定の名前は「模試 N」（N は 1 から、既存の名前と重ならない最小の数）。
   - `<input id="mock-test-name">` で名前を変える（入力のたびに保存。空にしたら保存時は既定の名前に戻す）。例: 「公式問題集10 TEST1」。
   - `#btn-mock-delete`「この模試を削除」を押すと、その場に `#btn-mock-delete-confirm`「本当に削除する」が出る（`window.confirm` は使わない）。押すと消し、残りの先頭を選ぶ。1 つも無くなったら「模試 1」を新しく作る。
   - パネルを開いたとき模試が 1 つも無ければ「模試 1」を自動で作る。
4. **Part の切り替え。** `[data-mock-part="1"]`〜`[data-mock-part="7"]` のボタン 7 個（文字は「P1」〜「P7」、選択中は `aria-pressed="true"`）。選んだ Part の問題だけを並べる。最後に開いていた Part を模試ごとに保存し、次に開いたときはその Part を出す（初めては Part 1）。
5. **入力モード。** `[data-mock-mode="mine"]`「自分の答え」と `[data-mock-mode="key"]`「正解」の 2 つ（選択中は `aria-pressed="true"`、既定は「自分の答え」、保存しない）。選択肢のタップは、モードに応じて自分の答えか正解のどちらかを記録する。
6. **1 問 1 行。** 選んだ Part の各問題を `data-mock-q="<番号>"` の行で並べる。各行に:
   - 番号（例「101」）。
   - 選択肢ボタン `[data-mock-choice="A"]`〜`"D"`（Part 2 は `A`〜`C` の 3 個だけ）。タップで記録、同じものをもう一度タップで消す。ボタンは指で押しやすい大きさ（高さ・幅とも 40px 以上）。
     自分の答えのボタンは `aria-pressed="true"` で塗りつぶし（indigo）。正解が入っている選択肢には目印（例: 枠を emerald にし、`data-key="true"` を付ける）。
   - 自分の答えと正解の両方があるとき、行に `data-result="correct"` または `"wrong"` を付け、✓（emerald）／✕（rose）を表示する。どちらかが無ければ `data-result` を付けない。
   - 「迷った」トグル `[data-mock-unsure]`（`aria-pressed` で状態、オンは amber）。
   - メモの開閉ボタン `[data-mock-note-toggle]` と、開くと出る `<textarea data-mock-note>`（入力のたびに保存。最大 500 文字）。メモがある行は閉じていてもボタンに印が付く。
7. **すぐ保存。** タップ・入力のたびに `localStorage` のキー `toeic_mock_records_v1` に保存する。形は次のとおり（中身が空の問題は `answers` から消す）:

   ```json
   {
     "version": 1,
     "activeTestId": "m_xxxx",
     "tests": [
       {
         "id": "m_xxxx",
         "name": "公式問題集10 TEST1",
         "createdAt": "2026-12-08T00:00:00.000Z",
         "updatedAt": "2026-12-08T00:10:00.000Z",
         "lastPart": 5,
         "answers": { "101": { "mine": "B", "key": "C", "unsure": true, "note": "語彙で迷った" } }
       }
     ]
   }
   ```

   - `mine`・`key` は `"A"`〜`"D"`（Part 2 は `"C"` まで）、`unsure` は `true` のときだけ、`note` は空でないときだけ持つ。
   - 読み込むとき形の合わない値（番号が 1〜200 以外、Part 2 の `"D"`、文字列でない `note` など）は捨てる。キーが無い・壊れているときは空として扱い、エラーで止まらない。
8. **進み具合の表示と「次の未入力へ」。** パネル上部の `#mock-summary` に、模試全体の「入力 N / 200」「迷った N」、正解が 1 問以上入っていれば「正解 N / 採点できた数」を出す。Part ボタンには Part ごとの「入力数/問題数」を小さく添える（例「P5 12/30」）。
   `#btn-mock-next-blank`「次の未入力へ」は、今の Part の先頭から（今の Part に無ければ次の Part へ、200 の次は 1 へ戻って）自分の答えが未入力の最初の問題へ Part を切り替えてスクロールし、その行を一時的に目立たせる。全部入力済みならトースト「すべて入力済みです」。
9. **書き出し。**
   - `#btn-mock-export`「JSON を書き出す」で、選択中の模試を `toeic-mock-<日付 YYYY-MM-DD>.json` としてダウンロードする。
   - `#btn-mock-copy`「JSON をコピー」で、同じ JSON を `copyTextToClipboard()` でコピーする（スマホからチャットに貼るため）。
   - 中身の形（`questions` は 1〜200 の全問を番号順に）:

   ```json
   {
     "app": "toeic_mock_record",
     "version": 1,
     "exportedAt": "2026-12-08T00:00:00.000Z",
     "test": { "id": "m_xxxx", "name": "公式問題集10 TEST1", "createdAt": "…", "updatedAt": "…" },
     "summary": {
       "entered": 12, "unsure": 3, "keyed": 10, "correct": 8,
       "parts": [ { "part": 1, "from": 1, "to": 6, "total": 6, "entered": 0, "unsure": 0, "keyed": 0, "correct": 0 } ]
     },
     "questions": [
       { "no": 1, "part": 1, "mine": null, "key": null, "correct": null, "unsure": false, "note": "" }
     ]
   }
   ```

   - `correct` は `mine` と `key` の両方があるときだけ `true`/`false`、それ以外は `null`。`summary.correct` はその `true` の数、`summary.keyed` は `key` がある数、`entered` は `mine` がある数、`unsure` は `unsure` が真の数。`parts` は Part 1〜7 の 7 件。
10. **バックアップに含める。** `exportBackupJson()` の中身に `mockRecords`（`toeic_mock_records_v1` と同じ形）を足す。`importBackupJson()` は `mockRecords` があれば、模試を `id` で突き合わせ、同じ `id` はバックアップ側で置き換え、端末にしか無い模試は残す（7 の読み込み時の検査を通す）。`mockRecords` が無いバックアップは模試記録に触れない。
11. **全回答リセットでは消さない。** データ管理の「全回答リセット」（`#btn-reset-all-progress`）と「初期セットに戻す」は、模試記録に触れない。
12. **見た目。** 明るい・暗い表示の両方で読めること（既存の 6 系統のクラスだけで書けば暗い表示は自動で付く）。幅 390px で横にはみ出さない。
13. `claude向け引継ぎ資料.md` に「模試記録（タスク 006）」の節を足し、`localStorage` キー表に `toeic_mock_records_v1` の行を足す。

## やらないこと

- 公式問題集の問題文・正解データをアプリに入れない（著作物のため。正解は人が入れる）。
- AI チューター（Gemini）に模試記録を送らない。`buildSystemPrompt` を変えない。
- 解答時間の計測、Part 5〜7 の既存の演習データ（`progress`・`extraProgress`）との連携・集計をしない。
- 既存の `localStorage` キー名・形を変えない。バックアップに `apiKey` を入れない。
- 既存の Part タブ・2 ペイン・下部タブバーの動きを変えない（模試記録は全画面パネルの中だけで完結させる）。
- `window.confirm` / `alert` / `prompt` を使わない。
- 色の値を直書きしない。6 系統以外の色クラスを使わない。ファイルを分けない・ビルドツールや CDN を足さない。
- テストを通すために判定を緩めたり、機械で確かめる操作を省いたりしない。

## 受入条件

- [ ] `#btn-open-mock` で `#mock-panel` が開き、`#btn-close-mock` と `Esc` で閉じる
- [ ] 初めて開くと模試「模試 1」が 1 つでき、Part 1 が選ばれている
- [ ] Part 1 は 1〜6 の 6 行・各 4 択、Part 2 は 7〜31 の 25 行・各 3 択（`[data-mock-choice="D"]` が無い）、Part 7 は 147〜200 の 54 行
- [ ] 選択肢のタップで自分の答えが記録され、同じものの再タップで消える。`aria-pressed` が合う
- [ ] 「迷った」とメモが記録される。メモは 500 文字で切られる
- [ ] 正解モードでタップすると `key` が記録され、自分の答えと比べて行の `data-result` が `correct` / `wrong` になる
- [ ] 読み込み直しても、模試・名前・答え・正解・迷った・メモ・最後の Part が残る
- [ ] `toeic_mock_records_v1` の形がやること 7 のとおり（空の問題は消える、`unsure` は真のときだけ、`note` は空でないときだけ）
- [ ] 壊れた値・範囲外の値が入っていても、エラーなく開け、その値は捨てられる
- [ ] 新しい模試・名前変更・削除（2 段階）・切り替えが動き、模試ごとに記録が分かれる
- [ ] `#mock-summary` と Part ボタンの入力数が正しい。「次の未入力へ」が仕様どおり動く
- [ ] 書き出し・コピーの JSON がやること 9 の形どおりで、`questions` が 200 件
- [ ] データ管理のバックアップに `mockRecords` が入り、`apiKey` は入らない。復元で `id` ごとに置き換え・端末の模試は残る。`mockRecords` の無いバックアップでは模試記録が変わらない
- [ ] 全回答リセットで模試記録が消えない
- [ ] パネルを開いている間、Part 5 の `1`〜`4` キーで回答されない
- [ ] 既存の機能（Part 5/6/7・Extra・バックアップの既存部分・AI チャット）が今までどおり動く
- [ ] 幅 390px ではみ出さず、選択肢ボタンが 40px 以上
- [ ] 追加・変更した部分に色の値の直書きがなく、色クラスは 6 系統だけ。文字は 11px 以上
- [ ] ブラウザのコンソールにエラーが出ない
- [ ] `node tools/check-questions.mjs` が終了コード 0
- [ ] `claude向け引継ぎ資料.md` が直っている

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 少しずつ入力 | 何問か入れて閉じる・読み込み直す → 続きから入れられる |
| Part 2 の 3 択 | D が無い。保存済みの D は読み込みで捨てられる |
| 採点 | 正解を入れると ✓／✕ と正解数が出る |
| 書き出し | ダウンロードとコピーの JSON が同じ形・同じ中身（`exportedAt` を除く） |
| バックアップ | 端末間でつなげる。古いバックアップで模試記録が消えない |
| 暗い表示・スマホ幅（390px） | 読めて崩れない（人の目で確認＋はみ出しの機械確認） |

## 機械で確かめる操作

Playwright（Chromium）で `index.html` を `file://` で開いて確かめる。結果（各行の合否）を PR の本文に書く。
特に断りが無ければ、各操作の前に `localStorage.clear()` して読み込み直し、`#btn-open-mock` を押してパネルを開く。

| 操作 | 判定 | 手段 |
|---|---|---|
| 開く前 | `#mock-panel` が `hidden` を持つ | E2E |
| `#btn-open-mock` | `#mock-panel` が `hidden` を持たない。`#mock-test-select` の選択肢が 1 つで文字「模試 1」。`[data-mock-part="1"]` が `aria-pressed="true"` | E2E |
| `#btn-close-mock` / 開き直して `Escape` | どちらも `#mock-panel` が `hidden` を持つ | E2E |
| Part 1 を表示 | `[data-mock-q]` が 6 個（1〜6）、各行の `[data-mock-choice]` が 4 個 | E2E |
| `[data-mock-part="2"]` | `[data-mock-q]` が 25 個（7〜31）、`[data-mock-q="7"] [data-mock-choice]` が 3 個、`[data-mock-choice="D"]` が 0 個 | E2E |
| `[data-mock-part="7"]` | `[data-mock-q]` が 54 個、最初が 147・最後が 200 | E2E |
| P5 で `[data-mock-q="101"] [data-mock-choice="B"]` を押す | そのボタンが `aria-pressed="true"`。保存の `tests[0].answers["101"]` が `{"mine":"B"}` と一致 | E2E |
| 続けて同じ B をもう一度押す | `aria-pressed="false"`、`answers` に `"101"` が無い | E2E |
| 101 で B → `[data-mock-unsure]` → メモを開いて「語彙」と入力 | `answers["101"]` が `{"mine":"B","unsure":true,"note":"語彙"}` と一致（キーの順は問わない） | E2E |
| メモに 600 文字入力 | 保存の `note` が 500 文字 | E2E |
| `[data-mock-mode="key"]` にして 101 の C、102 で自分 A・正解 A | 101 行が `data-result="wrong"`、102 行が `data-result="correct"`。101 の C に `data-key="true"` | E2E |
| 上の後で読み込み直して開く | Part 5 が選ばれ、101 の B が `aria-pressed="true"`、迷った・メモ・正解・`data-result` が残っている | E2E |
| `localStorage` に `{"version":1,"activeTestId":"t1","tests":[{"id":"t1","name":"X","createdAt":"2026-12-01T00:00:00.000Z","updatedAt":"2026-12-01T00:00:00.000Z","lastPart":2,"answers":{"7":{"mine":"D"},"8":{"mine":"A"},"999":{"mine":"A"},"101":{"mine":"Z","note":5}}}]}` を入れて読み込み直し開く | エラーなし。P2 で 7 は未入力、8 の A が `aria-pressed="true"`。保存し直した後（どれか 1 つタップして戻す）の `answers` が `{"8":{"mine":"A"}}` のみ | E2E |
| `toeic_mock_records_v1` に `"{壊れた"` を入れて読み込み直し開く | エラーなし、「模試 1」ができる | E2E |
| `#btn-mock-new` | 選択肢が 2 つ（「模試 1」「模試 2」）、「模試 2」が選ばれ、入力が空 | E2E |
| 模試 2 で 1 に A → `#mock-test-select` で模試 1 に戻す | 模試 1 の 1 は未入力。模試 2 に戻すと A | E2E |
| `#mock-test-name` を「公式10 T1」に | 選択肢の文字が「公式10 T1」、保存の `name` も同じ。空にして読み込み直すと既定の名前 | E2E |
| 模試 2 で `#btn-mock-delete` | まだ消えない。`#btn-mock-delete-confirm` が見える。押すと選択肢 1 つ | E2E |
| 唯一の模試を削除 | 選択肢が 1 つ「模試 1」、入力が空 | E2E |
| 1〜6 と 101 に答え、101 を迷った、正解を 101=B（自分 B）・102=A（自分なし） | `#mock-summary` に「7 / 200」「迷った 1」「正解 1 / 1」の文字を含む。`[data-mock-part="1"]` の文字に「6/6」を含む | E2E |
| Part 1 全部入力済みで `#btn-mock-next-blank` | Part 2 が選ばれる（7 が最初の未入力） | E2E |
| 全 200 問に自分の答えを入れて `#btn-mock-next-blank` | トースト「すべて入力済みです」 | E2E |
| 101 に B・正解 C・迷った・メモ「語彙」で `#btn-mock-export` | ダウンロード名が `toeic-mock-` で始まり `.json` で終わる。`app:"toeic_mock_record"`、`version:1`、`questions` 200 件、`questions[100]` が `{"no":101,"part":5,"mine":"B","key":"C","correct":false,"unsure":true,"note":"語彙"}`、`questions[0]` が `{"no":1,"part":1,"mine":null,"key":null,"correct":null,"unsure":false,"note":""}`、`summary.parts` が 7 件で `parts[4]` が `{"part":5,"from":101,"to":130,"total":30,"entered":1,"unsure":1,"keyed":1,"correct":0}` | E2E |
| 同じ状態で `#btn-mock-copy`（`navigator.clipboard.writeText` を差し替えて受け取る） | 受け取った文字列を JSON にすると、`exportedAt` を除いてダウンロードの中身と一致 | E2E |
| データ管理のバックアップを書き出す | `mockRecords` が保存の値と一致。どこにも `apiKey` が無い | E2E |
| 端末に模試 A（`id:"a"`, 1=A）と B（`id:"b"`）がある状態で、`mockRecords.tests` が `[{id:"a", 1=C}, {id:"c"}]` のバックアップを復元 | 模試は a・b・c の 3 つ、a の 1 は C | E2E |
| `mockRecords` の無いバックアップを復元 | `toeic_mock_records_v1` が復元前と同じ | E2E |
| 模試記録がある状態で「全回答リセット」 | `toeic_mock_records_v1` が変わらない | E2E |
| Part 5 を表示した状態でパネルを開き `1` キー → 閉じる | `toeic_p5_byok_progress_v1` の `answers` が空のまま | E2E |
| 幅 390px でパネルを開き P1 を表示 | `document.documentElement.scrollWidth <= 390`、`#mock-panel` の `scrollWidth <= clientWidth`、`[data-mock-choice]` の幅・高さが 40 以上 | E2E |
| 既存の 001〜004 の E2E（リポジトリにあれば）と Part 5 本番形式で 1 問答える | 今までどおり通る | E2E |
| すべての操作の間 | `pageerror` と `console` の `error` が 0 件 | E2E |
| `node tools/check-questions.mjs` | 終了コード 0 | コマンド |
| `git diff main -- index.html` の追加行 | `#[0-9a-fA-F]{3,8}\b`・`rgb(`・`hsl(` に当たる行が無い（SVG の `d=` 属性を除く）。`text-[10px]` 以下が無い。`confirm(`・`alert(`・`prompt(` が無い | grep |

注: `cdn.tailwindcss.com` に届かない環境では Tailwind の見た目は付かないが、上の判定はそのまま確かめられる（幅 40px の判定は、Tailwind が当たらなくても満たせるよう `min-width` / `min-height` をクラスと合わせて付けておくか、CDN に届く環境で確かめ、どちらで確かめたかを PR に書く）。

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・保存データの形の変更が必要になったら、
実装を止めて `docs/questions/006-<件名>.md` に書くこと。

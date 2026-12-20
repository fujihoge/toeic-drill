# 009: 弱点別の復習チートシートを足す

- 状態: PR #36
- ブランチ: `feat/009-weakness-cheatsheet`
- 関連: `docs/tasks/002-p5-extra-adverb-conjunction.md`（Extra の画面と保存）、`docs/tasks/006-mock-answer-sheet.md`（全画面パネルの作り）、データ `docs/tasks/data/009-cheatsheets.json`

## 目的

苦手なテーマ（前置詞・接続詞・副詞の使い分け、品詞、数量の語、コロケーション）を、問題を解く前後に一覧で見直せる「チートシート」を足す。
例えば前置詞なら、用途ごとに似た前置詞・接続詞・副詞を並べた表を見られるようにする。
シートは、本人が今間違えている問題（要復習）に関係するものから順に並べ、そのまま関連する問題を解きに行けるようにする。

## 背景

- アプリは `index.html` 1 ファイルだけ（Tailwind CDN＋インライン JS、ビルドなし）。決まりは `claude向け引継ぎ資料.md`（`localStorage` のキー名は変えない、色は 6 系統のクラスのみで値を直書きしない、文字 11px 以上、`window.confirm` などは使わない）。
- ヘッダーの右側に「模試記録」ボタン `#btn-open-mock` がある。模試記録は全画面パネル `#mock-panel`（`role="dialog"`、`openMockPanel()` / `closeMockPanel()`）で、開いている間は `keydown` の処理の先頭で Esc で閉じ、Tab をパネル内で回し、ほかのショートカットを止めている。チートシートのパネルはこの作りをまねる。
- Part 5 の Extra（`EXTRA_P5_QUESTIONS`、`x01`〜`x72`）の回答は `extraProgress.answers[id]`（`{ selected, isCorrect, hintUsed, rev }`）、本編 Part 5（`questions`、`q1`〜`q20`）の回答は `progress.answers[id]`（`{ selected, isCorrect, timeMs, rev }`）にある。「要復習」は `isCorrect` が false の回答。
- 画面の切り替えは `switchPart('part5')`、本編と Extra の切り替えは `switchP5Mode('main' | 'extra')`。Extra の問題へは `extraFilterMode = 'all'` にしてから `showExtraQuestion(q)`、本編の問題へは番号ストリップのクリック処理（`filterMode = 'all'`、`currentIndex` を合わせ、`updateStatsAndFiltersUI()`・`renderCurrentQuestion()`）と同じ手順で移れる。
- Extra の解説は `#p5x-explanation`、本編の解説は `#explanation-panel`（中に `#btn-p5-retry`）にある。
- シートの中身（9 枚）は `docs/tasks/data/009-cheatsheets.json` に用意した。形は次のとおり。

  ```json
  {
    "version": 1,
    "sheets": [
      {
        "id": "prep-time",
        "title": "前置詞：時（期限・継続・期間・時点）",
        "group": "前置詞",
        "summary": "1〜2 文の要点",
        "related": ["x18", "x40", "q13"],
        "sections": [
          { "heading": "期限と継続", "note": "補足（空文字のこともある）", "columns": ["語", "意味・用途", "例"], "rows": [["by", "〜までに", "Submit it by Friday."]] }
        ],
        "pitfalls": ["間違えやすい点 1", "間違えやすい点 2"]
      }
    ]
  }
  ```

  `rows` の各行の要素数は、その節の `columns` の数と同じ。`related` は Extra の `x..` と本編の `q..` の ID。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | シートのデータ（定数）、ヘッダーのボタン、チートシートのパネル、弱点の数え方と並べ替え、関連問題への移動、Extra・本編の解説からシートを開くボタン |
| `claude向け引継ぎ資料.md` | 「現在の実装仕様」にチートシートの節を足す（画面・データの場所・シートの足し方・弱点の数え方） |

`docs/tasks/data/009-cheatsheets.json` は**読むだけ**で変えない。

## やること

1. **データを入れる。** `docs/tasks/data/009-cheatsheets.json` の中身を、`EXTRA_P5_QUESTIONS` の近くに `const CHEATSHEETS = { … };` として**中身を変えずに**貼る（9 枚）。シートの並びの元の順（データ順）はこの配列の順とする。
2. **ヘッダーのボタン。** `#btn-open-mock` の左に `#btn-open-cheatsheet`（表示名「チートシート」、`aria-label="チートシート"`）を足す。見た目は `#btn-open-mock` と同じ（スマホではアイコンだけ、`sm` 以上で文字も出す）。
3. **パネル。** `#cheatsheet-panel`（全画面、`role="dialog"`、`aria-modal="true"`、`aria-labelledby` は見出し）を足す。開くと「一覧」を表示し、閉じるボタン `#btn-close-cheatsheet` と Esc で閉じ、閉じたら `#btn-open-cheatsheet` にフォーカスを戻す。開いている間は Tab をパネル内で回し、演習用のショートカット（A〜D、1〜4、Enter、`j` など）は反応しない（`#mock-panel` と同じ扱い）。
4. **弱点の数え方。** シートごとに、`related` の ID のうち次の数を出す。
   - `missCount`: 回答があり `isCorrect === false` の数（`x..` は `extraProgress.answers`、`q..` は `progress.answers` を見る）
   - `relatedCount`: アプリに実在する ID の数（`EXTRA_P5_QUESTIONS` か `questions` に無い ID は数えず、無視する）
   パネルを開くたびに数え直す。
5. **一覧。** 各シートを `[data-cheatsheet-item="<id>"]` のボタンで並べ、`title`・`group`・`summary`・「関連 M 問」を出す。`missCount` が 1 以上のシートには「要復習 N」の印 `[data-cheatsheet-miss]`（rose）を付ける。
   - 並び: `missCount` が 1 以上のシートを、見出し「今の弱点」の下に `missCount` の多い順（同数はデータ順）で並べる。残りは見出し「ほかのシート」の下にデータ順で並べる。
   - `missCount` が 1 以上のシートが無いときは「今の弱点」の見出しを出さず、代わりに「要復習の問題はありません。どのシートからでも見直せます。」と出して、全シートをデータ順で並べる。
6. **シートの表示。** 一覧のボタンを押すと、そのシートを `#cheatsheet-detail`（`data-sheet-id="<id>"`）に出す。
   - 上から `title`、`summary`、各節（`heading`、`note` が空でなければ `note`、表）、最後に「間違えやすい点」として `pitfalls` の箇条書き。
   - 表は `<table>` で、`columns` を `<th>`、`rows` を `<td>` にする。1 列目は太字。幅が足りないときは表の枠（`overflow-x: auto` の入れ物）の中だけで横にスクロールさせ、ページ全体は横にはみ出させない。セル内の文字は折り返してよい。
   - 「一覧へ戻る」`#btn-cheatsheet-back` で一覧に戻る。
   - シートの中の英文・日本語は `textContent` で入れる（`innerHTML` にデータを入れない）。
7. **関連問題へ移動。** シート表示に「関連問題を解く」`#btn-cheatsheet-practice` を置く（`relatedCount` が 0 なら出さない）。押すと、`related` の順に見て、最初の「要復習」→ 無ければ最初の「未解答」→ 無ければ最初の問題、の 1 問を選び、パネルを閉じてその問題を開く。
   - `x..` なら `switchPart('part5')`・`switchP5Mode('extra')`・`extraFilterMode = 'all'` にして `showExtraQuestion()`。
   - `q..` なら `switchPart('part5')`・`switchP5Mode('main')`・`filterMode = 'all'` にして、その問題を開く（番号ストリップのクリックと同じ手順）。
   ボタンの横に、選ばれる問題の種類を「要復習から」「未解答から」「最初から」のどれかで出す。
8. **解説からシートを開く。** Extra で回答したあと、`#p5x-explanation` の下に、その問題の ID を `related` に含むシートへのボタン `[data-open-cheatsheet="<id>"]`（表示「チートシート: <title>」）を、データ順にすべて並べる。本編 Part 5 の解説（`#explanation-panel`）にも同じボタンを `#btn-p5-retry` の近くに置く。押すとパネルを開き、そのシートを直接表示する。含むシートが無い問題では何も出さない。未回答のとき（解説が隠れているとき）は出さない。
9. **保存しない。** 開いたシートや一覧の並びは保存しない。新しい `localStorage` キーを作らない。バックアップ・リセットは変えない。
10. **見た目。** 明るい・暗い表示の両方で読めること。幅 390px でページが横にはみ出さない。一覧のボタン・閉じる・戻る・関連問題を解くのボタンは高さ 40px 以上（`min-height: 40px` をスタイルで付ける）。
11. `claude向け引継ぎ資料.md` の「現在の実装仕様」にチートシートの節を足す（ヘッダーから開く全画面パネル、データは `CHEATSHEETS`、シートの足し方（形と `related`）、弱点の数え方と並び順、関連問題への移動、解説からのボタン）。

## やらないこと

- シートの中身を書き換える・足す・減らす（データは JSON のとおり。誤りに気づいたら PR 本文に書くだけにする）。
- AI（Gemini）でシートを作る・AI チューターにシートを送る。`buildSystemPrompt` を変えない。
- 模試記録（`toeic_mock_records_v1`）から弱点を数える。
- Part 6・Part 7 の問題を `related` で扱う、Part 6/7 の解説にボタンを置く。
- 新しい `localStorage` キーを作る、既存のキー名・保存の形を変える、バックアップに `apiKey` を入れる。
- 色の値を直書きする。6 系統以外の色クラスを使う。文字を 11px 未満にする。
- `window.confirm` / `alert` / `prompt` を使う。ファイルを分ける・ビルドツールや CDN・ライブラリを足す。
- テストを通すために判定を緩めたり、機械で確かめる操作を省いたりする。

## 受入条件

- [ ] `index.html` の `CHEATSHEETS` が `docs/tasks/data/009-cheatsheets.json` と同じ中身（9 枚、データ順も同じ）
- [ ] ヘッダーの `#btn-open-cheatsheet` でパネルが開き、`#btn-close-cheatsheet` と Esc で閉じ、閉じると `#btn-open-cheatsheet` にフォーカスが戻る
- [ ] パネルが開いている間、A〜D・1〜4・Enter を押しても演習の回答・移動が起きない
- [ ] 要復習が無いとき、一覧が全 9 枚をデータ順で並べ、「今の弱点」の見出しが無く、案内文が出る
- [ ] 要復習があるとき、該当シートが「今の弱点」の下に `missCount` の多い順（同数はデータ順）で並び、「要復習 N」が正しい
- [ ] `related` にアプリに無い ID があってもエラーにならず、数えない
- [ ] シートを開くと、全節の表（`columns` と `rows` の数どおり）と `pitfalls` が出て、「一覧へ戻る」で戻れる
- [ ] 「関連問題を解く」が、要復習 → 未解答 → 最初 の順で 1 問を選び、パネルを閉じて Extra または本編のその問題を開く
- [ ] Extra と本編 Part 5 で回答後、解説の近くに該当シートのボタンが出て、押すとそのシートが直接開く。未回答のときと、該当シートが無い問題では出ない
- [ ] シートの文字は `textContent` で入れている（`CHEATSHEETS` の値を `innerHTML` に入れていない。レビューで確かめる）
- [ ] 新しい `localStorage` キーが増えていない
- [ ] 幅 390px でページが横にはみ出さず、指定のボタンが高さ 40px 以上
- [ ] `claude向け引継ぎ資料.md` にチートシートの節がある
- [ ] 下の「機械で確かめる操作」がすべて合格

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 初めて開く | 全シートがデータ順、弱点の見出しなし |
| 弱点の並び | Extra で x63 と x40 を間違えると「前置詞：時」が一番上に「要復習 2」で出る |
| 関連問題へ | 要復習の問題が先に開く |
| 解説から | Extra x66 の解説に「同じ意味の 前置詞・接続詞・副詞」と「前置詞：理由・譲歩・追加など（群前置詞）」の 2 つのボタンが出る |
| 表の幅 | 4 列の表もスマホ幅でページを広げない |

## 機械で確かめる操作

Playwright（Chromium）で `index.html` を `file://` で開いて確かめる。結果（各行の合否）を PR の本文に書く。
特に断りが無ければ、各操作の前に `localStorage.clear()` して読み込み直す。Extra の問題を間違えるには、Part 5 で Extra に切り替え、番号ストリップ `#p5x-question-strip [data-q-id="<id>"]` で問題を開き、正解でない選択肢を押す（または `localStorage` の `toeic_p5_byok_extra_progress_v1` に `{"answers":{"<id>":{"selected":<正解でない番号>,"isCorrect":false,"hintUsed":false}}}` を入れて読み込み直す）。

| 操作 | 判定 | 手段 |
|---|---|---|
| ページ内の `CHEATSHEETS` を取り出し、JSON ファイルと比べる | 深く一致する（`JSON.stringify` が同じ） | E2E |
| `#btn-open-cheatsheet` を押す | `#cheatsheet-panel` が見える。`[data-cheatsheet-item]` が 9 個で、`data-cheatsheet-item` の値の順が `meaning-map, prep-time, prep-place, prep-phrases, after-prep, adverbs, parts-of-speech, determiners, collocations`。パネル内に「今の弱点」が無く「要復習の問題はありません」を含む。`[data-cheatsheet-miss]` が 0 個 | E2E |
| Esc を押す | パネルが見えない。`document.activeElement.id` が `btn-open-cheatsheet` | E2E |
| パネルを開いたまま `a`・`1`・`Enter` を押し、閉じる | `toeic_p5_byok_progress_v1` と `toeic_p5_byok_extra_progress_v1` の `answers` が空のまま | E2E |
| Extra の x63・x40・x66 を間違え、パネルを開く | 「今の弱点」の下の `[data-cheatsheet-item]` の順が `prep-time, meaning-map, prep-phrases` で、それぞれの `[data-cheatsheet-miss]` の文字が「要復習 2」「要復習 1」「要復習 1」。「ほかのシート」の下に残り 6 枚がデータ順（下の注） | E2E |
| 同じ状態で `[data-cheatsheet-item="prep-time"]` を押す | `#cheatsheet-detail[data-sheet-id="prep-time"]` が見える。中の `table` が 3 個、各表の `th` の数が 3、`tbody tr` の数が順に 5・6・4。`pitfalls` の項目が 4 個 | E2E |
| `[data-cheatsheet-item="meaning-map"]` を開く | 1 つ目の表の `th` が 4 個、`tbody tr` が 12 個 | E2E |
| `prep-time` で `#btn-cheatsheet-practice` を押す | パネルが閉じ、Extra が表示され、`#p5x-sentence` が x40 の `sentence`（`related` の順で最初の要復習は x40） | E2E |
| 何も回答していない状態で `prep-time` の `#btn-cheatsheet-practice` を押す | 本編 Part 5 が表示され、q13 の問題が開く（`related` の最初の未解答は q13） | E2E |
| `progress.answers` に q13・q14 を正解、x15 を正解で入れ、`prep-time` の練習ボタン | Extra の x18 が開く（最初の未解答） | E2E |
| `related` の全問を正解で入れ、`prep-time` の練習ボタン | 横の表示が「最初から」、本編の q13 が開く | E2E |
| `CHEATSHEETS.sheets[0].related` に `"x999"` を足してから（`page.evaluate` で）パネルを開き直す | エラーなし。`meaning-map` の「関連 M 問」が足す前と同じ | E2E |
| Extra の x66 を回答する | `[data-open-cheatsheet]` が 2 個で、値の順が `meaning-map, prep-phrases`（データ順）。1 つ目を押すと `#cheatsheet-detail[data-sheet-id="meaning-map"]` が見える | E2E |
| Extra の x66 を開いた直後（未回答） | 見える `[data-open-cheatsheet]` が 0 個 | E2E |
| 本編 q12 を回答する | `#explanation-panel` 内に `[data-open-cheatsheet="meaning-map"]` と `[data-open-cheatsheet="prep-phrases"]` が見える | E2E |
| 本編 q1 を回答する | `#explanation-panel` 内に見える `[data-open-cheatsheet]` が 0 個 | E2E |
| 操作の前後の `Object.keys(localStorage)` | パネルを開閉・シート表示・練習ボタンを使った後に、今までに無いキーが増えていない | E2E |
| 幅 390px で `meaning-map` を開く | `document.documentElement.scrollWidth <= 390`。`[data-cheatsheet-item]`・`#btn-close-cheatsheet`・`#btn-cheatsheet-back`・`#btn-cheatsheet-practice` の高さが 40 以上 | E2E |
| 既存の E2E（あれば）を流す | 今までどおり通る | E2E |
| すべての操作の間 | `pageerror` と `console` の `error` が 0 件 | E2E |
| `node tools/check-questions.mjs` | 終了コード 0 | コマンド |
| `git diff main -- index.html` の追加行 | `#[0-9a-fA-F]{3,8}\b`・`rgb(`・`hsl(` に当たる行が無い（SVG の `d=` 属性を除く）。`text-[10px]` 以下が無い。`confirm(`・`alert(`・`prompt(` が無い | grep |

注: 「今の弱点」の並びの判定は、テストの中で `CHEATSHEETS` と回答から `missCount` を数え直し、`missCount` の多い順（同数はデータ順）に並べた `id` の列と、画面の `[data-cheatsheet-item]` の順（「今の弱点」の中）を比べる。x63・x40・x66 を間違えた場合の期待値は `prep-time`（2）、`meaning-map`（1）、`prep-phrases`（1）の順。

注: `cdn.tailwindcss.com` に届かない環境では Tailwind の見た目は付かないが、上の判定は確かめられる（40px の判定は `min-height` をスタイルで付けて満たす）。

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・保存データの形の変更が必要になったら、
実装を止めて `docs/questions/009-<件名>.md` に書くこと。

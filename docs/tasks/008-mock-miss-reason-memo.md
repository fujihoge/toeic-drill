# 008: 模試記録で、間違えた問題に「ミスの原因」を残す

- 状態: PR #33
- ブランチ: `feat/008-mock-miss-reason-memo`
- 関連: `docs/tasks/006-mock-answer-sheet.md`（模試記録の画面と保存）

## 目的

模試記録で、自分の答えが正解と違った問題（✕）に、そのとき何が起きたか（原因）を残させる。
メモを後回しにして書き忘れるのを防ぎ、書き出した JSON で、Claude が原因の傾向（先に見つけた選択肢で決める、言い換えの読み違い、など）を集計できるようにする。

## 背景

- 模試記録は 006 で作った。各問題に「迷った」と、自由記述のメモ（`note`、最大 500 文字）がある。メモは開閉式で、✕になっても何も促さないので、書き忘れやすい。
- 保存は `localStorage` のキー `toeic_mock_records_v1`（`version: 1`）。1 問分は `{ mine, key, unsure, note }`。読み込み時の検査は `normalizeMockAnswer()`、1 行の描画は `renderMockQuestions()` と `updateMockRow()`、書き出しは `#btn-mock-export` / `#btn-mock-copy` の処理が持つ。
- 本人の見立て（2026-12-20）では、取りこぼしの原因は「近い選択肢を先に見つけて、残りを読まずに選ぶ」「言い換えを読み違える」「迷って正しい答えを変える」に偏る。原因の種類を選ぶだけで残せれば、書く手間が小さくなる。
- 決まりは `claude向け引継ぎ資料.md`（単一 `index.html`、`localStorage` のキー名は変えない、色は 6 系統のクラスのみ、文字 11px 以上、`window.confirm` などは使わない）。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | ✕の行で原因タグを選べるようにし、保存・書き出し・集計・未記入の案内を足す |
| `claude向け引継ぎ資料.md` | 模試記録の節に、原因タグと `reasons` の形を足す |

## やること

1. **原因タグ（固定の 8 種）。** 次の `id` と表示名で固定する。順番もこのとおり。

   | id | 表示名 |
   |---|---|
   | `hasty` | 先に見つけた選択肢で決めた |
   | `paraphrase` | 言い換えを読み違えた |
   | `changed` | 迷って答えを変えた |
   | `vocab` | 知らない語・表現 |
   | `grammar` | 文の型・品詞を見ていない |
   | `time` | 時間切れ・焦り |
   | `careless` | ケアレス（読み落とし・マーク違い） |
   | `other` | その他 |

2. **✕の行に原因欄を出す。** 行が `data-result="wrong"` のとき、その行の下に原因欄 `[data-mock-reasons]` を表示する（正解・未採点の行では出さない）。欄には、上の 8 つのタグボタン `[data-mock-reason="<id>"]`（複数選べる、`aria-pressed` で状態、選択中は indigo）と、既存のメモ欄を並べる。
   ボタンは指で押しやすい大きさ（高さ 40px 以上、`min-height: 40px` をスタイルで付ける）。幅が足りなければ折り返す。
3. **✕になったら自動でメモ欄を開く。** 行が ✕ になった（正解を入れた結果、または自分の答えを変えた結果）とき、その行のメモ欄が閉じていれば開く（`aria-expanded="true"`）。✕でなくなっても、メモ欄の開閉は変えない。書き込み済みのメモやタグは消さない。
4. **未記入の印。** ✕で、原因タグもメモも空の行には `data-miss-blank="true"` を付け、行に rose の枠で目立たせる。タグかメモのどちらかが入れば消える。
5. **進み具合の表示。** `#mock-summary` に、模試全体の「ミスの原因未記入 N」を足す（✕が 1 問以上あるときだけ表示、N は 0 でも出す）。
6. **「未記入のミスへ」。** `#btn-mock-next-miss` を足し、押すと、今の Part の先頭から（今の Part に無ければ次の Part へ、200 の次は 1 へ戻って）原因が未記入の ✕ の最初の問題へ Part を切り替えてスクロールし、その行を一時的に目立たせる（`data-highlight="true"`、006 の「次の未入力へ」と同じ見せ方）。無ければトースト「ミスの原因はすべて記入済みです」。
7. **保存。** `answers[<番号>]` に、選んだタグの `id` の配列 `reasons` を持たせる（選択が空のときは持たせない）。`normalizeMockAnswer()` は、`reasons` が配列でなければ捨て、要素は上の 8 つの `id` だけを残し、重複を除き、表の順に並べ直す。形のほかは 006 のとおり（`version` は 1 のまま）。
   - 例: `{ "mine": "B", "key": "C", "unsure": true, "reasons": ["hasty", "paraphrase"], "note": "選択肢Bが本文の語に似ていた" }`
   - 正解が変わって ✕ でなくなっても、`reasons` は消さない。
8. **書き出し。** JSON の `questions` の各要素に `reasons`（配列、無ければ `[]`）を足す。`summary` に次を足す:
   - `reasons`: 8 つの `id` をキーにした、✕の問題でそのタグが付いた数（`{"hasty": 0, "paraphrase": 0, …}`、8 件すべて出す）
   - `missWithoutReason`: ✕で、タグもメモも空の問題の数
   既存の項目の形は変えない。
9. **バックアップ。** 006 の `mockRecords` の復元は、同じ検査（`normalizeMockAnswer()`）を通るので、`reasons` が持ち越される。復元の処理は変えなくてよい（受入条件で確かめる）。
10. **見た目。** 明るい・暗い表示の両方で読めること。幅 390px で横にはみ出さない。
11. `claude向け引継ぎ資料.md` の模試記録の節に、原因タグの 8 種と `reasons`・`summary.reasons`・`summary.missWithoutReason` の形を足す。

## やらないこと

- 原因を入れるまで次へ進めないようにする（入力のブロック）。促すだけにする。
- タグの追加・並べ替え・名前の変更を、利用者ができるようにする。
- AI チューター（Gemini）に模試記録を送る。`buildSystemPrompt` を変えない。
- 既存の `localStorage` キー名を変える。`version` を上げる。バックアップに `apiKey` を入れる。
- 自分の答えが無い問題や、正解が無い問題に原因欄を出す（✕のときだけ出す）。
- 色の値を直書きする。6 系統以外の色クラスを使う。文字を 11px 未満にする。
- `window.confirm` / `alert` / `prompt` を使う。ファイルを分ける・ビルドツールや CDN を足す。
- テストを通すために判定を緩めたり、機械で確かめる操作を省いたりする。

## 受入条件

- [ ] 自分の答えと正解が違う行（`data-result="wrong"`）だけに `[data-mock-reasons]` が出て、8 つのタグボタンが並ぶ
- [ ] 正解の行・未採点の行には `[data-mock-reasons]` が出ない
- [ ] ✕になったとき、閉じていたメモ欄が自動で開く
- [ ] タグの複数選択・解除ができ、`aria-pressed` が合う
- [ ] ✕で原因が未記入の行に `data-miss-blank="true"` が付き、タグかメモが入ると外れる
- [ ] `#mock-summary` に「ミスの原因未記入 N」が出る（✕が無いときは出ない）
- [ ] `#btn-mock-next-miss` が、未記入の ✕ の最初の問題へ移動し、無ければトーストが出る
- [ ] 保存の `reasons` が、表の順に並んだ有効な `id` の配列で、重複・不明な値が捨てられる。空の配列は保存されない
- [ ] 読み込み直しても、タグ・メモ・開閉の結果（メモの内容）が残る
- [ ] 書き出し・コピーの JSON の `questions[].reasons` と `summary.reasons`（8 件）、`summary.missWithoutReason` が仕様どおり
- [ ] バックアップを書き出して復元しても `reasons` が残る
- [ ] 006 の機能（答えの記録、迷った、メモ、採点、次の未入力へ、書き出し）が今までどおり動く
- [ ] 幅 390px ではみ出さず、タグボタンが高さ 40px 以上
- [ ] 追加・変更した部分に色の値の直書きがなく、色クラスは 6 系統だけ。文字は 11px 以上
- [ ] ブラウザのコンソールにエラーが出ない
- [ ] `node tools/check-questions.mjs` が終了コード 0
- [ ] `claude向け引継ぎ資料.md` が直っている

## テスト観点

| 観点 | 期待結果 |
|---|---|
| ✕になる流れ | 自分 B・正解 C を入れると、原因欄が出てメモが開く |
| ✕でなくなる流れ | 正解を B に直すと原因欄が消えるが、`reasons` は保存に残る |
| 未記入の案内 | 件数と「未記入のミスへ」が合う |
| 集計 | 書き出しの `summary.reasons` が、✕の問題のタグ数と一致 |
| 古い記録 | `reasons` の無い 006 の記録を読み込んでもエラーなく開く |

## 機械で確かめる操作

Playwright（Chromium）で `index.html` を `file://` で開いて確かめる。結果（各行の合否）を PR の本文に書く。
特に断りが無ければ、各操作の前に `localStorage.clear()` して読み込み直し、`#btn-open-mock` を押し、`[data-mock-part="5"]` を選ぶ。

| 操作 | 判定 | 手段 |
|---|---|---|
| 何も入れていない状態 | `[data-mock-reasons]` が 0 個、`#mock-summary` に「ミスの原因未記入」を含まない | E2E |
| 101 で自分 B のみ（正解なし） | `[data-mock-q="101"] [data-mock-reasons]` が見えない | E2E |
| 101 を自分 B・正解 B | `[data-mock-reasons]` が見えない（○） | E2E |
| 101 を自分 B・正解 C（✕） | `[data-mock-q="101"] [data-mock-reasons]` が見える。`[data-mock-reason]` が 8 個で、`data-mock-reason` の値が表の順（hasty, paraphrase, changed, vocab, grammar, time, careless, other）。メモ欄 `[data-mock-note]` が見える。`data-miss-blank="true"`。`#mock-summary` に「ミスの原因未記入 1」を含む | E2E |
| `[data-mock-reason="paraphrase"]` と `[data-mock-reason="hasty"]` を押す | 両方 `aria-pressed="true"`、`data-miss-blank` が無くなる。保存の `answers["101"].reasons` が `["hasty","paraphrase"]`（表の順）。`#mock-summary` が「ミスの原因未記入 0」 | E2E |
| `[data-mock-reason="hasty"]` をもう一度押す | `aria-pressed="false"`、保存の `reasons` が `["paraphrase"]` | E2E |
| 両方を解除 | 保存の `answers["101"]` に `reasons` が無い。`data-miss-blank="true"` が戻る | E2E |
| 101 に原因タグ無しでメモ「x」を入力 | `data-miss-blank` が無い | E2E |
| 101 の正解を B に直す（○に） | `[data-mock-reasons]` が見えない。保存の `answers["101"].reasons` は残る（先に `paraphrase` を付けてから直した場合） | E2E |
| 101 ✕（タグ・メモ空）と 105 ✕（タグ・メモ空）を作り、`#btn-mock-next-miss` | 101 の行が `data-highlight="true"`。101 に `vocab` を付けて再度押すと 105 の行が `data-highlight="true"` | E2E |
| 全部記入済みで `#btn-mock-next-miss` | トースト「ミスの原因はすべて記入済みです」 | E2E |
| Part 1 だけ ✕ が無く、Part 5 に未記入の ✕ がある状態で Part 1 を開き `#btn-mock-next-miss` | Part 5 に切り替わり、その行が `data-highlight="true"` | E2E |
| `localStorage` に `answers:{"101":{"mine":"B","key":"C","reasons":["time","zzz","hasty","hasty","vocab"]}}` を入れて読み込み直し、101 の行を表示し、何かタグを押して戻す | エラーなし。保存し直した後の `reasons` が `["hasty","vocab","time"]`。`reasons` が `"x"`（文字列）のときは `reasons` が保存から消える | E2E |
| 006 の古い形（`reasons` 無し）の記録を読み込む | エラーなし、各行が今までどおり表示される | E2E |
| 101 ✕（reasons: hasty, paraphrase）、102 ✕（reasons: hasty）、103 ✕（タグ・メモ空）、104 ○ で `#btn-mock-export` | `summary.reasons` が 8 件で `hasty:2, paraphrase:1` ほか 0。`summary.missWithoutReason` が 1。`questions[100].reasons` が `["hasty","paraphrase"]`、`questions[103].reasons` が `[]` | E2E |
| `#btn-mock-copy`（`navigator.clipboard.writeText` を差し替えて受け取る） | 受け取った JSON が、`exportedAt` を除いて書き出しと一致 | E2E |
| バックアップを書き出し、`localStorage` を空にして復元 | 101 のタグが `aria-pressed="true"` のまま。どこにも `apiKey` が無い | E2E |
| 幅 390px でパネルを開き、✕の行を表示 | `document.documentElement.scrollWidth <= 390`、各 `[data-mock-reason]` の高さが 40 以上 | E2E |
| 006 の E2E（あれば）を流す | 今までどおり通る | E2E |
| すべての操作の間 | `pageerror` と `console` の `error` が 0 件 | E2E |
| `node tools/check-questions.mjs` | 終了コード 0 | コマンド |
| `git diff main -- index.html` の追加行 | `#[0-9a-fA-F]{3,8}\b`・`rgb(`・`hsl(` に当たる行が無い（SVG の `d=` 属性を除く）。`text-[10px]` 以下が無い。`confirm(`・`alert(`・`prompt(` が無い | grep |

注: `cdn.tailwindcss.com` に届かない環境では Tailwind の見た目は付かないが、上の判定は確かめられる（40px の判定は 006 と同じく `min-height` をスタイルで付けて満たす）。

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・保存データの形の変更（`version` の変更を含む）が必要になったら、
実装を止めて `docs/questions/008-<件名>.md` に書くこと。

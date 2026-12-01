# 003: Extra の日本語訳を最初は隠し、ボタンで表示する

- 状態: PR #11
- ブランチ: `feat/003-p5x-translation-toggle`
- 関連: `docs/tasks/002-p5-extra-adverb-conjunction.md`（Extra ページ本体。この仕様は 002 の「日本語訳は常に表示」を置き換える）

## 目的

Part 5 の Extra（副詞・接続詞）で、日本語訳が最初から見えていると英文を読まずに答えられてしまう。
日本語訳は最初は隠し、ボタンを押したときだけ表示する。

## 背景

- Extra は `index.html` の `#p5-extra-view`。問題カードの上から、見出し行（`#p5x-type`・`#p5x-answer-status`）→ 日本語訳 `#p5x-translation` → 英文 `#p5x-sentence` → 選択肢 `#p5x-options` → ヒント（`#btn-p5x-hint` と `#p5x-hint`）の順。
- 日本語訳は `renderExtraQuestion()` で `q.ja` を入れているだけで、いまは常に見えている。
- ヒントの開閉は `setExtraHintVisible(visible)` / `toggleExtraHint()` で、ボタンの文言と `aria-expanded` を切り替え、問題を移ると `showExtraQuestion()` / `refreshExtraProgress()` で閉じる。キーボードは Extra 表示中に `h` でヒントの開閉（`init()` 末尾の `keydown`）。日本語訳もこの作りにそろえる。
- 配色は monolith の決まり（`white / slate / indigo / emerald / rose / amber` のクラスだけ、色の値の直書きなし、文字 11px 以上）。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | 日本語訳の開閉ボタンと表示処理、キーボード操作 |
| `claude向け引継ぎ資料.md` | Extra の説明の「日本語訳」の箇所を、最初は隠れていてボタンで出す、に直す |

## やること

1. **開閉ボタンを足す。** `#p5x-translation` の直前（見出し行と英文の間）に `id="btn-p5x-translation"` のボタンを置く。
   - 閉じているとき「日本語訳を見る」、開いているとき「日本語訳を隠す」。`aria-expanded="false" | "true"`、`aria-controls="p5x-translation"`。
   - 見た目は `#btn-p5x-hint` にそろえる（白地＋slate の枠、`hover:bg-indigo-50` など）。小さめでよい（`text-xs` 以上）。
2. **最初は隠す。** `#p5x-translation` には最初から `hidden` を付ける。中身（`q.ja`）は今までどおり入れてよい。
   ボタンを押すと `hidden` を外して見せ、もう一度押すと隠す。
3. **問題を移ると隠れた状態に戻す。** 前へ・次へ・番号ストリップ・フィルター切替・解き直し・バックアップ読み込み・全リセット（`showExtraQuestion()`・`refreshExtraProgress()` を通る経路）と、本番形式や Part 6/7 から Extra に戻ったとき（`switchP5Mode()` / `renderCurrentView()` の経路。いまはここでヒントも閉じていないので、日本語訳は必ず閉じること）では、日本語訳を閉じた状態で描く。回答しても自動では開かない（開いていればそのまま）。
4. **キーボード。** Extra 表示中に `j` で日本語訳の開閉（`h` と同じ扱い。入力欄にフォーカスがあるとき・モーダルが開いているときは反応しない）。回答済みかどうかに関係なく効く。
5. 日本語訳の開閉は保存しない（`localStorage` に書かない）。`hintUsed` のような記録も付けない。
6. `claude向け引継ぎ資料.md` の Extra の説明を直す。

## やらないこと

- 日本語訳の文言・問題データ（`EXTRA_P5_QUESTIONS`）を変えない。
- 本編 Part 5・Part 6/7 の和訳表示（Part 6/7 の `passageJaVisible` など）に触れない。
- ヒントの動き・回答・保存（`toeic_p5_byok_extra_progress_v1` の形）・フィルター・ストリップ・AI チューター（`buildSystemPrompt` に和訳を渡すこと）を変えない。
- `localStorage` のキーを足さない。
- 色の値を直書きしない。6 系統以外の色クラスを使わない。ファイルを分けない・ビルドツールや CDN を足さない。
- テストを通すために判定を緩めたり、機械で確かめる操作を省いたりしない。

## 受入条件

- [ ] Extra を開いた直後、`#p5x-translation` が `hidden` を持ち、`#btn-p5x-translation` が `aria-expanded="false"`・文言「日本語訳を見る」
- [ ] `#btn-p5x-translation` を押すと `#p5x-translation` が見え（`hidden` なし）、文字が表示中の問題の `ja` と一致し、ボタンが `aria-expanded="true"`・「日本語訳を隠す」。もう一度押すと元に戻る
- [ ] `#btn-p5x-translation` が `#p5x-sentence` より上にある
- [ ] 日本語訳を開いたまま、前へ・次へ・番号ストリップ・フィルター切替・解き直し・本番形式に切り替えて戻る、のどれをしても、表示される問題の日本語訳は閉じている
- [ ] 回答しても日本語訳の開閉状態は変わらない（閉じていれば閉じたまま、開いていれば開いたまま）
- [ ] Extra 表示中に `j` で開閉できる。本番形式・Part 6/7 では `j` で何も起きない
- [ ] 日本語訳を開閉しても `localStorage` が変わらない
- [ ] 002 の受入条件のうち「日本語訳が答える前から見える」以外は、今までどおり成り立つ（ヒント・回答・保存・フィルター・ストリップ・解き直し・AI・バックアップ）
- [ ] 追加・変更した部分に色の値の直書きがなく、色クラスは 6 系統だけ。文字は 11px 以上
- [ ] ブラウザのコンソールにエラーが出ない
- [ ] `claude向け引継ぎ資料.md` が直っている

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 初期表示 | 日本語訳は隠れ、ボタンだけ見える |
| 開閉 | ボタンと `j` で開く・閉じる、文言と `aria-expanded` が変わる |
| 移動 | どの移動でも次の問題は閉じた状態 |
| 回答 | 開閉状態がそのまま |
| ヒントとの独立 | 日本語訳とヒントを別々に開閉できる |
| 暗い表示・スマホ幅（390px） | ボタンが読め、崩れない（人の目で確認＋はみ出しの機械確認） |

## 機械で確かめる操作

Playwright（Chromium）で `index.html` を `file://` で開いて確かめる。結果（各行の合否）を PR の本文に書く。
各操作の前に `localStorage.clear()` して読み込み直し、`[data-p5-mode="extra"]` を押して Extra を開く。

| 操作 | 判定 | 手段 |
|---|---|---|
| Extra を開いた直後 | `#p5x-translation` が `hidden` を持つ。`#btn-p5x-translation` が `aria-expanded="false"`、文字に「日本語訳を見る」を含む。`#btn-p5x-translation` の `getBoundingClientRect().top` が `#p5x-sentence` より小さい | E2E |
| `#btn-p5x-translation` を押す | `#p5x-translation` が `hidden` を持たず、文字が x01 の `ja`（`出荷が2日遅れて到着したにもかかわらず、顧客は注文を取り消さなかった。`）と一致。`aria-expanded="true"`、文字に「日本語訳を隠す」を含む | E2E |
| もう一度押す | `#p5x-translation` が `hidden` を持つ、`aria-expanded="false"` | E2E |
| 開いたまま `#btn-p5x-next` | 表示中が x02、`#p5x-translation` が `hidden` を持つ | E2E |
| 開いたままストリップの `[data-q-id="x05"]` | `#p5x-translation` が `hidden` を持つ | E2E |
| 開いたままフィルター「未解答」 | `#p5x-translation` が `hidden` を持つ | E2E |
| 開いたまま本番形式 → Extra | `#p5x-translation` が `hidden` を持つ | E2E |
| X1 で開いてから正解（index 0）を押す | `#p5x-translation` が `hidden` を持たない。`#p5x-result[data-state="correct"]` | E2E |
| X1 で開かずに正解を押す | `#p5x-translation` が `hidden` を持つ | E2E |
| X1 で正解 → 開く → 「この問題を解き直す」 | `#p5x-translation` が `hidden` を持つ | E2E |
| `j` を押す → もう一度 `j` | 1 回目で `hidden` なし、2 回目で `hidden` あり | E2E |
| 本番形式で `j` | エラーが出ず、`#p5-main-view` の表示が変わらない | E2E |
| 日本語訳だけ開く | `#p5x-hint` は `hidden` のまま。ヒントだけ開いても `#p5x-translation` は `hidden` のまま | E2E |
| 開閉の前後で `JSON.stringify(localStorage)` | 同じ | E2E |
| X1 でヒントを開いてから答える | `toeic_p5_byok_extra_progress_v1` の `x01.hintUsed` が `true`（002 のまま） | E2E |
| 幅 390px で Extra を開き日本語訳を開く | `document.documentElement.scrollWidth <= 390` | E2E |
| すべての操作の間 | `pageerror` と `console` の `error` が 0 件 | E2E |
| `git diff main -- index.html` の追加行 | `#[0-9a-fA-F]{3,8}\b`・`rgb(`・`hsl(` に当たる行が無い（SVG の `d=` 属性を除く）。`text-[10px]` 以下が無い | grep |

注: `cdn.tailwindcss.com` に届かない環境では Tailwind の見た目は付かないが、上の判定はそのまま確かめられる。

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・保存データの形の変更が必要になったら、
実装を止めて `docs/questions/003-<件名>.md` に書くこと。

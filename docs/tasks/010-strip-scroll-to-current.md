# 010: 問題番号ストリップを表示中の問題まで自動で横スクロールする

- 状態: PR #39
- ブランチ: `feat/010-strip-scroll-to-current`
- 関連: `docs/tasks/001-p5-answered-state.md`（本編の番号ストリップ）、`docs/tasks/002-p5-extra-adverb-conjunction.md`（Extra の番号ストリップ）

## 目的

Part 5 の番号ストリップ（本編 `Q1`〜、Extra `X1`〜）は、問題を移るたびに作り直されて先頭（Q1・X1）に戻ってしまう。
表示中の問題のボタンが、いつもストリップの見える範囲（なるべく真ん中）に来るようにして、今どこを解いているかと前後の問題の状態が一目で分かるようにする。

## 背景

- アプリは `index.html` 1 ファイルだけ（Tailwind CDN＋インライン JS、ビルドなし）。決まりは `claude向け引継ぎ資料.md`（`localStorage` のキー名は変えない、色は 6 系統のクラスのみ、文字 11px 以上 など）。
- 番号ストリップは 2 本ある。どちらも `class="flex gap-2 overflow-x-auto …"` の横スクロール。
  - 本編: `#p5-question-strip`（`questions`、今は 20 問）
  - Extra: `#p5x-question-strip`（`EXTRA_P5_QUESTIONS`、今は 72 問。スマホ幅では 1 画面に 4〜5 個しか見えない）
- 両方とも `renderP5QuestionStrip(stripId, deck, answers, displayedId, prefix)` が `strip.innerHTML = ''` で作り直す。表示中の問題のボタンには `aria-current="true"` が付く。
  - 本編は `updateStatsAndFiltersUI()` の最後から、Extra は `renderExtraQuestion()` の中から呼ばれる。作り直しで `scrollLeft` が 0 に戻るのが今回の原因。
- 本編 / Extra の切り替えは `switchP5Mode()`、Part の切り替えは `switchPart()`。どちらも画面を表示してから `renderCurrentView()` で描き直すので、そこでストリップは見えている。
- スマホでは下部タブ（`#tab-quiz` / `#tab-ai`、`switchMobileTab()`）で `#pane-quiz` が `hidden`（`display:none`）になる。非表示の間にストリップが作り直されると、表示に戻しても位置は合っていない（ブラウザによっては非表示にしただけで 0 に戻る）。
- ストリップが見えていない（`display:none` の中にある）間は、位置を計算できない。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | ストリップを表示中の問題まで横スクロールする関数を足し、`renderP5QuestionStrip()` の最後と `switchMobileTab()` の「問題に戻る」側から呼ぶ |
| `claude向け引継ぎ資料.md` | 番号ストリップの説明（Part 5 の回答状態・Extra の節）に、表示中の問題まで自動で横スクロールすることを 1〜2 行で追記 |

## やること

1. **横スクロールの関数を足す。** `scrollQuestionStripToCurrent(strip)`（名前はこのとおり）を作る。
   - `strip` の中の `[aria-current="true"]` のボタンを探す。無ければ何もしない。
   - `strip.clientWidth === 0`（見えていない）なら何もしない。
   - ボタンの中心がストリップの見える幅の中心に来るよう、`strip.scrollLeft` を設定する。位置は `getBoundingClientRect()` の差から求める（例: `strip.scrollLeft += (btnRect.left + btnRect.width / 2) - (stripRect.left + stripRect.width / 2)`）。端の問題では、ブラウザの範囲内に収まる（先頭なら 0、末尾なら右端）。
   - 動かすのは **ストリップの `scrollLeft` だけ**。`scrollIntoView()` は使わない（ページや `#pane-quiz` の縦位置まで動いてしまうため）。
   - アニメーションは付けない（すぐ移る）。
2. **作り直したあとに呼ぶ。** `renderP5QuestionStrip()` の最後（ボタンを並べ終えたあと）で `scrollQuestionStripToCurrent(strip)` を呼ぶ。これで本編・Extra の両方、次へ・前へ・番号ボタン・フィルター切替・解き直し・本編/Extra 切替・Part 切替・読み込み直後のどれでも位置が合う。
3. **スマホで問題タブに戻ったときに呼ぶ。** `switchMobileTab()` で `#pane-quiz` を表示に戻したあと、`#p5-question-strip` と `#p5x-question-strip` の両方に `scrollQuestionStripToCurrent()` を呼ぶ（見えていない方は 1. の判定で何もしない）。
4. `claude向け引継ぎ資料.md` に追記する（対象ファイルの表のとおり）。

## やらないこと

- 最後に開いていた問題を覚えて、読み込み直したときにそこから始める、といった変更はしない（新しい保存キーが要るため。必要なら別タスク）。読み込み直後の表示中の問題は今までどおり。
- ストリップの見た目（ボタンの色・大きさ・並び・文言・`aria-*`）、クリックしたときの移動の仕方を変えない。
- `scrollIntoView()`・`window.scrollTo()`・`#pane-quiz` の `scrollTo()` をこの機能のために足さない。ページの縦位置を動かさない。
- Part 6/7 の画面・模試記録・チートシートは変えない。
- `localStorage` のキー名・データの形を変えない。新しいキーを足さない。
- ファイルを分けない・ビルドツールや `package.json` を足さない・CDN を増やさない。AI モデル名・API キーの扱いに触れない。
- テストを通すために判定を緩めたり、機械で確かめる操作を省いたりしない。

## 受入条件

- [ ] `index.html` に `scrollQuestionStripToCurrent` があり、`renderP5QuestionStrip()` の最後と `switchMobileTab()` の問題タブ側から呼ばれている
- [ ] `scrollQuestionStripToCurrent` は `scrollIntoView` を使わず、ストリップの `scrollLeft` だけを変える
- [ ] スマホ幅（390×844）の Extra で、次へ・前へ・番号ボタンのどれで問題を移っても、表示中の問題のボタンがストリップの見える範囲に丸ごと入る
- [ ] 先頭の問題ではストリップの `scrollLeft` が 0、最後の問題では右端（`scrollWidth - clientWidth`）になる
- [ ] スマホ幅で AI タブに切り替えて問題タブに戻っても、表示中の問題のボタンが見える範囲にある
- [ ] Part 6 へ切り替えて Part 5 に戻ったとき、本編 → Extra に切り替えたときも、表示中の問題のボタンが見える範囲にある
- [ ] 本編 Part 5 でも同じに動く（スマホ幅で Q20 を開くと Q20 のボタンが見える）
- [ ] ストリップの横スクロールが起きても、`window.scrollY` と `#pane-quiz` の `scrollTop` が変わらない
- [ ] コンソールにエラーが出ない
- [ ] `claude向け引継ぎ資料.md` に追記がある
- [ ] 下の「機械で確かめる操作」がすべて合格

## テスト観点

| 観点 | 期待結果 |
|---|---|
| Extra で次へを押し続ける | X40 を開いたとき X40 のボタンがストリップの真ん中付近に見える |
| 端の問題 | X1 で左端、X72 で右端 |
| AI タブから戻る | 位置が保たれる（先頭に戻らない） |
| PC 幅 | 全ボタンが収まるなら何も動かない（`scrollLeft` 0 のまま）、収まらないなら同じく表示中が見える |
| 縦位置 | ページ・問題ペインが上下に動かない |

## 機械で確かめる操作

Playwright（Chromium）で `index.html` を `file://` で開き、ビューポート 390×844 で確かめる。結果（各行の合否）を PR の本文に書く。
各操作の前に `localStorage.clear()` して読み込み直す。
「見える範囲に丸ごと入る」は、`btn = strip.querySelector('[aria-current="true"]')` について `btn.getBoundingClientRect().left >= strip.getBoundingClientRect().left - 1` かつ `btn.getBoundingClientRect().right <= strip.getBoundingClientRect().right + 1` で判定する。

| 操作 | 判定 | 手段 |
|---|---|---|
| Part 5 で Extra に切り替える（`#p5-mode-switch [data-p5-mode="extra"]`） | `#p5x-question-strip` の `scrollLeft` が 0、`aria-current` が `x01` のボタン | E2E |
| そこから `#btn-p5x-next` を 39 回押す | 表示中が 40 問目、そのボタンが見える範囲に丸ごと入り、`scrollLeft > 0` | E2E |
| 続けて `#p5x-question-strip [data-q-id="x60"]` を押す | `x60` のボタンが見える範囲に丸ごと入る | E2E |
| 続けて `#btn-p5x-prev` を押す | `x59` のボタンが見える範囲に丸ごと入る | E2E |
| 続けて `#p5x-question-strip [data-q-id="x72"]` を押す | `scrollLeft` が `scrollWidth - clientWidth` との差 1 以内 | E2E |
| `x40` を開いた状態で `#tab-ai` を押し、`#tab-quiz` を押す | `x40` のボタンが見える範囲に丸ごと入る | E2E |
| `x40` を開いた状態で Part 6 のタブ（`[data-part="part6"]`）、Part 5 のタブ（`[data-part="part5"]`）の順に押す | `x40` のボタンが見える範囲に丸ごと入る | E2E |
| 本編で `#btn-top-next` を 19 回押す | 表示中が `q20`（20 問目）、`#p5-question-strip` でそのボタンが見える範囲に丸ごと入る | E2E |
| `x40` を開き、本編に切り替えて（`[data-p5-mode="main"]`）から Extra に戻す | `x40` のボタンが見える範囲に丸ごと入る | E2E |
| 上の各操作の直前・直後で `window.scrollY` と `#pane-quiz` の `scrollTop` を比べる（番号ボタンを押す操作のみ。Part・モード切替は元から上へ戻すので除く） | 変わらない | E2E |
| 全操作を通して | `pageerror` とコンソールの error が 0 件 | E2E |
| `index.html` の `scrollQuestionStripToCurrent` 関数本体を読む | `scrollIntoView` を含まない | 目視 / grep |

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・DBスキーマ変更が必要になったら、
実装を止めて `docs/questions/010-<件名>.md` に書くこと。

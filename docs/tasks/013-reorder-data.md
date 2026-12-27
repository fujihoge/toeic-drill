# 013: 並び替え問題のデータと検査を足す

- 状態: PR #45
- ブランチ: `feat/013-reorder-data`
- 関連: `docs/tasks/data/013-reorder.json`（問題データの正本）、`docs/tasks/017-reorder-screen.md`（このデータを使う画面。このタスクでは作らない）

（元の 013 を 013・017・018 に分けた 1 本目。）

## 目的

Part 5 の間違いを「語句の並び替え」で解き直す機能の準備として、問題データを `index.html` に入れ、検査スクリプトで守れるようにする。画面はまだ変わらない。

## 背景

- アプリは `index.html` 1 ファイルだけ（Tailwind CDN＋インライン JS、ビルドなし）。決まりは `claude向け引継ぎ資料.md`（既存の `localStorage` キー名は変えない、色は 6 系統のクラスのみで値を直書きしない、文字 11px 以上）。
- 公式問題集の問題文は著作権のためアプリに入れない。データの `mock`（`r01`〜`r16`）は論点だけを合わせた自作の文である。
- 検査スクリプトは `index.html` の「APPLICATION SCRIPT」から「STORAGE KEYS」の目印までを評価してデータを読む。`P5_REORDER` もこの範囲に入れる。

## 対象ファイル

| ファイル | 変更内容 |
|---|---|
| `index.html` | `P5_REORDER` の定数を足すだけ |
| `tools/check-questions.mjs` | 並び替えデータの検査を足す |
| `claude向け引継ぎ資料.md` | 「現在の実装仕様」にデータの形の節を足す。問題を足す・直すときの決まりに「並び替えのデータも足す・直す」を足す |
| `docs/plan/question-maintenance.md` | 「流れ」の 2 に、問題を足すときは並び替えのデータも足すことを 1 行足す |

## やること

### 1. データ

`docs/tasks/data/013-reorder.json` の中身を、`EXTRA_P5_QUESTIONS` の定義の直後に `const P5_REORDER = {…};` としてそのまま入れる（値を書き換えない）。量が多いので手で打ち直さず、使い捨てのスクリプトでファイルから差し込む（スクリプトはコミットしない）。

- `questions[<問題ID>]`: 本編 `q1`〜`q20` と Extra `x01`〜`x72` の全 92 問。
  - `chunks`: 正しい順に並べた語句。半角空白でつなぐと、元の問題文（本編は `question`、Extra は `sentence`）と一致する。空所 `_______` を含む語句がちょうど 1 つある（`_______,` のように句読点が付くものもある）。
  - `alts`（ある問題だけ）: ほかにも正解とする並び。`chunks` の添字の配列。
  - `ja`（本編だけ）: 和訳。Extra は元の問題の `ja` を使う。
- `mock[]`: 16 問。`id` / `topic` / `ja` / `chunks` / `answer`（空所に入る語）/ `decoy`（使わない語）/ `explanation` / `alts`。

### 2. 検査スクリプト

`tools/check-questions.mjs` に足す（`P5_REORDER` も読み出す。定義が無ければ違反として報告する）。違反は今と同じ形式で出し、終了コード 1。

- `DEFAULT_QUESTIONS` と `EXTRA_P5_QUESTIONS` の全問に `questions[<id>]` があり、逆に余分な ID が無い。
- `chunks` は 4〜7 個の空でない文字列で、`_______` を含むものがちょうど 1 つ。q・x は半角空白でつなぐと問題文と一致する。
- 空所を除いた `chunks` どうし、および空所の語句を各選択肢（`mock` は `answer` と `decoy`）で埋めたものとの間に、同じ文字列が無い。
- `alts` があれば、各要素が `0`〜`chunks.length-1` の並べ替えで、`chunks` の順そのものではない。
- `ja` は本編の `questions` と `mock` で空でない文字列。`mock` の `topic`・`answer`・`decoy`・`explanation` も空でなく、`answer` と `decoy` が違い、`id` は既存の `checkId` に通す（ほかの問題と重ならない）。
- 合格時の `OK:` の行の末尾に `/ 並び替え <questions の数> 問＋模試 <mock の数> 問` を足す。

## やらないこと

- 画面・記録・`localStorage` のキーを足さない（017・018 で行う）。
- `013-reorder.json` と既存の問題データを変えない。データに誤りがあると思ったら「判断が必要になったら」に従う。
- 既存の検査を緩めない・消さない。ライブラリを足さない。

## 受入条件

- [ ] `P5_REORDER` が `docs/tasks/data/013-reorder.json` と同じ中身（JSON として一致）
- [ ] 検査スクリプトが上の違反を見つけ、今のデータで合格する
- [ ] `index.html` の変更は `P5_REORDER` の追加だけ
- [ ] `claude向け引継ぎ資料.md` と `docs/plan/question-maintenance.md` の追記がある
- [ ] 下の「機械で確かめる操作」がすべて合格

## テスト観点

| 観点 | 期待結果 |
|---|---|
| 問題文だけ直して並び替えのデータを直し忘れる | 検査が落ちる |
| 問題を足して並び替えのデータを足し忘れる | 検査が落ちる |

## 機械で確かめる操作

結果（各行の合否）を PR の本文に書く。

| 操作 | 判定 | 手段 |
|---|---|---|
| `node tools/check-questions.mjs` | 終了コード 0、`並び替え 92 問＋模試 16 問` を含む | コマンド |
| `index.html` の写しで、(a) x18 の `chunks` の 1 語を変える、(b) x19 の項目を消す、(c) r01 の `decoy` を `locks` にする、(d) x21 の `alts` に重複した添字を入れる | それぞれ終了コード 1 で、該当の ID が出る | コマンド |
| `P5_REORDER` と `docs/tasks/data/013-reorder.json` を JSON にして比べる | 一致 | コマンド |
| `git diff main -- index.html` | 追加行だけで、削除行が無い | コマンド |

## 判断が必要になったら

アーキテクチャ変更・依存追加・破壊的変更・既存の保存データの形の変更が必要になったら、
実装を止めて `docs/questions/013-<件名>.md` に書くこと。

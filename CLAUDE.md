# CLAUDE.md（toeic-drill）

まず `claude向け引継ぎ資料.md` を読むこと。アプリの構成・守るべき決まり（単一の `index.html`、localStorage のキー名、モデル名など）はそちらにある。

## 役割の分担

- 実装（コーディング）は外注リグ（Codex・agy）に回す。Claude は設計・タスク仕様・レビューを担当する。
- タスク仕様は `docs/tasks/NNN-<slug>.md` に、`task-spec` の手順で書く。番号は既存の続き。

## 外注リグの使い方

- **外注の依頼は、仕事をしている各スレッド（Claude）が自分で出す。人に依頼文を貼らせたり、手で流させたりしない**（ミスを避けるため）。
- 流れ:
  1. タスク仕様を書いて PR にし、マージする（下の「PR とマージ」）。
  2. 依頼を出す。手元の PC（FUJIPC）で `[run]` のセッションが動いていればそこへ依頼文を送る。動いていなければ、Remote Control を `C:\Users\zimad\workspace`（dev-workspace）で開き、`bin\run-outsource.ps1` で流す。依頼文の書式と下見は `outsource-request` の手順に従う。
     - リポジトリ名は `toeic-drill`（手元の `products\toeic-drill` に clone 済み）。
     - 外注先の既定は agy（2026-12-05 から。codex の契約は切れている）。agy のモデルは依頼ごとに `gemini-4-hydrogen-high` か `gemini-4-neon-medium` を保守者が選ぶ（dev-workspace の env.md 6-37・6-38）。指定が無ければ保守者に聞く。
     - 判定役（実装後の受入条件の判定）も agy で動く（既定 `gemini-4-neon-medium`。env.md 6-40）。codex で流すときだけ依頼の 1 行目の末尾に `codex` を付ける。
  3. 外注の PR ができたら、仕様の受入条件どおりかをレビューする（E2E を自分でも流す）。判定役の結果が無いときは、自分のレビューで代える。
  4. 仕様の状態欄（`- 状態:`）を `PR #N` に更新する。
- 外注のブランチ（`feat/NNN-*`）には Claude から push しない。直したい点は、マージ後に別の PR で直す。

## PR とマージ

- PR の作成からマージまでは、人の確認を待たずに自動で進めてよい。仕様の PR は自己確認が済んだら、外注の PR はレビューが通ったらマージする。
- マージ前に、レビューで見つけた問題が残っていないことを確かめる。問題があれば直す（または後片付けの PR を出す）か、人に判断を仰ぐ。

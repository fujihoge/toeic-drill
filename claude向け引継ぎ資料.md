# 開発引き継ぎドキュメント（Claude向け）

## 1. プロジェクト概要

- **アプリ名**: TOEIC Part 5 900+ 演習 & AIチューター (BYOK)
- **対象リポジトリ**: `https://github.com/fujihoge/toeic-drill`
- **公開URL (GitHub Pages)**: `https://fujihoge.github.io/toeic-drill/`
- **デザインシステム参照元**: `https://github.com/fujihoge/design-system`（`systems/monolith/`）
- **アーキテクチャ方針**:
  - **単一ファイル完結（`index.html` のみ）**。ビルドツール不要で GitHub Pages にそのまま配置できる構成を維持する。
  - 例外として、毎朝の push 通知を受けるサービスワーカー `sw.js` を別ファイルで置く（ブラウザの決まりで別ファイルが必須なため）。`sw.js` に `fetch` の処理は置かず、ページやファイルをキャッシュしない。送る側の Cloudflare Workers は公開ページとは別の `worker/` に置く。
  - 現在は Tailwind CSS (CDN) と `<style>` タグ、バニラJS（インライン `<script>`）で実装されている。

---

## 2. 最優先の引き継ぎタスク

### タスクA：`monolith` デザインシステムの配色・トークン反映（2026-11-29 対応済み・第4版）
- **対応内容**: Part 5/6/7 版の `index.html` に monolith 第4版を反映した。
  - `<style>` の先頭に正本 `systems/monolith/tokens/tokens.css` の begin〜end 区画をそのまま貼った（区画の中は書き換えない。正本が変わったら貼り直す）。
  - Tailwind のクラス名はそのまま使い、`tailwind.config` で `white` / `slate` / `indigo` / `emerald` / `rose` / `amber` を `--c-*` 変数に読み替えている。`--c-*` は区画の直後の「toeic-drill」節で monolith のトークンに割り当てる（slate=地・面・線・文字、indigo=押せるもの（ネイビー）、emerald=ok、rose=bad、amber=warn）。
  - 反転面（類題チェックのカード・トースト・スマホの選択ドック・黒いボタン）は ID で `--c-*` を反対の表示の値に差し替えている。新しく黒い面を足すときはこの一覧に ID を足す。
  - 明るい表示は第4版、**暗い表示は `systems/monolith-lime` の値**（2026-11-29 fujihoge の指定）。第4版の区画は一字一句そのまま貼り、その後ろの節で暗い表示の値だけ lime に差し替えている。lime の光（`--glow`）は暗い表示の選択中の Part タブだけ。反転面は、明るい表示では lime の暗い値、暗い表示では第4版の明るい値を使う。
  - 暗い表示は OS の設定に追従（`data-theme` の切替 UI は未実装）。Google Fonts は外し、システムフォントにした。文字は 11px 以上、太さは 400/600。
  - **色の値を直書きしない**こと（`:root` とテーマの節の外に `#xxx` を書かない）。新しい色クラスは上の6系統から選ぶ。問題データ内の SVG 図版の色は「利用者のデータの色」なので対象外。
- 以下は依頼時の内容（記録として残す）。
- **背景**: ユーザー所有のデザインシステムリポジトリ（`fujihoge/design-system`）配下の `monolith` の配色・トーン＆マナーを本アプリの画面全体に反映したい。
- **参照すべきファイル**（`design-system` リポジトリ内）:
  - `systems/monolith/tokens/tokens.css`
  - `systems/monolith/web/design-system.md`
  - `systems/monolith/concept/palette-review-2026-11-18.html`（最新パレット確認用）
  - その他 `systems/monolith/` 内の作成例（必要に応じて確認）
- **要件**:
  - 現在のデフォルト配色（Tailwind の `slate` / `indigo` ベース）を `monolith` のCSS変数・カラーパレット・コントラスト・タイポグラフィ方針に合わせて置き換える。
  - 既存の機能（2ペイン構成、モバイル下部タブ、類題チェックのダークカード、正誤フィードバック色、AIチャットのMarkdown表示、フローティング選択ボタン、モーダル等）の視認性・操作性を損なわないように適用する。

---

## 3. 現在の実装仕様（`index.html`）

### レイアウト構成
- **ヘッダー（固定）**: タイトル、正答率・平均秒数ピル、問題タイマーピル、模試記録ボタン、データ管理ボタン、API設定ボタン（未設定時は赤いドット表示）。
- **2ペインワークスペース**:
  - **左ペイン（`#pane-quiz`）**: フィルターバー（すべて / 未解答 / 要復習）、問題カード、解説パネル（核心解説・スラッシュリーディング訳・全選択肢分析）、類題チェックカード（`#miniquiz-card`）、前後ナビゲーション。
  - **右ペイン（`#pane-ai`）**: 問題別AIチューター（`lg` 以上で常時表示、モバイルは下部タブバーで「問題・解説」「AI質問」を切替）。累計コストバー、チャット履歴、引用プレビューバー（`#quoted-selection-bar`）、クイック質問チップ、入力フォーム。

### Part 5 の回答状態（タスク 001）
- Part 5 は保存済みの回答を再表示時に復元し、選択肢の正誤・解答時間・解説を表示する（タイマー停止・再回答不可）。問題カードの状態ピルで「✓ 正解 / ✕ 不正解 / 未解答」を示す。
- フィルターに関係なく全問を元の順番で並べる番号ストリップから移動でき、フィルター外の問題を選ぶと「すべて」に切り替わる。ストリップの再描画時やモバイルで問題タブに戻ったときは、表示中の問題のボタンが見える範囲の中央付近に来るよう `scrollLeft` で自動横スクロールする。
- 解説下部の「この問題を解き直す」は、その問題の回答だけを削除してタイマーを再開する。累計は減らさず、類題の回答状態は保存・復元しない。

### Part 5 Extra（タスク 002・003）
- Part 5 の「Extra 副詞・接続詞」で、和訳・ヒント付きの72問（x33〜x72 は苦手分析にもとづく追加分: 品詞・前置詞接続詞副詞・文の骨組み・コロケーション。x57〜x72 は前置詞の後ろの形と意味を重点にしたもの）を練習できる。フィルター、番号ストリップ（表示中の問題まで自動で横スクロール）、解き直し、問題別AIチューターに対応。
- 日本語訳は最初は隠れており、「日本語訳を見る」ボタンまたは `j` キーで開閉できる。回答しても開閉状態は変わらず、問題の移動や Extra への切り替えで閉じる。開閉状態は保存しない。
- 回答とヒントの利用状況は `toeic_p5_byok_extra_progress_v1` に保存する。バックアップと全回答リセットの対象で、本番形式の集計とは独立する。
- 問題を足す場合は `EXTRA_P5_QUESTIONS` に既存の問題と同じ形式で追加する。

### 模試記録（タスク 006・008）

- ヘッダーの「模試記録」から全画面パネルを開き、模試ごとに TOEIC L&R の 200 問を記録する。閉じるボタンと Esc に対応し、パネル内で既存の演習用ショートカットは反応しない。
- Part 1〜7 を切り替え、自分の答え・正解・「迷った」・500 文字までのメモを入力できる。Part 2 の選択肢は A〜C。答えと正解がそろった行を採点し、「次の未入力へ」は現在の Part の先頭から自分の答えが空の問題を探す。
- 不正解（✕）の行にはミスの原因タグ（複数選択可）を表示し、✕になったときに閉じていたメモ欄を自動で開く。原因タグもメモも空の✕行は未記入として強調表示し、サマリーに「ミスの原因未記入 N」を表示、「未記入のミスへ」で最初の未記入✕行へ移動できる。
  - 原因タグ（固定 8 種・順固定）: `hasty`（先に見つけた選択肢で決めた）、`paraphrase`（言い換えを読み違えた）、`changed`（迷って答えを変えた）、`vocab`（知らない語・表現）、`grammar`（文の型・品詞を見ていない）、`time`（時間切れ・焦り）、`careless`（ケアレス（読み落とし・マーク違い））、`other`（その他）。
- 模試名・入力内容・模試ごとに最後に開いた Part を `toeic_mock_records_v1` に随時保存する（`answers[<番号>].reasons` は選択中の `id` を表の順で保持し、空のときは持たせない。✕でなくなっても保持する）。パネルを開くと入力モードは「自分の答え」から始まる。
- 選んだ模試は全 200 問の回答・採点情報を分析用 JSON としてダウンロード・コピーできる。`questions[]` に `reasons`（配列、無ければ `[]`）、`summary` に `reasons`（8 種の `id` をキーにした✕問題での件数オブジェクト）と `missWithoutReason`（✕でタグもメモも空の問題数）を含む。データ管理のバックアップは全模試を `mockRecords` に含め、復元時は ID が同じ模試を置き換え、端末固有の模試も残す。既存の演習のリセットと初期デッキへの復元からは独立している。

### 弱点別チートシート（タスク 009）

- ヘッダーの「チートシート」（`#btn-open-cheatsheet`）から全画面パネル（`#cheatsheet-panel`、`role="dialog"`）を開く。閉じるボタン（`#btn-close-cheatsheet`）と Esc で閉じて `#btn-open-cheatsheet` にフォーカスを戻し、Tab はパネル内で循環し、開いている間は既存の演習用ショートカットが反応しない。開いたシートや一覧の並びは保存せず、新しい `localStorage` キーも作らない。
- シートデータは `index.html` 内の定数 `CHEATSHEETS`（`{ version, sheets }`、全 9 枚、正本は `docs/tasks/data/009-cheatsheets.json`）に持つ。各シートは `id` / `title` / `group` / `summary` / `related`（Extra の `x..` と本編 Part 5 の `q..` の配列）/ `sections`（`heading`, `note`, `columns`, `rows`）/ `pitfalls` を持ち、表示文字列はすべて `textContent` で描画する。シートを足すときは `CHEATSHEETS.sheets` に同じ形で追加する（`related` にアプリ内の `EXTRA_P5_QUESTIONS` や `questions` に存在しない ID が含まれていても無視し、エラーにしない）。
- パネルを開くたびに各シートの `related` の実在 ID について弱点を数え直す。`x..` は `extraProgress.answers`、`q..` は `progress.answers` を参照し、回答があり `isCorrect === false` の件数を `missCount` とする。`missCount >= 1` のシートは見出し「今の弱点」の下に `missCount` 降順（同数はデータ順）で並べ「要復習 N」を表示し、残りを「ほかのシート」の下にデータ順で並べる。要復習が 0 件のときは「今の弱点」を出さず、案内文を出して全シートをデータ順で並べる。
- シート詳細（`#cheatsheet-detail`）の「関連問題を解く」（`#btn-cheatsheet-practice`、`relatedCount === 0` のときは非表示）は、`related` の順に「要復習」→「未解答」→「最初」の優先順で 1 問を選び（横に「要復習から」「未解答から」「最初から」を表示）、パネルを閉じて Extra または本編 Part 5 の該当問題を開く。
- Extra（`#p5x-explanation` 下）および本編 Part 5（`#explanation-panel` 内の `#btn-p5-retry` 付近）で回答後に解説が出ている間、その問題 ID を `related` に含むシートへのボタン `[data-open-cheatsheet="<id>"]` をデータ順に表示し、押すとパネルを開いて該当シートを直接表示する。

### 語句の並び替え問題データ（タスク 013）

- 定数 `P5_REORDER`（`index.html` の `EXTRA_P5_QUESTIONS` 直後、`{ version, questions, mock }`、正本は `docs/tasks/data/013-reorder.json`）。画面・記録はタスク 017・018 で実装済み。
- `questions[<問題ID>]`: 本編 `q1`〜`q20` と Extra `x01`〜`x72` の全 92 問。
  - `chunks`: 正しい順に並べた 4〜7 個の語句。半角空白でつなぐと元の問題文（本編は `question`、Extra は `sentence`）と一致し、`_______` を含むものがちょうど 1 つある（句読点付きもある）。
  - `alts`（ある問題だけ）: ほかにも正解とする並び。`chunks` の添字の配列（`0`〜`chunks.length - 1` の並べ替えで、元の順そのものではない）。
  - `ja`（本編だけ）: 和訳。Extra は元の問題の `ja` を使う。
- `mock[]`: 16 問（`r01`〜`r16`、論点だけを合わせた自作の文）。`id` / `topic` / `ja` / `chunks` / `answer`（空所に入る語）/ `decoy`（使わない語）/ `explanation` / 任意の `alts` を持つ。

### 語句の並び替え（タスク 017・018）

- Part 5 のモード切替 `#p5-mode-switch` に 3 つ目のボタン `[data-p5-mode="reorder"]`（「並び替え (`#reorder-count-left`)」）を足し、`#p5-reorder-view` で本編・Extra で間違えた問題（`P5_REORDER.questions` の 92 問が対象）と `P5_REORDER.mock` の 16 問（`r01`〜`r16`）を語句の並び替えで解けるようにした。
- 出題 1 件は `getReorderItem(id)`（出どころの表示名・論点・和訳・`chunks`・`alts`・正解の語・使わない語・解説・チートシート対象 ID）で作り、画面と判定はその戻り値だけを使う。本編・Extra では正解の語に `options[answer]`、使わない語にそのとき選んだ誤答 `options[picked]` を使う。和訳は本編が `P5_REORDER.questions[id].ja`、Extra が元の問題の `ja`。`#reorder-source` は `Part 5 Q<番号>` / `Extra X<番号>` / `模試の弱点`、`#reorder-topic` は `category` / `type` / `topic`、解説は `corePoint` / `explanation`。語句は `chunks` の空所を正解の語で埋めたものと、同じ語句の空所を使わない語で埋めた 1 つをシャッフルして出す（正しい順のまま出さない）。
- 絞り込みは「残り」（`all`・初期選択）・「アプリの間違い」（`missed`・残りのうち `q..`/`x..`）・「模試の弱点」（`mock`・残りのうち `r..`）・「できた」（`cleared`）の 4 つ。全体の順番は間違えた問題を `missedAt` の古い順（同じなら本編 → Extra のデータ順）、その後に模試の 16 問をデータ順とし、絞り込みはこの順のまま抜き出す。論点（`#reorder-topic`）は終わってから表示する。
- 終わりの状態では、`renderExplanationCheatsheetLinks('reorder-cheatsheet-links', ...)` でチートシートへのボタンを表示し（`r..` では非表示）、`#reorder-result` が見える位置まで `scrollIntoView` でスクロールする。
- 問題を表示してから 1 回目の答え合わせで正解したときだけ `clearedAt` に今の時刻を入れて「できた」にする。1 回目が不正解、または答え合わせ前に「答えを見る」を押したときは `r..` は記録を削除、`q..`/`x..` は `picked`/`rev`/`missedAt` を残したまま `clearedAt: null` にして残りに戻し、2 回目以降の正解では記録を変えない。不正解のときは先頭から合っている個数を出し（`alts` がある場合は最も長く合う並びで数える）、語句を動かすと表示を消す。
- 本編・Extra で不正解になったとき、`P5_REORDER.questions` にある問題なら `picked`・`rev`・`missedAt`（今の時刻）・`clearedAt: null` で `items` を上書きする（正解時・解き直しでは消さない）。起動時（`removeOutdatedAnswers()` の後）とバックアップ復元の後に、`progress.answers` / `extraProgress.answers` の不正解のうち `items` に無いものを `missedAt: 0` で取り込む（すでに `items` にあるものは変更しない）。
- 並び替えの表示中は本編のタイマーを止めて `#timer-display` を `--` にし、演習用ショートカットを無効にする。`getActiveAiContext()` は `null` を返し、`#btn-ask-selection`（およびモバイルの選択ドック）は表示しない。
- 記録は `toeic_p5_reorder_v1`（`{ version: 1, items }`。`r..` は `{ clearedAt }`、`q..`/`x..` は `{ picked, rev, missedAt, clearedAt }`）に保存し、読み出し時に形が壊れていれば空として扱う。1 件ごとに問題の存在・`rev` の一致・`picked` が整数かつ範囲内で正解でないことを確認して不正な 1 件だけ捨て、`missedAt` が 0 以上の有限数でなければ `0`、`clearedAt` が正の有限数でなければ `null` とする。`r..` は `P5_REORDER.mock` にある ID だけ残す。バックアップ JSON には `reorder` を含め、復元時は `reorder` があれば検証して置き換え、無ければ今の記録を残したうえで不正解を取り込み、絞り込み・件数・表示を更新する。「正誤履歴のみリセット」（`#btn-reset-all-progress`）で `items` も空にする。本編・Extra の回答・累計・正答率には入れない。

### 1週間の復習メニュー（タスク 014）

- リンクの書式: `https://fujihoge.github.io/toeic-drill/#menu=<開始日>~<1日目>~<2日目>~…`。
  - 開始日は `YYYY-MM-DD`（実在する日付）。日は `~` 区切りで 1〜14 日分。項目は `,` 区切り。空の日（`~~`）は「休み」。
  - 値（`#menu=` の後ろ）は `decodeURIComponent` してから読む。貼り付け欄 `#input-menu-link` は URL 全体・`#menu=…`・`menu=…` のいずれにも対応する。
  - 指定できる項目: チートシート ID（`CHEATSHEETS.sheets[].id`）、Extra（`x01`〜`x72`）、本編 Part 5（`q1`〜`q20`）、Part 6/7 のセット（`p6_s1`〜`p6_s6`、`p7_s1`〜`p7_s11`）、Extra の範囲（`^x\d+-x\d+$`、前の番号 ≦ 後の番号）、`weak`（チートシート一覧を開いて「今の弱点」を見直す）。
  - 範囲は展開前に両端が Extra に実在するかを確認し、どちらかが無ければ範囲全体を「アプリに無い項目」1 件として飛ばす。展開後に存在しない ID があればそれも数えて飛ばす。同じ日の中の重複は 1 つにまとめる。
  - 開始日が不正・日数が範囲外・`decodeURIComponent` 失敗・使える項目が 0 件のときは既存メニューを変更せず、`メニューのリンクを読み取れませんでした` とトーストを出す。
- 保存先は `toeic_weekly_menu_v1`（`{ version: 1, start: "YYYY-MM-DD", days: [[...]], done: { "YYYY-MM-DD": [...] } }`）。`days` は展開後の ID。`start` と `days` が同じなら `done` を残し、違えば `done` を空にする。読み出し時に形が壊れていればメニューなしとして扱う。今日の日付は端末の現地日付で決める（`toISOString()` は使わない）。バックアップ・復元・正誤履歴リセットには含めない。
- 済みの記録: `x..` / `q..` は回答時（並び替えは対象外）、`p6_s..` / `p7_s..` はそのセットの全小問に回答時、シートは詳細表示時（開き方不問）、`weak` はメニューから開いたときに、メニュー内の今日以前の日でその項目を含むすべての日へ付ける。先の日には付けず、導入前の回答だけでは済みにせず、解き直しでも外さない。
- 画面: `#pane-quiz` 最上部の `#today-bar` 内に `#btn-menu-open`（「1週間のメニュー」）を置き、全画面パネル `#menu-panel`（`role="dialog"`）を開く。閉じるボタン `#btn-close-menu`・Esc で閉じて `#btn-menu-open` にフォーカスを戻し、Tab をパネル内で循環させ、開いている間は演習のショートカットを無効にする。
- 日ごとの `[data-menu-day="YYYY-MM-DD"]`（今日は `aria-current="date"` と「今日」、空の日は「休み」）と項目ボタン `[data-menu-item="<id>"]`（済みは `data-done="true"` と「✓」、表示名は `menuItemLabel(id)`）をすべて `textContent` で描画する。項目を押すと `openMenuItem(id)` が開いている全オーバーレイパネルを閉じてから、対象のシート・一覧・問題・セット（スマホで AI タブなら問題タブに戻し、フィルターを「すべて」にして、セットは本文から表示）を開く。
- URL の `#menu=` は起動時（`init()` の最後）と `hashchange` で処理し、`history.replaceState` で `#` 以降を消す（`#menu=` 以外は何もせず消さない）。成功時は `1週間のメニューを読み込みました`（除外した項目があれば `（アプリに無い項目 N件を除く）` を付加）とトーストを出して `#menu-panel` を開く。

### 今日のメニューの帯と `#today`（タスク 015）

- `#today-bar` は端末の現地日付で `data-state` を `none`（メニュー無し・期間外）／`rest`（空の日）／`active`（残りあり）／`done`（全済み）の 4 状態に切り替える。`active` では「今日のメニュー 済み数/全体数」「次: 項目名」（`menuItemLabel(id)`）と `#btn-today-next`（済み 0 なら「始める」、1 以上なら「次へ」）、`#btn-menu-open`（「1週間」、`none` のときは「メニューを入れる」）を表示する。
- 表示中の問題・セット（並び替えは対象外）が今日の済みでない項目に含まれ、回答が残っているとき（セットは全小問回答済みのときのみ。解きかけのセットでは出さない）は、帯に `#btn-today-retry`（「解き直す」・既存の `#btn-p5x-retry` / `#btn-p5-retry` / `#btn-passage-reset-set` と同じ処理）と `#btn-today-skip`（「済みにして次へ」・回答は残したまま済みにし、次の未済項目を開く）を追加する。回答は勝手に消さない。
- 帯は問題・セット・Part・モードの切替、回答、メニューの登録、済み更新、`visibilitychange`（再表示時）に描き直す。
- チートシート画面（一覧・詳細の両方で表示）に `#btn-cheatsheet-today-next`（「今日のメニューの次へ」）を置き、今日の済みでない項目が残っているときだけ見せて次の項目を開く。
- URL の `#today` は起動時と `hashchange` で `history.replaceState` で消してから `openToday()` を呼ぶ。帯が `active` なら次の済みでない項目を `openMenuItem` で開き、それ以外ならオーバーレイを閉じて `#menu-panel` を開く。新しい `localStorage` キーは追加していない。

### 朝の通知（タスク 012・016）

- 全体の流れ: 毎朝 7:30（日本時間）に Cloudflare Workers（`worker/src/index.js`）が**中身の無い push**（VAPID 署名のみ）を送る → `sw.js` が受け取り、端末の Cache Storage（`toeic-menu-v1` / `./__menu__`）に置かれたメニューの写しから現地日付で今日の文を作って通知を出す → 通知を押すと、開いている画面があれば前に出して `{ type: 'open-today' }` を `postMessage` で送り（`index.html` 側で `openToday()` を実行）、無ければ `./#today` を新しい画面で開く。
- プライバシー: **Worker が持つのは通知の宛先（購読の `endpoint`）だけ**。メニュー・回答・学習の記録は外に出さず、push にも中身を付けない。登録・削除・テスト送信（`PUT`/`DELETE /subscription`、`POST /test`）の本文は `{ "endpoint": "…" }` のみ。
- メニューの写し: `index.html` は起動時とメニュー登録時に `{ version: 1, start, days: [{ label }] }` を `toeic-menu-v1` / `./__menu__` へ保存する（メニューが無ければ削除）。`label` は `menuItemLabel` を「・」でつないだもので、3 つ以上続く Extra 番号は `Extra X19〜X24` のようにまとめ、休みの日は空文字。`sw.js` は項目があれば `今日のTOEICメニュー`＋`label`、休みなら `今日は休みの日です`、写しが無い・壊れている・期間外なら `TOEICメニュー`＋`今週のメニューがまだ入っていません` を出す（`tag: 'toeic-today'`、`renotify: true`、`lang: 'ja'`）。
- 時刻の変え方: `worker/wrangler.toml` の `[triggers] crons` を変更して再デプロイする（Cloudflare の cron は UTC 指定。既定の `"30 22 * * *"` が日本時間の翌朝 7:30）。
- 設定定数 `PUSH_CONFIG`: `index.html` の保存キー付近にある `const PUSH_CONFIG = { workerUrl: '', publicKey: '' };`。リポジトリ上は空のままにし、Worker 公開後に保守側が URL と公開鍵を入れる。空のあいだは `#menu-panel` の「朝の通知」欄（`#push-section`）に「通知は準備中です」とだけ表示し、許可も求めない。
- 登録コードと宛先の保存: ユーザーが ON にしたときだけ `Notification.requestPermission()` → `sw.js` 登録 → `pushManager.subscribe` → `PUT /subscription` の順で進め、成功後に `toeic_push_v1` へ保存する。失敗時は購読を取り消して `off` に戻す。起動時は保存済みかつ許可が `granted` の場合だけ `sw.js` を再登録し、購読の `endpoint` が変わったとき（または購読が無くて作り直したとき）に `PUT` し直す。起動時に許可は求めない。
- `sw.js` には `fetch` イベントの処理を置かず、ページや資産のキャッシュは持たない。

### 問題データ構造（`DEFAULT_QUESTIONS`）
現在 **全20問**（`q1`〜`q20`）を収録。
- `q1`〜`q12`: 仮定法現在、倒置構文、上級ビジネス語彙、分詞構文、関係代名詞、前置詞vs接続詞
- `q13`〜`q15`: 時制3問（現在完了形・未来完了形・時条件の副詞節の現在形）
- `q16`〜`q20`: 品詞（副詞）・再帰代名詞・the 比較級, the 比較級・主語と動詞の一致・動名詞と不定詞で意味が変わる動詞

各問題オブジェクトのスキーマ：
```json
{
  "id": "q1",
  "category": "カテゴリ名",
  "question": "空欄は _______ を使用した英文",
  "options": ["A", "B", "C", "D"],
  "answer": 1,
  "corePoint": "核心解説",
  "slashReading": { "en": "...", "ja": "..." },
  "optionAnalysis": ["(A) ...", "(B) ...", "(C) ...", "(D) ..."],
  "miniQuiz": {
    "question": "類題の英文（空欄 _______ ）",
    "translation": "類題の和訳",
    "options": ["A", "B", "C", "D"],
    "optionTranslations": ["Aの訳", "Bの訳", "Cの訳", "Dの訳"],
    "answer": 2,
    "explanation": "一言解説"
  }
}
```
起動時とバックアップ復元時に、`mergeDefaultQuestions()` が保存デッキの内蔵問題を同じ ID の最新データにまるごと置き換える。保存デッキの並びと追加問題を維持し、削除対象の ID を外し、足りない内蔵問題を末尾に追加する。

### 問題を直す・足す・外すときの決まり

- 文言・解説・訳は、対象の問題データをその場で修正する。
- 選択肢や正解を変えるときは、その問題の整数の版番号 `rev` を 1 上げる。初めて指定するときは `rev: 2` を足す。Part 6/7 では小問ごとに指定する。
- 問題を足すときは新しい ID を付ける。
- 本編・Extra の問題を足す・問題文を直す・外すときは、並び替えのデータ（`P5_REORDER.questions`）もあわせて足す・直す・外す（`chunks` を半角空白でつないだ文を問題文と一致させ、本編は `ja` も合わせる）。
- 本編の内蔵問題を外すときは、`DEFAULT_QUESTIONS` から削除し、`RETIRED_QUESTION_IDS` に ID を足す。
- 外した問題の ID は使い回さない。

問題と回答に整数の `rev` がない場合は版 1 として扱う。現在の問題と版が異なる回答だけが起動時やバックアップ復元時に外れ、解き直しになる。累計・AI チャット履歴・外した問題の回答記録は維持する。

### 問題データの検査

- 問題を追加・修正したら、Node.js 18 以上で `node tools/check-questions.mjs` を必ず実行する。写しを検査する場合は `node tools/check-questions.mjs <index.html のパス>` のように指定する。
- 終了コード `0` は合格、`1` は形式違反、`2` はファイルの読み込み・目印の検出・データの評価のいずれかの失敗を表す。
- `index.html`・`tools/**`・検査ワークフローを変更する PR と、`main` への push では CI でも同じ検査が走る。
- 問題追加とレビューの手順は [問題マスタを AI でメンテする流れ](docs/plan/question-maintenance.md) を参照する。

### AIチューター仕様（BYOK）
- **エンドポイント**: `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent`
- **設定**: `thinkingConfig.thinkingLevel` を `LOW` / `MEDIUM` / `HIGH` で切替可能（デフォルト `LOW`）。
- **システムプロンプト（`buildSystemPrompt`）**:
  - 現在の問題文・選択肢・正解・解説を自動注入。
  - 未解答時（`isAnsweredCurrent === false`）は「ネタバレ防止ガード」を有効化し、答えを直接言わずヒントのみ提示。
- **コスト計算定数**:
  - 入力: `$1.50 / 1M tokens`、出力（思考トークン含む）: `$7.50 / 1M tokens`、換算レート: `158 JPY/USD`。
- **リトライ制御（`requestGeminiWithRetry`）**:
  - `503` エラー時は `2s → 4s → 8s` の指数バックオフで最大3回自動リトライ。
  - エラー時は日本語サマリー＋詳細折りたたみ＋「再送信」ボタンをチャット内に表示。

### テキスト選択→引用質問 & コピー機能
- `#pane-quiz` 内でテキストをドラッグ選択すると `#btn-ask-selection`（「AIに聞く」）が選択範囲付近に表示される。
- `mousedown` で `preventDefault()` を入れ、クリック前に選択解除でボタンが消える現象を防止済み。
- 問題切替時（`renderCurrentQuestion`）に引用バーを自動クリア。
- AI回答下部に `.copy-ai-btn` を配置。`navigator.clipboard.writeText` 優先＋`document.execCommand('copy')` フォールバック実装済み。

---

## 4. `localStorage` キー設計（互換性維持のため変更注意）

既存の学習データ・APIキーを壊さないよう、以下のキー名は変更しないでください。

| キー名 | 内容 |
|---|---|
| `toeic_p5_api_key` | ユーザーが入力した Gemini APIキー（エクスポート対象外） |
| `toeic_p5_thinking_level` | `'LOW'` \| `'MEDIUM'` \| `'HIGH'` |
| `toeic_p5_byok_questions_v1` | 問題デッキ配列（初期15問＋追加問題） |
| `toeic_p5_byok_progress_v1` | `{ answers: { [qId]: { selected, isCorrect, timeMs, rev } }, totalAnswered, totalCorrect, totalTimeMs }`（本編・Part 6/7） |
| `toeic_p5_byok_extra_progress_v1` | `{ answers: { [qId]: { selected, isCorrect, hintUsed, rev } } }`（Extra） |
| `toeic_p5_byok_chats_v1` | `{ [qId]: [ { role: 'user'\|'model', text, usage? } ] }` |
| `toeic_p5_byok_usage_v1` | `{ inputTokens, outputTokens, thoughtsTokens, costUsd }` |
| `toeic_mock_records_v1` | `{ version: 1, activeTestId, tests: [{ id, name, createdAt, updatedAt, lastPart, answers }] }`（`answers` は問題番号ごとに `mine`・`key`・`unsure`・`reasons`・`note` の入力済み項目を保存） |
| `toeic_p5_reorder_v1` | `{ version: 1, items }`（並び替えの記録。`r..` は `{ clearedAt }`、`q..`/`x..` は `{ picked, rev, missedAt, clearedAt }`。`clearedAt` が正の有限の時刻 ms なら「できた」、それ以外は「残り」） |
| `toeic_weekly_menu_v1` | `{ version: 1, start, days, done }`（1週間の復習メニュー。`days` は展開後 ID の配列、バックアップ・復元・正誤履歴リセットの対象外） |
| `toeic_push_v1` | `{ version: 1, token, endpoint }`（朝の通知の登録コードと宛先。バックアップ・復元対象外、通知を OFF にすると削除） |

---

## 5. 直近の改修履歴（確認済み）

1. 画面範囲選択してAIチューターに聞く機能の復活（`mousedown` の消失バグ修正・問題切替時の引用自動クリア含む）。
2. AIチューターの回答下にコピーボタンを追加（Clipboard API＋フォールバック対応）。
3. 質問デッキに時制3問（`q13` 現在完了形、`q14` 未来完了形、`q15` 時・条件の副詞節）を追加。
4. 類題チェック解答後に「完成英文＋和訳」と「各選択肢の訳・意味」を表示するよう拡張。
5. 起動時とバックアップ復元時に、`mergeDefaultQuestions()` で本編の内蔵問題の修正・追加・削除を反映し、本編・Extra・Part 6/7 で現在の問題と版が異なる回答を解き直せるようにした。

---

## 6. 開発上の注意点

- **モデル名は変更しない**: AIチューターのモデルは `gemini-4-hydrogen` 固定とする。
- **スマホ実機での操作性**: GitHub Pages 経由でPC・スマホ両方から利用される。特に下部タブバー、選択範囲の「AIに聞く」ボタン、チャット入力欄の使い勝手を維持すること。
- **APIキーの扱い**: バックアップJSON（`exportBackupJson`）には絶対に `apiKey` を含めないこと。

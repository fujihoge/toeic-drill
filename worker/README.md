# toeic-drill-push Worker

毎朝 7:30（日本時間）に、通知の合図として**中身の無い Web Push** を送る Cloudflare Worker です。
Cloudflare の cron は UTC 基準のため、`worker/wrangler.toml` では `30 22 * * *`（22:30 UTC = 日本時間の翌朝 7:30）を指定しています。

秘密の値（VAPID の秘密鍵・登録コード）は `worker/.secrets/` に保存し、Git には含めません（`.gitignore` で除外済み）。

## 前提

- Node.js 18 以上
- Cloudflare アカウント（無料枠で動作）

## 公開の手順

以下のコマンドは `worker/` フォルダで実行します。

1. **秘密鍵・登録コードを作り、公開鍵を控える**

   ```sh
   node tools/generate-secrets.mjs
   ```

   - `worker/.secrets/vapid-private.json`（VAPID 秘密鍵の JWK）と `worker/.secrets/register-token.txt`（登録コード）が作成されます。
   - 標準出力に出る 87 文字の文字列が公開鍵（`VAPID_PUBLIC_KEY`）です。控えておきます。
   - すでにどちらかのファイルがある場合は上書きせずに終了コード 1 で止まります。

2. **Cloudflare にログインする**

   ```sh
   npx wrangler login
   ```

3. **KV を作り、`id` を `worker/wrangler.toml` に書く**

   ```sh
   npx wrangler kv namespace create SUBSCRIPTIONS
   ```

   表示された `id` を `worker/wrangler.toml` の `REPLACE_WITH_KV_ID` に置き換えます。

4. **公開鍵を `worker/wrangler.toml` に書く**

   手順 1 で標準出力に出た公開鍵を、`worker/wrangler.toml` の `VAPID_PUBLIC_KEY = ""` に入れます。

5. **Worker を公開（デプロイ）する**

   ```sh
   npx wrangler deploy
   ```

   表示された Worker の URL（`https://toeic-drill-push.<サブドメイン>.workers.dev`）を控えておきます。

6. **秘密の値 2 つをファイルから登録する**

   秘密の値を端末の画面や履歴に残さないよう、ファイルから渡します。

   Windows（PowerShell またはコマンドプロンプト）の場合:

   ```powershell
   cmd /c "npx wrangler secret put VAPID_PRIVATE_JWK < .secrets\vapid-private.json"
   cmd /c "npx wrangler secret put REGISTER_TOKEN < .secrets\register-token.txt"
   ```

   ※ PowerShell のパイプで渡すと末尾に改行が付くことがあるため、`cmd /c` のリダイレクトでそのまま渡します。

   bash / zsh の場合:

   ```sh
   npx wrangler secret put VAPID_PRIVATE_JWK < .secrets/vapid-private.json
   npx wrangler secret put REGISTER_TOKEN < .secrets/register-token.txt
   ```

7. **`index.html` の `PUSH_CONFIG` に URL と公開鍵を書く**

   リポジトリ直下の `index.html` にある `PUSH_CONFIG` に、手順 5 の Worker URL（末尾スラッシュなし）と手順 1 の公開鍵を記入して公開します。

8. **スマホで通知を ON にしてテストする**

   スマホの Chrome でアプリを開き、メニュー画面の「朝の通知」欄で `.secrets/register-token.txt` の登録コードを入力して ON にします。
   続けてテスト通知を送ります。**404 になった場合は、KV の登録が行き渡るまで 1 分ほど待ってからもう一度試してください。**

## テストの実行

リポジトリ直下で以下を実行します。

```sh
node --test worker/test/worker.test.mjs
```

## 止め方

`worker/` フォルダで以下を実行すると、Worker と定時実行を削除できます。

```sh
npx wrangler delete
```

あわせて必要であれば KV namespace も Cloudflare ダッシュボードまたは `npx wrangler kv namespace delete --namespace-id <KV_ID>` で削除してください。

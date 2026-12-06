# 外部連携

## Reth（読解対象）

- `targets/reth` は `https://github.com/paradigmxyz/reth` のサブモジュール。コミットは `reading-target.json` に書く。
- 生成スクリプトは作業ツリーではなく固定コミットのGitオブジェクトを読む。作業ツリーに変更があっても結果は変わらない。
- 部分クローンでは、本文の取得時にGitが不足blobを取りに行く。
- 原文リンクは `https://github.com/paradigmxyz/reth/blob/<commit>/<path>#L<start>-L<end>` の形にする。ブランチ名を使わない。
- 静的版は未同梱のファイルを `raw.githubusercontent.com` から認証なしで取得する。タイムアウトは20秒、上限は2 MB。CORSの可否は配信先ごとに確認が要る。
- Rethの抜粋には `dist/reth-LICENSE-MIT.txt` を付ける。

## AI接続（任意）

OpenAI互換の Chat Completions API（`<AI_BASE_URL>/chat/completions`）を呼ぶ。

| 環境変数 | 内容 |
| --- | --- |
| `AI_BASE_URL` | 例 `http://127.0.0.1:1234/v1` |
| `AI_MODEL` | モデル名 |
| `AI_API_KEY` | 任意。`Authorization: Bearer` で送る。サーバーの環境変数にだけ置く |

- タイムアウトは60秒。
- 応答は「未レビュー」として、コードの行範囲とSHA-256とともに保存する。引用と内容の正しさは検証しない。
- 実サービスでの生成は未検証。

## 基礎説明の参照元

基礎ページは次を参照している。上流資料の現在版と、読むコードの固定版を同一視しない。

- https://ethereum.org/en/developers/docs/intro-to-ethereum/
- https://ethereum.org/en/developers/docs/transactions/
- https://ethereum.org/en/developers/docs/apis/json-rpc/
- https://ethereum.org/en/developers/docs/nodes-and-clients/node-architecture/
- https://reth.rs/overview/

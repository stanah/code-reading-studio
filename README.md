# Code Reading Studio

Rethの実コードを根拠に、ブロックチェーン、Ethereum、RPCノードの動作を学ぶ教材です。
ブロックチェーンやRustの知識を前提にしません。
基礎説明から一つの動作へ進み、同じページで固定コミットの原文と読解補助を開きます。

対象はReth v2.7.0、コミット `3d592ece6de8c4559987416a544fc215fd6d6921` です。
全Rustファイルを表示できますが、原文に結び付いた解説は一部です。現在値は [docs/reading-status.md](docs/reading-status.md) にあります。

## Non-Goals

- Rethをビルド、実行、同期しない。説明はソースを読んで書いたもので、実行トレースではない。
- AST、マクロ展開、呼び出し解析をしない。関数候補は字句パターンで抽出する。
- 上流のRethコードを変更しない。
- 自動テスト、画面確認、AIペルソナの評価を、人間が理解した証拠として扱わない。

## 起動

Node.js 22以上とGitが必要です。npmパッケージは不要です。

```sh
git clone --recurse-submodules https://github.com/stanah/code-reading-studio.git
cd code-reading-studio
node local-app/server.mjs targets/reth 3d592ece6de8c4559987416a544fc215fd6d6921
```

`http://127.0.0.1:4317/` を開きます。

## 資料

- [Runbook](docs/runbook.md): 起動、検査、生成、計測、評価の手順
- [アーキテクチャ](docs/architecture.md): 構成、信頼境界、主要フロー
- [外部連携](docs/integrations.md): Rethの固定、AI接続、参照元
- [ADR](docs/adr/)、[制約](docs/constraints.yaml)、[用語](docs/glossary.yaml)
- [起動の読解資料](docs/reth-startup-guide.md)、[起動経路の調査根拠](docs/reth-v2.7.0-startup-research.md)

読解メモは `local-app/.reading-data/` に保存し、Gitで追跡しません。
Rethのソース抜粋には [dist/reth-LICENSE-MIT.txt](dist/reth-LICENSE-MIT.txt) が適用されます。

# Code Reading Studio

ブロックチェーンもRustも知らないところから、Rethの実際のコードで動作を確かめる学習ガイドです。
目標は「署名済みの取引を送ったあと、Rethの中で何が起きるか」を、コードの行を根拠に説明できるようになることです。
対象はReth v2.7.0、コミット `3d592ece6de8c4559987416a544fc215fd6d6921` です。

## Non-Goals

- Rethをビルド、実行、同期しない。説明はソースを読んで書いたもので、実行トレースではない。
- 全Rustファイルを説明しない。説明があるのは、8レッスンの読み順で使う95範囲だけ。
- 上流のRethコードを変更しない。
- 読解メモを保存しない。
- 自動テスト、画面確認、AIによる模擬評価を、人間が理解した証拠として扱わない。人間による検証はまだ行っていない。

## 起動

Node.js 22以上とGitが必要です。npmパッケージは不要です。

```sh
git clone --recurse-submodules https://github.com/stanah/code-reading-studio.git
cd code-reading-studio
node local-app/server.mjs
```

[http://127.0.0.1:4317/](http://127.0.0.1:4317/) を開きます。
このサーバーでは、画面の「コードを開く」と「Claude に聞く」も使えます。
使えるかどうかは、起動時に表示されます。

- 「コードを開く」には、`targets/reth` に固定コミットが必要です。`--recurse-submodules` を付けずに clone したときは、`git submodule update --init` を実行します。
- 「Claude に聞く」には、さらに二つが必要です。`targets/reth` の作業ツリーが固定コミットのまま変更されていないことと、ログイン済みの `claude` コマンド（Claude Code）です。選んだ行と質問は Claude に送られます。Claude は `targets/reth` で起動し、読み取りの道具（Read、Grep、Glob）だけを使います。ファイルは書き換えません。
- 質問を止めるときは、`CRS_ASK=0 node local-app/server.mjs` で起動します。

`dist/` は静的なファイルだけなので、`python3 -m http.server -d dist` でも画面を開けます。
この場合は、「コードを開く」と「Claude に聞く」のどちらもありません。

ホームの「最初から読む」から始め、画面下の「次へ」で進みます。
押せるものは、場面を移るリンク・ボタンと、下線の付いた用語の2種類だけです。
最後に読んだ場面はブラウザーに保存し、ホームの「続きから読む」で戻れます。

## 資料

- [Runbook](docs/runbook.md): 起動、生成、検査、評価の手順
- [アーキテクチャ](docs/architecture.md): 構成、信頼境界、主要フロー
- [外部連携](docs/integrations.md): Rethの固定、参照元、CIのrunner
- [ADR](docs/adr/)、[制約](docs/constraints.yaml)、[用語](docs/glossary.yaml)
- [作り直しの計画](docs/redesign/plan.md)と[評価条件](docs/redesign/criteria.json)
- 以前の画面の記録は [docs/evaluations/legacy/](docs/evaluations/legacy/) にあります。起動手順の詳しい説明など、まだレッスンへ移していない内容も含みます。

Rethのソース抜粋には [dist/reth-LICENSE-MIT.txt](dist/reth-LICENSE-MIT.txt) が適用されます。

---
status: accepted
date: 2026-10-19
---

# npm依存とビルド工程を持たない

## 背景と課題

利用者はNode.jsとGitだけで読み始められる必要がある。静的版はHTTPサーバーに置くだけで動く必要がある。

## 決定

ローカル版は Node.js 22 の標準モジュールだけで書く。`local-app/package.json` に依存を書かない。
UIはフレームワークを使わない。
生成スクリプトはNode.jsとPython 3の標準ライブラリだけを使い、生成物をGitに含める。

## 結果

`dist/` と `local-app/public/` はビルドせずに配信できる。
生成物と生成元のずれは、生成スクリプトを再実行して `git diff` で検出する。

---
status: accepted
date: 2026-10-19
---

# npm依存を持たない

## 背景と課題

利用者はNode.jsとGitだけで読み始められる必要がある。静的版はHTTPサーバーに置くだけで動く必要がある。

## 決定

サーバー、生成スクリプト、テストは Node.js 22 の標準モジュールだけで書く。`local-app/package.json` に依存を書かない。
UIはフレームワークを使わない。
生成物 `dist/` をGitに含める。

## 結果

`dist/` はビルドせずに配信できる。
`dist/` と生成元のずれは、`local-app/test/primary-reading-order.test.mjs` の「the served data is the current build from the pinned source」が検出する。

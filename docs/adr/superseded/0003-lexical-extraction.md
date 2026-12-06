---
status: superseded
superseded-by: ../0007-single-path-reader.md
date: 2026-10-19
---

# 関数候補を字句パターンで抽出する

## 背景と課題

ファイルから関数の一覧を出したい。Rust のAST、LSP、マクロ展開を使うと、Rustツールチェーンへの依存が生じる。

## 決定

行頭のRust `fn` 宣言を字句パターンで拾う（`local-app/core.mjs`）。
Rustファイルは最も近い `Cargo.toml` に割り当てる。Cargo workspaceの評価はしない。

## 結果

トレイト宣言、実装、テストも候補に含まれる。マクロや特殊な構文は漏れることがある。
呼び出し関係と正確な関数の終端は分からない。
用意した注釈は、シンボル名と行範囲の両方が一致したときだけ表示する。

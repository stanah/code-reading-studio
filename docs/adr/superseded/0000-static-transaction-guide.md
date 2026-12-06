---
status: superseded
date: 2026-10-19
superseded-by: 0005-learning-first-entry.md
---

# 送信経路の静的ガイドを入口にする

## 背景と課題

勉強会で `eth_sendRawTransaction` からトランザクションプールまでを読むために、ビルド不要の静的ガイドを `dist/` に置いた。

## 決定

`dist/` のHTML/CSS/JavaScriptだけで動くガイドを入口にした。
6段階の送信経路と5つの関連コードを、原文の抜粋、行番号、SHA-256、固定コミットへのリンクで示した。
Atlas（`index.html`）は固定コミットの1,283 Rustファイルを11領域へ分類した。
`zoom.html` は領域、部品、モジュール、関数、コードの5段階で読む画面にした。

## 結果

機能の一覧が入口になり、何を理解してから何へ進むかが示されなかった。
2026-10-24に、学習を入口にする構成（ADR 0005）へ置き換えた。
`explore.html`、`reader.html`、`zoom.html` は探索用の画面として残っている。

---
status: superseded
superseded-by: ../0007-single-path-reader.md
date: 2026-10-24
---

# 共通UIを生成元から各表示先へコピーする

## 背景と課題

ローカル版、静的版、持ち運び用の起動ガイドが、同じ説明と読解補助を表示する必要がある。ADR 0002 によりバンドラーは使わない。

## 決定

生成元を `ui/` に置き、生成スクリプトが `dist/`、`local-app/public/`、`docs/` へ同じバイト列をコピーする。
コピー先を個別に編集しない。

## 結果

同じファイルが最大4か所に存在する。
`ui/reading-consumer-sites.json` は配信される全HTML/JSのハッシュと読解補助の使用箇所を記録する。1か所でも変わると、独立レビューが必要と判定される。
`docs/reading-guide.html` は `global-reading-audit.json` に表示経路として記録されているため、削除するには監査の改訂が必要になる。

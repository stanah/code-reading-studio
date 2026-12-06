---
status: accepted
date: 2026-10-25
---

# 達成の証拠を種類ごとに分けて判定する

## 背景と課題

原文照合が通っても、`impl … for …` を反復として説明した誤りは残っていた。操作評価で見つかった。
抜粋が一つあることを、ファイル全体の解説と数えると、網羅率が実態より高く出る。

## 決定

次の4つを別々に記録し、どれも他の代わりにしない。

1. 原文との整合（source-alignment）。
2. 画面の動作（ui-behaviour）。
3. AIによる模擬学習（ai-simulated-learning）。
4. 人間による理解（human-comprehension）。

評価条件は候補版の評価前に固定し、ハッシュとともに記録する。現在の条件は `docs/redesign/criteria.json`（version 3）。

## 結果

- 条件を変えるときは版を上げ、前の版のハッシュと変更理由を `criteriaHistory` に残す。
- 最初の失敗、未操作、未レビューを保存し、後の成功で置き換えない。
- 候補版は、同じ版で全条件を2回続けて満たすまで完了としない。
- AIによる模擬の結果を、人間が理解した証拠にしない。人間の参加者は現時点で0人。
- 旧アプリの条件と記録は `docs/evaluations/legacy/`、`docs/evaluations/`、`evaluations/` にある。

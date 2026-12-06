# Code Reading Studio

この教材の目的は、ブロックチェーンやコードの知識を前提にせず、実際のコードを根拠にReth・Ethereum・RPCの動作を理解できるようにすることです。リンク、抜粋、補助、テストの数を増やすこと自体を目的にしないでください。

## コマンド

```sh
git submodule update --init --recursive   # 生成と検査の前提
node scripts/build-path.cjs               # ui/ を変えたら dist/ を作り直す
npm --prefix local-app test
```

評価ラウンドの手順は [docs/runbook.md](docs/runbook.md)。構成と信頼境界は [docs/architecture.md](docs/architecture.md)。用語は [docs/glossary.yaml](docs/glossary.yaml)、数値の制約は [docs/constraints.yaml](docs/constraints.yaml)、判断の経緯は [docs/adr/](docs/adr/)。

## 絶対制約

- `targets/reth` の上流コードを変更しない。
- `ui/` が生成元。`dist/` を直接編集しない。
- `docs/global-reading-audit.json` と `docs/redesign/criteria.json` はレビュー境界。差分を自分で承認して書き換えない。条件を変えるときは版を上げて理由を残す。
- `evaluations/`、`docs/evaluations/`、`docs/redesign/` の評価記録を編集しない。新しい結果は追加する。
- 秘密鍵、個人情報、非公開の会話をコミットしない。

## 解説を変更するとき

- 最初に `docs/global-reading-audit.json` の説明単位と固定条件を確認する。共通表示を使う全surfaceを対象にする。説明を追加したら単位も追加し、未確認を分母から外さない。
- ページの問いと本文の各主張に、入力、主要な処理と条件、出力、呼び出し先・返答元の根拠を対応づける。代表抜粋が一つあることや「ここでは入口だけ」と書くことは、本文全体の裏付けにならない。
- 呼び出し、非同期の依頼・返答、単なる関連例を区別する。委譲する行だけを示して、委譲先の処理を説明済みとしない。終了監視、Engine Treeの専用スレッド、networkのFuture、`Pipeline::run_as_fut` と `run_loop` を混同しない。
- Resultの`?`、Optionの`?`、tracingの`?field`を同じ説明にしない。FutureとPromise、タスクとOSスレッド、プール追加とブロック確定を区別する。TypeScriptの類推は任意の補足にし、違う点を添える。
- 原文との不一致を断定する前に、固定コミットの該当行を読み直し、受け手・具体型・返却式の根拠行を記録する。同名の関数や過去の実装から推測しない。未読・曖昧な段階は `needs-review` とし、`fail` や修正根拠へ繰り上げない。
- 日本語の補助コメントは該当する原文行に隣接させ、原文と区別する。
- 同じ説明を本文・用語欄・独立した解説欄に重ねない。補助を隠しても切り替え操作、原文、選択行、URL、未保存のメモを保つ。
- 範囲を追加しただけで完了としない。読者が呼び出し先を探し、元へ戻り、結果を説明できるかを実操作で確かめる（`.claude/skills/verify-studio/`）。

## 表示を変更するとき

- 既存のクラス名を別の部品に流用しません。新しい部品には、その部品の接頭辞（学習画面なら `cp-`）で新しい名前を付けます。
- `npm --prefix local-app test` の文字コントラスト検査と、変更した部品が出る画面での `browser contrast`（`.claude/skills/verify-studio`）を通します。
- 既知の未修正の低コントラストは `local-app/test/known-low-contrast.json` に記録します。記録は合格の扱いではありません。直したら記録からも消します。

## 改善ループ

1. 目的・課題・操作上限・開始状態・対象単位を、候補版の評価前に固定する。
2. runtimeとデータの版を記録し、同じ課題で現状と候補を評価する。違う版、違う開始状態、やり直しを同じ成績へ混ぜない。
3. ソース整合、UI動作、AIによる模擬学習評価、人間による理解の検証を別々に記録する。前の三つを人間の理解の証拠にしない。
4. 最初の失敗、未操作、未レビューを保存する。`fail` や `not-measured` を後の成功や自己申告で置き換えない。
5. 修正後は、主張と原文の対応を独立にレビューする。初回表示、共有データの後着、local/staticの表示実装の違いも確認する。同じ主張をする別の表示元（lesson、area、flow、role、guide）に修正が伝わったかを確かめ、一つの表示元の合格を一般化しない。
6. 固定した全条件を同じ版で2回続けて満たすまで、改善ループを完了扱いにしない。未完成や未確認は具体的に報告する。

全Rustファイルの説明網羅と、人間が理解できたことは別の未達項目です。画面を開けることや機械テストの合格だけで、達成したと報告しないでください。

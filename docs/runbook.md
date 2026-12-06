# Runbook

コマンドはリポジトリのルートで実行する。

## 起動

```sh
git submodule update --init --recursive
node local-app/server.mjs
```

`http://127.0.0.1:4317/` を開く。`PORT` で変更できる。
`dist/` は静的なファイルだけなので、`python3 -m http.server -d dist` でも同じ画面を開ける。

## 生成と検査

```sh
node scripts/build-path.cjs
npm --prefix local-app test
```

`ui/` を変えたら生成し、`dist/` をコミットする。`dist/` を直接編集しない。
生成していない `dist/` はテストの「the served data is the current build from the pinned source」が落とす。
サブモジュールを取得していないと、生成とテストが失敗する。

画面の操作は `.claude/skills/verify-studio/`、サーバーの要求処理は `.claude/skills/verify-server-requests/` で確かめる。

## 表示を変えたとき

- `npm --prefix local-app test` の文字コントラスト検査を通す。変更した部品が出る画面では `browser contrast`（verify-studio）も通す。
- 既知の未修正の低コントラストは `local-app/test/known-low-contrast.json` に記録する。記録は合格ではない。直したら記録から消す。

## 評価ラウンド

条件の原本は `docs/redesign/criteria.json`。手順の背景は `docs/redesign/plan.md`。

- 課題 T1〜T5 と機械の条件 M1〜M4 を、現状と候補の両方に同じ開始状態（保存データのない新しいブラウザー、幅1280pxと390px）で適用する。
- 操作の上限を超えた課題は `fail`。
- AIによる模擬は verify-studio の既定表示幅（1440×1000）で行う。
- 結果は `docs/redesign/` に新しいファイルとして追加する。既存の記録は編集しない。
- 条件を変えるときは `version` を上げ、前の版のハッシュと理由を `criteriaHistory` に残す。

## 対象コミットを上げる

1. `targets/reth` を新しいコミットへ進め、`reading-target.json` と `ui/` の各JSONの `commit` を更新する。
2. ソース差分を読み、抜粋、行の説明、読み順を更新する。ハッシュだけを置き換えない。
3. 生成と検査を実行する。旧版の評価結果は新版の達成に数えない。

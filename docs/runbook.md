# Runbook

コマンドはリポジトリのルートで実行する。

## 起動

```sh
git submodule update --init --recursive
node local-app/server.mjs targets/reth 3d592ece6de8c4559987416a544fc215fd6d6921
```

`http://127.0.0.1:4317/` を開く。`PORT` と `READING_DATA_DIR` で変更できる。
別のリポジトリを読むときは `targets/reth` をそのパスにする。コミットを省略すると起動時のHEADに固定する。

静的版は `dist/` を任意のHTTPサーバーで配信する（例 `python3 scripts/serve-static.py`）。

## 検査

```sh
npm --prefix local-app test
node tests/smoke.cjs
node tests/atlas.cjs
node tests/zoom.cjs
node scripts/check-reading-data.mjs
```

サブモジュールを取得していないと、`local-app test` の多くと `check-reading-data` が失敗する。

画面の動作は `.claude/skills/verify-studio/`、読解メモの保存は `.claude/skills/verify-notes-persistence/` で確かめる。

## 生成

```sh
python3 scripts/build-atlas.py targets/reth
python3 scripts/build-drill.py
node scripts/build-lenses.cjs
node scripts/build-annotations.cjs
node scripts/build-help.cjs
python3 scripts/build-guide.py
python3 scripts/build-design.py
node scripts/check-reading-data.mjs
```

`ui/` や `docs/reth-startup-guide.md` を変えたら、上を順に実行して生成物をコミットする。コピー先を直接編集しない。
`build-help.cjs` は配信ファイルが `ui/reading-consumer-sites.json` と違うと止まる。差分は独立レビューを受けてから基準へ反映する。

## 達成状況の計測

```sh
npm --prefix local-app run measure
npm --prefix local-app run req:trace
npm --prefix local-app run measure:strict
```

- `req:trace` は `docs/reading-status.{json,md}` と `docs/coverage-ledger.json` を書き直す。要件の本文、母数、しきい値は変えない。
- `measure:strict` は全体が未達なら終了コード2を返す。
- 評価記録を明示するときは `node scripts/measure-reading.mjs --evidence <round> --output <report>`。条件と資産のハッシュが合わなければ拒否される。

## 評価ラウンドの実施

条件の原本は `evaluations/expanded-reading-loop/criteria.json` と `docs/requirements.json` の `evaluation`。記録の形式は `scripts/measure-reading.mjs` が検査する。

- 評価者は実UIだけを操作し、実装、設計、解答を事前に読まない。
- 各課題はホームから数えて8操作以内。誤クリックも数える。
- 4事実と予測は、主担当が固定ソースと照合して `source-adjudication.json` に記録する。
- 生ログ、失敗、誤操作、無効な試行を残す。再試行を元の成功へ繰り上げない。
- 新しいラウンドは新しいディレクトリへ追加する。既存の記録は編集しない。
- `human-study.json` は実際に観察した人の記録だけから作る。AIペルソナの出力から作らない。

## 対象コミットを上げる

1. `targets/reth` を新しいコミットへ進め、`reading-target.json` を更新する。
2. ソース差分を読み、注釈、行範囲、説明、ハッシュを更新する。ハッシュだけを置き換えない。
3. 生成と検査を実行する。旧版の評価結果は新版の達成に数えない。

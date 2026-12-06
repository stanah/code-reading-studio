---
name: verify-studio
description: Code Reading Studio（一本道の学習画面）を、利用者と同じ操作で起動、操作して動作を証明する。ui/path の画面、レッスンの内容、原文の抜粋（ui/path-contexts.json）、読み順（ui/lesson-primary-trails.json）を変更したとき、または「画面で動くか確かめて」と頼まれたときに使う。
---

# Code Reading Studio を操作して検証する

このスキルは、検証用に隔離したサーバーと headless Chromium を起動し、実際の画面を操作して証拠を残す手順である。
対象は `local-app/server.mjs` が配信する `dist/` の画面で、読解対象は `targets/reth` の固定コミット（`reading-target.json`）である。
静的配信（`dist/` をそのまま配る）も同じファイルなので、表示の実装は一つである。
画面を変えたら、先に `node scripts/build-path.cjs` で `dist/` を作り直す。

コマンドはすべてリポジトリのルートで実行する。
以下では `STUDIO="node .claude/skills/verify-studio/scripts/studio.mjs"` とする。
各コマンドは JSON を標準出力に書き、失敗時は終了コード 1 を返す。

## 前提

- Node.js 22 以上と Git がある。npm パッケージの追加は不要である。
- Playwright が `require('playwright')` で読み込める（クラウド環境には導入済み）。手元で読み込めない場合は、Playwright と Chromium を導入してから使う。
- `targets/reth` が取得済みである。未取得なら次を実行する。

```sh
git submodule update --init --filter=blob:none targets/reth
```

## 起動

```sh
$STUDIO launch            # 実行IDを自動採番する。--run <id> で指定もできる
```

`launch` は空きポートを選んでサーバーを起動する。
準備完了の判定は、ポートの応答ではなく、`/` が読み込むデータの固定コミットが `reading-target.json` と一致した時点である。
続いて、実行専用のプロファイルで headless Chromium を起動し、CDP で接続できるようにする。
起動に失敗したら、出力の `hint` にあるログを読み、`cleanup` してからやり直す。

実行ごとにポートとブラウザープロファイルが分かれるため、複数の実行を並行できる。
利用者が自分で起動した `npm start` のインスタンス（既定ポート 4317）は操作しない。
画面は読んだ場面だけをブラウザーに保存する。保存は実行ごとのプロファイルに閉じる。

## 診断

```sh
$STUDIO doctor
```

次をすべて確かめ、どれかが偽なら終了コード 1 を返す。

- サーバーとブラウザーのプロセスが、この実行のディレクトリを引数に持って生きている。
- `/` が画面を返し、そのデータの `commit` が `reading-target.json` と一致する。
- サーバーログに、この実行のポートが出ている。
- CDP からブラウザーの版が取れる。

様子がおかしいときは、操作を続ける前にまず `doctor` を実行する。

## 操作

ブラウザー操作は1コマンドで1動作である。
同じタブが実行の間ずっと残るので、前のコマンドの画面状態を次のコマンドが引き継ぐ。

```sh
$STUDIO browser goto "/"                                    # 毎回フルロードする
$STUDIO browser click --role link --name "最初から読む"
$STUDIO browser click --role link --name "次へ →"
$STUDIO browser press --key Tab
$STUDIO browser wait --text "コードで確かめる"
$STUDIO browser text --selector ".cp-term-def"               # 省略時は main の innerText
$STUDIO browser count --selector ".cp-line.is-marked"
$STUDIO browser snapshot --path send/scene-8.aria.txt       # ARIA スナップショット
$STUDIO browser screenshot --path send/scene-8.png [--full]
$STUDIO browser url
$STUDIO browser contrast [--min 3]                          # 見えている文字と背景の比を測る
$STUDIO browser viewport --width 1280 --height 720          # ページの表示域をこの大きさにする（以降も残る）
$STUDIO browser select --from 290 --to 292                  # 表示中のコードの行を選ぶ（開いたファイルがあればそちら）
$STUDIO restart                                             # サーバーだけ再起動（タブと保存は残る）
```

要素は ARIA の役割と名前（`--role` と `--name`）、ラベル（`--label`）、表示文字列（`--text`）の順に選ぶ。
CSS セレクターは、`.cp-term-def` のような部品のクラスか、`.is-marked` のような状態クラスに限る。
`--exact` を付けると名前の完全一致になる。既定は部分一致で、最初に見つかった要素を使う。

`select` は、最初の行の先頭をクリックし、最後の行を Shift を押しながらクリックする。読者のドラッグと同じく、ブラウザーの文字選択から行が選ばれる。
選ばれた行は結果の `selected` に出る。指定と違えば失敗にする。
キーボードで選ぶ経路は `press --key Tab`、`press --key ArrowDown`、`press --key Shift+ArrowDown` で通す。

`browser` は、ページの JavaScript 例外、URL のない console エラー、400 以上の応答を `pageErrors` に集め、1件でもあれば失敗にする。
例外は `/favicon.ico` の 404 だけである（サーバーが favicon を配信しないため）。

## ローカル版だけの補助

サーバーは起動時に、二つの補助が使えるかを `server.log` に書く（「コードを開く」「Claude に聞く」）。
「Claude に聞く」は、`targets/reth` の作業ツリーが固定コミットのまま未変更で、`claude` コマンドが動くときだけ使える。
質問は本物の `claude -p` を起動し、回答まで最大 180 秒かかる。待つときは `--timeout` を延ばす。

```sh
$STUDIO browser wait --text "AI の回答（未検証）" --timeout 200000
```

## 文字の見やすさ

画面の見た目（CSS、クラス名、色）を変えたときは、変更した部品が出る画面ごとに `browser contrast` を実行する。
見えている文字を、実際に背後に塗られている色と比べ、比が 3:1 未満の要素があれば失敗にする。
同じクラス名を別の部品に使うと、後ろの規則が前の部品の背景だけを置き換え、文字が背景に溶けることがある。
静的な同種の検査は `local-app/test/text-contrast.test.mjs` にあり、`npm --prefix local-app test` で走る。
既知の未修正の組み合わせは `local-app/test/known-low-contrast.json` に記録してある。直したら記録からも消す。

## 証拠

証拠は `outputs/verify-studio/<実行ID>/evidence/` に置く（`/outputs/` は Git 管理外）。
`--path` と `--save` に相対パスを渡すと、このディレクトリからの相対になる。
ファイル名の先頭のディレクトリにはレッスンIDを使う（例: `send/scene-8.aria.txt`）。

証明の基準は次のとおり。

- 利用者の経路を通す。URL を直接開くのは、その URL 自体が利用者の入口（ブックマーク、共有リンク）である場合に限る。
- 操作と結果の両方を残す。最後の画面だけでは足りない。
- 「続きから読む」は、場面を進めたあとにホームへ戻って確かめる。
- 画面の証拠は ARIA スナップショットとスクリーンショットの組にする。

## 後片付け

```sh
$STUDIO cleanup [--run <id>]
```

この実行が起動したプロセスだけを止める。
対象は、`launch` が付けた目印（サーバーの `--verify-run=<実行ディレクトリ>` と、Chromium の `--user-data-dir=<実行ディレクトリ>/chromium-profile`）をコマンドラインに持つプロセスに限る。
プロセス名で止めることはないので、利用者のサーバーやブラウザーには触れない。
ブラウザープロファイルと `run.json` を消し、`evidence/` と `server.log`、`chromium.log` は残す。
失敗した試行のあとも必ず `cleanup` する。

## 機能マップ

操作手順は [`features/README.md`](features/README.md) から機能ごとに引く。
変更した機能の入口が複数あるときは、マップに載っているすべての入口を通す。

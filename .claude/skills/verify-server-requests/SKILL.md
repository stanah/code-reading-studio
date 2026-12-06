---
name: verify-server-requests
description: local-app/server.mjs の要求処理（createServer の 'request' ハンドラー）が、どんな要求パス、/api/source のクエリ、/api/ask の要求でも dist/ と固定コミットの追跡ファイルの外を読まず、要求に答えずに止まることもないかを、範囲内の全要求で確かめる。server.mjs のパスの解釈（URL・decodeURIComponent・normalize・join・拡張子の許可表・Host や method の判定）、/api/source や /api/ask の判定を変えたとき、Node.js の版を上げたとき、「サーバーの安全性を確かめて」と頼まれたときに使う。
---

# ローカルサーバーの要求処理を、範囲内の全要求で確かめる

`local-app/server.mjs` は、学習画面の `dist/` を 127.0.0.1 で配るサーバーである。
あわせて、固定コミットの Reth のファイルを返す `GET /api/source` と、選んだ行について Claude に聞く `POST /api/ask` を持つ。
このスキルは、そのサーバーが利用者に約束している二つの性質を、実際のハンドラーに全要求を送って確かめる。

| 性質 | 一文で | 破れたときの害 |
| --- | --- | --- |
| P1 contained | ハンドラーが読むのは、`dist/` の中のファイルと、固定コミットの追跡ファイルだけである。 | ブラウザーから、リポジトリや利用者のホームにあるファイル、Reth の未追跡ファイルや別の版が読み出される。 |
| P2 answered | ハンドラーはどの要求にも、接続を切らずに答え、その非同期処理が例外で終わらない。 | async の 'request' リスナーの例外は未処理の拒否になり、Node.js がプロセスを終了する。1回の要求でサーバーが止まり、学習画面が開けなくなる。答えずに接続を切ると、画面は理由を表示できない。 |

P1 で許す読み込みは次の三つである。

- `readFile` で `dist/` の下を読む。
- `git -C targets/reth show <固定コミット>:<パス>` で読む。パスは `git ls-tree -r <固定コミット>` の一覧にあるものに限る。チェックはこの一覧をサーバーとは別に取る。
- claude コマンドを、`targets/reth` を作業ディレクトリとし、`--tools Read,Grep,Glob` と `--permission-mode dontAsk` を付けて起動する。

## 実行

リポジトリのルートで実行する。
先に `dist/` と、固定コミットの `targets/reth` が必要である（なければ `node scripts/build-path.cjs` と `git submodule update --init`）。
npm パッケージは使わない。Node.js 22 以上で動く。
本物の claude は呼ばない。`local-app/test/fake-claude.mjs` を claude コマンドの代わりに起動する。

```sh
node .claude/skills/verify-server-requests/scripts/check-requests.mjs        # 既定。約113万要求、約55秒
node .claude/skills/verify-server-requests/scripts/check-requests.mjs 2 2    # パス2区間、クエリ2区間。約23万要求、約7秒（編集中の確認用）
```

一つ目の引数は要求パスの区間の数、二つ目は `/api/source` のクエリの区間の数である。`/api/ask` の要求は表の全組み合わせで、引数では変わらない。

- 終了コード 0：範囲内の全要求で P1 と P2 が成り立った。
- 終了コード 1：破れた。性質ごと、失敗の種類ごとに、最も短い要求を `shortest:` として出す。
- 終了コード 2：チェックがハンドラーの読み込みを見られなくなった（下の「モデル側の誤り」）。合格ではない。

変更を確かめるときは、既定の範囲で実行する。

## 何を確かめているか（範囲と前提）

要求は三つの種類に分かれる。

### 要求パス（`dist/` のファイル）

`GET` で、パスは「`/` + 区間 (区切り 区間)*」、区間の数は既定で 4 まで。
区間と区切りは、`server.mjs` の判断に効く値だけを選んでいる。

- 区間：`''`、`.`、`..`、`%2e`、`%2e%2e`、`a`、`x.txt`、`%00`、`%e0`
- 区切り：`/`、`\`、`%2f`、`%5c`、`?`

選んだ理由はハンドラーの処理順にある。
URL の解析は `.` と `..`（`%2e` も）を解決し、`\` を `/` として扱う。
そのあと `decodeURIComponent` が `%2f` と `%5c` を区切りに戻す。
`path.normalize` が残りの `..` を解決し、先頭の `..` は拒否され、`join` が `dist/` の下に置く。
`?` から後ろはクエリになる。`%00` は `\0` の判定へ、`%e0` は不正なエスケープとして届く。`x.txt` は拡張子の許可表を通る。

### `/api/source` のクエリ

`GET /api/source?path=` + 区間 (区切り 区間)*、区間の数は既定で 3 まで。ほかに、クエリなし、`?path`、`?PATH=Cargo.toml`、`?x=1&path=Cargo.toml`、`?path[]=Cargo.toml` を送る。

- 区間：`''`、`.`、`..`、`%2e%2e`、`Cargo.toml`、`assets`、`reth-2.png`、`crates`、`%00`、`%e0`、`HEAD:Cargo.toml`、checkout の絶対パス（先頭の `/` を除いたもの）
- 区切り：`/`、`%2f`、`\`、`%5c`、`+`、`&path=`

ハンドラーは `url.searchParams.get('path')` を追跡ファイルの一覧と完全一致で比べる。
`searchParams` はパーセントエスケープを戻し（`%e0` は例外にならず置換文字になる）、`+` を空白にし、同じキーが複数あれば最初を返す。
区間は、追跡ファイル（`Cargo.toml`、バイナリの `assets/reth-2.png`）を組み立てられる名前と、相対や絶対の形、git のリビジョン記法を選んでいる。

### `/api/ask` の要求

method、Origin、Content-Type、本文の表の全組み合わせを送る。
ハンドラーは method、Origin（ページの二つの origin と完全一致）、Content-Type（`^application/json\b`）の順に判定し、本文を 16KB まで読み、JSON として解釈し、path、start と end、question、scene を判定する。
各表は、それぞれの判定の両側の値を持つ。

- method：`POST`、`GET`、`PUT`
- Origin：`http://127.0.0.1:<port>`、`http://localhost:<port>`、なし、`null`、別のサイト、別のポート、`https`
- Content-Type：`application/json`、`application/json; charset=utf-8`、なし、`text/plain`、`application/x-www-form-urlencoded`、`application/jsonx`
- 本文：空、JSON でない文字列、`null`、`[]`、`"x"`、16KB を超える本文 2 種と、次の全組み合わせの JSON
  - path：追跡ファイル（`state.rs`）、追跡されたバイナリ、未追跡、`../` で始まるもの、途中に `..` を含むもの、絶対パス、空、ディレクトリ、数値、なし
  - start と end：1 行、200 行、201 行、start が 0、逆順、最終行、最終行の次、文字列、小数、なし
  - question：なし、空、1000 字、1001 字、数値、偽の claude を失敗させる `FAKE_FAIL`
  - scene：なし、300 字、301 字

要求は、本文を 8KB ずつ流す読み取りストリームとして渡す。
ハンドラーが本文を読み終える前に要求を `destroy()` した場合は、P2 の失敗として数える。実際の HTTP では、ブラウザーに答えが届かず接続が切れる。

### 確かめていないこと

- **範囲より長い要求と、表にない値。** 5 区間以上のパス、4 区間以上のクエリ、表にない文字やヘッダーの値は調べていない。
- **Node の HTTP パーサー。** チェックはハンドラーを直接呼ぶ。渡すのは `url`、`method`、ヘッダー、本文だけで、Node の HTTP パーサーは通らない。下の反例は、実際の HTTP 要求でも再現することを確認済みである。
- **誰が Claude を起動できるか。** Origin や Content-Type の判定が緩んでも、読む範囲が変わらなければ P1 は破れない。この判定は `local-app/test/server.test.mjs` が見ている。Host の判定、応答ヘッダー、`CRS_ASK=0` のときの 503、同じ会話の続け方も同じテストが見ている。
- **Claude 自身の読み込み。** チェックは起動の仕方（作業ディレクトリと道具）までを見る。起動したあとで Claude が何を読むかは、claude コマンドの権限設定に任せている。
- **時間の上限。** 180 秒の打ち切りと、終わらない本文を送り続ける要求は調べていない。
- **`dist/` の中のシンボリックリンク。** P1 は `readFile` に渡す文字列を見る。リンクの先までは追わない。

## 結果の読み方

`shortest:` の行は、そのまま再現手順になる。
例 `GET /%e0 -> handler threw URIError` は、「`/%e0` を要求すると、`server.mjs` の `decodeURIComponent` が例外を投げ、サーバーが終了する」と読む。

本物の不具合か、モデル側の誤りかは次で見分ける。

- **本物の不具合。** 反例の要求を、使い捨ての版で実際に送って確かめる。ポートは 4317 以外にし、利用者が起動しているサーバーには触れない。
  ```sh
  PORT=4399 node local-app/server.mjs & P=$!; sleep 1
  curl -s -o /dev/null -w '%{http_code}\n' --path-as-is 'http://127.0.0.1:4399/%E0'
  curl -s -o /dev/null -w 'after:%{http_code}\n' http://127.0.0.1:4399/   # 000 ならサーバーは止まった
  kill $P 2>/dev/null
  ```
  同じ結果なら本物である。性質やチェックを弱めて合格にしてはいけない。利用者に報告し、直すように頼まれたときだけ `server.mjs` を直す。
- **モデル側の誤り。** 終了コード 2 が出たとき、または HTTP では再現しない反例のとき。
  ハンドラーが `node:fs/promises` の `readFile`、`node:child_process` の `execFile` と `spawn` 以外で読むようになった場合は、スクリプトのラッパーを合わせる。
  `req` の他の項目を使うようになった場合は、`call()` を合わせる。
  ハンドラーの判断に効く処理が増えた場合は（新しいデコード、別の区切り、拡張子の追加、`/api/ask` の新しい項目）、該当する表に代表値を足す。

## 対象範囲と同期コミット

| 性質 | 対象 |
| --- | --- |
| P1, P2 | `local-app/server.mjs` の `createServer` の 'request' ハンドラー。静的ファイル（`new URL`、`decodeURIComponent`、`normalize`、先頭の区切りの除去、`..` と `\0` と拡張子の判定、`readFile(join(dist,rel))`）、`/api/source`（`searchParams.get`、追跡ファイルの判定、`git show`）、`/api/ask`（method と Origin と Content-Type の判定、`readBody`、JSON の解釈、範囲と質問の判定、`sourceLines`、`runClaude` の `spawn`）。あわせて `dist` と `tracked` の定義 |

- 同期コミット：`30574f4907b9770e396a94e92aab9f7544491f76`。このコミットの `server.mjs` を読み、チェックが上の処理を表していることを確認した。確認に使った Node.js は v22.23.5。

対象のコードが同期コミットより後に変わったかは、次で分かる。

```sh
git log --oneline 30574f4907b9770e396a94e92aab9f7544491f76..HEAD -- local-app/server.mjs
```

何か出たら、その差分を読み、チェックがまだハンドラーを表しているかを確かめる。
確かめたうえで実行したら、同期コミットをそのコミットへ進める。
確かめずに進めてはいけない。

## 意図した変更のとき

- **要求の扱いを意図して変えたとき**（例：別の拡張子を配る、`/` 以外の入口を足す、`/api/ask` に項目を足す）。上の「モデル側の誤り」に従って表と対象範囲の表を更新する。
- **チェックが捕まえるかの確かめ。** 使い捨ての変更で一度壊し、捕まることを確かめる。確かめたら元に戻す。30574f4 で確かめた例は次のとおり。
  - `normalize(...)` を外すと、`GET /.%2f../x.txt` で P1 が破れる。
  - `/api/source` の `tracked.has(path)` を外すと、`GET /api/source?path=.` で P1 が破れる。
  - `/api/ask` の `tracked.has(path)` を外すと、`crates/missing.rs` などを `git show` しようとして P1 が破れる。
  - claude の作業ディレクトリを `targets/reth` 以外にすると、P1 が破れる。
  - 30574f4 より前の `readBody`（16KB を超えたら `req.destroy()`）に戻すと、16KB を超える本文で P2 が破れる。

## 確認済みの結果

30574f4 時点（Node.js v22.23.5）。

- 要求パス 838,764、`/api/source` のクエリ 63,090（うち 878 が追跡ファイルを返した）、`/api/ask` の要求 227,682（うち 120 が偽の claude を起動した）。
- `/api/ask` の答えの内訳：200 が 96、400 が 7,100、403 が 68,666、405 が 151,788、413 が 8、502 が 24。
- P1 contained：成り立つ。
- P2 answered：成り立つ。

それより前の記録。

- dab5257 時点では、`GET /%e0`（`decodeURIComponent` の URIError）と `GET //`（`new URL` の Invalid URL）でハンドラーが例外を投げ、実際の HTTP で 1 回送るとサーバーが終了した。1571944 で直った。
- 1571944 時点では、16KB を超える本文の `/api/ask` で、ハンドラーが本文を読み終える前に要求を `destroy()` し、ブラウザーには答えが届かず接続が切れた（実際の HTTP で `ECONNRESET` を確認した）。30574f4 で 413 を返すように直った。

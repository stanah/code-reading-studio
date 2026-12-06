# 引き継ぎ：txpool の解説をアプリへ統合する

2026-12-06 時点の状態。
作業ブランチは `claude/stoic-hamilton-qd0d2w`（main `b541bd6` から分岐）。
対象は Reth v2.7.0、コミット `3d592ece6de8c4559987416a544fc215fd6d6921` に固定する。

最初に `AGENTS.md` と `docs/redesign/txpool-lesson.md` を読むこと。
後者は、候補版を評価する前に固定した目的、画面、問い、記録の分け方を定めている。

## 1. 利用者と決めた方針

### 1.1 アプリの目的と使い方

利用者に確認した内容。

- 目的は「Ethereum の仕組みをコードで理解する」こと。アプリはコードリーディングのために使う。
- 使い方は、勉強会で進行役一人がアプリを画面共有し、複数人で読みながら話し合う形。
- 本番でもスライドは使わない。「実際にはアプリでやる」。
- 「なるべく一画面で表示できるように」。確認する画面は 1920×1080 と 1280×720 にする。
- 「コードを開いて読むことはよくある」。用意した抜粋の外も開く。

このため、主役は Ethereum の仕組み（nonce、残高、base fee、ブロックが来たときの更新）とする。
Reth 内部の受け渡し（tx-batcher、Pool から PoolInner を経て TxPool へ、Engine API の中継など）は、仕組みのコードへたどり着くのに必要な範囲だけ示す。

### 1.2 txpool の置き場所

- 新しいレッスン8「プールの中で取引はどう動く？」として追加する。利用者が「新しいレッスンを追加」を選んだ。
- 並びは、レッスン5「送信された要求を追う」の直後。
- レッスン5の `bridge` は現在レッスン6（起動）を指しているので、合わせて直す。

### 1.3 図

- 利用者は「どちらがわかりやすいか考えてください」と答え、こちらに判断を求めた。安易に既存の規則を理由に選ぶことは否定されている。
- 「わかりやすい」は、勉強会の問い（下の P1〜P4）に、進行役が根拠の行を画面に出して答えられることと定義した。
- 図は「状態と、移る条件」を描く。以前の利用者の指摘として、サブプールの遷移をブロック図にすると見づらく、どの四角がどのサブプールかわかりにくい、というものがあった。
- コードの場面では、同じ図を小さく表示し（ミニマップ）、いま読んでいる箇所を強調する。
- 行番号は「L500」の形で書く。名前は原文の名前（`TxState`、`SubPool` など）を使う。

### 1.4 コードを開く・Claude に聞く（ローカル版だけ）

利用者の要望は二つ。

- 「GitHubに飛ぶというよりアプリ上で開けないの？」
- 「コードを選択してそのまま意味を質問（入力なしでも可能、追加で自由入力も可能）」

決めた設計は次のとおり。

- **コードを開く**：固定コミットのファイル全体をアプリ内の重ね表示で開く。抜粋の範囲を強調し、「← 場面に戻る」と Esc で閉じる。閉じたら元の場面と選択行に戻る。
- **Claude に聞く**：行を選ぶと「この部分の意味を聞く」が出る。押すと横の引き出しが開き、選んだ範囲、任意の質問欄、送信ボタンが並ぶ。
  - 入力が空でも送れる。
  - 回答は「AI の回答（未検証）」と表示する。HTML として解釈せず、テキストとして出す。
- 静的版（`dist/` だけの配信）は `/api/capabilities` を取得できない。この場合、どちらの機能も表示しない。
- この二つは `docs/redesign/criteria.json` の「押せる部品は種類を絞る」に対する追加である。`txpool-lesson.md` に利用者の発言とともに記録した。テスト `path-ui.test.mjs` の「nav と term だけ」も、この二つを足す形に直す必要がある。

## 2. やったこと（このブランチ）

### 2.1 サーバー（`local-app/server.mjs`）：実装済み、UI からは未使用

- `GET /api/capabilities`：`{source, ask, commit, reason}` を返す。
  - `source` は、`targets/reth` に固定コミットがあれば true。
  - `ask` は、作業ツリーが固定コミットと一致して未変更であり、`claude --version` が動けば true。`CRS_ASK=0` で止められる。
- `GET /api/source?path=…`：`git ls-tree -r <commit>` にある追跡ファイルと完全一致するパスだけを受け付け、`git show <commit>:<path>` の内容を返す。バイナリは 404 にする。
- `POST /api/ask`：JSON の `{path, start, end, question?, scene?}` を受け取る。
  - Origin が `http://127.0.0.1:port` か `http://localhost:port` で、Content-Type が `application/json` の要求だけを受け付ける。
  - 本文は 16KB まで、範囲は 200 行まで、質問は 1000 字まで。
  - **選んだコードはサーバーが固定コミットから読み直してプロンプトに入れる**。ページから送られたコード文字列は使わない。
  - 起動するコマンドは `claude -p --output-format json --tools Read,Grep,Glob --allowedTools Read,Grep,Glob --permission-mode dontAsk` で、cwd は `targets/reth`。
  - 1回目は `--session-id <サーバー起動ごとの UUID>`、2回目以降は `--resume` で、同じ会話を続ける。
  - 要求は一つずつ順に処理し、180 秒で打ち切る。回答は `{answer}`、失敗は `{error}`（502）で返す。
- プロンプトは `askPrompt()` が作る（export 済み）。指示は次のとおり。
  - 日本語、10 行程度。
  - 主張ごとに「path L123」。
  - 読んでいない行について述べるときは「推測」と明記する。
  - 呼び出しと非同期の依頼・返答を区別する。
- 既存の不具合も直した。main では `GET /%e0`（URIError）と `GET //`（Invalid URL）でハンドラーが例外を投げ、サーバーが落ちていた。
- この環境での確認結果。
  - `claude -p` は読み取り専用の道具で答えた。`--resume` で前の質問の文脈が残ることを確かめた。
  - `node .claude/skills/verify-server-requests/scripts/check-requests.mjs`：838,764 パスで P1 と P2 が合格した（main では P2 が不合格だった）。
  - `npm --prefix local-app test`：13/13 が合格した。
- まだやっていないこと。
  - `server.test.mjs` に新しい API のテストを足す。偽の claude コマンド（`createServer({claude:{command:'node',args:[fake.mjs]}})` で差し替えられる）を使い、Origin、Content-Type、範囲外、未追跡パス、空の質問、2回目の `--resume` を確かめる。
  - `check-requests.mjs` は GET しか試していない。`/api/source` のクエリと POST `/api/ask` の判定も範囲に入れる。
  - README の起動手順に、二つの機能と前提（submodule、`claude` コマンド）を書く。

### 2.2 文書

- `docs/redesign/txpool-lesson.md`：評価前に固定する条件。目的、画面、問い P1〜P4、操作の上限 15 回、記録の4分類、人間の参加者 0 人。
- `docs/redesign/txpool-reference/`：統合前の単独ページ（v23）とその作成元。
  - `txpool-map.html` は、独立した2人の評価者（AG、AH）が続けて合格とした版。公開先は https://claude.ai/artifact/3Zt1NPtMURte24dMSb2tnw 。
  - 作り直しは `python3 docs/redesign/txpool-reference/build2.py` で、同じバイト列が出ることを確かめた。抜粋は `targets/reth` から読む。
  - 解説の文、図の構成、原文の範囲は、ここから移す。ただし単独ページは GitHub へのリンクを前提にしている。

## 3. 原文で確かめた事実（固定コミット）

以下は単独ページの評価で読み直した行。
レッスンへ移すときも、`build-path.cjs` が hash と `match` で照合する。

**`crates/transaction-pool/src/pool/state.rs`**

- `TxState` のフラグ：
  - L18 `NO_PARKED_ANCESTORS`
  - L20 `NO_NONCE_GAPS`
  - L25 `ENOUGH_BALANCE`
  - L27 `NOT_TOO_MUCH_GAS`
  - L31 `ENOUGH_FEE_CAP_BLOCK`
  - L35 `ENOUGH_BLOB_FEE_CAP_BLOCK`
  - L39 `BLOB_TRANSACTION`
  - L41 `PENDING_POOL_BITS`
  - L43 `BASE_FEE_POOL_BITS`
- L58–60 `is_pending`：`bits >= PENDING_POOL_BITS`。
- L192–204 `From<TxState> for SubPool`：
  - L194 `is_pending` なら Pending（L195）
  - L196 blob なら Blob（L198）
  - L199 `bits < BASE_FEE_POOL_BITS` なら Queued（L200）
  - それ以外は BaseFee（L202）

**`crates/transaction-pool/src/pool/txpool.rs`**

- `TxPool` 構造体（L94）：`pending_pool` L98、`queued_pool` L107、`basefee_pool` L112、`blob_pool` L119。
- 取引が届いたとき（`insert_tx` の子孫ループ）：
  - L2247 `if next_nonce != id.nonce` で break
  - L2252 `NO_NONCE_GAPS`
  - L2260–2265 残高
  - L2268–2272 `NO_PARKED_ANCESTORS`
  - L2274 `update_tx_fees`
  - L2277 `tx.subpool = tx.state.into()`
- ブロックが来たとき（`update_txs`、fn L1640）：
  - L1676 古い nonce を捨てる
  - L1687 `if ancestor.is_none()`、L1688 `NO_NONCE_GAPS`、L1689 `NO_PARKED_ANCESTORS`
  - L1691–1696 残高
  - L1705 `has_nonce_gap`
  - L1711 `NO_PARKED_ANCESTORS`
  - L1714 `update_tx_fees`、L1716 `record_subpool_update`
  - L1733–1735 子孫の抜けが埋まる
- `update_basefee`（L322）：
  - L326 swap、L327 match
  - Greater の分岐 L332–345：L335 `pending_pool.update_base_fee`、L340 `ENOUGH_FEE_CAP_BLOCK` を外す、L341 `tx.subpool = tx.state.into()`、L344 `add_transaction_to_subpool`
  - Less の分岐 L349–377（`enforce_basefee_with`）
- `update_tx_fees`：L1795–1802。
- `on_canonical_state_change`（L712）：
  - L724–726 刈り込み
  - L738 `update_pending_fees_only`
  - L741 `update_accounts`（fn L681。`process_updates` は L695 と L700）
  - L745 `apply_fee_updates`（`update_basefee` は L671、`update_blob_fee` は L675）
  - L733–736 のコメントが、手数料と口座を分ける理由を説明している。先に手数料だけを更新し、取引は動かさない。口座の更新は新しい手数料を使う。手数料による移動は最後に `apply_fee_updates` がまとめて行う。単独ページで「未確認」としていた点は、これで解決した。

**呼び出しの経路**（ブロックが来たとき）

- `crates/engine/tree/src/tree/mod.rs` L2907 `notify_canon_state`
- → `in_memory.rs` L539 の broadcast `send(event).ok()`。**非同期の通知**であり、呼び出しではない。
- → `crates/transaction-pool/src/maintain.rs` の Commit の分岐：
  - L439 `CanonStateNotification::Commit { new } =>`
  - L446 `next_block_base_fee`
  - L464 `if depth > max_update_depth`：更新を飛ばし、`set_block_info` だけを呼ぶ
  - L486 `changed_accounts.push`
  - L489 `mined_transactions`
  - L500 `CanonicalStateUpdate`
  - L508 `pool.on_canonical_state_change(update);`
- → `lib.rs` L859–861：`Pool` が `PoolInner` へ渡す。
- → `pool/mod.rs` L532：L544 `self.pool.write().on_canonical_state_change(`
- → `txpool.rs` L712。

**forkchoice の依頼と返答**

- 中継しているのは Reth の Engine API とエンジンツリーの間であり、CL とエンジンツリーの間ではない。
- `message.rs` L397–404 で送り、L386–388 で返答を待つ。
- ツリーは L1647/L1651 で処理し、L1681 で返答する。
- 通知（L2907）は返答より先に送られる。
- 既存の文脈 `area:journey-block-canonical-state` が tree/mod.rs L2876–2914 を扱っている（L2907 の目印の役割は request）。

## 4. 残りの作業（順番の案）

1. **サーバーのテスト**：2.1 の「まだやっていないこと」を片づける。
2. **UI**（`ui/path/path.js`、`path.css`）：
   - `/api/capabilities` を見て、「コードを開く」と「この部分の意味を聞く」を出す。
   - 新しいクラスには `cp-` を付け、既存のクラス名は流用しない。
   - 開いたファイルの表示に、抜粋の範囲を強調して戻る操作を付ける。
   - 選択から引き出しを開き、送信中の表示、失敗の表示、回答の表示を作る。
   - 押せる部品の種類のテストを直す。
3. **レッスン8 txpool**：
   - `ui/learning-content.js`：lesson id は `[a-z]+`、例えば `txpool`。
   - `ui/path-contexts.json`：hash と、説明する各行の `match`。
   - `ui/lesson-primary-trails.json`：`via` の種類と呼び出し行。
   - 読み順の案：
     - subpool：state.rs L15–44 → L192–205 → L57–60
     - nonce：`insert_tx` L2232–2280 → `update_txs` L1684–1740
     - basefee：`update_basefee` L322–377 → `update_tx_fees` L1794–1803
     - block：`area:journey-block-canonical-state` → maintain L439–510（via request L2907）→ lib.rs L859–861（via call L508）→ mod.rs L532–548（via call L860）→ txpool.rs L712–746（via call L544）
   - 図は三つ。SubPool の状態図全体、ミニマップ用の SubPool の帯、ブロックが来たときの帯。段落とステップに `figure` と `map:{figure,focus}` を持たせ、`scripts/build-path.cjs` で受け渡しと検証を足す。
   - 用語の追加：nonce、base fee、SubPool、TxState。用語名は全体で一意にする。
   - 繰り返し出るヒント文を短くし、1280×720 に収める。
4. **周辺の更新**：
   - README の「7つのレッスン」と「82範囲」
   - `docs/redesign/plan.md` と criteria への注記
   - `docs/global-reading-audit.json` に説明単位を追加する（状態は `needs-review`）
   - レッスン5の `bridge`
5. **検証**：
   - `node scripts/build-path.cjs`
   - `npm --prefix local-app test`
   - verify-studio スキル（browser contrast を含む）
   - verify-server-requests スキル
6. **評価ループ**（AGENTS.md）：
   - 独立した評価者が、同じ版で 2 回続けて合格するまで終わらない。
   - 記録は、原文との整合、画面の動作、AI による模擬、人間による確認に分ける。
   - 人間による確認は未実施（0 人）。AI の合格を人間の理解の証拠にしない。
7. コミットして push し、PR を作る。

## 5. 注意点

- 利用者は日本語でのやり取りを求めている。急いで決めず自分で考えることを求めており、選択肢を投げるだけの質問を嫌う。「考えてと言いました」と言われたことがある。
- 上流の Reth のコード（`targets/reth`）は変更しない。
- 原文との不一致を断定する前に、該当行をその都度読み直す。
- 「Claude に聞く」は、この環境では `claude` コマンドが使えたので動いた。利用者の手元で動くかは未確認。手元で `claude` にログインしていることが前提になる。

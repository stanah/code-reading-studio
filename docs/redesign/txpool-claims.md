# レッスン8の主張と原文の対応

レッスン8「プールの中で取引はどう動く？」（`txpool`）の本文、図、コードの場面の説明が、固定コミットのどの行に基づくかを並べる。
固定コミットは `3d592ece6de8c4559987416a544fc215fd6d6921`（Reth v2.7.0）で、行はすべてこのコミットで読み直した。
読み直したのは作業者自身で、独立したレビューは未実施である。
2026-12-06 の改訂で変えた行と、改訂前の記述は「改訂の記録」にまとめた。
この表は原文との整合の記録で、画面の動作、AI による模擬、人間による理解の確認とは別に扱う。

関係の列は次の四つで書く。

- **呼び出し**：左の行が、右の処理をその場で呼ぶ。
- **通知**：返事を待たない非同期の知らせ。読み順の `via` では `notify` で記録し、画面は「から通知が届きます（返事は待ちません）」と表示する。
- **関連**：呼び出しではなく、同じ仕組みを別の場所で扱う処理。
- **行の内容**：その行やその近くのコメントが、主張そのものを書いている。

パスの `pool/` は `crates/transaction-pool/src/pool/` を指す。

## 本文（ui/learning-content.js）

| 主張 | 根拠 | 関係 |
|---|---|---|
| プールには、次のブロックに入れられる取引と、条件がそろうまで待つ取引がある | `pool/state.rs` L147–L157（SubPool の説明） | 行の内容 |
| TxState は条件を1つずつ旗で記録する | `pool/state.rs` L16–L43 | 行の内容 |
| 旗がすべてそろった取引は Pending に入り、次のブロックに入れられるのを待つ | `pool/state.rs` L41、L58–L59、L194–L195、L156 | 行の内容 |
| nonce の抜けや残高不足で旗が欠ければ Queued | `pool/state.rs` L43、L147–L149、L199–L200 | 行の内容 |
| 手数料の上限が base fee に届かなければ BaseFee | `pool/state.rs` L151–L152、L201–L202 | 行の内容 |
| blob 取引は Pending でなければ Blob | `pool/state.rs` L154、L196–L198 | 行の内容 |
| 口座の nonce が5で nonce 6 だけが届くと、6 は Queued | `identifier.rs` L109–L111（祖先は nonce 5）、`pool/txpool.rs` L2157（抜けなしの旗を立てない）、L2247–L2248（ループは nonce 5 で止まる）、`pool/state.rs` L199 | 行の内容 |
| あとで 5 が届くと、5 と 6 に抜けなしの旗を立て、ほかの旗もそろえば 6 は Pending へ移る | `pool/txpool.rs` L2243–L2252、L2277、L2285–L2291（6 の移動を記録）、L847–L849（記録した移動を行う） | 呼び出し（L833 `insert_tx` の結果を L847、L849 の `process_updates` が処理する） |
| nonce 5 がブロックに入って口座の nonce が6に進めば、ブロックの後の見直しが 6 に同じ旗を立てる | `pool/txpool.rs` L1685–L1688 | 関連（流れ4の L741 から `update_accounts` → L686 → L1609 または L1616 で呼ばれる） |
| base fee は手数料の最低額、取引には払ってよい上限（maxFeePerGas）がある | 外部資料（ethereum.org のガスと手数料）。`pool/state.rs` L30 | 行の内容 |
| base fee が上がって上限に届かなくなった取引は、手数料の旗を外され、Pending から BaseFee へ移る | `pool/pending.rs` L235–L238、`pool/txpool.rs` L332–L344、`pool/state.rs` L202。ブロックの後の見直しでは `pool/txpool.rs` L1714、L1768 → L1800–L1801、L686、L695、L700 | 呼び出し（L335 → `pending.rs` L223。ブロックの後は L741 → L686 → L1609 → L1714） |
| 同じ送り主の後ろの nonce の取引も Pending から出る | `pool/pending.rs` L240–L248。ブロックの後の見直しでは `pool/txpool.rs` L1761–L1762、L1770 | 行の内容（行き先は本文に書いていない。下の「注意が要る点」） |
| base fee が下がって上限に届けば、旗を立て直して Pending へ戻る | `pool/txpool.rs` L349–L370（`update_basefee` の Less）、L1796–L1798（`update_tx_fees`） | 行の内容 |
| 「ブロックが来た」とは、合意側から Engine API で届いた指示に従い、採用中の履歴の先端を進めること | `engine/tree/src/tree/mod.rs` L2873–L2875、L2881、L2899 | 行の内容 |
| 履歴を進めた部品が通知を出し、プールの見直し役が受け取る | `engine/tree/src/tree/mod.rs` L2907、`chain-state/src/in_memory.rs` L538–L539、`transaction-pool/src/maintain.rs` L260、`node/builder/src/components/pool.rs` L278–L286 | 通知 |
| 見直し役は、次のブロックの base fee、変わった口座、ブロックに入った取引を集めてプールを呼ぶ | `maintain.rs` L445–L447、L482–L487、L489、L500–L508 | 呼び出し（L508） |
| プールは、ブロックに入った取引を消し、口座の nonce と残高、新しい base fee で旗を付け直して取引を移す | `pool/txpool.rs` L724–L728（消す）、L737–L738（新しい base fee を先に記録）、L741 → L1605、L1609、L1714、L1768、L1795–L1803（付け直す）、L686、L695、L700（移す） | 呼び出し（L725、L741）。L745 は下の「注意が要る点」 |
| 確かめの答え：6 は Queued（state.rs L199）、5 が届くと L2252、口座の nonce が6に進めば L1687–L1688 | 上の三行と同じ | 同上 |

## 図（ui/path-figures.json）

図の各部分は `at` に根拠の行を持ち、`scripts/build-path.cjs` がその行の字句を固定コミットと照合する。
押すと、その行を強調するコードの場面へ移る。

| 図の部分 | 主張 | 根拠 | 関係 |
|---|---|---|---|
| subpool / Queued | 上位4つの旗のどれかがない | `pool/state.rs` L199 | 行の内容 |
| subpool / Pending | 6つの旗がすべてそろっている | `pool/state.rs` L194、L41、L59 | 呼び出し（L194 → L58） |
| subpool / BaseFee | 手数料の上限が base fee に届かない | `pool/state.rs` L202 | 行の内容 |
| subpool / Blob | Pending でない blob 取引 | `pool/state.rs` L196 | 行の内容 |
| subpool / Queued → Pending（届いた） | 抜けていた nonce の取引が届いた | `pool/txpool.rs` L2252 | 行の内容 |
| subpool / Queued → Pending（ブロック） | ブロックの後、nonce の抜けがなくなった | `pool/txpool.rs` L1688 | 行の内容 |
| subpool / Queued → Pending（残高） | ブロックの後、残高で払えるようになった | `pool/txpool.rs` L1695 | 行の内容 |
| subpool / Pending → Queued | ブロックの後、残高で払えなくなった | `pool/txpool.rs` L1693 | 行の内容 |
| subpool / Pending → BaseFee | base fee が上がり、手数料の上限を超えた | `pool/txpool.rs` L340、`pool/pending.rs` L235。ブロックの後の見直しでは同じ旗を L1801 が外す | 呼び出し（L335） |
| subpool / BaseFee → Pending | base fee が下がり、手数料の上限以下になった | `pool/txpool.rs` L1798、L364 | 行の内容 |
| subpool / Pending → プールから削除 | ブロックに入った | `pool/txpool.rs` L722、L725 | 呼び出し（L725） |
| block / engine tree | 採用中の履歴を新しいブロックへ進める | `engine/tree/src/tree/mod.rs` L2899 | 行の内容 |
| block / 通知 | 返事を待たない通知 | `engine/tree/src/tree/mod.rs` L2907、`chain-state/src/in_memory.rs` L539 | 通知 |
| block / txpool maintenance task | 次のブロックの base fee、変わった口座、ブロックに入った取引を集める | `maintain.rs` L439、L446、L483–L489 | 行の内容 |
| block / 呼ぶ（maintain → Pool） | | `maintain.rs` L508、`lib.rs` L859–L860 | 呼び出し |
| block / Pool → PoolInner | TxPool を書き換える権利を取る | `lib.rs` L860、`pool/mod.rs` L151、L544 | 呼び出し |
| block / 呼ぶ（PoolInner → TxPool） | | `pool/mod.rs` L544、`pool/txpool.rs` L712 | 呼び出し |
| block / 1、2、3 | 一つの関数の中の順番 | `pool/txpool.rs` L725、L741、L745 | 呼び出し |
| block / 2. 口座と base fee で付け直す | nonce と残高、新しい base fee で旗を付け直して移す。base fee が前回すべてを見直したときから変わっていれば、すべての取引が対象 | `pool/txpool.rs` L737–L738、L741、L686、L1605、L1609、L1714、L1795–L1803、L695、L700 | 呼び出し（L741 → L681） |
| block / 3. 前の base fee と比べる | 違えば update_basefee を呼ぶ。2. ですべての取引を見直した後なら、update_basefee が移す取引は残っていない | `pool/txpool.rs` L745、L661、L671、L332–L345。残っていないことは `docs/redesign/probes/txpool-fee-stage.rs` で確かめた | 呼び出し（L745 → L652、L671 → L322） |

## コードの場面（ui/path-contexts.json、ui/lesson-primary-trails.json）

各場面の抜粋は固定コミットの範囲そのもので、内容 hash を build が照合する。
説明の付いた行の字句（`match`）と、読み順の強調行（landmark）も build が照合する。
下の表は、場面どうしのつながり（`via`）と、説明文が他の行を引く箇所を示す。

| 場面 | 範囲 | 前の場面とのつながり | 説明文が引く行 |
|---|---|---|---|
| TxState から SubPool を決める | `pool/state.rs` L192–L205 | 流れ1の出発点 | L41、L43、L202 |
| is_pending | `pool/state.rs` L57–L60 | 呼び出し：L194 `value.is_pending()` | L41 |
| TxState の旗 | `pool/state.rs` L16–L43 | 関連 | L19、L23–L24、L26、L30、L35、L199、`pool/txpool.rs` L2151 |
| 届いた取引の、最初の TxState | `pool/txpool.rs` L2124–L2177 | 流れ2の出発点 | L2121、L2127、`identifier.rs` L109–L111、`pool/state.rs` L192 |
| 送り主の取引を、nonce の順にたどる | `pool/txpool.rs` L2241–L2292 | 関連（同じ `insert_tx` の後半） | L847、L849 |
| ブロックの後に、旗を付け直す | `pool/txpool.rs` L1685–L1716 | 関連 | L695、L700 |
| ブロックの後に、後ろの取引の nonce を確かめる | `pool/txpool.rs` L1726–L1740 | 関連（同じ `update_txs` の続き） | L1724、L1735、L1738–L1739、L1743 |
| base fee が上がったとき | `pool/txpool.rs` L326–L348 | 流れ3の出発点 | L326、L404、L671、L1714、`pool/state.rs` L202 |
| Pending から外す取引を選ぶ | `pool/pending.rs` L228–L261 | 呼び出し：L335 `self.pending_pool.update_base_fee(` | L270 |
| update_tx_fees | `pool/txpool.rs` L1794–L1803 | 関連 | L2274、L1714、`pool/state.rs` L194 |
| 採用中の先端と状態を更新し通知する | `engine/tree/src/tree/mod.rs` L2876–L2914 | 流れ4の出発点（既存の抜粋。説明はレッスン「Rethは何を担当する？」と共有） | |
| 通知を受け、プールへ渡す材料を集める | `maintain.rs` L439–L508 | 通知（`notify`）：L2907 `notify_canon_state(notification)` | L260、L321、L444、L474、L479、`execution_outcome.rs` L27–L33 |
| Pool から PoolInner へ渡す | `lib.rs` L844–L861 | 呼び出し：L508 `pool.on_canonical_state_change(update)` | L342、L352、`ethereum/node/src/node.rs` L698 |
| PoolInner が TxPool を呼ぶ | `pool/mod.rs` L531–L549 | 呼び出し：L860 `self.pool.on_canonical_state_change(update)` | L151、L248–L259 |
| TxPool がブロックの後に見直す順番 | `pool/txpool.rs` L712–L746 | 呼び出し：L544 `self.pool.write().on_canonical_state_change(` | L661、L671、L686、L695、L700、L714、L722、L733–L736、L737、L1605、L1609、L1714 |

`maintain.rs` L508 の `pool` は型引数 `P: TransactionPoolExt`（`maintain.rs` L127、L138）である。
Ethereum のノードでは、この型は `EthTransactionPool`（`ethereum/node/src/node.rs` L698）、つまり `Pool`（`lib.rs` L342）になる。
L508 から `lib.rs` L859 への呼び出しは、この具体型を経た呼び出しとして記録した。

## 原文と食い違う点、注意が要る点

- `pool/state.rs` L52–L56 のコメントは、Pending の条件に nonce の抜けがないことと gas の上限を挙げていない。判定は L59 で、L41 の6つの旗すべてを使う。本文と図は L41 と L59 に従った。
- `update_basefee` の Greater（`pool/txpool.rs` L336–L345）は、外した取引すべてから手数料の旗を外す。払える後ろの nonce の取引も、手数料の旗がない状態で BaseFee に入る（L340–L341、`pool/state.rs` L202）。一方、ブロックの後の `update_txs` では、前の取引が Pending でない後ろの取引は親が止まっている旗を外され（L1761–L1765）、Queued に入る。本文は後ろの取引の行き先を書いていない。
  ブロックが来て base fee が上がったときに移すのは、ふつう2段目の `update_txs` なので（次の項目）、後ろの取引は Queued に入る。`update_basefee` が後ろの取引を BaseFee に入れるのは、`set_block_info`（L404）から呼ばれたときと、3段目が取引を移すとき（次の項目の例外）である。前者は `docs/redesign/probes/txpool-fee-stage.rs` で確かめた。後者で base fee が上がる例は再現しておらず、L336–L345 を読んだ結果である。
  本文、図、場面の説明で、後ろの取引の行き先をこれと違えて書いた箇所はない（`update-basefee` の L341 の説明は、L340 で旗を外した取引すべてについて正しい）。
- ブロックが来たとき、base fee が前回の全体見直しから変わっていれば、2段目の `update_accounts` がすべての送り主の取引で手数料の旗を付け直し、取引を移す（`pool/txpool.rs` L737–L738、L1605、L1609、L1714、L1768、L1795–L1803、L686、L695、L700）。
  3段目の `apply_fee_updates` は前の base fee と比べて `update_basefee` を呼ぶが（L661、L671）、2段目の後の Pending には外す取引が残っていない。
  3段目が取引を移すのは、base fee が `set_block_info`（L404。`maintain.rs` L158、L474 から呼ばれる）だけで変わり、ブロックの base fee が前回の全体見直しの値（`last_full_update_fees`）と同じになったときである。
  L733–L736 のコメントは「手数料による移動は次の段で行う」と読めるが、この結果と合わない。
  結果は、L737–L748 と同じ順で呼ぶ再現（`docs/redesign/probes/txpool-fee-stage.rs`、固定コミットの写しに追加して実行）で確かめた。実ノードでの観察ではなく、独立したレビューもまだなので、`needs-review` のままにする。
- 受け渡しの文書（`docs/redesign/handoff-txpool.md` 4 の読み順の案）と範囲を変えた箇所がある。`insert_tx` は L2232–L2280 を L2124–L2177 と L2241–L2292 に分けた（最初の旗の立て方と、送り主をたどるループを別の場面にした）。`update_basefee` は L322–L377 を L326–L348 にした（1280×720 で P3 の L332–L341 を一度に見せるため）。`maintain.rs` は L439–L510 を L439–L508、`lib.rs` は L859–L861 を L844–L861（`Pool` の実装であることを見せるため）、`pool/mod.rs` は L532–L548 を L531–L549 にした。各範囲の行は固定コミットで読み直した。
- 抜粋の見直しで、`maintain.rs` L464 の説明を直した。深すぎる更新でも `set_block_info`（L474）は `update_basefee` を呼び（`pool/txpool.rs` L404）、base fee による移動は起きる。初めの説明「取引を見直さず」は誤りだったので、「口座の変化とブロックに入った取引は渡さず」に改めた。
- 通知の場面への `via` は、2026-12-06 に `request` から `notify` へ改めた（「改訂の記録」）。

## 確かめていないこと

- 主張と原文の対応の独立レビュー。
- 手数料による移動の段階（上）の独立レビューと、実ノードでの観察。
- 場面19（PoolInner が TxPool を呼ぶ、`pool/mod.rs` L531–L549）に「次へ」で着いたとき、1280×720 では L544 の行が下端で 4px 欠ける。抜粋の先頭を見せる約束を優先し、この着き方では動かさない。図の部分から着いたときは L544 が欠けずに見える。
- 人間による理解の確認（参加者は0人）。

## 改訂の記録

### 2026-12-06

変えたコミットは `48f64e2`、`355598e`、`7055d08`、`02612e0` である。
行は固定コミットで読み直したが、読み直したのは作業者自身で、独立したレビューは未実施である。

- 通知の種類を足した。`scripts/reading-primary-trails.cjs` の `via` に `notify` を加え、build が検査する。`ui/lesson-primary-trails.json` の txpool/block の `maintain-commit` の `via` と、L2907 の landmark の役割（txpool/block と reth/forkchoice）を `request` から `notify` にした。改訂前の画面の文は「L2907 から依頼が届きます」だった。
- ほかのレッスンの依頼と返答のつながりは、固定コミットで読み直し、変えなかった。
  - `send/validation` と `reth/pool` の `request`（`task.rs` L247）：L239 で oneshot を作り、L245 で返事の口を渡し、L257 で返事を待つ。
  - `reth/persistence` の `request`（`persistence.rs` L352）：受け手は `tree/mod.rs` L1429–L1432 である。
  - `reth/persistence` の `reply`（`persistence.rs` L111）：返事は `tree/mod.rs` L617、L638 に届く。
- 本文の第4段落の最後の文は、改訂前「プールは、ブロックに入った取引を消し、口座の nonce と残高で旗を付け直し、base fee の変化で取引を移します。」だった。
- 図 block の段は、改訂前「2. 口座で付け直す」（短い名前「2 口座」）、「3. base fee で移す」（短い名前「3 base fee」、意味「前の base fee と比べて移す」）だった。
- 場面「TxPool がブロックの後に見直す順番」の L741 は、改訂前の見出しが「2. 口座の変化で付け直す」、説明が「中の update_txs（流れ2の3段目）が旗を付け直し、SubPool が変わった取引を移します（L686、L695、L700）。base fee が前に全体を見直したときから変わっていれば、プールのすべての取引を見直します（L1605、L1609）。」だった。L745 は見出し「3. base fee の変化で移す」、説明「前の base fee（L737）と新しい値が違えば、update_basefee（流れ3の1段目）を呼びます（L661、L671）。」だった。
- 場面「base fee が上がったとき」に、L332 の説明と、呼ぶ側（L404、L671）を書いた導入文を加えた。
- 場面「ブロックの後に、旗を付け直す」（L1685–L1740）を、L1685–L1716 と、新しい場面「ブロックの後に、後ろの取引の nonce を確かめる」（L1726–L1740）に分けた。1280×720 で P2 の L1733–L1735 を、説明と合わせて一度に見せるためである。改訂前の L1733 の説明は「nonce が続いていれば、抜けなしの旗を立てます（L1735）。」だった。
- 手数料による移動の段階を、再現で確かめた（上の「注意が要る点」）。再現は `docs/redesign/probes/txpool-fee-stage.sh` で実行する。結果は次のとおり。

| 例 | 2段目（L741）の後 | 3段目（L745）の後 |
|---|---|---|
| base fee 10 → 150。nonce 0（上限 100）と nonce 1（上限 200） | BaseFee、Queued | BaseFee、Queued（移した取引なし） |
| 上の後、base fee 150 → 10 | Pending、Pending（2件を戻した） | Pending、Pending（増えない） |
| `set_block_info` だけで 150 にした後、ブロックで 10 に戻る | BaseFee、BaseFee（移した取引なし） | Pending、Pending（2件を戻した） |
| 比較：`set_block_info` だけで 10 → 150（段に分かれない） | — | 呼んだ後：BaseFee、BaseFee（`update_basefee` が後ろの取引も BaseFee に入れる） |

## 操作数（2026-12-06）

`docs/redesign/txpool-lesson.md` の問い P1〜P4 を、進行役一人の操作として数えた。
数えた版は、コミット `02612e0`、データの `dataSha256` `0a9069ead62c92bffd4d937c61ce6438a6844774e01ef36dc2357f49df30ceb6` である。
実行環境は Node.js v22.23.5、Playwright 1.63.0（Chromium）、ローカル版で、補助（ファイルを開く、質問する）は有効にした。
開始状態はホームの URL で、レッスン8のリンクを押して最初の場面を出すまでは数えない。
「次へ」、図の部分を押す操作、ブラウザの戻るを1回と数えた。コードの枠はスクロールしない。
根拠の行は、その行と下の説明が枠の中に欠けずに見えたときだけ「見えた」とした。
同じ手順は `local-app/test/path-figures.test.mjs` の P1〜P4 の検査が毎回実行する。

| 問い | 1280×720 | 1920×1080 | 経路（場面の番号） |
|---|---|---|---|
| P1 | 2 | 2 | 次へ → 図 subpool の「Queued」→ 場面6で L192–L204 |
| P2 | 4 | 4 | 次へ → 図の「抜けていた nonce の取引が届いた」→ 場面10で L2252 → 次へ → 場面11で L1687–L1688 → 次へ → 場面12で L1733–L1735 |
| P3 | 2 | 2 | 次へ → 図の「base fee が上がり、手数料の上限を超えた」→ 場面13で L332–L341 |
| P4 | 11 | 11 | 次へ ×4 → 図 block の「通知（返事を待たない）」→ 場面16で L2907 → 戻る → 「呼ぶ」（maintain → Pool）→ 場面17で L508 → 戻る → 「1. 取引を消す」→ 場面20で L724–L726 → 戻る → 「3. 前の base fee と比べる」→ 場面20で L741 と L745 |

すべての根拠の行が、着いたときに欠けずに見えた。上限の15回を超えた問いはない。
P4 は、L741 と L745 を L724 と同時に欠けずに見せられないため（1280×720）、「3. 前の base fee と比べる」で場面20に入り直す。
`docs/redesign/plan.md` と `docs/redesign/criteria.json` にある P4 の9操作は、場面を分ける前の版の数で、行と説明が欠けずに見えることを条件にしたかは記録にない。この表と同じ成績としては扱わない。
画面の操作数で、勉強会の参加者が理解できたことは示せない。人間による確認は、まだ0人である。

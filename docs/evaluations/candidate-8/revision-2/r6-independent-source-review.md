# Independent review: ui/lesson-primary-trails.json vs pinned Reth 3d592ece6de8c4559987416a544fc215fd6d6921

Scope: all 7 lessons, 21 trails, 110 steps, 522 landmarks, 87 vias. Read-only; no repo files edited.
Method: every excerpt dumped with `ctxdump.cjs`; receivers/impl blocks/channel creation read from the whole files via `git show HEAD:<path>` (paths below are relative to `targets/reth`). Literal landmark matching was not rechecked, as instructed.
Classes: `fail` = definitely wrong, with evidence. `needs-review` = ambiguous, or the evidence lies outside the displayed excerpts. `ok-note` = correct, with a caveat.

## Summary of findings

| # | Class | Where | Finding |
|---|---|---|---|
| F1 | **fail** | send / rpc-to-request S2→S3 (`tx:recover` L106 → `tx:recovery-hook`) | The lesson question says "通常の経路", but the default node takes the **cache** branch (L101-104 → `recover_raw_transaction_with_cache`, traits.rs L1447), not L106 → L1436 |
| F2 | needs-review | rpc / send-raw S2→S3 | Same non-default branch as F1. This trail does not claim "normal", but nothing says L106 is the arm used only when the cache is disabled |
| F3 | **fail** | reth / payload-validation S5 L1281 `loop {` role=wait | `loop {` waits for nothing. The blocking receive is L1285 `transactions.next()` (a crossbeam receiver iterator), which is labelled `condition` |
| F4 | **fail** | startup / running S2 L218 and L252, role=wait | L218 wraps the receiver in a stream constructor and L252 initialises a struct field. Neither line blocks, awaits or receives |
| F5 | needs-review | startup / running S2 L148, L195 role=request | Channel creation and handle construction. Nothing is sent on these lines |
| F6 | needs-review | reth / launch S4 (L365-366) | `into_future` is triggered by `.await` at main.rs L42, not by the via line L287. The step merges two different triggers |
| F7 | needs-review | reth / forkchoice S4 | The via goes to `apply_chain_update` (mod.rs L1285), but the excerpt starts at L1346. The "head already canonical" branch (L1290-1344) is skipped |
| F8 | needs-review | reth / new-payload S3 | The excerpt L1690-1718 is a fragment of `on_engine_message` (starts at L1580, nested match). The reply's receiver (message.rs L346-348) is not displayed |
| F9 | needs-review | reth question "どこで返答するか" for FCU | No excerpt shows where the tree replies to a ForkchoiceUpdated (`tx.send`, mod.rs L1683-1684) or where it dispatches FCU (L1647-1651) |
| F10 | needs-review | send+reading / tx:batch landmarks L77→L71 | L71/L72 are in `process_request`, which is reached through L78 `Self::process_request(...)`. L78 has no landmark |
| F11 | needs-review | send / batch-to-pool title "要求元へ返答する" | Only the send (L72) is shown. The pairing (`BatchTxRequest::new(.., response_tx)` at tx:queue L497) has no landmark, and the receiver L503 is in another trail |
| F12 | needs-review | persistence S1/S8 | The reply can also be received by `try_poll_persistence` (mod.rs L1509-1528, `rx.try_recv()`, which calls `on_persistence_complete` itself). L546 is labelled only `condition` |
| F13 | needs-review | blockchain lesson | Neither trail shows a received block reaching `validate_against_parent_hash_number` (callers: ethereum/consensus lib.rs L274, payload_validator.rs L973-974). The network trail's own source says block import is a PoS no-op (manager.rs L1143) |
| F14 | needs-review | blockchain / network-events title "処理する" | Only the dispatch into `on_handle_message`/`on_swarm_event` is shown, not their bodies |
| F15 | needs-review | ethereum / account-state "現在の状態" | The running node's `latest()` uses an in-memory overlay provider when head state exists (blockchain_provider.rs L735-745, L156-165). `LatestStateProviderRef` is only the DB-only case |
| F16 | needs-review | ethereum / execute-block S2 related | `build_receipt` is actually called indirectly from `execute_transaction` inside external `alloy-evm` 0.39.0 (Cargo.toml L442), which is not in the pinned tree. `related` is honest, but it is a hidden external call |

The vias themselves (call/macro/request/reply targets) all resolved correctly. The problems are branch selection (F1/F2), mislabelled roles (F3-F5), partial excerpts or triggers that are not shown (F6-F8, F10, F12), and question or title coverage gaps (F9, F11, F13-F16).

---

## Lesson: blockchain (question: 届いたブロックを、ノードはどの条件で確かめるか)

### Trail parent-link
- S1 `area:block-link` (crates/consensus/common/src/validation.rs 290-317). The roles are fair: L294 and L309 branch, L295 is the error, and L316 is the return. ok-note: the overflow error branch L300-306 has no landmark.
- S2 `area:foundation` via **related**. Honest: MAINNET/genesis is not called from S1. ok-note: `result` on L115 `pub static MAINNET` (a declaration) is loose. L121 builds the genesis header, so `result` fits there. The trail title does not cover this step.
- **F13 needs-review**: the question asks about *received* blocks. No trail shows who calls this check: EthBeaconConsensus::validate_header_against_parent (crates/ethereum/consensus/src/lib.rs L274), called from payload_validator.rs L973-974 via `spawn_convert_and_validate` (payload_validator.rs L521, shown only in the reth lesson).

### Trail network-events
- S1 `startup:network` (manager.rs 1134-1203). L1176 `wait` is acceptable (a non-blocking poll used as the receive point). L1177 and L1188 are **closures** passed to the macro and invoked at budget.rs L47, so `call` fits only via the macro step (ok-note). L1194 branches. L1202 returns.
- S2 via **macro** L1172 → budget.rs L40 `poll_nested_stream_with_budget!`: **verified**. The macro is `#[macro_export]` and imported at manager.rs L33; the module is declared at lib.rs L136. Roles L45/L47/L50/L51/L58 are fair.
- **F14 needs-review**: the title claims "処理する", but the handler bodies are not shown. The block import comment at L1143 says it is a no-op under PoS, so this trail does not show block reception for the lesson question.

## Lesson: ethereum

### Trail account-state
- S1 `area:storage-account` (latest.rs 69-84, `impl AccountReader for LatestStateProviderRef`). The L74 branch and the L77/L80 reads are fair. There is no `result` landmark, although the function returns the read value (minor).
- **F15 needs-review** (see table).

### Trail execute-block
- S1 `area:execution` (`impl Executor for BasicBlockExecutor::execute_one`, execute.rs L588/L596). ok-note: L620 `for` is a loop, not a branch. Not the engine's live path: the live path is `payload_validator.rs execute_block`. The question's "結果を記録する" is only an in-memory `merge_transitions` at L629, not a persisted write (needs-review on the question's wording).
- S2 `area:execution-receipt` via related: **F16** (see table). RethReceiptBuilder is the factory's receipt builder (crates/ethereum/evm/src/lib.rs L87, L120, L159).

## Lesson: rpc

### Trail balance
- S1→S2 via call L698 `EthState::balance(self, ..)` → helpers/state.rs L79: **verified**. The trait path is explicit, `impl EthState for EthApi` is empty (crates/rpc/rpc/src/eth/helpers/state.rs L11-17), so the trait default is used.
- S2 roles: L84 runs the closure on a blocking IO pool (state.rs L378-395), L86/L87/L88 are fair. ok-note: `account_balance` is the StateProvider default (crates/storage/storage-api/src/state.rs L78-83 → `basic_account`) on a `StateProviderBox` (dyn). The concrete provider is not shown.

### Trail send-raw
- S1→S2 via call L923 → rpc-eth-api helpers/transaction.rs L84: **verified**. `impl EthTransactions for EthApi` (crates/rpc/rpc/src/eth/helpers/transaction.rs L21-~115) overrides only `send_pool_transaction`, not `send_raw_transaction` or `recover_raw_pool_transaction`.
- S2→S3 via call L106 → traits.rs L1436: the call target is **verified**. `EthPooledTransaction` (traits.rs L1683) does not override it, so the trait default runs.
- **F2 needs-review**: in a default node, L100 evaluates `Some(cache)`. Evidence:
  - crates/node/core/src/args/engine.rs L282 sets `sender_recovery_cache_enabled: true`, and the test at L910-912 asserts the default.
  - crates/node/builder/src/builder/mod.rs L793-797 creates the cache.
  - The cache is passed on at launch/common.rs L949 and launch/engine.rs L206, then to rpc.rs L1372 `.sender_recovery_cache(..)`, then to eth/builder.rs L547/L578 `EthApiSettings { sender_recovery_cache, .. }`.
  - So the default call is L102 → traits.rs L1447 `recover_raw_transaction_with_cache`, not L1436. The excerpt's own doc comments (L1434, L1443) say this.
  - Landmarks L1436/L1437/L1438 (`try_recover` / `InvalidTransactionSignature` via L1438) are on the disabled-cache path. L1460/L1464 (`decode_raw_transaction`) are shared by both paths (L1451).
- needs-review: the question asks "何を返すか" for send. This trail ends at recovery. Where the hash comes from (tx:submit L104/L113) is shown only in the send/reading lessons.

## Lesson: send (question claims "通常の経路")

### Trail rpc-to-request
- S1→S2 (L923) **verified** (as in rpc). S2→S3 (L106) target verified, but **F1 fail**: the question says "通常の経路", and the default is the cache branch (same evidence as F2).
- S4 via call from tx:recover L90 → crates/rpc/rpc/src/eth/helpers/transaction.rs L32: **verified**. The trait declares `send_pool_transaction` without a default (rpc-eth-api helpers/transaction.rs L127-131), so the `EthApi` impl is used. ok-note: the concrete EthApi comes from EthereumEthApiBuilder (crates/ethereum/node/src/node.rs L149-167), which no trail displays.
- S4 roles: L89 branches, L97 forwards the request to the remote client (fair), L104 and L113 are results.
- S5 via call L111 `self.inner.add_pool_transaction` → core.rs L491: **verified**. `inner: Arc<EthApiInner>` (core.rs L72), method in `impl EthApiInner` (L341). Roles: L496 creates the reply path (`reply` fits the definition), L500 request, L501 error, L503 wait.
- Request pairing (no via, the trail ends here): `tx_batch_sender` is an `mpsc::UnboundedSender` (core.rs L271-272). It and `request_rx` are created in `BatchTxProcessor::new` (batcher.rs ~L58-64 `mpsc::unbounded_channel()`). The processor is spawned unconditionally at core.rs L312-314, so batching really is the normal path. This evidence is outside every excerpt.

### Trail batch-to-pool
- S1 `area:send-receive`: L119 wait fair, L121 branches. ok-note/needs-review: L125 runs inside `tokio::spawn(async move {..})` (L124, no landmark). Its `.await` does not make `poll` wait.
- S1→S2 via call L125 `Self::process_batch` → batcher.rs L76 (inherent on BatchTxProcessor): **verified**.
- S2 landmarks: **F10** (L71/L72 are reached via L78, which has no landmark). ok-note: the multi-item paths reply at L93/L103 (no landmarks).
- S2→S3 via call L71 `pool.add_transaction` → lib.rs L495 `impl TransactionPool for Pool` (L469): **verified**. The concrete pool is `EthTransactionPool = Pool<TransactionValidationTaskExecutor<EthTransactionValidator>, ..>` (lib.rs L342-346, ethereum/node/src/node.rs L698).
- S3→S4 via call L501 `self.pool.add_transactions` → pool/mod.rs L661: **verified**. `pool: Arc<PoolInner>` (lib.rs L352), inherent `impl PoolInner` (pool/mod.rs L170-1397). L682 `self.pool.write()` blocks on the RwLock, so `wait` is fair.
- S4→S5 via call L687 → pool/mod.rs L578 (inherent on PoolInner): **verified**. Roles fair.
- **F11 needs-review** (title vs shown reply path).

### Trail validation
- S1→S2 via call L389 `self.pool.validator().validate_transaction` → task.rs L233: **verified**. `PoolInner::validator()` returns &V (pool/mod.rs L268); V = TransactionValidationTaskExecutor; the impl is at task.rs L226. Generic choice is made by EthereumPoolBuilder (node.rs L698, L731-740). The selection is visible only through `startup-component-choice` L99 in another lesson.
- S2 roles: L239 creates the reply path, L244 call (inside the boxed job), L245 reply, L247 request, L249/L252 branch and error, L257 wait. All fair.
- S2→S3 via **request** L247 → task.rs L63: **verified**. `to_validation_task: Arc<ValidationJobSender>` (task.rs L103). `ValidationJobSender::send` wraps `mpsc::Sender::send` (L85-91). The channel is created in `with_capacity` (L45-48) and the workers are spawned in `TransactionValidationTaskExecutor::spawn` (L209-222), which `build_with_tasks` calls (eth.rs ~L1451). The pairing evidence is **outside the excerpts** (needs-review note). Several workers share one receiver behind a Mutex.
- S4 via call from S2 L244 `validator.validate_transaction` → eth.rs L1010: **verified**. `validator: Arc<V>` (task.rs L101); `impl TransactionValidator for EthTransactionValidator` at eth.rs L1001. ok-note: the call is made lexically at L244 but executes in the worker task (S3 L65 `task.await`). The ordering S3→S4 conveys this correctly.
- S5 via L1015 → eth.rs L371 (inherent impl L357): verified. S6 via L411 → L455: verified. S7 via L431 → L661: verified. S8 via L687 → L767: verified. S9 via L693 → L785: verified. All are in the same inherent impl.
- ok-note: S7 L671 `state.basic_account` dispatches through `StateProviderBox` (dyn, from `self.client.latest()` at L377). Roles fair.

## Lesson: reading

### Trail entry-to-request
- L923 → tx:recover, L90 → tx:submit, L111 → tx:queue: all **verified** (same evidence as the send lesson). This trail skips recovery, so F1 does not apply. Title fair. The "依頼を送れた時点" is L500/L501, as intended.

### Trail request-to-reply
- L125 → tx:batch and L71 → tx:pool are **verified**. F10 applies (L78 has no landmark). The L124 spawn note applies.
- needs-review: the question's "追加結果が返る時点" spans the L72 send and the L503 receive in the other trail. The link between them (tx:queue L497 putting `response_tx` into the request; batcher.rs L70 destructuring it) is in the excerpts but has no landmark.

## Lesson: startup

### Trail cli-frame
- S1→S2 via L40 → interface.rs L158 (`impl Cli`, L101-280): verified. S2→S3 via L164 → L112: verified. S2→S4 via L165 `.run(` on the `CliApp` returned by `configure` → app.rs L68 (`impl CliApp`, L38-157): verified.
- S4→S5 via L144 → app.rs L161: verified. S5→S6 via L189 → runner lib.rs L68 (runner: CliRunner): verified.
- S6→S7 via L84 → runner lib.rs L231: verified. The `run_until_ctrl_c` (L254) landmarks are reached from S6 L86 (call landmark), so the excerpt combines two functions (ok-note).
- S5→S8 via L190 `command.execute` (command: `Box<NodeCommand>`, interface.rs L291) → node.rs L157: verified.
- S8→S9 via L225 → launcher.rs L84 (L = FnLauncher, from app.rs L190): verified.
- needs-review:
  - S9 lists `new` (L57/L65) before `entrypoint`. The via lands at L84; `new` was called earlier, at app.rs L190 and interface.rs L165.
  - L89 `(self.func)(..)` calls the app.rs L84-86 closure. That closure calls the interface.rs L165 FnLauncher again (L89 a second time), and only then main's closure at L40. "渡された起動関数を呼ぶ" hides these two wrapper layers. L85 (call) hints at this.
  - S1 L47 `std::process::exit(1)` is labelled `result` but is the error termination path.
- Roles L240/L270/L273/L276 are fair (select arms). Title supported: panic (L242-243), signals (L270/L273), completion (L246/L276).

### Trail components
- L42 → builder/mod.rs L417 (`impl WithLaunchContext<NodeBuilder<DB, ChainSpec>>` L381): verified. L426 `node.components_builder()` (N = EthereumNode) → node.rs L476: verified. L477 → L79: verified.
- `result` on the builder-chain lines L99-103 is acceptable. The title's "まだ部品を動かしません" is accurate.

### Trail launch
- L42 → builder/mod.rs L740 (impl L495; receiver type from L420-422): verified. L756 → states.rs L283: verified. L287 `launcher.launch_node` (DebugNodeLauncher, from L751) → debug.rs L381 (impl L370): verified.
- **F6 needs-review**: S4 also has landmarks L365-366 (`IntoFuture::into_future`). These run when main.rs L42 `.await`s the returned `DebugNodeLauncherFuture`, not as a result of L287.
- L366 `self.launch_node()` (no arguments) → inherent debug.rs L211 (impl L144-352): verified.
- L221 `inner.launch_node(target)`: generic `L: LaunchNode`, concrete EngineNodeLauncher (from builder-launch L751) → engine.rs L465: verified.
- L466 `self.launch_node(target)`: the inherent method takes precedence over the trait method → engine.rs L69 (`impl EngineNodeLauncher`, L59-446). Verified; no recursion.

### Trail running
- All four vias are **related**. They are honest: S2-S5 are sequential code of the same `launch_node` (engine.rs L69-445), not calls. Gaps: L267-287 (events task spawn) and L301-316.
- **F4 fail**: L218 and L252 are labelled `wait`. **F5 needs-review**: L148 and L195 are labelled `request`. L147 `wait` is fair (`.await`).
- ok-note: S4 L410 `exit.send(res)` → S5 L440 `rx.await` is a real reply pairing through `let (exit, rx) = oneshot::channel();` at engine.rs L312. That line is outside every excerpt, and the step is typed only as `related`.
- Title fair.

### Trail exit-wait
- L44 → handle.rs L23 (receiver NodeHandle from L42): verified. L24 `self.node_exit_future.await` → exit.rs L37 `Future::poll`: correct target. ok-note: `.await` drives `poll` through the async state machine; it is not a direct call.
- needs-review: in exit.rs L39-40 the name `rx` is the boxed `async { rx.await? }` future (engine.rs L440). The sender (engine.rs L410/L312) is not in this trail, so "終了の結果を受け取る" shows only the receiving end.

## Lesson: reth

### Trail pool (same contexts as send/validation)
- 10 calls and 1 request, all **verified** with the same evidence as above: L500→lib.rs L384 (inherent `impl Pool` L357-411), L389, L247 (request), L244, L1015, L411, L431, L687 (eth.rs L767), L693, L501 (from tx:pool), L687 (pool/mod.rs L578).
- Title fair.

### Trail new-payload
- S1→S2 via L569 → mod.rs L630 (same impl): verified. The roles L667/L672-674 cover only the no-persistence branch (ok-note).
- S1→S3 via L575 → on_engine_message: **verified, but partial**. The function starts at mod.rs L1580; the excerpt is the `FromEngine::Request → EngineApiRequest::Beacon → NewPayload` arm only. **F8**: the reply L1707 goes to the `rx` in `ConsensusEngineHandle::new_payload` (crates/engine/primitives/src/message.rs L346-348), which no excerpt shows. The title's "要求元へ返答する" therefore shows only the sending end.
- S3→S4 via L1694 → L735: verified. S4→S5 via L788 → L811: verified. S5→S6 via L820 → L3101: verified. S6→S7 via L3105 → L3142: verified.
- needs-review: L3108 is labelled `call`, but it only *defines* a closure; the closure is invoked at L3222 (S7, call landmark). S1 L576 is labelled `result` but is the loop's exit on Terminate (`ControlFlow::Break`).

### Trail payload-validation
- S1→S2 via L1868 → payload_validator.rs L487: verified. `impl EngineValidator for BasicEngineValidator` is at L1815; `validate_block_with_state` is in the inherent impl L311-1737.
- S3, S6 and S10 via **related**: honest. They are continuations of the same `validate_block_with_state` (L487-935). ~190 lines are skipped between S2 (ends at L535) and S3 (L724): state-root strategy and `parallel_bal_execution` setup at L613.
- S3→S4 via call L733 → L1017: verified. ok-note: L728 selects the BAL path only when a decoded BAL is eligible (L613); otherwise `execute_block` runs, which fits pre-Amsterdam blocks.
- S4→S5 via L1085 → L1244: verified. **F3 fail**: L1281 `loop {` is labelled `wait`; the receive is L1285 (`iter_transactions` = `CrossbeamReceiver.iter()`, payload_processor/mod.rs L73, L568, L614-615). L1318 `request` is fair (sends a receipt to the receipt-root task).
- S6: L784 and L796 `wait` are fair (join of the background conversion; `blocking_recv`).
- S6→S7 via L807 → L1344: verified (inside the `ensure_ok_post_block!` macro).
- S7→S8 via L1373 `self.consensus.validate_block_post_execution`. `consensus: Arc<dyn FullConsensus>` (payload_validator.rs L277), so dispatch is **dynamic**. Concrete EthBeaconConsensus has the impl at crates/ethereum/consensus/src/lib.rs L113. It is selected by EthereumConsensusBuilder (component-choice L103 in another lesson). Its construction into the validator is not shown: needs-review note.
- S8→S9 via L125 → validation.rs L43: verified.
- needs-review: S9 landmarks L162/L168 are in `compare_receipts_root_and_logs_bloom` (L156), reached from L70 (or from L146 via `verify_receipts`). Neither call site has a landmark.

### Trail forkchoice
- S1: L398 creates the reply path, L399 request, L404 result, L386/L388 wait. ok-note: L386 awaits the tree's reply; L388 awaits the `OnForkChoiceUpdated` future (the payload-id), which is not the tree reply.
- S2 via **related**: honest. The actual path is to_engine (= `consensus_engine_tx`, engine.rs L148/L195) → orchestrator `incoming_requests` (L252) → handler → tree `incoming` → the mod.rs L1647 FCU arm → L1651 `self.on_forkchoice_updated(..)`. None of these hops is displayed (**F9**).
- S2→S3 via L1161 → L1189: verified. S4 via L1172 → `apply_chain_update`: verified, partial (**F7**). S4→S5 via L1348 → L3411: verified. S4→S6 via L1353 → L2876: verified.
- ok-note: L2907 `request` (notify_canon_state broadcast) is acceptable.

### Trail persistence
- S1→S2 via L561 → L511: verified. S1→S3 via L601 → L1439: verified. S3→S4 via L1455 → L2209: verified. S3→S5 via L1430 → persistence.rs L347 (`persistence: PersistenceHandle`, mod.rs L295; impl at persistence.rs L293): verified.
- S5→S6 via **request** L352 → persistence.rs L97: verified. `send_action` (L335) uses `sender`. The channel is created by `std::sync::mpsc::channel()` at L316 inside `spawn_service`; the service thread is spawned at L321 and the handle gets the sender at L328. **Outside the excerpts.**
- S6→S7 via L109 → L163: verified.
- S6→S8 via **reply** L111 → tree-wait: verified. Pairing: mod.rs L1429 `crossbeam_channel::bounded(1)`; tx goes to L1430 → L352 `SaveBlocks(input, tx)` → worker `sender` (L106); rx goes to L1432 `start_save` (persistence_state.rs L63-68 stores it in `self.rx`), taken at mod.rs L614/L632. The `start_save` body is outside the excerpts. **F12** (alternative receive point).
- S1→S9 via L585 → L1531: verified.
- Title fair.

### Lesson-level (reth)
- needs-review: "外部の合意側から届く…どこが受け" — the Engine API RPC handler and `ConsensusEngineHandle::new_payload` (message.rs L342-349) are not displayed. The new-payload trail starts at the tree loop.

## Per-lesson verification counts

| Lesson | Vias (kind) | Vias verified | Vias skipped | Landmarks | Landmark roles reviewed | Skipped |
|---|---|---|---|---|---|---|
| blockchain | 1 macro, 1 related | 2 | 0 | 18 | 18 | 0 |
| ethereum | 1 related | 1 (external alloy-evm call not readable) | 0 | 14 | 14 | 0 |
| rpc | 3 call | 3 | 0 | 19 | 19 | 0 |
| send | 15 call, 1 request | 16 | 0 | 93 | 93 | 0 |
| reading | 5 call | 5 | 0 | 32 | 32 | 0 |
| startup | 19 call, 4 related | 23 | 0 | 111 | 111 | 0 |
| reth | 32 call, 2 request, 1 reply, 4 related | 39 | 0 | 235 | 235 | 0 |

"Reviewed" means the role was judged against the source line's semantics; the literal match was not rechecked (already machine-checked).

Not independently verified, because the implementation is outside the pinned tree or beyond scope:
- the semantics of external callees (alloy-evm `apply_pre_execution_changes`/`execute_transaction`/`finish`, `TxPool::add_transaction` internals, `on_new_head`);
- tokio/crossbeam library behaviour beyond what the source comments state.

Remaining open items: F1, F3 and F4 should be fixed. Every needs-review item needs either a source-backed change or an explicit statement of scope in the UI. Nothing here is evidence of human understanding; this is a source-consistency review only.

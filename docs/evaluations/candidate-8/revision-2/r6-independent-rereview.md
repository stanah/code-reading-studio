# Re-review of commit 8100734: `ui/lesson-primary-trails.json`

Scope: only the items changed or added by `git show 8100734 -- ui/lesson-primary-trails.json`. Pinned Reth is `3d592ece6de8c4559987416a544fc215fd6d6921` (checked with `git rev-parse HEAD` in `targets/reth`).

Mechanical check: I matched every landmark and every `via` line/match in the current file against the hash-checked excerpts printed by `ctxdump.cjs`. All of them match, with 0 mismatches. The judgements below come from reading the source itself, not from that check.

## Via and branch evidence (L102, used by the rpc/send-raw and send/rpc-to-request trails)

- **Receiver type.** The call is `<PoolTx<Self::Pool> as PoolTransaction>::recover_raw_transaction_with_cache` at `crates/rpc/rpc-eth-api/src/helpers/transaction.rs:102`.
  - `Self` is `EthApi<N, Rpc>`. `EthApi` does not override `send_raw_transaction` or `recover_raw_pool_transaction`. Its `EthTransactions` impl at `crates/rpc/rpc/src/eth/helpers/transaction.rs:21` defines only `signers` and `send_pool_transaction`.
  - The default Ethereum node's pool is `EthTransactionPool<..>` (`crates/ethereum/node/src/node.rs:698`). Its `T` defaults to `EthPooledTransaction` (`crates/transaction-pool/src/lib.rs:342`).
- **Trait default, no override.** `impl PoolTransaction for EthPooledTransaction` (`crates/transaction-pool/src/traits.rs:1683`) does not override `recover_raw_transaction_with_cache`, `try_recover_with_cache` or `decode_raw_transaction`. The only override in the repository is the test `MockTransaction` (`crates/transaction-pool/src/test_utils/mock.rs:733,740`). The trait defaults are therefore what runs: `traits.rs:1447` calls `traits.rs:1451`, which calls `traits.rs:1459`.
- **What selects the branch.** `sender_recovery_cache` in `EthApiSettings` is `Some` by default. The chain from the CLI flag to the setting is:
  1. `--engine.sender-recovery-cache` defaults to true: `crates/node/core/src/args/engine.rs:282` (`sender_recovery_cache_enabled: true`) and `:414` (the clap `default_value_t`). The test at `:910-913` asserts this default.
  2. The builder turns the flag into a cache: `crates/node/builder/src/builder/mod.rs:793-797` (`.then(SenderRecoveryCache::default)`).
  3. The cache is passed on: `launch/common.rs:949`, then `launch/engine.rs:206` (`AddOnsContext`), then `rpc.rs:1150,1180` (`EthApiCtx`), then `rpc.rs:1372` (`.sender_recovery_cache(..)`).
  4. The Ethereum add-ons use this path: `EthereumEthApiBuilder::build_eth_api` calls `ctx.eth_api_builder()` (`crates/ethereum/node/src/node.rs:167`), and `EthereumAddOns::default` selects that builder (`node.rs:199-213`).
  5. The settings are built and read: `crates/rpc/rpc/src/eth/builder.rs:577-578` builds `EthApiSettings { sender_recovery_cache, .. }`, and `core.rs:405` returns those settings.
  - With the default settings, `match` (L100) takes `Some` and runs L102. `--engine.sender-recovery-cache=false` selects L106.

## Item-by-item

### lesson blockchain
| # | Item | Verdict | Evidence |
|---|---|---|---|
| 1 | Question: whether a header links to its parent, plus where network events are received and handed on | ok | The parent-link trail shows the conditions at `validation.rs:294,309`. The network-events trail shows receipt (`manager.rs:1176` and the macro at `budget.rs:45`) and hand-off (`manager.rs:1177,1188`, `budget.rs:47`). |
| 2 | network-events title: receives events and passes them to the handler, without reading the handler bodies | ok | Same evidence as #1. The added note matches the trail, which has no step into `on_handle_message` or `on_swarm_event`. |

### lesson ethereum
| 3 | account-state title: reads the latest account state saved in the database | ok | `LatestStateProviderRef::basic_account` (`providers/state/latest.rs:69-82`) reads `HashedAccounts` or `PlainAccountState` through `self.tx()`, which is the database state. "Saved" (persisted) is accurate, because the in-memory overlay is not read here. |

### lesson rpc
| 4 | Question: what each call takes and where it hands it; where the balance is returned | ok | Balance: `core.rs:696` (input), then `:698`, then `state.rs:84-88` (result at 88). Send: `core.rs:921` (input), then `transaction.rs:89` and `:90` (hand-off to `send_pool_transaction`). The question no longer claims the send result. |
| 5 | send-raw title: takes the signed bytes and recovers the sender; the default goes through L102; pool addition is read in the send lesson | needs-review | The default-branch claim is correct (see the evidence section above). The send lesson does show pool addition: `tx:pool` and `batcher.rs:71`. The headline "recovers the sender", however, is backed only by the delegating call at `traits.rs:1451` and the error at `:1452`. The body that actually recovers (`try_recover_with_cache`, `traits.rs:1411-1412`, `cache.recover(&pooled)`) is in the same excerpt but has no landmark. Under AGENTS.md, a delegating line alone is not support for the processing. |
| 6 | step1 L102 `recover_raw_transaction_with_cache(` call (new) | ok | `transaction.rs:102` calls the trait method. This is the default branch. |
| 7 | step1 L106 match changed to `None => …recover_raw_transaction(tx),` call | ok | The line matches, and it is a call on the non-default branch. |
| 8 | step2 via call → L102 | ok | It reaches the trait default at `traits.rs:1447` for `EthPooledTransaction` (receiver, override check and branch evidence above). |
| 9 | 1447 `fn recover_raw_transaction_with_cache(` input | ok | Signature; `data` and `cache` are its parameters (1448-1449). |
| 10 | 1451 `Self::try_recover_with_cache(Self::decode_raw_transaction(data)?, cache)` call | ok | Two calls on one line: first decode, then recover. |
| 11 | 1452 `InvalidTransactionSignature` error | ok | The `map_err` turns a recovery failure into this error. |
| 12 | 1459 `fn decode_raw_transaction(data: &[u8])` input (new) | ok | This callee is reached from the inner call at 1451, and `EthPooledTransaction` does not override it. |
| 13 | 1465 `FailedToDecodeSignedTransaction` error (new) | ok | Error mapping for a failed `decode_2718_exact`. |

### lesson send
| 14 | rpc-to-request title: takes the signed bytes, recovers the sender (L102 by default), asks the pool to add it and waits for the reply | needs-review | The L102 claim is correct. "Asks the pool to add it and waits for the reply" is supported by `core.rs:496,497,500,503`. The weak point is the same as #5: "recovers the sender" rests only on the delegating line 1451, while `traits.rs:1411-1412` has no landmark. |
| 15-22 | The same eight items as #6-#13 (L102, L106, via→102, 1447, 1451, 1452, 1459, 1465) | ok ×8 | Same evidence as #6-#13. |
| 23 | step4 `core.rs:496` oneshot `channel()` → channel | ok | The line creates the reply channel. It is not a reply, so the old "reply" role was wrong and the change is a fix. |
| 24 | step4 `core.rs:497` `BatchTxRequest::new(origin, transaction, response_tx)` call (new) | ok | Constructor call (`batcher.rs:33-38`) that packs `response_tx` into the request. This line is the hand-off of the reply path. |
| 25 | batch-to-pool `batcher.rs:124` `tokio::spawn(async move {` call (new) | ok | It calls `tokio::spawn`. `process_batch` at 125 runs inside the spawned task. |
| 26 | batch-to-pool `batcher.rs:78` `Self::process_request(...)` call (new) | ok | The `len()==1` branch calls `process_request` (69-73). This line links L77 to L71/L72, which were already listed. |
| 27 | validation `validate/task.rs:239` `oneshot::channel()` → channel | ok | Creates the result channel. The reply is the `tx.send` at 245. |

### lesson reading
| 28 | entry-to-request L102 call (new) | ok | Same as #6. |
| 29 | L106 match change | ok | Same as #7. |
| 30 | `core.rs:496` → channel | ok | Same as #23. |
| 31 | `core.rs:497` call (new) | ok | Same as #24. |
| 32 | request-to-reply `batcher.rs:124` call (new) | ok | Same as #25. |
| 33 | request-to-reply `batcher.rs:78` call (new) | ok | Same as #26. |

### lesson startup
| 34 | cli-frame `main.rs:47` `std::process::exit(1);` result → error | ok | Reached only from `if let Err(err)` (40-47) and exits with status 1. |
| 35 | running `launch/engine.rs:148` `unbounded_channel()` request → channel | ok | Creates the channel and sends nothing, so the old "request" role was wrong. |
| 36 | `engine.rs:195` `ConsensusEngineHandle::new(consensus_engine_tx.clone())` request → call | ok | Constructor that wraps the sender. Nothing is sent on this line. |
| 37 | Removed `engine.rs:218` (wait) | ok | It wraps the receiver in a stream and does not wait. Note: the receiver's path (218 → 252) now has no landmark. The unchanged title (which says the trail prepares the path for requests) rests on 148 and 195 only, so a non-"wait" landmark at 252 might be worth adding. |
| 38 | Removed `engine.rs:252` (wait) | ok | A struct field initializer, not a wait. See the note on #37. |

### lesson reth
| 39 | Question: where Reth receives, validates, adopts and saves; where the NewPayload result goes back to the requester | ok | The NewPayload result is returned at `tree/mod.rs:1707` (reply). The question no longer claims an FCU reply, which matches the forkchoice title. Minor pre-existing gap: the pool trail has no input landmark for where a transaction is received. The signature at `transaction-pool/src/lib.rs:495-499` is in the excerpt but not marked. |
| 40 | pool `validate/task.rs:239` → channel | ok | Same as #27. |
| 41 | payload-validation: removed `payload_validator.rs:1281` `loop {` (wait) | ok | A loop header does not wait. |
| 42 | `payload_validator.rs:1285` `transactions.next()` condition → wait | ok | The receiver is `handle.iter_transactions()` (1087). That is `self.transactions.iter()` on a `crossbeam_channel::Receiver` (`payload_processor/mod.rs:614-615`, with types at `:11`, `:73`, `:568`). Crossbeam's `Receiver::iter().next()` blocks on `recv`. The comment at 1282-1283 ("waiting for next transaction") agrees. The `else { break }` end condition is no longer labelled, but it is part of the same line. |
| 43 | forkchoice title: the sending side and the tree's adoption, without the hand-off or reply in between | ok | Step 0 is `message.rs:378-404` (the sending side) and steps 1-5 are the tree's judgement. The tree's dispatch of the FCU message and its reply send are not in the trail, which matches the disclaimer. The sender's await at 386/388 is shown, which does not contradict "the reply is not shown here". |
| 44 | `message.rs:398` `oneshot::channel()` → channel | ok | Creates the channel; the request is sent at 399. |
| 45 | persistence `tree/mod.rs:546` `match self.try_poll_persistence()` condition → call | ok | It calls `try_poll_persistence`; the `match` on the same line is the branch. |
| 46 | `tree/mod.rs:1429` `crossbeam_channel::bounded(1)` → channel | ok | Creates the channel; the request is sent at 1430. |

## Counts
- Items reviewed: 46.
- **ok: 44.**
- **needs-review: 2** (#5 send-raw title and #14 rpc-to-request title). In both, the "recovers the sender" part rests only on the delegating call at `traits.rs:1451`; the recovery body at `traits.rs:1411-1412` has no landmark. The default-branch (L102) part of both titles is verified correct.
- **fail: 0.**

Observations, not counted as failures:
- (a) After 218 and 252 were removed, the startup running trail no longer marks where the consensus receiver goes (`engine.rs:252`, the `incoming_requests` field).
- (b) The reth pool trail has no `input` landmark for the transaction it receives (`lib.rs:495`).

These are source-consistency judgements only. They are not UI verification and not evidence of human understanding.

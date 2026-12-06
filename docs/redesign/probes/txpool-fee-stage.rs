
// Probe for docs/redesign/txpool-claims.md: which step of TxPool::on_canonical_state_change moves transactions when
// the base fee changes. Appended to a copy of pool/txpool.rs by txpool-fee-stage.sh; the pinned checkout is not changed.
// `staged` makes the calls of L737-L748 in the same order and reads the SubPools between L741 and L745.
#[cfg(test)]
mod stage_experiment {
    use super::*;
    use crate::test_utils::{MockOrdering, MockTransaction, MockTransactionFactory};
    use SubPool::{BaseFee, Pending, Queued};

    type Pool = TxPool<MockOrdering>;

    fn where_is(pool: &Pool, ids: &[TransactionId]) -> Vec<SubPool> {
        ids.iter().map(|id| pool.all_transactions.txs.get(id).unwrap().subpool).collect()
    }

    // One sender: nonce 0 with fee cap 100, nonce 1 with fee cap 200. The pool has seen a block at base fee 10.
    fn setup() -> (Pool, Vec<TransactionId>, BlockInfo) {
        let mut f = MockTransactionFactory::default();
        let mut pool = TxPool::new(MockOrdering::default(), Default::default());
        let mut info = pool.block_info();
        info.pending_basefee = 10;
        pool.on_canonical_state_change(info, vec![], Default::default(), PoolUpdateKind::Commit);
        let t0 = MockTransaction::eip1559().with_nonce(0).with_gas_price(100).with_gas_limit(21_000);
        let t1 = t0.next().with_gas_price(200);
        let (a, b) = (f.validated(t0), f.validated(t1));
        let ids = vec![*a.id(), *b.id()];
        pool.add_transaction(a, U256::from(1_000_000_000u64), 0, None).unwrap();
        pool.add_transaction(b, U256::from(1_000_000_000u64), 0, None).unwrap();
        assert_eq!(where_is(&pool, &ids), vec![Pending, Pending]);
        assert_eq!(pool.all_transactions.last_full_update_fees.base_fee, 10);
        (pool, ids, info)
    }

    // Returns the SubPools after step 2 (L741) and after step 3 (L745), and the promotions counted by then.
    fn staged(pool: &mut Pool, ids: &[TransactionId], info: BlockInfo) -> (Vec<SubPool>, usize, Vec<SubPool>, usize) {
        let (prev_base, prev_blob) = pool.update_pending_fees_only(info.pending_basefee, info.pending_blob_fee);
        let mut outcome = pool.update_accounts(Default::default());
        let (after2, promoted2) = (where_is(pool, ids), outcome.promoted.len());
        pool.apply_fee_updates(prev_base, prev_blob, &mut outcome);
        pool.all_transactions.set_block_info(info);
        (after2, promoted2, where_is(pool, ids), outcome.promoted.len())
    }

    #[test]
    fn rise_moves_in_step_two() {
        let (mut pool, ids, mut info) = setup();
        info.pending_basefee = 150;
        let got = staged(&mut pool, &ids, info);
        println!("RISE step 2: {:?}  step 3: {:?}", got.0, got.2);
        assert_eq!(got, (vec![BaseFee, Queued], 0, vec![BaseFee, Queued], 0));
        let (mut whole, whole_ids, _) = setup();
        whole.on_canonical_state_change(info, vec![], Default::default(), PoolUpdateKind::Commit);
        assert_eq!(where_is(&whole, &whole_ids), vec![BaseFee, Queued], "the whole function ends the same");
        let (mut direct, direct_ids, _) = setup();
        direct.set_block_info(info);
        println!("RISE set_block_info: {:?}", where_is(&direct, &direct_ids));
        assert_eq!(where_is(&direct, &direct_ids), vec![BaseFee, BaseFee], "update_basefee parks the follower in BaseFee");
    }

    #[test]
    fn fall_moves_in_step_two() {
        let (mut pool, ids, mut info) = setup();
        info.pending_basefee = 150;
        pool.on_canonical_state_change(info, vec![], Default::default(), PoolUpdateKind::Commit);
        assert_eq!(where_is(&pool, &ids), vec![BaseFee, Queued]);
        info.pending_basefee = 10;
        let got = staged(&mut pool, &ids, info);
        println!("FALL step 2: {:?} ({} promoted)  step 3: {:?} ({} promoted)", got.0, got.1, got.2, got.3);
        assert_eq!(got, (vec![Pending, Pending], 2, vec![Pending, Pending], 2));
    }

    #[test]
    fn fee_changed_outside_a_full_update_moves_in_step_three() {
        let (mut pool, ids, mut info) = setup();
        info.pending_basefee = 150;
        pool.set_block_info(info);
        assert_eq!(where_is(&pool, &ids), vec![BaseFee, BaseFee]);
        assert_eq!(pool.all_transactions.last_full_update_fees.base_fee, 10);
        info.pending_basefee = 10;
        let got = staged(&mut pool, &ids, info);
        println!("ELSEWHERE step 2: {:?} ({} promoted)  step 3: {:?} ({} promoted)", got.0, got.1, got.2, got.3);
        assert_eq!(got, (vec![BaseFee, BaseFee], 0, vec![Pending, Pending], 2));
    }
}

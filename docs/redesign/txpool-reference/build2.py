#!/usr/bin/env python3
"""Build txpool-map.html (v2 diagrams): add source excerpts read from the pinned checkout."""
import json, pathlib, subprocess

HERE = pathlib.Path(__file__).parent
RETH = HERE.parents[2] / 'targets' / 'reth'
PIN = '3d592ece6de8c4559987416a544fc215fd6d6921'
assert subprocess.check_output(['git', '-C', str(RETH), 'rev-parse', 'HEAD'], text=True).strip() == PIN

src = json.loads((HERE / 'map-src.json').read_text())

def part(path, a, b):
    lines = (RETH / path).read_text().split('\n')
    return [[n, lines[n - 1]] for n in range(a, b + 1)]

def entry(path, *ranges):
    return {'path': path, 'parts': [part(path, a, b) for a, b in ranges]}

TP = 'crates/transaction-pool/src/pool/'
src['sub'] = [entry(TP + 'state.rs', (41, 43), (192, 204))]
src['p'] = [entry(TP + 'txpool.rs', (95, 98)), entry(TP + 'state.rs', (194, 195))]
src['q'] = [entry(TP + 'txpool.rs', (101, 107)), entry(TP + 'state.rs', (199, 200))]
src['bf'] = [entry(TP + 'txpool.rs', (108, 112)), entry(TP + 'state.rs', (201, 202))]
src['blob'] = [entry(TP + 'txpool.rs', (113, 119)), entry(TP + 'state.rs', (196, 198))]
src['t_bal'] = [entry(TP + 'txpool.rs', (1691, 1696), (2260, 2265))]
src['update'] = [entry(TP + 'txpool.rs', (724, 726), (741, 741), (745, 745))]
src['bat'] = [entry('crates/rpc/rpc/src/eth/core.rs', (312, 314), (496, 503)), entry('crates/transaction-pool/src/batcher.rs', (71, 71), (91, 91), (101, 101))]
src['rpc'] = src['rpc'] + [entry('crates/rpc/rpc/src/eth/helpers/transaction.rs', (110, 111))]
src['acct'] = [entry(TP + 'txpool.rs', (737, 741), (1605, 1609), (1713, 1714), (1795, 1802))]
src['build'] = [entry('crates/ethereum/payload/src/lib.rs', (100, 100)), entry(TP + 'txpool.rs', (430, 430), (488, 495))]
src['t_up'] = src['t_up'] + [entry(TP + 'txpool.rs', (1795, 1802))]
src['t_down'] = src['t_down'] + [entry(TP + 'txpool.rs', (1795, 1802))]
src['fee'] = [entry(TP + 'txpool.rs', (743, 745), (671, 673))]
src['add'] = src['add'] + [entry('crates/transaction-pool/src/lib.rs', (505, 505), (513, 515), (518, 518), (526, 527))]
src['val'] = src['val'] + [entry('crates/transaction-pool/src/validate/task.rs', (239, 239), (247, 247), (257, 257)), entry('crates/transaction-pool/src/validate/eth.rs', (455, 455), (661, 661))]
src['gone'] = src['gone'] + [entry('crates/transaction-pool/src/maintain.rs', (45, 45))]
src['q'] = src['q'] + [entry(TP + 'state.rs', (18, 18), (20, 20), (25, 25), (27, 27))]
src['t_up'] = src['t_up'] + [entry(TP + 'txpool.rs', (1037, 1037), (1782, 1782))]
src['t_down'] = src['t_down'] + [entry(TP + 'txpool.rs', (1037, 1037), (1782, 1782))]
src['bat'] = src['bat'] + [entry('crates/transaction-pool/src/batcher.rs', (124, 126))]
src['engine'] = src['engine'] + [entry('crates/engine/tree/src/tree/mod.rs', (1647, 1647), (1651, 1651), (1681, 1681)), entry('crates/chain-state/src/in_memory.rs', (538, 540))]
src['cl'] = [entry('crates/rpc/rpc-engine-api/src/engine_api.rs', (398, 398))]
src['api'] = [entry('crates/rpc/rpc-engine-api/src/engine_api.rs', (1099, 1099)), entry('crates/engine/primitives/src/message.rs', (397, 404))]
src['pool3'] = [entry('crates/transaction-pool/src/maintain.rs', (508, 508)), entry('crates/transaction-pool/src/lib.rs', (859, 861)), entry(TP + 'mod.rs', (532, 532), (544, 544))]
src['fee'] = src['fee'] + [entry(TP + 'txpool.rs', (675, 675))]
src['acct'] = src['acct'] + [entry(TP + 'txpool.rs', (1675, 1680))]
src['sub'] = src['sub'] + [entry(TP + 'state.rs', (58, 60))]
src['gone'] = src['gone'] + [entry('crates/transaction-pool/src/config.rs', (144, 144))]
src['build'] = src['build'] + [entry(TP + 'txpool.rs', (445, 451))]
src['api'] = src['api'] + [entry('crates/engine/primitives/src/message.rs', (383, 388))]
src['gone'] = src['gone'] + [entry('crates/node/builder/src/components/pool.rs', (289, 289))]
src['gone'] = src['gone'] + [entry(TP + 'txpool.rs', (540, 541))]
src['val'] = src['val'] + [entry('crates/transaction-pool/src/validate/task.rs', (281, 281), (287, 287))]
src['acct'] = src['acct'] + [entry(TP + 'txpool.rs', (695, 695), (700, 700))]
src['t_gap'] = src['t_gap'] + [entry(TP + 'txpool.rs', (1733, 1735))]
src['val'] = src['val'] + [entry('crates/transaction-pool/src/validate/task.rs', (300, 300), (307, 307), (311, 311))]

# every excerpt must still match the pinned file
for k, files in src.items():
    for f in files:
        lines = (RETH / f['path']).read_text().split('\n')
        for p in f['parts']:
            for n, t in p:
                assert lines[n - 1] == t, (k, f['path'], n)

tpl = (HERE / 'map2-template.html').read_text()
(HERE / 'txpool-map.html').write_text(tpl.replace('__SRC__', json.dumps(src, ensure_ascii=False)).replace('__PIN__', PIN))
print('ok', len(src))

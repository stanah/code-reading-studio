# 外部連携

## Reth（読解対象）

- `targets/reth` は `https://github.com/paradigmxyz/reth` のサブモジュール。コミットは `reading-target.json` に書く。
- `scripts/build-path.cjs` は作業ツリーではなく固定コミットのGitオブジェクトを読む。作業ツリーに変更があっても結果は変わらない。
- 部分クローン（`--filter=blob:none`）では、生成時にGitが不足blobを取りに行く。
- 画面の引用元リンクは `https://github.com/<repository>/tree/<commit>` の形で、ブランチ名を使わない。
- Rethの抜粋には `dist/reth-LICENSE-MIT.txt` を付ける。

## 基礎説明の参照元

`ui/learning-content.js` の基礎レッスンは次を参照している。上流資料の現在版と、読むコードの固定版を同一視しない。

- https://ethereum.org/en/developers/docs/intro-to-ethereum/
- https://ethereum.org/en/developers/docs/blocks/
- https://ethereum.org/en/developers/docs/evm/
- https://ethereum.org/en/developers/docs/transactions/
- https://ethereum.org/en/developers/docs/apis/json-rpc/
- https://ethereum.org/en/developers/docs/nodes-and-clients/
- https://ethereum.org/en/developers/docs/nodes-and-clients/node-architecture/
- https://reth.rs/overview/

## GitHub Actions

- このアカウントでは GitHub-hosted runner の無料枠を月初に使い切ることがある（`stanah/iris` の `docs/ci/self-hosted-runner.md`）。使い切ると、hosted のジョブは数秒で終わる。
- `.github/workflows/check.yml` は、リポジトリ変数 `IRIS_CI_SELF_HOSTED` が `true` のとき、ラベル `crs-ci-linux` の self-hosted runner で動く。変数が無いときは `ubuntu-latest`。fork と Dependabot は常に hosted。
- self-hosted runner は olympus の監督スクリプト（`stanah/iris` の `scripts/ci/self-hosted-runner/supervisor.sh`）がジョブごとに登録し、ジョブの後に外す。個人アカウントの runner はリポジトリ単位なので、このリポジトリ用に監督を別に動かす必要がある。

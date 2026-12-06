# アーキテクチャ

## 全体図

```text
targets/reth (固定コミット, 読み取りのみ)
        │ git cat-file / ls-tree
        ▼
scripts/build-*.{py,cjs} ──生成──▶ dist/ (静的版)
        ▲                     ├──▶ local-app/public/ (ローカル版の画面)
ui/ (共通UIと説明データ)        └──▶ docs/reading-guide.html ほか (持ち運び用の起動ガイド)

ブラウザー ──HTTP──▶ local-app/server.mjs ──▶ local-app/core.mjs ──▶ targets/reth の Git オブジェクト
                         │
                         ├──▶ local-app/.reading-data/*.json (読解メモ)
                         └──▶ AI_BASE_URL (任意, 利用者の操作時のみ)
```

## 構成要素

| 場所 | 役割 |
| --- | --- |
| `local-app/core.mjs` | 固定Gitツリーの索引、本文取得、関数候補の字句抽出、根拠ハッシュ、AIアダプター |
| `local-app/server.mjs` | localhost API、認証、読解メモの永続化 |
| `local-app/annotations.json`, `local-app/startup-guide.json` | 固定コミット専用の送信経路と起動の説明。生成物 |
| `ui/` | 共通UI、学習内容、読解補助、説明データ（JSON）の生成元 |
| `dist/` | 静的版。生成物。ローカルAPIを使わない |
| `scripts/` | 生成と検査 |
| `docs/requirements.json` | 達成条件の原本 |
| `docs/global-reading-audit.json` | 説明単位と表示経路の固定条件 |
| `evaluations/`, `docs/evaluations/` | 評価ラウンドの記録。追記のみ |

## ローカル版の画面

| パス | 内容 |
| --- | --- |
| `/` | 学習の入口。7つの解説と代表コード |
| `/reader` | 構造、送信経路、Rust の読解ワークスペース |
| `/startup` | 起動ガイド。全体像、段階、個別処理 |
| `/files` | ファイルツリー、検索、400行単位の本文表示 |
| `/guide` | `docs/reading-guide.html` をそのまま返す |

## 信頼境界

- サーバーは `127.0.0.1` にだけバインドする。`Host` と `Origin` が `127.0.0.1:<port>` か `localhost:<port>` でなければ403を返す。
- `/api/*` はセッション開始時に発行したトークンを要求する。
- `/api/tree` と `/api/file` は固定コミットの追跡済みblobだけを返す。作業ツリーの変更、未追跡ファイル、シンボリックリンクの先は返さない。2 MiB超とバイナリは本文を返さない。
- Git由来の文字列とAIの応答はHTMLとして実行しない。
- 読解メモは `READING_DATA_DIR`（既定 `local-app/.reading-data/`）に保存する。Gitの追跡対象外。同じ保存先への複数プロセスの同時書き込みは扱わない。
- AIへ送るのは、利用者が「この範囲をAIで解説」を押したときの選択コード、パス、コミット、質問だけ。

## 主要フロー

### 説明データの生成

1. `build-atlas.py` が固定コミットの全ファイルを読み、`dist/atlas-data.js` を作る。
2. `build-help.cjs` が `ui/*.json` の説明を固定Gitの原文と照合し、`reading-help-data.js` を `dist/` と `local-app/public/` に書く。消費者インベントリが基準と違えば止まる。
3. `build-guide.py` が `docs/reth-startup-guide.md` から `docs/reading-guide.html` と `dist/startup.html` を作り、共通資産を `docs/` へコピーする。
4. `build-design.py` が `ui/` の共通ファイルを `dist/` と `local-app/public/` へコピーし、資産URLに内容ハッシュを付ける。
5. `check-reading-data.mjs` が抜粋、ハッシュ、リンク、固定コミットを照合する。

### 達成状況の計測

`measure-reading.mjs` が `docs/requirements.json` と評価記録を読み、`docs/reading-status.{json,md}` と `docs/coverage-ledger.json` を書く。
評価記録は、条件と資産のハッシュが現行と一致するときだけ数える。

### 読解メモの保存

`/api/item`、`/api/explain`、`/api/delete` が書き込みを直列化して保存する。
順序と障害時の性質は `.claude/skills/verify-notes-persistence/` の TLA+ モデルで検査する。

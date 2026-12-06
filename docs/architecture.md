# アーキテクチャ

## 全体図

```text
reading-target.json ─┐
ui/learning-content.js ─┤
ui/path-contexts.json ──┤                                   ┌─▶ dist/index.html, path.js, path.css
ui/lesson-primary-trails.json ─┼─▶ scripts/build-path.cjs ──┤
ui/path-routes.json ────┤        ▲                          └─▶ dist/path-data.js
ui/path/ ───────────────┘        │ git show <commit>:<path>
                                 targets/reth (固定コミット, 読み取りのみ)

ブラウザー ──GET──▶ local-app/server.mjs ──▶ dist/  (静的配信でも同じ dist/)
ブラウザー ──▶ localStorage (最後に読んだ場面だけ)
```

## 構成要素

| 場所 | 役割 |
| --- | --- |
| `ui/learning-content.js` | 7レッスンの本文と用語 |
| `ui/path-contexts.json` | 原文の抜粋82範囲、各行の説明、共通の用語 |
| `ui/lesson-primary-trails.json` | 各レッスンの読み順。目印の行と、行どうしのつながり（call、macro、request、reply、related） |
| `ui/path-routes.json` | 結果が呼び出し元へ戻る道を、逆向きに一行ずつ示す場面 |
| `ui/path/` | ホームとレッスンの画面 |
| `scripts/build-path.cjs` | 上の入力を固定コミットの原文と照合し、`dist/` を生成する |
| `scripts/reading-primary-trails.cjs` | 読み順の検証。`build-path.cjs` とテストが使う |
| `scripts/text-contrast.cjs` | 文字と背景の比の計算。静的な検査とブラウザーでの検査が同じモデルを使う |
| `local-app/server.mjs` | `dist/` を返すだけのサーバー |
| `docs/redesign/` | 作り直しの計画、評価条件、評価記録 |
| `docs/global-reading-audit.json` | 旧画面を含む説明単位の一覧 |

## 信頼境界

- サーバーは `127.0.0.1` にだけバインドする。`Host` が `127.0.0.1:<port>` か `localhost:<port>` でなければ403を返す。
- `GET` と `HEAD` 以外は405を返す。
- `dist/` の外を指すパス、NUL を含むパス、`.html` `.js` `.css` `.txt` 以外は404を返す。範囲内の全パスでの確認は `.claude/skills/verify-server-requests/`。
- 応答には `Content-Security-Policy: default-src 'self'` などを付け、外部のスクリプトとスタイルを読まない。
- サーバーはAPIを持たず、何も書き込まない。
- 起動時のコミット引数が `dist/path-data.js` のコミットと違えば、起動を止める。

## 主要フロー

### 生成

1. `reading-target.json` のコミットと、`ui/` の各JSONのコミットが一致するかを確かめる。
2. 各抜粋を `targets/reth` から `git show <commit>:<path>` で読み、内容のハッシュと、説明の付いた各行の字句を照合する。
3. 読み順の目印とつながりの行が抜粋の中にあり、字句が合うかを確かめる。
4. 用語が二重に定義されていないかを確かめる。
5. `dist/path-data.js` と画面のファイルを書く。どれかが合わなければ何も書かずに失敗する。

### 読む

ホームの「最初から読む」から、画面下の「次へ」で場面を進む。
最後に読んだ場面をlocalStorageに保存し、ホームの「続きから読む」で戻る。

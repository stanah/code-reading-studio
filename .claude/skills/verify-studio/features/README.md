# 機能マップ

画面は一つで、入口は二つである。

| 入口 | URL | 確かめること |
| --- | --- | --- |
| ホーム | `/` | 「最初から読む」または「続きから読む」と、7レッスンの一覧 |
| レッスンの場面 | `/#/<レッスンID>/<番号>` | 前へ・次へ、用語、原文と行の下の説明 |

レッスンIDは `ui/learning-content.js` の順に、`blockchain`、`ethereum`、`rpc`、`reth`、`send`、`startup`、`reading` である。
場面は、導入、要点（本文の段落ごと）、コードで確かめる（主な読み順の各段）、確かめの問い、答えの例の順に並ぶ。

## 操作の例

```sh
$STUDIO browser goto "/"
$STUDIO browser click --role link --name "最初から読む"
$STUDIO browser click --role link --name "次へ →"
$STUDIO browser click --role button --name "ブロック"          # 用語の説明をその場で開く
$STUDIO browser text --selector ".cp-term-def"
$STUDIO browser goto "/#/send/8"                              # 共有リンクとして開く場合
$STUDIO browser count --selector ".cp-line.is-marked"
$STUDIO browser snapshot --path send/scene-8.aria.txt
$STUDIO browser screenshot --path send/scene-8.png
$STUDIO browser contrast
```

## 押せるものの種類

押せる要素は `data-cp-kind="nav"`（場面やページを移る）と `data-cp-kind="term"`（用語の説明を開閉する）の2種類だけである。
新しい部品を足したら、この2種類のどちらかに入るかを確かめる。
全場面を機械的に通す検査は `local-app/test/path-ui.test.mjs` にある。
画面での確認は、その検査の代わりではなく、読者の操作順で実際に進めるかの確認である。

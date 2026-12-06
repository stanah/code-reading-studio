# 機能マップ

画面は一つで、入口は二つである。

| 入口 | URL | 確かめること |
| --- | --- | --- |
| ホーム | `/` | 「最初から読む」または「続きから読む」と、8レッスンの一覧 |
| レッスンの場面 | `/#/<レッスンID>/<番号>` | 前へ・次へ、用語、原文と行の下の説明 |
| コードを開く（ローカル版） | コードの場面の「ファイル全体を開く」 | 固定コミットのファイル全体、場面の範囲の強調、L番号、「← 場面に戻る」と Esc で同じ場面・スクロール・選択行へ戻る |
| Claude に聞く（ローカル版） | コードの場面か開いたファイルで行を選ぶ | コードの上の帯の「この部分の意味を聞く」（選んでも行は動かない）、引き出しの場面名・範囲・任意の質問・送信・待機・失敗・送った質問と「AI の回答（未検証）」 |

URL はどちらの補助を使っても変わらない。静的配信（`dist/` だけ）では、どちらの補助も出ない。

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

$STUDIO browser viewport --width 1280 --height 720            # 共有画面の大きさで確かめる
$STUDIO browser goto "/#/rpc/7"
$STUDIO browser click --role button --name "ファイル全体を開く"
$STUDIO browser count --selector ".cp-file-line.is-scene"
$STUDIO browser press --key Escape                            # 同じ場面へ戻る
$STUDIO browser select --from 89 --to 91
$STUDIO browser click --role button --name "この部分の意味を聞く"
$STUDIO browser fill --label "質問（空のままでも送れます）" --value ""
$STUDIO browser click --role button --name "送信"
$STUDIO browser wait --text "AI の回答（未検証）" --timeout 200000
$STUDIO browser text --selector ".cp-ask-answer-text"
$STUDIO browser contrast
```

## 押せるものの種類

押せる要素は次の4種類だけである。

- `data-cp-kind="nav"`：場面やページを移る
- `data-cp-kind="term"`：用語の説明を開閉する
- `data-cp-kind="source"`：ファイル全体を開く・閉じる（ローカル版だけ）
- `data-cp-kind="ask"`：行を選ぶ原文、「この部分の意味を聞く」、引き出しの質問欄・送信・閉じる（ローカル版だけ）

後の二つは、利用者の要望による追加である（`docs/redesign/txpool-lesson.md`）。
新しい部品を足したら、この4種類のどれかに入るかを確かめる。
全場面を機械的に通す検査は `local-app/test/path-ui.test.mjs` にある。
画面での確認は、その検査の代わりではなく、読者の操作順で実際に進めるかの確認である。

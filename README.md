# Browser Games

ビルド不要の HTML/CSS/JavaScript だけで作ったブラウザゲーム集。
リポジトリ直下に各ゲームのフォルダが横並びで置かれていて、それぞれ完全に独立しています（共有ファイルなし）。
フォルダごと game-portal にアップロードして使います。

```
calculator/     電卓
makai-runner/   魔界ランナー（横スクロールアクション）
memory/         神経衰弱
othello/        オセロ（CPU対戦）
soccer/         PK Game（three.js / cannon-es / three-vrm を CDN から読み込み）
tetris/         テトリス
```

各フォルダのエントリポイントは `index.html` で、参照はすべて相対パスです。

## ローカルで遊ぶ

ES Modules を使うので `file://` ではなく HTTP サーバー経由で開いてください。

```bash
python3 -m http.server 8000
# http://localhost:8000/tetris/ などを開く
```

## ゲームの追加

リポジトリ直下に `<name>/index.html` を作り、CSS/JS/アセットもすべてそのフォルダ内に置く。

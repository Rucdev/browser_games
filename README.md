# Browser Games

ビルド不要の HTML/CSS/JavaScript だけで作ったブラウザゲーム集。
リポジトリ直下に各ゲームのフォルダが横並びで置かれていて、それぞれ完全に独立しています（共有ファイルなし）。
フォルダごと game-portal にアップロードして使います。

```
calculator/     電卓
makai-runner/   魔界ランナー（横スクロールアクション）
memory/         神経衰弱
othello/        オセロ（CPU対戦）
route_desk/     ROUTE DESK 経路受付デスク（BGP 経路を審査する書類チェックゲーム）
soccer/         PK Game（three.js / cannon-es / three-vrm）
tetris/         テトリス
```

各フォルダのエントリポイントは `index.html` で、参照はすべて相対パスです。

## ビルド

各ゲームの JS は esbuild で 1 ファイルにバンドルしてから配信します。
three.js などの npm パッケージもバンドルに含まれるので、外部 CDN へのリクエストは発生しません。

```bash
bun install
bun run build     # dist/<game>/ に出力
```

game-portal には `dist/<game>/` の中身をアップロードします（`kind: html`）。

## ローカルで遊ぶ

```bash
bun run dev       # ビルドして http://localhost:8000/<game>/ で配信、変更を監視
```

## ゲームの追加

リポジトリ直下に `<name>/index.html` を作り、CSS/JS/アセットもすべてそのフォルダ内に置く。
`index.html` が `<script src>` で読み込むローカルの JS がバンドルのエントリになります。
npm パッケージは `bun add <pkg>` してから普通に `import` すればバンドルされます。

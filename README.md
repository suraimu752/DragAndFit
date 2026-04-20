# DragAndFit

仕様書 `SPEC.md` に沿った、Canvasベースのドラッグ外接矩形ミニゲームです。

## 起動方法（いちばん簡単）
- `index.html` をダブルクリックで開く（ブラウザで直接起動）

## 操作
- **ドラッグ**: 図形に対して外接矩形をドラッグ作成して判定
- **左上フォルダをダブルクリック**: ランキングウィンドウ表示
- **右上（HIGH付近）を右クリック**: 「名前を付けて保存...」→ローカルランキングへ保存

## 開発用（TypeScript）
`src/` がTypeScriptソースです。`dist/` には実行用のESM JavaScriptを同梱しています。

`tsc` が使える環境なら、次で `dist/` を再生成できます。

```bash
tsc -p tsconfig.json
```

## メモ（CORS）
`file://` で `type="module"`（ES Modules）を読み込むと、ブラウザによってはCORS制約で弾かれます。\nこのプロジェクトは **`dist/bundle.js`（非moduleの単一JS）** を `index.html` から読み込むため、サーバ無しでも動きます。


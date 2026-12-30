# ブルーレイコレクション by Urushihara v1.2.3

持っているブルーレイ・DVDを管理するPWAです。

## GitHub Pages で公開する手順

1. GitHub で新しいリポジトリ `blu-ray-collection` を作る
2. このフォルダの中身をすべてアップロードする
3. Settings → Pages → Branch を `main`（フォルダは `/ (root)`）にして保存
4. 表示されたURL（例 `https://ユーザー名.github.io/blu-ray-collection/`）をiPhoneのSafariで開き、共有 → 「ホーム画面に追加」

## データを増やす

- `data.json` の `items` に1件ずつ追記します（項目は下記）
- アプリで追加した分は 設定 →「全件を書き出す（data.json）」で書き出し、リポジトリの `data.json` と置き換えれば全端末に反映されます
- アプリは起動時と「更新」ボタンで毎回 `data.json` を読み直します（キャッシュは使いません）

## パッケージ写真

- 幅600px程度に縮めたジャケット写真を `images` フォルダに入れ、`data.json` の `image` にファイル名（例 `batman.jpg`）を書きます
- 画像が無い場合は「写真なし」で表示されます

## 1件の項目

| 項目 | 内容 |
|---|---|
| id | 重複しない英数字のID（例 `batman-1989`） |
| title / originalTitle | 日本語タイトル / 原題 |
| yomi | タイトルの読み（ひらがな）。一覧はこの順に並ぶ。無い時は title で並ぶ |
| year | 制作年（不明なら `null`） |
| country | 製作国 |
| genres | ジャンルの配列（例 `["ゾンビ","アクション"]`） |
| story | 簡単なストーリー |
| format | `4K UHD` / `ブルーレイ` / `DVD` |
| tags | 特記タグの配列（`HDR`, `3D` など） |
| audio | 音声：`Dolby Atmos` / `DTS:X` / `DTS-HD` / `Dolby TrueHD` / `ドルビーデジタル 5.1` / `DTS 5.1` / `ステレオ・モノラル` / `不明`（欄が無い作品は「不明」扱い） |
| storage | `買った盤` / `焼いた盤` / `ISOファイル` |
| imported / importCountry | 輸入盤なら `true` と国名 |
| jpSubtitles | 日本語字幕 `true`（あり）/ `false`（なし）/ `null`（未記入） |
| image | 画像ファイル名 |
| notes | 備考 |

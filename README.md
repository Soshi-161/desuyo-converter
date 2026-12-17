# ですYo! コンバーター（デモ版）

Web版Slackのメッセージ語尾を、自分のブラウザ表示上だけ「Yo!」に変換する Chrome 拡張機能（Manifest V3 / バニラJS）。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `manifest.json` | 拡張機能の定義 |
| `converter.js` | 語尾変換・謝罪検知の純粋関数（DOM 非依存、Node でテスト可） |
| `desuyo-dom.js` | MutationObserver + TreeWalker によるテキストノード置換・復元 |
| `content.js` | Slack タブで設定を読み込み、変更を即時反映 |
| `popup.html` / `popup.js` | ON/OFF・オプション切替 |
| `demo.html` | Slack 風の DOM で動作確認できるデモページ |
| `test/converter.test.js` | 変換ロジックのテスト |

## 動かし方

### 1. デモページ（Slack 不要）
`demo.html` をブラウザで直接開く。左のパネルで ON/OFF や、新着メッセージ追加・仮想スクロール再生成・React 更新のシミュレーションを試せる。

### 2. 実際の Slack
1. `chrome://extensions` を開き「デベロッパーモード」を ON
2. 「パッケージ化されていない拡張機能を読み込む」でこのフォルダを選択
3. `https://app.slack.com/` を開く（既に開いていればリロード）
4. ツールバーのアイコンからポップアップで ON/OFF

### 3. テスト
```sh
node --test test/
```

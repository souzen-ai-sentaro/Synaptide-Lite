# Synaptide

![Next.js](https://img.shields.io/badge/Next.js-15-black?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.10+-3776AB?style=flat-square&logo=python&logoColor=white)
![LM Studio](https://img.shields.io/badge/Backend-LM_Studio-4B32C3?style=flat-square)

**Synaptide（シナプタイド）** は、LM Studio と連携して基本ローカル環境で動作する、認知科学ベースの AI 対話クライアント＆長期記憶ハーネスです。
会話ログや記憶データはすべてあなたの PC 内に保存され、外部サーバーへ送信されることはありません（※Web 検索・URL 読込・天気・カレンダー等の外部連携利用時のみ、検索語・URL・座標・予定データなど必要な情報が各取得先へ送られます）。

> 無料版 **Synaptide Lite** のソースコード一式です。
> ZIP で手軽に導入したい方や、長期記憶エンジン・外部連携を備えた **Pro 版** は BOOTH ページからどうぞ。
>
> - **Lite 版（無料 ZIP）**：[BOOTH でダウンロード](https://souzen-ai.booth.pm/items/9551863)
> - **Pro 版（フル機能）**：[BOOTH で詳細を見る](https://souzen-ai.booth.pm/items/9551977)
> - **製品紹介（note）**：[Synaptide 紹介記事](https://note.com/toki_souzen_ai/n/n949f682280e8)
> - **導入ガイド（Notion）**：[初心者向け導入＆使い方ガイド](https://synaptide.notion.site/f562d37a918f838eb05301024ccde7b8?source=copy_link)

---

## 主な特徴

- **独立した思考プロセス（`<think>` 分離表示＆救出制御）**  
  AI の内省・思考ログと最終的な返答を分離してストリーミング表示。思考プロセスは折りたたみ表示やスクリーンショットへの含有切替にも対応しています。
- **自律 Web 検索 ＆ Web ページ URL 読込（全エディション搭載）**  
  思考の途中で `<web>` タグを出して最大 3 視点の並列検索（RustXNG）を実行し、結果を踏まえて思考へ復帰。共有された Web ページ URL の本文自動読込にも対応しています（X / 旧 Twitter の URL は非対応）。
- **秘密の自由帳（展望記憶・全エディション搭載）**  
  AI 自身が「次にやってあげたいこと・企み」を 300 文字以内で自律的にメモ・更新するスクラッチパッド機能を搭載しています。
- **快適なチャット UI ＆ 共有機能**  
  Virtuoso による高速仮想スクロール、マルチルーム管理・アーカイブ、範囲選択による会話スクリーンショット画像生成、LAN / Tailscale 経由のスマートフォン接続 QR コード自動生成に対応しています。
- **ローカルLLM最適化 ＆ コンテキスト予算管理**  
  自動画像リサイズ圧縮や履歴の三点リーダー過多防止フィルターを内蔵。使用モデルのコンテキスト長（4K〜32K+）や VRAM 容量に合わせて、直近会話数・サマリー間隔・Web 読込文字数（Pro版では RAG ヒット数も）を UI 上から細かくチューニングできます。

---

## Lite / Pro エディション比較

無料版である **Synaptide Lite** と、より高度な認知記憶エンジン・自律日誌・外部連携を備えた **Synaptide Pro**（BOOTH 頒布）の2エディション構成です。

| 機能 | Synaptide Lite（無料版） | Synaptide Pro（BOOTH版） |
| :--- | :---: | :---: |
| LM Studio ローカルLLM接続・マルチモーダル画像送信 | 1枚まで対応 | 複数枚同時対応 |
| 独立思考プロセス（`<think>`）＆ 秘密の自由帳 | 対応 | 対応 |
| 思考途中介入型の並列 Web 検索（RustXNG）・Web ページ URL 本文読込 | 対応 | 対応 |
| マルチルーム管理 ＆ 範囲選択スクリーンショット | 対応 | 対応 |
| スマホ連携 QR コード自動生成（LAN / Tailscale） | 対応 | 対応 |
| **BGE-M3 フルハイブリッド長期記憶エンジン（Dense＋Sparse＋Tag IDF / CPUオフロード設計）** | - | **対応** |
| **6カテゴリー＋記念日管理・忘却曲線減衰（`intimacy` 2択）＆ 短期記憶（48h）自動揮発** | - | **対応** |
| **離席検知型の自律日誌執筆バックグラウンドワーカー** | - | **対応** |
| **基本天気予報・Yahoo! 雨雲レーダー ＆ Google カレンダー双方向同期** | - | **対応** |
| **Lite 版からの会話ログ引き継ぎ＆初回記憶・日誌一括生成ツール** | - | **対応** |

---

## システム構成（アーキテクチャ）

```text
[ Browser / Mobile (QR) ]
          │
          ▼  http://localhost:3000
[ Next.js Frontend & API Routes ]
     ├──► LM Studio API (127.0.0.1:1234)          : LLM 推論・画像認識（[Pro] 連想クエリ生成）
     ├──► Synaptide Memory Server (127.0.0.1:8001) : [Pro] BGE-M3 フルハイブリッド検索・自律日誌ワーカー
     ├──► RustXNG (127.0.0.1:29483)                : ローカルメタ検索サーバー
     └──► RustScrapling (CLI: rustscrapling.exe)   : Web 記事・本文抽出
```

---

## クイックスタート（Windows 10 / 11）

### 1. 事前準備
1. **Node.js（LTS版）** をインストールします。
2. **LM Studio** をインストールし、ローカルサーバー（CORS 有効）を起動します。
   - **推奨量子化**: **Q4_K_M 以上**（Q3系でも動作しますが、JSON 崩れや記憶抽出精度の低下が起きやすくなります）。
   - **コンテキスト長**: `8192` 以上推奨（4K〜8K 環境では設定画面で Web 読込文字数や会話件数を下げて調整してください）。
   - **チャットテンプレート（Gemma 4 使用時は必須）**: 思考タグ（`<think>` / `<reply>`）と途中差し込みの `role: "system"` に対応した指定のカスタム Jinja テンプレートを適用してください（詳細は[導入ガイド](https://synaptide.notion.site/f562d37a918f838eb05301024ccde7b8?source=copy_link)を参照。Qwen / Llama など他モデルでは貼り付けず、モデル標準テンプレートを使用してください）。
3. *(Pro版のみ)* **Python 3.10 以上** をインストールします（インストール時に「Add Python to PATH」にチェックを入れてください）。

### 2. セットアップ＆起動
※ パス長や同期トラブルを避けるため、OneDrive 内や深い階層ではなく `C:\Synaptide_Lite` のような浅いフォルダへ展開してください。

1. フォルダ内の **`02_setup.bat`** をダブルクリックして、必要なパッケージをインストールします（RustXNG / RustScrapling も Lite・Pro ともに公式リリースから自動取得されます）。
2. 完了後、**`03_boot.bat`** をダブルクリックするとサーバーが起動し、ブラウザで `http://localhost:3000` が開きます。

※ 個人利用のローカル運用を前提に、導入・アップデートの単純さとコード改修時の即反映を優先して、あえて開発モード（`npm run dev`）で起動する構成にしています（本番モードの `npm run build` / `start` への切替は任意です）。
※ *(Pro版のみ)* 初回起動時は `BAAI/bge-m3` のダウンロードが走るため、`ポート8001で待機します。` と表示されるまで数分かかる場合があります。また、設定画面で保存先・モデル・API URL・キャラクター名等を変更した後は **`03_boot.bat` を再起動** してください。
※ *(Pro版のみ)* Lite版からの移行は `04_初回データ引き継ぎ・記憶生成.bat`、Googleカレンダー認証は `06_Googleカレンダー認証.bat` をご利用ください。

詳細な使い方・仕様・トラブルシューティングは同梱の `00_はじめにお読みください.txt`、内部パラメータ調整は `05_上級者向け_パラメータ調整ガイド.md`（Pro版のみ）をご覧ください。

---

## 外部ツール・クレジット

- **検索連携**: [RustXNG](https://github.com/sahenjp/RustXNG) (AGPL-3.0-or-later) / [RustScrapling](https://github.com/iiinno/RustScrapling) (BSD-3-Clause)（セットアップ時に公式リリースから自動取得・ローカル連携）
- **気象データ連携（Pro版）**: Weather data by [Open-Meteo.com](https://open-meteo.com/)（※無料APIは非商用利用向け） / Webサービス by [Yahoo! JAPAN](https://developer.yahoo.co.jp/sitemap/)

---

## ライセンス・利用規約

- **Synaptide Lite** は、個人利用・配信・SNS 投稿・個人カスタマイズおよび**無償でのカスタム版の公開・配布**が可能です（クレジットや配布元リンクの記載は任意。外部 OSS を同梱して再配布する場合は各ライセンスに従ってください）。改変なしのそのままの再配布・販売は禁止されています。
- **Synaptide Pro** の独自コード・構成ファイルは購入者個人の利用に限定され、改変の有無や有償・無償を問わず再配布・公開・転売・共有は禁止されています。
- いずれも詳細は同梱の **`01_利用規約.txt`**（または `TERMS.md`）を必ずご確認ください。

## 公式リンク・最新情報

- **BOOTH（ZIP ダウンロード・販売ページ）**
  - [ショップトップ（宗前 扇太郎 / Synaptide公式）](https://souzen-ai.booth.pm/)
  - [Synaptide Lite（無料版）](https://souzen-ai.booth.pm/items/9551863)
  - [Synaptide Pro（有料版）](https://souzen-ai.booth.pm/items/9551977)
- **導入＆使い方ガイド（Notion）**
  - [Synaptide 初心者向け導入＆使い方ガイド](https://synaptide.notion.site/f562d37a918f838eb05301024ccde7b8?source=copy_link)
- **製品紹介・開発ノート・アップデート情報（note）**
  - [Synaptide 製品紹介記事](https://note.com/toki_souzen_ai/n/n949f682280e8)
  - [開発者の note アカウント](https://note.com/toki_souzen_ai)
- **お問い合わせ・フィードバック**
  - [X（旧 Twitter）](https://x.com/0112sentaro_ai) の DM、または note のコメントまでお気軽にどうぞ。

**制作・著作**: 宗前 扇太郎（SOUZEN SENTAROU）

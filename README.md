# SH4 育成管理

スターホース4の非公式な所有馬管理アプリです。Android の Chrome と iPhone の Safari で使うことを想定した静的Webアプリです。自宅PC、サーバー契約、課金設定は不要です。

[正式版](https://sh4-manager.github.io/) · [開発版](https://iscishda0107-creator.github.io/sh4-manager-dev/)

旧URLでホーム画面に追加していた場合は、正式版を開いて追加し直してください。新しいURLでは初期状態から利用します。 [URL移行の記録](docs/development.md#正式版urlの移行)

## 使い方

1. 「スクショ取り込み」で画像を選択し、「認識を開始」を押します。初回はモデルと実行ファイルに約185 MBの通信が必要です。
2. 候補を確認して必要な項目を修正し、「登録」または「全頭登録」を押します。
3. 同名馬や個体情報の相違がある場合は、取り込み画面で登録先と更新内容を確認します。

馬一覧・検索、戦績、適性・タイトル、強さ、最大8頭の配合元・全画面の血統図、JSONバックアップが利用できます。OCRの空欄は既存値を保持し、強さと配合元はOCRでは更新しません。

1つのブラウザで1つの馬データを管理します。ログインは不要です。旧版の「自分」「妹」の両方に馬がある場合は、初回に使うデータを選べます。片方だけに馬がある場合は、そのデータを引き継ぎます。旧版の元データも「バックアップ」から個別に書き出せます。

故障や機種変更に備え、「バックアップ」から全所有馬と血統をJSONで書き出してください。「ファイルを共有・保存」またはダウンロード後のファイルアプリから、GoogleドライブやiCloud Driveなどに保管できます。移行先では同じ公開URLを開き、「復元」からJSONを開きます。旧版のバックアップも使えます。

オンラインで管理画面を開き、画面の保存が済んだ端末では、圏外でも同じURLから馬の閲覧・編集と、端末にあるJSONの書き出し・復元ができます。スクショ取り込みには通信が必要な場合があります。

## OCR

RapidAIのPP-OCRv6 medium ONNX検出・認識モデルを使用します。Python版RapidOCRを直接動かす代わりに、PaddleOCR.jsとONNX Runtime Webを使い、同一オリジンのWeb Workerで推論します。画像のOCR処理は端末内で完結します。補助エンジンとしてTesseractを選択できます。

GitHub ActionsがRapidAI v3.10.0のモデルを取得してSHA-256を照合し、PaddlePaddleが配布する固定リビジョンの設定とともにPagesに配置します。モデルや生成物はGitに含めません。脚質の矢印からの判定は未実装です。

- [RapidOCR](https://github.com/RapidAI/RapidOCR)
- [RapidAIのモデル配布元](https://www.modelscope.cn/models/RapidAI/RapidOCR)
- [PaddleOCR.js](https://github.com/PaddlePaddle/PaddleOCR/tree/main/paddleocr-js)

## 公開と開発

ソースと開発管理はこのリポジトリの `develop` を使います。開発版の配信専用リポジトリは `iscishda0107-creator/sh4-manager-dev`、正式版の新しい配信専用リポジトリは `sh4-manager/sh4-manager.github.io` です。正式版はユーザーが承認したタグとコミットを指定して手動配信します。 [配信・切り戻し手順](docs/release.md#正式リリースとロールバック)

ローカル開発にはNode.js 22以降とPython 3.11以降が必要です。

```sh
npm ci
npm test
npm run build
python3 prepare_models.py
python3 -m http.server 3000 --directory site
```

元ZIPと公開前の仕様書（README.txt）は引き継ぎ資料として保存しています。実際のスクショや馬データのバックアップを公開リポジトリへ追加しないでください。

[正式公開と開発版](docs/release.md) · [更新履歴](CHANGELOG.md) · [利用ガイド](docs/guide.md)

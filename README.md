# SH4 育成管理

スターホース4の非公式な所有馬管理アプリです。Android の Chrome と iPhone の Safari で使うことを想定した静的Webアプリです。自宅PC、サーバー契約、課金設定は不要です。

## 使い方

1. 「自分」または「妹」を選びます。それぞれの馬データは端末のブラウザ内に別々に保存されます。
2. 「スクショ取り込み」で画像を選択し、「認識を開始」を押します。初回はモデルと実行ファイルに約185 MBの通信が必要です。
3. 候補を確認して必要な項目を修正し、「確認候補を管理画面へ」を押します。
4. 新規登録または更新先の馬を選び、内容を確認して保存します。

馬一覧・検索、戦績、適性・タイトル、強さ、父母・簡易系統樹、JSONバックアップが利用できます。OCRの空欄は既存値を保持し、強さと父母はOCRでは更新しません。

保存領域はブラウザとURLごとに分かれます。同じ端末では利用者を切り替えられます。ログイン認証と端末間の同期はありません。ブラウザを変更する前や、端末を買い替える前に、利用者ごとにJSONを書き出してください。

## OCR

RapidAIのPP-OCRv6 medium ONNX検出・認識モデルを使用します。Python版RapidOCRを直接動かす代わりに、PaddleOCR.jsとONNX Runtime Webを使い、同一オリジンのWeb Workerで推論します。画像のOCR処理は端末内で完結します。補助エンジンとしてTesseractを選択できます。

GitHub ActionsがRapidAI v3.10.0のモデルを取得してSHA-256を照合し、PaddlePaddleが配布する固定リビジョンの設定とともにPagesに配置します。モデルや生成物はGitに含めません。脚質の矢印からの判定は未実装です。

- [RapidOCR](https://github.com/RapidAI/RapidOCR)
- [RapidAIのモデル配布元](https://www.modelscope.cn/models/RapidAI/RapidOCR)
- [PaddleOCR.js](https://github.com/PaddlePaddle/PaddleOCR/tree/main/paddleocr-js)

## 公開と開発

公開リポジトリの **Settings → Pages → Build and deployment → Source** で **GitHub Actions** を選ぶと、Actionsの **SH4 Manager Pages** が `main` へのプッシュまたは手動実行でテスト、モデル準備、公開を行います。

ローカル開発にはNode.js 22以降とPython 3.11以降が必要です。

```sh
npm ci
npm test
npm run build
python3 prepare_models.py
python3 -m http.server 3000 --directory site
```

元ZIPと公開前の仕様書（README.txt）は引き継ぎ資料として保存しています。実際のスクショや馬データのバックアップを公開リポジトリへ追加しないでください。

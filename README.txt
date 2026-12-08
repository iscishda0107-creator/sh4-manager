SH4 育成管理 v01 — 端末内保存版（公開前のソース）

【実装】
現役馬・殿堂馬・全所有馬、馬名検索と並び順、手入力での登録編集、8グレードの戦績、適性・特性・タイトル、強さ18段階、父母選択、新規登録時の父母殿堂馬化、血統循環防止、祖父母・父母・産駒の簡易系統樹、利用者ごとの端末内保存、JSONバックアップ、認識候補の確認と新規/更新選択。
認識候補の空欄で保存済みの値を消さず、強さ・父母はOCRで変更しない。認識候補を登録する際は必ず内容を確認する。

【認識】
従来のSH4専用切り出し・抽出処理とPaddleOCR.jsによるPP-OCRv6 medium ONNXモデル。よみくらべのRapidOCR実装そのものではない。モデルは同梱していない。モデル取得、モデル読込、実機OCRは未検証。Tesseractは手動で選べる補助。脚質の矢印の意味判定は未完成。
モデル情報・SDK：
https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_det_onnx
https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_rec_onnx
https://github.com/PaddlePaddle/PaddleOCR
外部SDK・モデルはそれぞれの配布元ライセンスに従う。

【データ保存上の注意】
現時点ではブラウザ内のlocalStorageのみ。利用者切替は本物のアカウント認証ではなく、同じ端末内の別保存領域。別端末との共有・同期・ログインは未実装。ブラウザデータ削除、機種変更、URL変更等でデータが見えなくなるので、バックアップ推奨。画像や馬データをクラウドOCRに送信する機能なし。公開リポジトリにスクショや馬のバックアップをアップロードしないこと。

【公開】
GitHub Free の公開リポジトリ＋GitHub Pages（Actions）を想定。利用者の自宅PCは不要。モデル取得はGitHub Actions側で実行する。公開ソースに実データや認証情報は入れていない。Actions・Pagesの制限内で利用する。
1. GitHubで公開リポジトリを作成（例：sh4-manager）。
2. ZIPをそのままリポジトリ直下へアップロードし、ファイル名を SH4_Manager_v01.zip とする。
3. 別添 pages.yml の内容で .github/workflows/pages.yml を作成する（ZIP内にも同梱）。
4. Settings > Pages > Build and deployment > Source を GitHub Actions にする。
5. Actions > SH4 Manager Pages > Run workflow を実行。
6. デプロイが成功した場合、Settings > Pages の公開URLをスマホで開く。
課金設定は不要。モデル取得やビルドに失敗した場合、公開できないのでActionsログを確認する。未検証の手順であり、実際に公開したURLはまだ存在しない。

【検証状況】
JavaScript構文検査、保存ロジックの単体テスト、ZIP整合性検査を実施。Android/iPhoneのブラウザ実機、OCRモデルのロード、公開環境、PWAインストール、認証・クラウド同期は未検証または未実装。系統樹は簡易表示で、全世代のパン・ズームと復帰位置保持は未実装。

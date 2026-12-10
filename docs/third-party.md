# OCR配布物のライセンス確認

開発版は [利用ガイド・配布情報](../site/about.html) から本文を確認できる。ガイドは所有馬管理と取り込み画面から開ける。配布するライセンス・通知は [site/licenses](../site/licenses) とモデル付属の [RapidOCRライセンス](../site/rapidai-model-license.txt) に置く。

| 配布物 | 確認した内容と出典 |
| --- | --- |
| RapidAI PP-OCRv6 medium | 公式ONNXの検出・認識モデル。現行ビルドは固定のSHA-256を照合し、設定と重みをTARにする。[モデルの取得手順](../prepare_models.py) |
| PaddleOCR.js 0.4.2 | npmメタデータのコミットにあるApache-2.0本文。生成したクライアントとワーカーにSH4による変更を記載。[PaddleOCRのライセンス](https://github.com/PaddlePaddle/PaddleOCR/blob/e5046169b225bcdfbe25d45b4e809ff0f1a69c2c/LICENSE) |
| ONNX Runtime Web 1.24.3 | MIT本文と同じ版の第三者通知を配布。ワーカーのソースマップ内のランタイムはnpm版のバンドルと一致した。[MIT本文](https://github.com/microsoft/onnxruntime/blob/v1.24.3/LICENSE) · [第三者通知](https://github.com/microsoft/onnxruntime/blob/v1.24.3/ThirdPartyNotices.txt) |
| OpenCV.js | npmの4.10.0-release.1とワーカーのソースマップ内のJSが一致。内蔵WASMのビルド情報はOpenCV 4.10.0、zlib 1.3.1、OpenJPEG 2.5.0、Protocol Buffers 3.19.1、FlatBuffers 23.5.9を示す。OpenCVの本文とnpm同梱ファイル、対応する4つの本文を配布。[OpenCV 4.10.0](https://github.com/opencv/opencv/tree/4.10.0/3rdparty) · [npm版の出典](https://github.com/TechStark/opencv-js/tree/6a539c08d2ca78dc544dc6fee670af38740c4237) |
| clipper-lib 6.4.2 | ワーカーのソースマップ内のJSはnpm版と一致。冒頭の著作権表示・帰属情報とBoost Software Licenseの本文を配布。[Boost原文](https://www.boost.org/LICENSE_1_0.txt) |
| js-yaml | 画面側は依存関係の4.3.3、ビルド済みワーカー側はソースマップに記載された4.1.1。各版のMIT本文を配布。[ワーカー内の4.1.1](https://github.com/nodeca/js-yaml/blob/4.1.1/LICENSE) |
| Tesseract.js 6.0.1 | 補助OCRを選んだ場合のみ、クライアントがCDNからライブラリや言語データを取得する。SH4の配信物には同梱しない。npm配布と対応するライセンスを照合した。[Tesseract.jsのライセンス](https://github.com/naptha/tesseract.js/blob/9d9b666ad5d253451857f4085763e2a9586e984f/LICENSE.md) |

正式公開前に、OpenCVの内蔵WASMを生成したコンパイラのランタイム配布物について、対象版と実際に同梱された通知を引き続き照合する。SDKやモデルを更新した場合は、組み込まれる版と配布通知を再確認する。

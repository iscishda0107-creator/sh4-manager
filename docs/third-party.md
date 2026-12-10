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

### OpenCVのEmscriptenランタイム

ワーカーに入るOpenCVをnpmパッケージと照合し、内蔵WASMがOpenCV公式ドキュメントの配布物とバイト単位で一致することを確認した。WASMのSHA-256は `fe8e126d8c3e517bcb0e0c6401dbd6a714f4cd8d78705e6a3edbc7c813a0aae3`。埋め込まれたビルド情報には `4_x-contrib_docs-lin64` のソースパスと `/opt/emsdk-portable/upstream` のコンパイラがある。 [OpenCV公式の配布物](https://docs.opencv.org/4.10.0/opencv.js)

OpenCVのドキュメントビルド設定は `docs-js:18.04` を使い、対応するワーカーは `1.39.0-upstream` を指定する。このSDKの依存情報が指すEmscriptenのリビジョンから、Emscripten、musl、compiler-rt、libc++、libc++abi、libunwindのライセンスと利用可能な帰属情報を配布する。SDKやモデルを更新した場合は、組み込まれる版と配布通知を再確認する。 [ドキュメントビルド設定](https://github.com/opencv-infrastructure/opencv-master-config/blob/0b899722f62530c9fd9dcac913b0e27373f34589/config/factory_docs.py) · [SDKの指定](https://github.com/opencv-infrastructure/opencv-worker-config/blob/88c4f5da4e8757e521171a1637401d81f127b308/images/docs-js--18.04/tools/env.sh) · [SDKの依存情報](https://chromium.googlesource.com/emscripten-releases/+/d57bfdd6d43181501bbd3fab502d57c9073ceb49/DEPS) · [配布する通知](../site/licenses/opencv-emscripten-runtime.txt)

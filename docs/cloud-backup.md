# 個人のクラウドストレージへのバックアップ調査

調査日 2026-12-09。通常の保存は `sh4-manager-v1` に行う。1ブラウザ1データ、既存の公開URLと `schema: 1` のJSON、旧バックアップとの互換性を維持する。自動バックアップは端末故障に備える片方向の複製が目的。クラウドからの日常的な読み込みやアプリ独自の利用者登録は不要。

## 方式の比較

| 方式 | 実現できること | 制約と判断 |
| --- | --- | --- |
| 端末の共有から Google Drive または iCloud Drive に保存 | 現行のJSONを本人のフォルダに保存し、別端末で復元できる。既存の Google アカウント・Apple Account の無料容量内で利用できる。 | 保存先の選択と保存確認は利用者が行う。最小操作の共通方式として優先する。 |
| Google Drive API と Google Identity Services のトークンモデル | Android Chrome・iPhone Safariを対象に、アプリを開いている間、有効なアクセストークンで保存後の自動送信、変更がある場合の送信、履歴と成功日時の確認が設計できる。 | Google Cloudプロジェクト、Drive API有効化、OAuthクライアントと承認済みJavaScriptオリジン、利用者ごとの許可が必要。トークンの再取得は利用者の操作を要する。設定とスマホ実機動作は未検証。 |
| Google Drive API とサーバー側の認可コードモデル | サーバーに既に届いたデータの送信再試行や、トークン更新が可能。 | リフレッシュトークンを守るサーバーが必要。それでも、閉じたページの端末内にしかない最新データは送信できない。現行の配布構成では採用候補から外す。 |
| iCloud Driveへの直接書き込み | iPhoneでは利用者が共有・ファイル操作でiCloud Driveへ保存できる。 | 現行の静的Webアプリから任意のiCloud Driveフォルダに設定済みの定期書き込みを行う公式Web APIは確認できなかった。CloudKit JSはアプリ専用コンテナ用で、既存のCloudKitアプリとWebサービス設定を要する。通常のApple Developer Programは年99米ドルまたは現地通貨。 |
| 定期バックグラウンド同期・ファイル保存先の記憶 | 対応するAndroid Chromeにはブラウザの定期同期や保存ピッカーの選択肢がある。 | 定期同期はインストール済みアプリなどの条件があり、実行頻度はブラウザが決める。iPhone SafariはこれらのAPIに未対応。選択したファイルに書けた場合も、クラウド上の保存確認には別の仕組みが要る。 |

Google Drive APIのStandard TierはGoogleの公開資料で使用料無料。2027年4月1日からの従量課金の対象は、資料に記された条件でScaled Tierに登録した場合。Drive・Gmail・Google フォトで共有するGoogleの無料容量は最大15GB、iCloudの無料容量は5GB。空き容量によっては保存できない。今回、プロジェクト作成や課金アカウントの設定をせず、当該環境での登録画面と審査要件は確認していない。

## 最小操作の提案

1. ローカルで保存が完了した直後に「バックアップを共有」のボタンを表示する。変更のある状態でアプリを再び開いた場合にも案内する。共有が可能なら既存の `navigator.share({files})` をそのタップから呼ぶ。
2. iPhoneは「ファイルに保存」から iCloud Drive、Androidは共有メニューに表示される場合に Google Drive を選ぶ。共有先に出ない場合は既存の「JSONを書き出す」を使い、ファイルアプリまたはDriveアプリからアップロードする。本人と妹はそれぞれ自分の保存先を選ぶ。
3. 表示する「書き出し・共有の日時」と、保存先でファイルを見て確認した「保管確認の日時」を区別する。共有APIの成功はOSまたは共有先がファイルを受け取った段階。アップロード成功の証明にはならない。確認していない更新が残る間は、変更を案内できる。
4. 現行の日時付きJSONを専用フォルダに並べ、直近5件を目安に残す。この方式での履歴管理は保存先で行う。機種変更では同じクラウドアカウントでJSONを取り出し、既存の「バックアップ → 復元」でファイル名と前後の件数を確認する。

この案にクラウドAPIの設定は不要。アプリを閉じている間に定期実行する機能や、クラウドの失敗を検知する機能は含まれない。

## 許可後に検証するGoogle Drive連携案

- アプリを開いていて有効な認可があるときだけ、登録・更新後に送信をまとめる。オフラインから復帰したときや、次に開いた際に、前回成功した版と現在のデータを比較し、未送信の変更がある場合だけ最新の全体スナップショットを再試行する。認証切れで再接続が必要な場合は画面に表示する。
- Google Driveの `drive.file` を使い、アプリが作成した通常のフォルダとJSONを対象にする。Drive全体の読み書き、バックアップの共有リンク作成は行わない。利用者がDriveからJSONを直接取り出せるようにする。利用者から見えない `appDataFolder` は復元経路に使わない。
- 保存先フォルダとバックアップ系列を初回連携時に決め、系列ごとに5件を目安にする。新しいファイルの作成と確認を先に行い、成功した場合だけ、履歴管理を許可された同じ系列のアプリ作成ファイルをゴミ箱に移す。既存の手動バックアップや別の系列は対象外。履歴の整理に失敗した場合は古いコピーを保持する。
- Driveが作成を受け付け、対象ファイルを確認できた時刻を「最終クラウドバックアップ成功」とする。通信断、認証切れ、容量不足、制限超過では成功日時を更新しない。通信エラーや一時的な制限は間隔を広げて再試行し、認証や容量など操作が必要な場合はその旨を表示する。応答が途切れた場合も、同じ事前生成ファイルIDを再利用し、作成済みなら内容を確認して重複を防ぐ。
- 送信するのは検証済みの馬情報・戦績・血統のJSON。画像・OCR診断は送信しない。トークンはブラウザのメモリで扱い、公開リポジトリ・静的ファイル・保存済みJSON・ログに認証情報を入れない。Driveを連携しても端末内の保存とJSON復元は使える。
- 外部登録に着手する前にユーザーに相談する。許可後も、課金設定なしで有効化できること、公開URLでのOAuth設定と該当する審査条件、Android ChromeとiPhone Safariでの再認可を合成データで検証する。実データの送信は別途事前に相談する。

## 今回の検証範囲

- 公開版をChromiumとLinux WebKitで開き、合成データで、ダウンロード内容と書き出し日時、全33項目と血統参照の双方向復元を検証した。Chromiumでは共有メニューをテスト用に置き換え、共有に渡すJSONと、取り消し・エラー時に書き出し日時と既存データが変わらないことも確認した。
- クラウドアカウントへの接続、Google Cloudプロジェクトの登録、外部へのファイル送信は実施していない。実機では、共有先としてDriveまたはファイルアプリが利用できること、オフライン時の保留、実際の保管確認、端末間での復元をまとめて確認する。

## 公式資料

- Google Driveの料金、権限、隠しフォルダ、重複を防ぐアップロード。[利用制限・料金](https://developers.google.com/workspace/drive/api/guides/limits)・[OAuthスコープ](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)・[アプリデータフォルダ](https://developers.google.com/workspace/drive/api/guides/appdata)・[アップロード](https://developers.google.com/workspace/drive/api/guides/manage-uploads)・[無料ストレージ](https://support.google.com/googleone/answer/9004014)
- Google Identity Servicesの登録、トークンの再取得、サーバーでの認可。[Webクライアント設定](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)・[トークンモデル](https://developers.google.com/identity/oauth2/web/guides/use-token-model)・[コードモデル](https://developers.google.com/identity/oauth2/web/guides/use-code-model)
- Appleの個人用ストレージ、CloudKit JS と開発者プログラム。[iCloud Driveと無料容量](https://www.apple.com/icloud/)・[CloudKit JS](https://developer.apple.com/documentation/cloudkitjs)・[プログラム料金](https://developer.apple.com/programs/whats-included/)
- ブラウザでの共有・定期実行・ファイル選択。[Web Share仕様](https://www.w3.org/TR/web-share/)・[定期バックグラウンド同期の対応状況](https://developer.mozilla.org/en-US/docs/Web/API/Web_Periodic_Background_Synchronization_API)・[ファイル保存ピッカーの対応状況](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker)

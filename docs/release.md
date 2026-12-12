# 正式公開と開発版

## 配信を分ける

| 役割 | リポジトリ | URL・実行条件 |
| --- | --- | --- |
| ソース・開発管理 | `iscishda0107-creator/sh4-manager` | `develop` で開発とCI。ソースの `main` と正式タグはユーザー承認後に反映。 |
| 正式版配信先 | `sh4-manager/sh4-manager.github.io` | [新しい正式版URL](https://sh4-manager.github.io/)。配信専用リポジトリで承認済みタグ・コミットを指定して手動配信。 |
| 開発版配信 | `iscishda0107-creator/sh4-manager-dev` | [開発版](https://iscishda0107-creator.github.io/sh4-manager-dev/)。CI成功済みの `develop` を定期配信。 |
| 旧正式版 | `iscishda0107-creator/sh4-manager` のPages | [旧URLの移転案内](https://iscishda0107-creator.github.io/sh4-manager/)。 |

現在の移行状況は [SH4-DEC-006](pending-decisions.md#sh4-dec-006) を参照。新しい正式版は開発版・旧正式版とは別オリジンで、保存領域、Service Worker、Cache Storageはブラウザが分離する。新URLは空のデータから開始する。旧URLからの自動移行や保存領域の消去は行わない。開発版の専用キーとスコープも引き続き使用する。ログインや有料ドメインは不要。

`develop` のローカル検証は `npm ci`、`npm test`、`npm run build`、`python3 prepare_models.py` の順。公開対象は `site/` のみ。検証にはテスト用の馬データを使う。

## 常設の開発版GitHub Pages

専用リポジトリ `iscishda0107-creator/sh4-manager-dev` は、旧正式版と同じオリジンの `/sh4-manager-dev/` を使用する。開発版の保存キー、バックアップ日時、認識候補や一覧条件は `sh4-dev-` で分離し、Service Workerやキャッシュも専用のスコープと名前で管理する。新正式版はこのオリジンと分離される。 [初回配信の実行結果](https://github.com/iscishda0107-creator/sh4-manager-dev/actions/runs/48539981881)

1. GitHubの所有者が `sh4-manager-dev` を公開リポジトリとして作成する。Codexの連携が選択リポジトリ方式の場合はこのリポジトリを追加する。初回の権限設定と配信は [SH4-DEC-004](pending-decisions.md#sh4-dec-004) に記録済み。
2. [開発版ワークフロー](github-pages/development-pages.yml) を専用リポジトリの既定ブランチの `.github/workflows/pages.yml` に置き、そのリポジトリのPagesのソースをGitHub Actionsに設定する。公開版リポジトリの設定はそのまま使う。
3. 開発版のワークフローを手動で一度実行し、Pagesが返したURLで開発版表示とOCR配布ファイルを確認する。以降は1時間ごとに、元リポジトリの `develop` でテストに成功した最新コミットを確認する。未配信なら再テストとビルドを行い、専用リポジトリから配信する。手動実行でも同じ成功済みコミットを配信する。公開後は、ワークフローが開発版専用URLのコミット番号、版表示、画面・Service Worker・OCRモデルとWASMの一致を確認する。リビジョンだけが先に見える場合も、必須ページと資産の確認が揃うまで再試行する。別リポジトリへの書き込みトークンは使わない。
4. 公開リポジトリに活動がない状態が60日続くとGitHubがスケジュールを停止する場合がある。その場合は専用リポジトリ側でワークフローを再有効化する。配信済みサイトはCloudの稼働に依存しない。 [GitHub Actionsのスケジュール仕様](https://docs.github.com/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## 正式リリースとロールバック

Ver.1.3.2の切り戻し先は `v1.3.1`（`397c05075c4c96b42459d8aad51ff03a51dfaa55`）。必要時は承認を得て、正式版配信リポジトリの手動ワークフローにこのタグとSHAを指定する。切り戻し後も同じURLで馬データを利用できる。 [Ver.1.3.2の公開・検証記録](development.md#ver132の正式公開)

Ver.1.3.1の切り戻し先は `v1.3.0`（`01ebe0c6b4163b9522cfc35926f9abc983682a46`）。必要時は承認を得て、正式版配信リポジトリの手動ワークフローにこのタグとSHAを指定する。両版で正式URL、馬データの保存キー、使用済み記録、JSON形式、OCRモデルの識別子を共通にしている。切り戻して再更新した場合も、切り戻し中の登録・編集結果を読み込める。 [Ver.1.3.1の公開・検証記録](development.md#ver131の正式公開)

Ver.1.3.0の切り戻し先は `v1.2.0`（`70098b0ee58e9bc36de1e96c47c0037fdd81ef81`）。正式版配信リポジトリの手動ワークフローにタグとSHAを指定する。ブラウザの保存領域は保持する。配合元の使用済み記録はブラウザの別キーにも保存され、再更新時に読み取れる。切り戻し中は旧版の登録ルールが適用されるため、新版の配合元使用済み判定は適用されない。旧版でJSONを書き直すと使用済み記録はそのファイルに含まれないため、別の端末へ移す場合も、切り戻し前に新版から書き出したJSONを保管する。 [Ver.1.3.0の公開・検証記録](development.md#ver130の正式公開)

Ver.1.2.0の切り戻し先は `v1.1.1`（`72f1128a05e23ae98378c394eaecb90c685adb47`）。正式版配信リポジトリの手動ワークフローにこのタグとSHAを指定する。所有馬の保存形式とバックアップ形式は両版で共通。 [Ver.1.2.0の公開・検証記録](development.md#ver120の正式公開)

Ver.1.1.1の切り戻し先は `v1.1.0`（`b1c406163ede82384f0b0455c70f71994751f23f`）。正式版配信リポジトリの手動ワークフローにこのタグとSHAを指定する。 [Ver.1.1.1の公開・検証記録](development.md#ver111の正式公開)

Ver.1.1.0の切り戻し先は `v1.0.0`（`b8f14b0f01eb178166e4a0cdd9744afdfa805c34`）。正式版配信リポジトリの手動ワークフローにこのタグとSHAを指定する。どちらの版も正式版URLと `sh4-manager-v2` の保存形式を共通にしており、切り戻し中も同じ登録馬を利用できる。 [Ver.1.1.0の公開・検証記録](development.md#ver110の正式公開)

1. 候補のコミット、変更点、テスト、未確認の実機項目を示して、正式公開の承認を得る。ソースリポジトリの `main` に承認されたコミットを反映し、そのコミットに正式タグを付ける。Ver.1.0.0は既存のタグ `v1.0.0` とコミット `b8f14b0f01eb178166e4a0cdd9744afdfa805c34` を使用する。
2. 初回のみ、配信専用リポジトリで **Settings → Pages → Build and deployment → Source → GitHub Actions** を選ぶ。更新のたびに配信先や設定を作り直す必要はない。 [新サイトのPages設定](https://github.com/sh4-manager/sh4-manager.github.io/settings/pages)
3. 配信専用リポジトリの **SH4 production Pages** を `main` から手動実行する。例は `gh workflow run pages.yml --repo sh4-manager/sh4-manager.github.io --ref main -f tag=v1.0.0 -f revision=b8f14b0f01eb178166e4a0cdd9744afdfa805c34`。ワークフローは正式タグが指定したSHAと一致し、ソースの `main` に含まれている場合のみビルドする。定期実行とpush時の自動配信はない。 [新正式版ワークフロー](https://github.com/sh4-manager/sh4-manager.github.io/actions/workflows/pages.yml)
4. 配信先で `revision.txt`（ソースのSHA）、`deployment.txt`（配信専用リポジトリのSHA）、正式版の版表示、トップ・取り込み・ガイド、Service Worker、モデル、WASM、PWAマニフェストとアイコンを照合する。配信後検証が成功してから、合成データで保存、再読込、オフライン閲覧、他の配信先との分離を確認する。
5. 初回移行のみ、新URLで手順4が完了してからソースリポジトリの **SH4 old URL migration notice** を `main` から手動実行する。例は `gh workflow run legacy-move-notice.yml --repo iscishda0107-creator/sh4-manager --ref main -f revision=b8f14b0f01eb178166e4a0cdd9744afdfa805c34 -f version=1.0.0`。旧URLのトップ、取り込み、ガイドに同じ案内と新URLへのリンクを表示する。旧URLをホーム画面に追加していた端末では、新URLから追加し直す。
6. 将来の更新を切り戻す場合は、承認後に新正式版の配信ワークフローへ直前の安定タグとその完全なSHAを指定して再配信する。新URLの初回配信に問題が発生した場合は旧URLを維持する。移転案内の配信後に旧URLへ戻す必要が生じた場合は、承認後に `gh workflow run pages.yml --repo iscishda0107-creator/sh4-manager --ref main -f tag=v1.0.0` で旧URLのアプリを復元できる。旧来の `stable-before-v1` は旧URLのVer.1.0.0以前の切り戻し用。新URLと旧URLの端末内データは各URLに残る。

Ver.1.0.0のルート配信用調整は配布物にのみ適用する。変更は `release.js` の公開オリジン判定、`index.html` のApple用アイコンリンク、`manifest.webmanifest` のPNGアイコン参照。既存の馬アイコンSVGから192pxと512pxのPNGを追加した。マニフェストの相対 `start_url` と `scope`、Service Worker、アプリ本体、OCRモデル、保存形式はリリースの内容を使う。 [ルート用のビルド処理](https://github.com/sh4-manager/sh4-manager.github.io/blob/main/prepare-root.mjs)

同じURL内で旧形式との互換が必要な場合、新形式の版は旧形式を保持する。旧形式の版へ切り戻すと旧形式の記録を参照できる。切り戻し中に旧形式も編集した場合は、再更新時に上書き競合を通知し、新旧を別々のJSONに書き出せる。

## 正式公開前の確認

- ChromiumとWebKitで取り込み、手動修正、登録・更新、ページを閉じて開いた際の永続性を確認する。Androidでユーザーが確認した範囲と、公開後に行うiPhone実機確認を記録する。
- 旧「自分」「妹」の引き継ぎ、配合元を含むバックアップ、Android・iPhone間のファイル移行と復元、競合時の保護、オフラインの管理を確認する。
- 初回のモデル取得案内、利用ガイド、プライバシーの説明、モデル・ライブラリの再配布ライセンスを確認する。配布済みの本文と未確認の範囲は[ライセンス確認記録](third-party.md)を参照する。実画像・個人の馬データ・認証情報を公開物に含めない。
- 正式版の承認後、開発は引き続き `develop` で進める。効果の大きい変更をまとめて定期的にリリースする。認識の平均5秒、キャッシュ済み初期化10秒、代表10枚の初期化込み60秒、長期の平均4秒、認識精度99%以上を公開後も測る。

### スマホでまとめて確認する手順

AndroidのChromeとiPhoneのSafariで同じ手順を各1回行い、結果を端末ごとにまとめる。確認はURLと版表示で開発版と分かる画面で行い、開発版のサンプル馬やテスト用の登録を使う。本番のバックアップを復元する必要はない。

1. 開発版のトップを開く。登録馬がいない場合は「サンプル馬を登録」を使える。頭数カードと最近更新した馬から、一覧と詳細の戦績・タイトル・適性を開き、文字の見切れ、トップへの移動、固定ナビの操作を確認する。
2. 端末に残っているSH4のスクショを1〜2枚選び、標準モードで認識する。準備・進捗表示を確認し、要確認欄を修正し、取り込み画面の「登録」または「全頭登録」を使う。開発版で新規登録と既存馬の更新を確認する。画像の再送は不要。
3. ページを閉じて開き、登録・更新した値を確認する。「設定」から「バックアップ・復元」を開いてテストデータのJSONを保存し、ファイル名と頭数を確認して開発版に復元する。可能ならテスト用JSONをもう一方の端末の開発版にも渡し、配合元が残ることを確認する。
4. 詳細から血統図を開き、ドラッグとピンチ、全体表示、対象馬、別の馬の詳細との往復、閉じる操作を確認する。端末の戻る操作で詳細・一覧・トップへ順に戻り、詳細タブ、一覧の検索条件・表示位置、編集を取り消した際の入力が維持されることを確認する。AndroidはChromeとホーム画面からの起動の両方で試す。
5. 一度オンラインで開いた管理画面を通信切断後に再読み込みし、一覧と詳細を閲覧できるか確認する。OCRモデルの初回取得はオンラインで行う。

共有するのは端末・ブラウザ・版表示、実施した項目、気づいた点やエラー文。行えなかった操作は未確認として記録する。バックアップや個人データを公開台帳に添付する必要はない。

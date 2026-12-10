# Q&A ログ

相談内容・質問・回答・決定事項を時系列で残す。新しいものを下に追記する。

記入形式:

```markdown
## Q-XXX: 件名（YYYY-MM-DD）

- **質問/相談**: …
- **回答/検討**: …
- **決定**: …（未決なら「未決」）
- **反映先**: 更新したドキュメントへのリンク
```

---

## Q-001: プロジェクトの開始（2026-12-09）

- **相談**: pin-memo を始める。
- **回答/検討**: new-project スキルで雛形を作成した（ドキュメント一式、安全設定、git のブランチ運用）。
- **決定**:
  - プロジェクト名: pin-memo
  - 概要: Windows でも使える Tauri 製のメモツール。Notey のようなメモで、ウィンドウを最前面に固定したまま動かせる
  - 追加で許可した通信先: crates.io、index.crates.io、static.crates.io（Tauri の Rust ライブラリの取得用）
  - GitHub: Public で上げる
  - コミットのメールアドレス: このリポジトリだけ GitHub の noreply アドレスに設定した（Public で公開されるため）
- **反映先**: [README.md](../README.md), [CLAUDE.md](../CLAUDE.md), [05_safety.md](05_safety.md)

## Q-002: 最前面固定とドラッグ移動の仕様（2026-12-09）

- **質問/相談**: 「Windows で、ウィンドウを最前面に固定したまま、ドラッグで動かせること」をどう実現するか。
- **回答/検討**: ウィンドウの枠、ドラッグできる場所、最前面の切り替え、メモの枚数を選択肢で決めた。
- **決定**:
  - 枠: OS のタイトルバーを出さない枠なし・付箋風。上部に自前のバーを置く
  - ドラッグできる場所: 上部のバーだけ（本文は文字の選択・編集に使う）
  - 最前面: 常に最前面（切り替えなし）
  - メモの枚数: 1 枚だけ
- **反映先**: [01_requirements.md](01_requirements.md)（F-001〜F-003、スコープ、未決事項）

## Q-003: 保存・書式・大きさ・バーの操作（2026-12-09）

- **質問/相談**: メモの保存のしかた、書式、ウィンドウの大きさと位置、バーに置くボタンをどうするか。
- **回答/検討**: 選択肢で聞いた。バーのボタンについては、ユーザーから「Notey のようなシンプルな形にしたい」という希望があった。
- **決定**:
  - 保存: 自動保存。保存先は設定で変えられる
  - 書式: プレーンテキスト
  - 大きさ: いつでも変えられ、その大きさを覚えておく
  - バー: 閉じる・最小化のボタンは置かず、操作はショートカットキーで行う。ショートカットキーはバーに常に表示し、キーは変えられる。色の変更は設定でだけ行う
- **反映先**: [01_requirements.md](01_requirements.md)（F-004〜F-007、F-009、F-010）

## Q-004: ショートカット・タスクトレイ・設定画面・起動位置（2026-12-09）

- **質問/相談**: ショートカットキーで行う操作、ほかのアプリを使っているときも効かせるか、設定画面の形、位置も覚えるか。
- **回答/検討**: 選択肢で聞いた。ユーザーから、終了や設定はタスクトレイのアイコンの右クリックで行いたい、メモウィンドウには歯車マークを付けたい、という希望があった。
- **決定**:
  - ショートカットキー: 表示・非表示だけ。どのアプリを使っているときでも効く（グローバルホットキー）
  - タスクトレイ: タスクバー右下の通知領域にアイコンを出し、右クリックのメニューから終了・設定を開くなどを行う
  - 設定: メモウィンドウのバーの歯車マークから開く。設定は別のウィンドウ
  - 位置: 覚えない。起動するたびに画面の中央に出す
- **反映先**: [01_requirements.md](01_requirements.md)（F-008〜F-013、スコープ、未決事項）

## Q-005: 既定のキー・タスクトレイの動き・設定項目・複数画面（2026-12-09）

- **質問/相談**: 表示・非表示のキーの既定値、タスクトレイのアイコンの動き、設定で変えられる項目のほかの候補、画面が複数あるときの起動位置。
- **回答/検討**: 選択肢で聞いた。既定のキーについて、ユーザーから「Win+Shift+何か で、Windows のほかのショートカットと重ならないものがよい」という希望があった。Windows は Win キーを含むキーの多くを自分で使っており（Win+Shift+S、Win+Shift+M など）、ほかのアプリが先に登録していることもあるので、登録できなかったときの扱いも決めておく。
- **決定**:
  - 既定のキー: Win+Shift+（Windows と重ならないキー）。候補は J。実装のときに Windows の実機で確かめる。登録できなかったら知らせて、設定で別のキーを選んでもらう
  - タスクトレイ: 左クリックで表示・非表示。右クリックのメニューは「表示／隠す」「設定を開く」「終了」
  - 設定に足す項目: 文字の大きさ、フォント、透明度、Windows の起動時に自動で起動する
  - 複数画面: マウスカーソルのある画面の中央に出す
- **反映先**: [01_requirements.md](01_requirements.md)（F-008、F-009、F-011、F-013、未決事項）

## Q-006: テストと CI（2026-12-09）

- **質問/相談**: CI を入れ、メモアプリとして基本の機能を確実にしたい。ユニット・E2E・プロパティベースなど、必要なテストはすべて入れてほしい。モデルベーステストは要るか。
- **回答/検討**:
  - 判断と計算を Tauri に依存しない core（Rust）と画面側のモジュール（TypeScript）に集め、そこを厚くテストする形にした。
  - プロパティベーステストはもとから入れる。モデルベーステストは、自動保存と表示状態の取りこぼしを見つけるのに向くので入れる。
  - グローバルホットキーを実際に押す、ウィンドウを OS の上でドラッグする、トレイをクリックする、最前面に見えることは、自動テストで確かめきれない。裏の処理を自動テストで固め、最後は Windows の実機の確認リストで補う。
  - CI が落ちた PR をマージできないようにするには、ruleset の変更（管理の権限）が要る。CI が develop に入ってから、ユーザーが行う。
- **決定**:
  - 画面: TypeScript（フレームワークなし）
  - テスト: ユニット・結合・プロパティベース・モデルベース・E2E（Windows と Linux の CI）・ミューテーション（週 1 回）
  - CI の検査: 静的検査、カバレッジの下限（初めは 80%）、依存の脆弱性、秘密情報、Windows のインストーラーの作成
  - CI の結果を ci-ok にまとめ、develop / main の必須のチェックにする
- **反映先**: [01_requirements.md](01_requirements.md)（非機能要件）、[basic_design.md](02_design/basic_design.md)（全体）

## Q-007: 既定のキー・付箋の色・表示モード（2026-12-10）

- **質問/相談**: 既定のキーを決めたい。付箋の色の選択肢と既定の色。システムに合わせたダークモード・ライトモードも設定したい。
- **回答/検討**:
  - 既定のキーは片手で押せるよう、Win+Shift+ で左手が届く文字にする。Windows は Win+Shift+S（切り取り）や Win+Shift+数字（タスクバーのアプリ）などを使っており、ほかに PowerToys なども Win+Shift+ を使う（C、T など）。重ならないと思われる E を第一の候補にし、W・Q・F を控えにする。記憶だけでは断言できないので、実機で確かめる。
  - 色は、よくあるカラーテーマの名前で選べるようにする。色ごとにライトとダークの配色を持たせ、文字の読みやすさ（コントラスト比）をテストで確かめる。
- **決定**:
  - 既定のキー: Win+Shift+E（実機で重なれば W → Q → F）
  - 付箋の色: 白黒、インディゴ、ブルー、ティール、グリーン、イエロー、オレンジ、ローズ、パープル、グレー。既定は白黒
  - 表示モード: 「システムに合わせる」「ライト」「ダーク」。既定は「システムに合わせる」
- **反映先**: [01_requirements.md](01_requirements.md)（F-009、F-013〜F-015、未決事項）、[basic_design.md](02_design/basic_design.md)（5 章、7 章）

## Q-008: テーマの追加・透明度・TLA+（2026-12-10）

- **質問/相談**: 付箋の色を、Linux でよくある Osaka などのテーマにできるか。透明度は案（30%〜100%、既定 100%）でよい。TLA+ も入れられるなら入れてほしい。
- **回答/検討**:
  - テーマは配色の値の組なので、そのまま持てる。シンプルな色はそのまま残し、人気のエディタ・Linux のテーマの組を足す。
  - ライトとダークの両方を持つテーマ（Catppuccin の Latte と Mocha など）は表示モードに従う。片方しかないテーマ（Osaka Jade など）は、ないほうの配色を勝手に作らず、そのまま表示する。
  - TLA+ は、自動保存・隠す・終了・保存先の変更が重なるところの検証に向く。仕様を書いて TLC で全部の並びを調べ、CI でも流す。
- **決定**:
  - テーマ: シンプルな色 10 種 ＋ Tokyo Night、Catppuccin、Gruvbox、Nord、Rosé Pine、Everforest、Kanagawa、Osaka Jade、Flexoki。既定は白黒
  - 透明度: 30%〜100%、既定 100%
  - TLA+: `spec/AutoSave.tla` を書き、CI の tla の仕事で調べる
- **反映先**: [01_requirements.md](01_requirements.md)（F-013、F-015、非機能要件）、[basic_design.md](02_design/basic_design.md)（5 章、7.1、7.2、7.6、8.2、10 章）


## Q-009: Orca のコマンドをサンドボックスの外で動かす（2026-12-10）

- **質問/相談**: Orca から起動しているのに、Claude から `orca` に繋がらない。サンドボックスを外せるなら外したい。
- **回答/検討**:
  - サンドボックスが Orca との通り道（ソケット）への接続を止めていた（`runtime_access_denied`、EPERM）。
  - サンドボックスを丸ごと外すと、書き込みの範囲・通信先・秘密情報の読み取りの制限がすべてなくなる。方針 B（Claude 用トークンを All repositories にした）の守りも、「サンドボックスの中からは gh のトークンとキーリングを読めない」ことを柱にしている。
  - 雛形が `git push` などで使っている `excludedCommands` に、Orca のコマンドだけを足す。safety-rules の決まりに従い、`orca *` のように広くはせず、ワークツリーの操作とワーカーへの指示に要るものに絞る。
  - 引き換えに、この 2 つのコマンドの操作にはサンドボックスの守りがかからない。
- **決定**:
  - プロジェクトの `.claude/settings.json` の `sandbox.excludedCommands` に `orca worktree *` と `orca orchestration *` を足す。
  - `orca computer`（GUI の操作）や `orca browser` などは足さない。
  - 安全モード（`strict-settings.json`）には `excludedCommands` がないので、足さない（安全モードでは Orca を使わない）。
- **反映先**: `.claude/settings.json`、[05_safety.md](05_safety.md)、[CHANGELOG.md](../CHANGELOG.md)

## Q-010: 最初の実装の進め方と、実装中に決めたこと（2026-12-10）

- **相談**: 本体のセッション経由で「実装を進めておいて」と依頼があった（ユーザーは不在のため、迷うところは無難な方を選び、ここに残す）。
- **回答/検討・決定**:
  - 詳細設計を先に書いた（ディレクトリ構成、core のモジュール、IPC、設定ファイルの形、テーマのデータの形、TLA+ と実装の対応表）。
  - テーマの配色は `themes.json` 1 つにまとめ、画面と core（`include_str!`）が同じものを読む。二重に持つとずれるため。
  - 終了時の保存は、接続層が画面に `flush-request` を出し、画面が保存を送ってから `flush_done` を返す形にした。画面が応答しないときは 2 秒で打ち切り、受け取っている最新の中身を書いて終わる。
  - キーの文字列の形は `Super+Shift+E`（修飾キーは Super・Ctrl・Alt・Shift の順。Windows の書き方に合わせた）。バーでは Windows のとき `Win+Shift+E` と出す。
  - 文字の大きさは 10〜32、ウィンドウの大きさは幅 200〜4000・高さ 120〜4000（論理ピクセル）、既定は 320×240。
  - 透明度は背景色の不透明度として当てる（文字は薄くしない。読みやすさを保つため）。
  - ブランチ名を `kip2/initial-impl` から `feature/initial-impl` に変えた（CLAUDE.md の決まりに合わせる）。
- **反映先**: [detailed_design.md](02_design/detailed_design.md)

## Q-011: テーマの配色のレビューの指摘（2026-12-10）

- **相談**: テーマの子ブランチ（レビュー役）が、親の `themes.json` を上流の値・ライセンスと突き合わせた。直すべき点 4 件と小さな点 2 件の指摘があった。
- **決定**:
  - Nord のライト版（Snow Storm）は上流の配色にないので消し、ダークだけにした（Q-008 の「上流にない方は作らない」）。
  - Nord ダークの文字を nord6 から nord4（`#d8dee9`）にした。上流が本文の文字に使う色のため。
  - Flexoki の帰属表示とリンク（https://stephango.com/flexoki）を `docs/06_themes.md` に足した。
  - Osaka Jade の出典を `omacom/omarchy` に直した（`basecamp/omarchy` から移った）。
  - Kanagawa Lotus のバーの文字は lotusInk1 に戻した（lotusInk1 でも 5.32:1 あり、変えた理由が事実と合わなかった）。
  - accent は本文のカーソルとフォーカスの枠に使うので、本文の背景との比を 3:1 以上（WCAG 1.4.11）とし、テストを足した。Everforest Light の accent は green（2.69）から上流の blue（`#3a94c5`、3.13）にした。
  - 配色の数は 37 から 36 になった。
- **反映先**: `themes.json`、[06_themes.md](06_themes.md)、[detailed_design.md](02_design/detailed_design.md) 4.4、`tests/themes.test.ts`

## Q-012: E2E とミューテーションの道具を入れるときに決めたこと（2026-12-10）

- **相談**: 段階 7（E2E）で WebdriverIO、段階 8（CI）が呼ぶミューテーションで StrykerJS を入れた。入れるときにいくつか決めることがあった。
- **決定**:
  - WebdriverIO 10.2.0（`@wdio/cli`・`local-runner`・`mocha-framework`・`spec-reporter`・`globals`）と StrykerJS 10.1.1（`core`・`vitest-runner`）を devDependencies に入れた（基本設計にあるもの）。どれも公開から 2 週間以上たった版。
  - `@types/node`（24 系。CI の Node 24 に合わせた）を devDependencies に足した。基本設計の一覧にはないが、`e2e/wdio.conf.ts` が Node の API（子プロセス・一時フォルダ）を使い、型検査（`pnpm typecheck` が `e2e/` も調べる）に要るため。型定義だけで、アプリには入らない。
  - pnpm 12 は依存のインストール時スクリプトを既定で止める。`edgedriver`・`geckodriver`（取得したドライバーを置くスクリプト）と `esbuild`（中身の確かめだけ）は、`pnpm-workspace.yaml` の `allowBuilds` で「走らせない」と明示した。E2E は tauri-driver を使い、Windows の msedgedriver はランナーにあるものを使うので要らない。明示しないと CI の `pnpm install --frozen-lockfile` が失敗する。
  - `stryker.config.json` は親（このブランチ）が作る（CI のワーカーは作らなかった）。mutate は `src/lib/**/*.ts` と `src/memo/controller.ts`（テストは入れない）、レポートは `reports/mutation/`、`thresholds.break` は設けない。
  - TypeScript 7（ネイティブ版）は JavaScript の API を持たず、StrykerJS の tsconfig の書き換えが動かない。このリポジトリの tsconfig はプロジェクトの外を参照しないので書き換えは要らず、`"tsconfigFile": ""` で飛ばした。
  - StrykerJS のサンドボックスへのコピーは、テストに要るものだけにした（`ignorePatterns` の許可リスト）。Claude Code のサンドボックスの目印（`.bash_profile` などの読めない置き物）を写そうとして失敗するのを避けるためと、コピーを小さくするため。
  - E2E の場面のうち「起動し直す」は `browser.reloadSession()`（tauri-driver がアプリを起動し直す）で、設定とメモは `PIN_MEMO_CONFIG_DIR` の一時フォルダに置く。大きさの変更は端のドラッグの代わりに `e2e_set_size` を使う。
  - この PC には WebKitWebDriver・tauri-driver がなく、サンドボックスから画面（GTK）も使えないので、E2E はローカルでは流していない（CI で流す）。
- **反映先**: `package.json`、`pnpm-workspace.yaml`、`stryker.config.json`、`e2e/`、[detailed_design.md](02_design/detailed_design.md) 7 章

## Q-013: 画面と接続層の実装で決めたこと・残ったこと（2026-12-10）

- **相談**: 段階 5（画面）・6（接続層）の実装中に決めたこと。ユーザーは不在のため、無難な方を選んでここに残す。
- **決定**:
  - core の `AutoSave::submit` は、仕様（`spec/AutoSave.tla`）と違い、`Flush` のあとに遅れて届いた要求も（終わる前なら）受け付ける。接続層が 2 秒待ちきれずに先へ進んだあとに届くのは、より新しい中身なので、受け付けても困らない。仕様の側は「Flush のあと画面は送らない」前提のままにし、画面は `freeze()` で入力を止めて前提を守る。
  - 終了のとき、書き込みが失敗し続けると終われないので、書き終えるのを待つのは 10 秒までにした（画面の Flush を待つのは 2 秒）。上限を過ぎたら、ログに残して終わる（詳細設計 3.2）。
  - `save-error` の中身を `{ message: string | null }` にし、失敗のあと書けたら `null` でバーの知らせを消す。
  - `load_memo` は `{ text, notice }` を返す。読めないメモを退避したときは `notice` でバーに知らせる。退避もできなければ起動を止める（空で始めると上書きしてしまうため）。
  - バーの知らせは 1 つだけ出す。優先は保存の失敗 → キーの登録の失敗 → 読み込みの失敗・退避。
  - `update_settings` は、検証に通らない項目だけ今の値のままにし、ほかの項目は保存する。誤りは設定画面の下に出す。
  - Alt+F4 などでメモウィンドウを閉じようとされたら、閉じずに隠す（終了はトレイから。F-011）。
  - 設定ウィンドウは値を変えるとすぐに保存する（保存ボタンは置かない）。
  - 書き込み役（`saver.rs`）は Tauri に依存しない形にし、知らせは関数で外へ出す。接続層の中で唯一、Rust のテストで確かめられる部分を増やすため。
- **残ったこと（未決）**:
  - 既定のキー Win+Shift+E が Windows で重ならないか（要件の未決事項 1。実機の確認リストに入れた）。
  - アプリを実際に起動しての確認と E2E は、この PC のサンドボックスでは画面（GTK）が使えず、WebKitWebDriver・tauri-driver もないため流していない。CI の e2e の仕事で初めて流れる。
  - actionlint は流せていない（取得に要る proxy.golang.org が許可されていない）。cargo-deny の版がローカル（0.19.0）と CI の Action（0.22.0）で違う。`deny.toml` の unmaintained を `"workspace"`（直接の依存だけ拒否）にした点も、ユーザーの確認が要る。
  - `git branch -m` で名前を変えたときの `branch.kip2/initial-impl.base` の設定が `.git/config` に残っている（サンドボックスから書けない）。
- **反映先**: [detailed_design.md](02_design/detailed_design.md) 2.3・3.1・3.2・6 章、[03_usage.md](03_usage.md)

## Q-014: 速度とメモリの改善（2026-12-10）

- **相談**: 「速度改善にも取り組んでほしい」「メモリもあまり取らないようにしたい」。
- **回答**（ユーザー）:
  - 特に速くしたいところは、(1) ホットキーを押してからメモが前に出るまで、(2) 起動の速さ、(3) 入力・保存の軽さ。
  - 設定画面を開く速さは優先しない。
  - メモリの目標は「計ってから決める」。まず Windows の実機で今の値を計り、それをもとに目標を決める。
- **決定**:
  - 数値の目標は、実機で計ってから決める（未決）。何を計るかは先に決める: ホットキーから表示までの時間、起動から操作できるまでの時間、隠しているときの常駐メモリ（WebView2 のプロセスを含む合計）、入力中の CPU（要件 5 章）。
  - 先に、効くと分かっている削り方を入れる（基本設計 11 章・詳細設計 8 章）。
    - ホットキー: 表示・非表示でウィンドウを作り直さない（今もそう）。ホットキーの処理の中でファイルや設定を読まない（今もそう）。
    - 起動: 画面の待ち受け（`listen`）4 つを順に待たず、まとめて待つ。自動起動の設定を OS に合わせる処理（Windows ではレジストリの読み書き）を、起動の流れから外して別スレッドで行う。
    - 入力・保存: キーを打つたびに本文全体（`textarea.value`）を読まない。読むのは保存するときだけにする。前に送った中身と同じなら `save_memo` を送らない（IPC と書き込みを減らす）。保存は今のまま別スレッドで行う。
    - メモリ: core の `AutoSave` は、本文を `Arc<str>` で持ち、`pending`・`latest`・`writing` で同じ本文を共有する（今は 1 回の保存で本文を 2 回複製し、書き込み中は最大 3 つ持っていた）。設定ウィンドウは開くときに作り、閉じたら破棄する（今もそう。設計に明記）。隠している間に動くタイマーやポーリングはない（今もそう。設計に明記）。
    - 画面の依存: 使っていない `@tauri-apps/plugin-dialog`（JavaScript 側）を外す（ダイアログは Rust 側から開いている）。
    - リリース設定: `[profile.release]` は `lto = true`・`codegen-units = 1`・`panic = "abort"`・`strip = true`・`opt-level = "s"` がすでに入っていた。`opt-level` は "s" と 3 を比べ、結果を詳細設計 8 章に残す。Vite はソースマップを出さないことを明示し、`modulePreload` のポリフィル（WebView2・WebKitGTK は対応済み）を外す。
  - 計測の仕組み: 環境変数 `PIN_MEMO_PERF=1` で起動したときだけ、設定のフォルダの `perf.log` に時間を書く（リリース版でもそのまま使える。オフのときは何もしない）。記録するのは、起動から画面が操作できるまで、ホットキーの受信から表示の処理が終わるまで・画面が描かれるまで、メモの書き込みにかかった時間。
  - 常駐メモリの計り方（タスクマネージャーの「詳細」で `pin-memo.exe` と、その子の `msedgewebview2.exe` を合計する）を使い方 5.5 に書く。
  - ベンチマークは依存を足さず、`#[ignore]` を付けた計測用のテスト（`cargo test --release -- --ignored`）で置く。criterion は入れない（依存を増やさないため）。
  - 自動保存の「同じ中身なら送らない」は状態の移り変わりを変えるので、TLA+ の仕様に `Revert`（前に送った中身に戻す入力）と、`TimerFire`・`Hide` の「同じなら送らない」を足し、TLC で確かめる。
- **残ったこと（未決）**:
  - 数値の目標（実機で計ってから決める）。
  - WebView2 の `MemoryUsageTargetLevel`（隠している間にメモリを減らすよう WebView2 に頼む）は、Windows だけのコードで、このサンドボックスでは Windows 向けの組み立てを確かめられない。表示の速さとの兼ね合いもあるので、実機で今の値を計ってから入れるかを決める。
  - WebView2 の起動の引数（`additional_browser_args`）でメモリを減らす案も、実機で計ってから決める。
- **反映先**: [01_requirements.md](01_requirements.md) 5・7 章、[basic_design.md](02_design/basic_design.md) 10・11 章、[detailed_design.md](02_design/detailed_design.md) 2.3・3.2・5・8 章、[03_usage.md](03_usage.md) 5.5

## Q-015: PR 2 の最初の CI で落ちた 3 つの仕事（2026-12-10）

- **相談**: PR 2 の CI（run 48437806037）で `test-rust (windows-2025)`・`e2e (ubuntu-24.04)`・`e2e (windows-2025)` が落ちた。
- **原因と決定**:
  - `test-rust (windows)`: 接続層のテストが保存先に `/memo` を使っていた。Windows では絶対パスではないので、core の検証に通らなかった。テストの保存先を一時フォルダ（OS ごとの絶対パス）にした。
  - `e2e (ubuntu)`: 7 つの場面のうち「入力して起動し直すと残る」だけが落ちた。改行を含む文字をドライバーから打つと、本文に入る値が期待の文字列とずれうる。そこで 1 行の文字を打ち、本文に実際に入った値とディスクを比べるようにした。落ちたときは、最後のディスクの状態をメッセージに出す。
  - `e2e (windows)`: `DevToolsActivePort file doesn't exist` でセッションを作れなかった（アプリの WebView2 が立ち上がらなかった）。ログからは原因が分からないので、E2E の前にアプリを単独で 10 秒起動し、出力と終了コードを出す段を CI に足した（Windows だけ。出力は `e2e/.artifacts/` にも残る）。
- **2 回目の CI（run 48439225467）**: test-rust (windows) と e2e (ubuntu) は通った。e2e (windows) は同じ `DevToolsActivePort` で落ちた。アプリは単独なら 10 秒動き続け（出力なし）、Edge と msedgedriver の版も合っていた（158.0.4370.45）。つまり、アプリが落ちているのではなく、msedgedriver と WebView2 のつなぎで止まっている。
  - 切り分けのため、msedgedriver を `--verbose --log-path` 付きの包み（`--native-driver`）で動かし、記録を `e2e/.artifacts/msedgedriver.log` に残して、失敗したときはログに出す。WebView2 Runtime の版も出す（Edge とは別に更新されるため）。`e2e/wdio.conf.ts` は環境変数 `TAURI_NATIVE_DRIVER` があれば tauri-driver に渡す。
  - 起動の確かめの段は、WebView2 の子プロセスも残さないよう、プロセスの木ごと止める。
- **3 回目の CI（run 48440539500）**: e2e (windows) だけが同じ理由で落ちた。Edge・msedgedriver・WebView2 Runtime の版はすべて 158.0.4370.61 で一致。msedgedriver の記録では、アプリを起動したあと 60 秒デバッグ用の口（DevTools）に繋がらず、`Failed to connect to msedge` で止めていた。アプリの WebView2 が、msedgedriver が環境変数で渡すデバッグ用の引数を受け取っていないとみられる。wry の WebView2 の作り方は Tauri の既定どおりで、このアプリ固有の設定はない。
  - 切り分けのため、起動の確かめの段で `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` を付けて起動し、ポートに繋がるかと、WebView2 のブラウザーのプロセスの実際の引数を出す。
- **4 回目の CI（run 48441793386）で分かった原因**: 環境変数 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` を付けて起動しても、WebView2 のブラウザーのプロセス（`msedgewebview2.exe` 158.0.4370.45）の引数に `--remote-debugging-port` がなく、ポートにも繋がらなかった。引数にあったのは wry が `AdditionalBrowserArguments` で渡す `--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required` だけ。つまり、この版の WebView2 では、アプリが引数を明示すると環境変数が無視される。msedgedriver はこの環境変数でデバッグ用の口を開かせるので、DevToolsActivePort ができずに失敗する。アプリ固有の設定ではなく、Tauri（wry）の既定の作り方と WebView2 の組み合わせの問題。
- **決定: 道 1（アプリ側で直す）**（ユーザーの答え「直せるなら直してほしい」）。ほかの道（`e2e (windows)` を `ci-ok` の必須から外す、実機の確認リストで代える）は採らなかった。
  - メモと設定のウィンドウの属性を `tauri.conf.json` の `app.windows`（`create: false`）にまとめ、リリースと E2E の両方の組み立てで `WebviewWindowBuilder::from_config` から作る（属性を 1 か所にまとめ、設定ファイルとコードの食い違いを防ぐ）。
  - feature `e2e` の組み立てだけ、環境変数 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` の中身を wry の既定の引数につなげて `additional_browser_args` に渡す。`--user-data-dir` は引数から外して `data_directory` に渡し、msedgedriver が `DevToolsActivePort` を探す場所と合わせる（`src-tauri/src/browser_args.rs`）。環境変数がないとき（リリース、Linux）は何もしない。
  - これで Windows の E2E が WebDriver に繋がり、7 場面のうち 6 つが通った。残る「画面の中央に出る」は 8 ピクセルずれていた。Windows の枠なし・影ありのウィンドウには大きさを変えるための見えない枠があり、`set_position` が外枠を置くので、見える部分が枠の幅だけずれていた（アプリの不具合）。配置のあとに `inner_position` と `outer_position` の差を引いて置き直すようにし、E2E も見える部分で測るようにした。
  - 5 回目の CI（run 48444384867）で、`e2e (windows-2025)` を含むすべての仕事と `ci-ok` が通った。
  - 切り分けのために足した CI の段（Windows でアプリを単独で起動して確かめる段、msedgedriver の詳しい記録、WebView2 の版）は、次に落ちたときの手がかりとして残す。
  - Tauri（wry）への報告は検討の余地がある（WebView2 158 で、アプリが引数を明示すると環境変数が無視される件）。
- **反映先**: `src-tauri/src/commands.rs`・`window.rs`・`browser_args.rs`・`e2e.rs`、`src-tauri/tauri.conf.json`、`e2e/`、`.github/workflows/ci.yml`、[detailed_design.md](02_design/detailed_design.md) 2.2・3.4

## Q-016: PR のレビューを Orca のレビュー役に任せ、レビューのあとにマージする（2026-12-10）

- **相談**: PR のレビューをどう回すか。PR #3 で、Orca のワーカーにレビューを頼んで試した。
- **きっかけ**: PR #3 のレビューで、直すとよい点が 2 つ見つかった（本文の複製がロックの中で起きていた件と、自動起動の反映の競合）。ただし、レビューの結果がマージのあとに届いた。そこで、決まりに「レビューのあとにマージする」を入れる。
- **回答**（ユーザー）: 方式 A を使う。
- **決定**:
  - PR を作ったら、まとめ役（本体のセッション）が Orca のオーケストレーションで、レビュー役のワーカーを立てる。
  - まとめ役は、レビュー役に頼む前に、PR の状態（マージ済みでないか、どのブランチ向けか）を確かめる。
  - レビュー役は差分を読むだけで、コードは変えない。
  - 見る観点は 5 つ: 正しさ、設計書・要件・TLA+ との一致、テスト、安全の決まり、文書。
  - 指摘は重さの順（直すべき / 直すとよい / 細かい点）に並べ、ファイル:行と直し方を添えて、PR にコメントを 1 つ出す（`gh pr comment`）。
  - レビュー役は、承認（approve）もマージもしない。
  - **ユーザーは、レビューのコメントと CI の両方がそろってからマージする。**
  - 直すかどうかは、まとめ役とユーザーで決める。直すときは、別の作業ブランチから PR を出す。その PR にも、同じくレビュー役を付ける。
- **採らなかった方式**:
  - B: GitHub Actions で Claude を動かす。CI に API キーの secrets を置くことになり、基本設計 8.3 の「秘密情報（secrets）は使わない」に反するため。
  - C: 外部の GitHub アプリ（Copilot や CodeRabbit）に任せる。外のサービスにリポジトリを読ませることになるため。
- **反映先**: [CLAUDE.md](../CLAUDE.md) 2 章、[basic_design.md](02_design/basic_design.md) 8.5・10 章、[03_usage.md](03_usage.md)

## Q-017: PR #3（速度とメモリの改善）のレビューの指摘（2026-12-10）

- **相談**: PR #3 のレビュー（直すべき点なし、直すとよい点 2 つ、細かい点 4 つ）を、続きの PR（`fix/perf-review`）で直す（まとめ役からの依頼）。
- **決定**:
  - `Saver::submit` は、IPC で受け取った `String` を `Arc<str>` にする変換（本文の複製 1 回）を、保存のロックを取る前に行う。ロックの中で行うと、大きなメモの間、保存のスレッドや `load_memo` を待たせるため。
  - 設計書（`crates/core/src/autosave.rs` の説明、詳細設計 8.1）の「保存のたびに複製しない」は言い過ぎだったので、「core の中では複製しない（IPC で受け取った `String` からの 1 回は残る）」に直す。ベンチ（`crates/core/tests/bench.rs`）も、`Arc` を作り終えた本文で計るのをやめ、`String` → `Arc<str>` を含む今の道筋（複製 1 回）と、共有する前の複製 2 回を比べる（1 MB で 16.37 µs 対 32.66 µs）。`load_memo` が画面へ渡すために 1 回複製することも注に書く（起動と読み直しのときだけなので、そのままにする）。
  - 自動起動: OS への読み書きを 1 つの鍵（`AppState.autostart`、`src-tauri/src/autostart.rs` の `AutostartLock`）で囲む。起動時の反映のスレッドは、欲しい値を引数で持っていかず、鍵を取ったあとに今の設定から読む。`update_settings` も、自動起動が変わったときは同じ鍵の中で今の設定に合わせる。OS への読み書きは `Launcher` で渡すので、Tauri なしでユニットテストを書いた（レビューで挙がった並びを、偽の OS で再現する）。
    - 競合のテストは、鍵を外したときの検出は待ち時間（50 ms）に頼る。鍵があるときの結果は決まっている（PR #5 のレビューの細かい点 2。今のままとした）。
    - `update_settings` は前は OS の状態を見ずに切り替えていたが、起動時と同じく「OS を読んで、違うときだけ切り替える」にそろえた（読めなかったときは切り替えてみる）。
  - 細かい点: 詳細設計 3.2 の対応表で「同じなら送らない」を画面の列へ移す。Q-014 の「基本設計 10 章」を 11 章に直す。`autosave.ts` の `sent === text` の条件にテストを足す。使い方 5.5 に `perf.log` は追記され続けるので計り終えたら消す、と書く。
  - 自動保存の状態の移り変わりは変えていないので、TLA+ の仕様は変えない。
- **反映先**: [detailed_design.md](02_design/detailed_design.md) 2.2・3.2・3.4・8.1・8.4、[03_usage.md](03_usage.md) 5.5、`src-tauri/src/saver.rs`・`autostart.rs`・`lib.rs`・`commands.rs`・`state.rs`、`crates/core/src/autosave.rs`・`tests/bench.rs`、`tests/autosave.test.ts`

## Q-018: ローカルの git 操作の確認をなくす（2026-12-10）

- **相談**: ローカルの git 操作のうち、git の履歴から元に戻せるものは、毎回の確認をなくしたい（ユーザーの決定。まとめ役からの依頼）。安全の設定を緩める変更だが、ユーザーが明示して了承済み。
- **決定**:
  - 確認なしにする（`permissions.ask` から外す）: `Bash(git commit *)`、`Bash(git rebase *)`、`Bash(git branch -d *)`、`Bash(git rm *)`。どれも git の履歴から元に戻せる。
    - `git rm` の再帰・強制の形（`-r`・`-rf`・`-f`）は拒否（deny）のまま残す。
  - 確認を残す: `git checkout -- *`、`git restore *`（コミットしていない変更が消える）、`git stash drop *`、`git stash clear *`、`git config *`、push と PR の作成（安全フックの確認も残る）。
  - 止めたまま（deny と安全フック）: 強制 push、`reset --hard`、`clean`、`branch -D`、`checkout .`、`restore .`、`--no-verify`、認証情報まわり、main / develop での rebase。
  - このリポジトリで扱うのは、プロジェクトの層（`.claude/settings.json`）の `Bash(git commit *)` だけ。全体の設定（`~/.claude/settings.json`）の rebase・branch -d・rm は、claude-dotfiles の別の PR で外す。
  - main / develop にいるときの commit・rebase は、これまでどおり安全フック（commit は `.githooks/` も）で止める。
  - ただし、安全フックはセッションの作業フォルダのブランチで main / develop かを判定している。`git -C` や `cd` でほかのチェックアウトを指した commit は、`.githooks/pre-commit` が止める（PR #6 のレビューで確かめた）。`git -C` と `cd` の先も見るように全体の安全フックを直す変更を、claude-dotfiles の PR #3 とテンプレートの PR #5 に入れている（[05_safety.md](05_safety.md) 6 章）。
- **反映先**: `.claude/settings.json`、[CLAUDE.md](../CLAUDE.md) 3 章、[05_safety.md](05_safety.md)

## Q-019: README を型に合わせて書き直す（2026-12-10）

- **相談**: README.md が雛形のまま（ドキュメント一覧・ブランチ運用・起動方法だけ）で、何のアプリか・どうビルドするか・どうテストするかが書かれていない（ユーザーの指摘。まとめ役からの依頼）。
- **理由**: 実装・テスト・CI が develop に入ったあとも、README が雛形のまま残っていた。
- **決定**:
  - README を、ユーザーが決めた型の節の順に書き直す: 概要 → 主な機能 → 動作環境 → セットアップとビルド → 使い方 → テスト → ドキュメント一覧 → ブランチ運用 → Claude Code の起動方法（安全モード）。
  - 中身は docs・`package.json`・`Cargo.toml`・`.github/workflows/` から読んだ事実だけを書く。詳しい手順は [03_usage.md](03_usage.md) へのリンクで済ませる。
  - README が古いまま残らないよう、`CLAUDE.md` の進め方に「使い方・機能・セットアップ・テストの方法が変わったら README も更新する」と「作業の終わりに、README の『主な機能』『動作環境』『セットアップとビルド』『使い方』『テスト』が今の実装と合っているかを見る」を足す。
- **反映先**: [README.md](../README.md)、[CLAUDE.md](../CLAUDE.md) 1 章

## Q-020: タグを push したら Windows のインストーラーを作り、GitHub Release に載せる（2026-12-10）

- **相談**（ユーザーの要望。まとめ役からの依頼）: 作ったものを別の環境（Windows の実機）で確かめたい。CI にビルドの設定を入れ、タグで管理してほしい。
- **前の状態**: `ci.yml` の `build-windows` が PR と push のたびにインストーラー（NSIS、署名なし）を作り、Actions の成果物（30 日）に残すだけで、リリースの仕組みはなかった。版は `package.json`・`src-tauri/tauri.conf.json`・ルートの `Cargo.toml`（workspace）でどれも `0.1.0`。
- **決定**:
  - 新しいワークフロー `.github/workflows/release.yml` を作る。きっかけはタグ `v*` の push だけ。`ci.yml` は変えない（共通化せず、重複は許す）。
  - タグの決まり: `vMAJOR.MINOR.PATCH`（例 `v0.1.0`）は正式リリースで、タグのコミットが `origin/main` に含まれていなければ失敗させる。`-` 付き（例 `v0.1.0-rc.1`）はプレリリースで、どのブランチのコミットでもよい（develop で試すため）。
  - 仕事は 3 つ。verify（タグの形、タグの版と 3 つのファイルの版の一致、正式リリースなら main に含まれるか）→ build-windows（`ci.yml` と同じ手順・同じ Action の SHA でインストーラーを作り、`SHA256SUMS.txt` も作る）→ release（このジョブだけ `contents: write`。外部の Action は使わず、ランナーの `gh` に `--verify-tag` を付けて Release を作る。`-` 付きは `--prerelease`）。
  - 本文は、CHANGELOG にその版の節があればそれ、なければ `[Unreleased]` の内容。署名していないので初回は SmartScreen の警告が出ること（「詳細情報」→「実行」）と、SHA256 の確かめ方を必ず書く。
  - 安全の決まりは基本設計 8.3 と同じ（`pull_request_target` を使わない、Action は SHA で固定、`persist-credentials: false`、secrets は `GITHUB_TOKEN` だけ、タグ名などは `env:` で渡し `run:` に直接埋め込まない）。
  - 検査と本文づくりは `scripts/check-release-version.sh` と `scripts/release-notes.sh` に分け、ローカルでも試せるようにした。
  - 成果物の受け渡しには `actions/download-artifact`（v8.0.2、SHA で固定）を新しく使う。
  - タグを作って push するのはユーザー（外への操作なので Claude はしない）。タグ `v*` を消せない・書き換えられないようにする ruleset は、任意の設定としてユーザーが行う。
- **PR #8 のレビューの指摘への対応**（まとめ役の決定）:
  - rc でも、インストーラーのファイル名とアプリの中の版は `0.1.0`（タグの `-` 以降は版のファイルに書かない）。設計として受け入れ、どの rc かは Release のページと `SHA256SUMS.txt` で見分ける。
  - Release ができたあとのやり直し（同じタグの Release があると `gh` が「already exists」で失敗する）は、ワークフローを変えず文書で済ませる。Release だけを消して（タグは残す）release の仕事を再実行する。出してしまった版は付け直さず、次の番号で出す。
  - 配るものの組み立てではキャッシュ（rust-cache、setup-node の `cache: pnpm`）を使わない。キャッシュの汚染を避けるため（遅くなるのは受け入れる）。
  - 使っていない verify の `outputs.version` を消した。使い方 8.2 の手順を、上から流せる順（切り替え → 検査 → タグ）に並べ替えた。
  - README にリリースの入口を書く件は、README を書き直している別の作業（Q-021）で扱う。Git Bash の `sha256sum` が付けることのある `*` は直さない（最初のリリースで形を見る）。
- **反映先**: `.github/workflows/release.yml`、`scripts/check-release-version.sh`・`scripts/release-notes.sh`、[basic_design.md](02_design/basic_design.md) 8.1・8.3・8.6、[detailed_design.md](02_design/detailed_design.md) 1 章、[03_usage.md](03_usage.md) 8 章

## Q-021: README を使う人向けにし、開発向けの情報を docs に移す。MIT ライセンスを付ける（2026-12-10）

- **相談**: PR #7 で書き直した README が開発向けの情報（ビルド・テスト・CI・ブランチ運用など）になっている。使う人向けの情報にして、開発向けは docs などに書いてほしい。あわせてライセンスも付けてほしい（ユーザーの指摘。まとめ役からの依頼）。
- **回答**（ユーザー）: ライセンスは **MIT**。
- **決定**:
  - README は使う人向けにする。節の順: 概要 → 主な機能 → 動作環境 → インストール → 使い方 → 設定とデータの保存先 → アンインストール → ライセンス → 開発に参加する人へ（[docs/development.md](development.md) へのリンクだけ）。
  - 開発向けの内容（開発に必要なツール、セットアップとビルド、テストと CI、ドキュメント一覧、ブランチ運用、Claude Code の起動方法）は、新しく作る [docs/development.md](development.md) に移す。詳しい手順は [03_usage.md](03_usage.md) などへのリンクで済ませ、重複を増やさない。
  - インストールは GitHub の Releases ページからインストーラー（`.exe`）を落として実行する書き方にする。リリースを出す仕組み（`release.yml`）は Q-020 の別の PR が作り、出し方はそちらが [03_usage.md](03_usage.md) に書く。
  - インストーラーは署名していないので、SmartScreen の警告が出ることと進め方を README に書く。
  - アンインストールの挙動は Tauri の NSIS のひな形（`installer.nsi`）で確かめた: アンインストーラーの確認画面の「アプリケーションデータを削除する」（英語の画面では「Delete the application data」）にチェックを入れたときだけ `%APPDATA%\com.pinmemo.app` を消す。既定ではチェックが入っておらず、メモと設定は残る。保存先を変えていた場合、そのメモはチェックを入れても残る。自動起動の登録はアンインストールで消える。
  - `LICENSE`（MIT、`Copyright (c) 2026 kip2`）を作り、`package.json` に `"license": "MIT"`、`src-tauri/tauri.conf.json` の `bundle.licenseFile` に `../LICENSE` を足す（Tauri v2 のスキーマに `bundle.licenseFile` があることを確かめた。NSIS のインストーラーにライセンスの画面が出る）。
  - 付箋の色で使った外部のテーマの出典・ライセンス・著作権者を `THIRD_PARTY_NOTICES.md` にまとめる。著作権者は各リポジトリの LICENSE の記述どおりに書き、LICENSE に記載がないもの（Tokyo Night は Apache-2.0 のひな形のまま、Gruvbox は LICENSE ファイルがない）は推測で書かない。
  - `CLAUDE.md` の進め方 4・6 を、README は使う人向け・開発向けは `docs/development.md` という分け方に合わせて直す。
  - `deny.toml`（cargo-deny）は変えない。
  - PR #9 のレビューの指摘で、次を足した（2026-12-10）。
    - インストーラーを日本語と英語にした（`bundle.windows.nsis.languages` に `["Japanese", "English"]`）。理由: README の手順と画面を合わせるため。`languages` が無いと Tauri は英語だけを使い、README に書いた日本語の文言が画面に出なかった。Windows の表示言語がどちらでもないときは、先頭の日本語で出る。
    - `THIRD_PARTY_NOTICES.md` を `bundle.resources` で配るものに入れた（インストール先の直下に置く）。配色の値だけの利用でも、MIT の著作権表示と Apache-2.0 の 4(a) を慎重に満たすため。
    - Osaka Jade は 2026-10-25 に上流から外れた（Jade Horse に置き換え）ので、出典を外れる直前のコミット b987526c に固定した（THIRD_PARTY_NOTICES.md・[06_themes.md](06_themes.md)・`themes.json`。配色の値は変えていない）。
    - README の SHA256 の確かめ方を、Release の Assets にある `SHA256SUMS.txt`（Q-020）と比べる書き方にした。アンインストールでデータを消すと WebView2 のデータ（`%LOCALAPPDATA%\com.pinmemo.app`）も消えることを添えた。
- **反映先**: [README.md](../README.md)、[development.md](development.md)、`LICENSE`、`THIRD_PARTY_NOTICES.md`、`package.json`、`src-tauri/tauri.conf.json`、[CLAUDE.md](../CLAUDE.md) 1 章、[basic_design.md](02_design/basic_design.md) 8 章、[06_themes.md](06_themes.md)、`themes.json`

## Q-022: 文字の色を、付箋の色（テーマ）とは別に設定できるようにする（2026-12-10）

- **相談**（ユーザーの要望。まとめ役からの依頼）: フォントの色とテーマの色を別に管理できるようにしたい。
- **前の状態**: 付箋の色（シンプルな色 10 色と人気のテーマ 9 つ）を選ぶと、背景と文字の色が組で決まり、文字の色だけを変える手段はなかった。
- **決定**（まとめ役）:
  - 設定に「文字の色」（`fontColor`）を足す。既定は「テーマに合わせる」（`"theme"`）で、今と同じ見た目になる。
  - 選べるもの: 「テーマに合わせる」、読みやすい既定の色 10 色（白・黒・濃い灰・灰・薄い灰・紺・深緑・こげ茶・生成り・淡い黄）、自由に選べる色（`<input type="color">`）。保存の形は `"theme"` か `#rrggbb`（小文字に正規化）。既定の色は画面の一覧にあるだけで、保存の形は自由な色と同じ。
  - 表示モード（ライト・ダーク）との関係: 「テーマに合わせる」以外を選んだら、表示モードや OS のテーマにかかわらずその色で表示する（背景はテーマと表示モードに従って変わる）。モードごとに別の色は持たない（設定を増やさず、分かりやすくするため）。
  - 文字の色が変えるのは本文の文字（CSS 変数 `--fg`）だけ。バーの文字（`--bar-fg`）・カーソルと選択の色（`--accent`）はテーマのまま（Q-023 のあとは、メモ画面で `accent` を使うのはカーソルと選択の色だけ）。
  - 背景との明るさの差が小さく読みにくいとき（WCAG のコントラスト比 4.5:1 未満）は、設定画面に注意を出す。止めはしない。比べる背景は、今の表示モードで出うる背景すべて（「システムに合わせる」で両方の配色を持つテーマならライトとダークの両方）。透明度は考えない（不透明の背景で比べる）。
  - 保存は今の `settings.json` に足す（版は 1 のまま）。古い `settings.json`（項目なし）や外れた値を読んだら「テーマに合わせる」にする。
  - 変えたらすぐ反映・すぐ保存（今の設定と同じ）。ただし「自由に選ぶ」は、選んだだけでは保存せず、色の選択欄で色を決めたときに保存する。色の選択欄の出発点は、今メモに出ている文字の色にする。
  - ウィンドウの枠（Q-023）の色はテーマの文字の色から作るので、文字の色を変えても枠はテーマのまま（枠はテーマの一部とみなす）。
- **PR #10 のレビューの指摘への対応**（まとめ役の決定、2026-12-10）:
  - 「テーマに合わせる」から「自由に選ぶ」を選ぶと、色の選択欄の出発点（いつもライトの文字の色）がすぐ保存され、ダークでは背景と同じ色になることがあった。出発点を今メモに出ている文字の色にし、選択欄で「自由に選ぶ」を選んだだけでは保存しないようにした。保存後の再描画で選択欄が既定の色（「黒」など）に戻らないようにした。
  - `#rrggbb` かの判定を `themes.ts` の `isHexColor` 1 か所にまとめ、本文の文字の色の決め方を `bodyFg` にした（テストだけで使っていた `effectiveFg` は消した）。
  - 設定フォームで文字の色の前後の空白を取り除くのをやめ、core と同じ決まりにした。
  - 詳細設計の `lowContrastBackgrounds` の形を実装に合わせ、`lowContrastMessage` を載せた。
  - `themes.ts` は Q-023 の PR とぶつかるので、この PR を先にマージし、Q-023 の PR があとで develop を取り込む。
- **反映先**: [01_requirements.md](01_requirements.md) F-013・F-016、[basic_design.md](02_design/basic_design.md) 5・7.2・7.4・10 章、[detailed_design.md](02_design/detailed_design.md) 2.3・4.2・4.4・7 章、[03_usage.md](03_usage.md)、[README.md](../README.md)、`crates/core/src/settings.rs`、`src/lib/`、`src/settings/main.ts`、`src/memo/controller.ts`

## Q-023: 入力欄を選んだときの白い枠をやめ、付箋のウィンドウに枠を付ける（2026-12-10）

- **相談**（ユーザーの要望。まとめ役からの依頼）: 「テキストウインドウを選択すると白枠が出るのをやめたい」「枠は作っていい。視認性が悪い」（付箋のウィンドウが背景に溶けて見えにくい）。
- **前の状態**: 本文（`.memo__text`）の `:focus-visible` に `box-shadow: inset 0 0 0 1px var(--accent)` を付けていた。textarea はクリックでも `:focus-visible` になるので、本文を選ぶたびに accent の色の枠が出ていた（白黒のダークは accent が `#ffffff` なので白い枠）。ウィンドウの縁には枠がなかった。
- **決定**（まとめ役の決定に沿う）:
  - メモの本文の入力欄だけ、フォーカスの枠（outline・box-shadow・WebView2 の既定のフォーカスリング）を出さない。歯車ボタンの `:focus-visible` の枠と、設定ウィンドウのボタン・入力のフォーカスの表示は、キーボードで操作するときのために残す。
  - ウィンドウの縁（`.memo`）に 1px の枠を付ける。色は `borderColor(palette)`: 背景 `bg` を文字色 `fg` の方へ 40% 寄せた色。ライトでは背景より暗く、ダークでは背景より明るい。全 36 配色で、背景とのコントラスト比 1.5 以上（最小は約 1.7）、バーとの 1.4 以上（最小は約 1.58）をテストで確かめる。
  - 枠には透明度を当てない（背景が透けていても縁が見えるように）。文字と同じ扱い。
  - 枠はテーマの `fg` から作り、文字の色（F-016）には従わない（PR #11 のレビューの指摘。自由に選べる文字の色から作ると、枠のコントラストが全配色で保てないため）。
  - 枠は `box-sizing: border-box` で内側に収め、バー（ドラッグ）・本文がはみ出さないようにする。端のリサイズは OS がウィンドウの外周で判定するので変わらない。
  - Windows 11 は枠なしウィンドウ（`decorations: false`・`shadow: true`）の角を丸めて切り抜くので、`.memo` に `border-radius: 8px` と `overflow: hidden` を付け、枠が角で欠けないようにする。Windows 10 では、角の外側は透明になるが、OS の影（と縁）は四角いまま残る見込み（実機で確かめる）。Windows 10 で角丸を 0 にするかは、デザイン案（Q-024）と一緒に決める宿題とする。`tauri.conf.json` は変えない（影はこれまでどおり付ける）。
  - 角丸で枠が欠けないか・背景と見分けられるかは、Windows の実機の確認リストに足す。
- **PR #11 のレビューの指摘への対応**（まとめ役の決定）: Windows 10 での見え方の書き方を「影は四角いまま残る見込み」に弱め、Windows 10 の角丸は Q-024 と一緒に決める宿題にした。詳細設計の `accent` の説明を実装に合わせた（メモ画面ではカーソルと選択の色だけ）。実機の確認リストに、Windows 10 の角・拡大率（125%・150%）での角の枠・長い本文のスクロールバーの端を足した。枠が文字の色に引きずられないことのテストは、PR #10（F-016）と合わせるときに足す。
- **反映先**: `src/styles/memo.css`、`src/lib/themes.ts`（`borderColor`・`mixHex`・`themeVars` の `--border`）、`tests/windowBorder.test.ts`、`e2e/specs/memo.e2e.ts`、[01_requirements.md](01_requirements.md) F-001、[basic_design.md](02_design/basic_design.md) 7.4・7.5、[detailed_design.md](02_design/detailed_design.md) 2.3・4.4、[03_usage.md](03_usage.md) 5.1・5.4

## Q-024: デザインの方向を決める相談（案 3 つ、ユーザーが選ぶ）（2026-12-10）

- **相談**（ユーザーの要望。まとめ役からの依頼）: 「デザインに凝ってほしい」。今の見た目は素朴で、付箋のウィンドウの視認性もよくない。凝り方の方向はユーザーが選ぶので、そのための案を作る（実装はしない）。
- **回答/検討**:
  - 方向の違う案を 3 つ作った。A: 紙の付箋（紙の質感・柔らかい影・少し丸い角・任意の罫線）、B: すっきりしたモダン（1px の細い枠・控えめな影・線画のアイコン・設定画面のまとまり）、C: ガラス風・半透明（Windows の Mica／Acrylic で背景をぼかし、透明度の設定を色の膜の濃さにする）。
  - どの案も、色は themes.json の値のまま（派生の色を `color-mix()` で作るだけ）、新しい依存なし、Q-022（文字の色）・Q-023（フォーカスの枠を消し、ウィンドウに枠を付ける）と両立する形にした。
  - Tauri v2 の設定の文書で確かめたこと: 枠なしで `shadow: true` のウィンドウは Windows 11 で角が丸くなる。`windowEffects` は透明なウィンドウが条件で、Mica は Windows 11 だけ、Acrylic は Windows 10 v1903 以降と Windows 11 build 22000 でドラッグ・大きさの変更が重い。CSS の `backdrop-filter` ではデスクトップをぼかせない。
  - まとめ役へのおすすめは案 B（視認性に確実に効く、コントラストのテストを保てる、手間が小さい、A・C の要素をあとから足せる）。
- **決定**: **案 B を採用**（ユーザーの選択、2026-12-10、イシュー #15）。実装で決めたこと（まとめ役の依頼の範囲でワーカーが決めた）:
  - **メモのウィンドウ**: 角丸 8px・1px の枠・影は OS（`shadow: true`）に任せる。本文の余白を上下 10px・左右 12px、行間を 1.6 にする。
  - **枠の色の式は Q-023 のまま**（背景 `bg` を文字色 `fg` の方へ 40% 寄せた不透明の色）。提案書の「`fg` の 14%」は採らない。理由: モックアップの 14% は、見本のために CSS で描いた影と 0.5px の黒い縁と組で見えていた。実際のウィンドウでは CSS の影を描かないので、14% だと背景とのコントラスト比が 1.1 前後まで下がる配色があり、視認性（そもそもの困りごと）が戻ってしまう。40% なら全 36 配色で背景と 1.5 以上・バーと 1.4 以上を保てる（今のテストのまま）。
  - **フォーカス中の枠**: メモのウィンドウにフォーカスがある間（`.memo:focus-within`。本文または歯車にフォーカスがあるとき）は、枠を `bg` を強調色 `accent` の方へ 55% 寄せた不透明の色（`--border-focus`、`focusBorderColor`）にする。提案書の「`accent` の 55%」と同じ見え方。全配色で背景と 1.5 以上・バーと 1.4 以上をテストで確かめる。強調色を 100% にしないのは、白黒（ダーク）の強調色が白で、Q-023 で消した「白い枠」と同じ見え方に戻るため。強調色が文字色に近い配色では普段の枠との差が小さいが、そのときも枠は見える（害はない）。
  - **上部のバー**: 高さ 30px。左から、つかめる場所の印（6 点のグリップ）・ショートカットの札（等幅 11px）・知らせ（11px。文字はバーの文字色のままにし、先頭に `accent` の色の点を付ける。強調色の文字はバーとのコントラストが 3:1 に届かない配色（Everforest のライトで 2.94）があり、保存の失敗などの大事な知らせが読みにくくなるため）・右端に線画の歯車（16px、線 1.3px）。アイコンは普段 70% の濃さ、ホバーで 100% と薄い背景（`barFg` の 10%）、押すと 18%、動きは 0.12 秒。本文との境目に 1px の線（`barFg` の 10%）。歯車のキーボードのフォーカスの表示は残す。
  - **設定画面**: 「見た目」「文字」「操作・保存・起動」のまとまりに分け、項目は区切り線の並ぶリストにする。表示モードは 3 つの切り替えボタン（ラジオボタンの組。矢印キーで選べる）、自動起動はスイッチ（`role="switch"` のチェックボックス）、付箋の色は `select` を残し、その下にシンプルな 10 色の丸い色見本（今の表示モードの背景の色。選択中は強調色の輪）を置く。「変更はすぐに保存されます」の一言を添える。設定画面の色は OS のライト・ダークに合わせ、強調色は `themes.json` のティールの `accent`（ライト `#0f766e`・ダーク `#5eead4`）を使う。`settings.json` の形は変えない。
  - **Windows 10 の角: 角丸を 0 にする**。理由: Windows 10 は OS が角を丸めないので、CSS で 8px に丸めると、四角い OS の影と縁の内側に角の透明な隙間ができ、欠けて見える。Windows 11（OS の角が 8px）とそれ以外では 8px のまま。見分け方は WebView2 の `navigator.userAgentData.getHighEntropyValues(['platformVersion'])`（Windows の `platformVersion` の先頭の数が 13 以上なら Windows 11、1〜12（13 より前）なら Windows 10 とみなす。11・12 は今は使われていない値）。取れないときは 8px のまま（今と同じ）。依存は増やさない。実機の確認リストに残す。
- **PR #16 のレビューの指摘への対応**（まとめ役の決定）: E2E の `:focus-within` の色の確認は CI（ubuntu の xvfb・Windows）で通ったのでそのまま残した。設定画面のスイッチの「切」の地を `--s-mute` そのものにし、カード・行のホバーの地と 3:1 以上（WCAG 1.4.11）をテストで確かめるようにした。切り替えボタンの選ばれた方を太字にした。E2E のスイッチの場面で、設定の保存（`autostart`）を待つようにした。Windows 10 の判定の書き方を「1〜12（13 より前）」に、フォーカス中の枠の説明を「本文または歯車にフォーカスがあるとき」に、README の言い方を「強調色に寄った色」にそろえた。
- **反映先**: [01_requirements.md](01_requirements.md) F-001・F-003・F-012・F-013、[basic_design.md](02_design/basic_design.md) 7.4・7.5・10 章、[detailed_design.md](02_design/detailed_design.md) 2.3・4.4、[03_usage.md](03_usage.md) 5.1・5.4、[README.md](../README.md)、[design/2026-12-10_design_proposal.md](design/2026-12-10_design_proposal.md)、[design/mockups/](design/mockups/)（`a_paper.html`・`b_modern.html`・`c_glass.html`）、`index.html`、`src/styles/`、`src/settings/main.ts`、`src/lib/themes.ts`・`settingsWidgets.ts`・`windowCorners.ts`、`tests/`、`e2e/specs/memo.e2e.ts`

## Q-025: gh issue の作成・一覧・コメント・編集をサンドボックスの外で動かす（2026-12-10）

- **相談**: まとめ役（本体のセッション）が pin-memo の GitHub のイシューを作ろうとしたが、サンドボックスの中では `gh` に GitHub の認証が渡らず、作れなかった。サンドボックスの外で動かすコマンド（`sandbox.excludedCommands`）には、今は `gh issue view *` だけがある。
- **回答**（ユーザー）: gh issue を許可する（安全設定を緩める変更への明示の OK）。
- **決定**:
  - `.claude/settings.json` の `sandbox.excludedCommands` に `gh issue create *`・`gh issue list *`・`gh issue comment *`・`gh issue edit *` の 4 つを足す（`gh pr ready *` のすぐあと）。`gh issue view *` は今の場所のまま。
  - `close`・`delete`・`transfer`・`lock` など、取り消しにくい・影響の大きい操作は足さない。`gh issue *` のような広い指定もしない。
  - この 4 つはサンドボックスの守り（書き込み先・通信先の制限）がかからずに動く。イシューの本文は、ファイルから渡すときもプロジェクトの中か自分のスクラッチパッドのファイルを使う。
  - `.claude/strict-settings.json` には `excludedCommands` が無いので変えない。
  - テンプレート（claude-project-template）と dotfiles の雛形にも、同じ 4 つを足す PR を別のワーカーが出す。
- **反映先**: `.claude/settings.json`、[05_safety.md](05_safety.md)（`sync-safety-doc.sh` で作り直し）、[CHANGELOG.md](../CHANGELOG.md)

## Q-026: 画面のスクリーンショットを手元で撮る（2026-12-10）

- **相談**（ユーザーの要望。まとめ役からの依頼）: 「結果が毎回確認できないので、スクショを撮って、どういう感じかをレポートで確認させてほしい」「PR の前に、ワーカーが撮るだけして見せてくれればよい」。ユーザーはスマホで見ることが多く、撮った画像はまとめ役がレポートのページにまとめる。
- **回答/検討**:
  - この PC には Tauri のアプリ本体（WebKitGTK）を動かして撮る道具（tauri-driver）が無く、サンドボックスの中ではディスプレイも使えない。使えるのは headless の chromium（`/usr/bin/chromium` と Playwright の chromium・chrome-headless-shell）。
  - 画面のコードが Tauri に触るのは `src/lib/ipc.ts` の `invoke`・`listen` だけなので、この 2 つのモジュールを Vite の alias で偽物に差し替えれば、画面のコードを変えずにブラウザだけで描ける。
  - サンドボックスの中では chromium 本体（`/usr/bin/chromium`）がプロセスのソケットを作れずに落ちた。Playwright の `chrome-headless-shell` は動いた。
- **決定**:
  - プレビューは `screenshots/preview/` に置く。本番とは別の Vite の設定（`screenshots/preview/vite.config.ts`）で、`@tauri-apps/api/core`・`@tauri-apps/api/event` を偽物（`fakeCore.ts`・`fakeEvent.ts`）に差し替え、`index.html`・`settings.html` をそのまま `screenshots/build/` にビルドする。場面（テーマ・表示モード・文字の色・フォーカス・知らせ）は URL の引数で選ぶ（`scene.ts`）。起動のあとの調整（フォーカスを外す、保存の失敗の知らせを送る）は `sceneHooks.ts` が行う。本番の `vite.config.ts` と `src/` は変えないので、本番のビルドには入らない。
  - 撮るのは `scripts/screenshots.mjs`（`pnpm screenshots`）。Node の標準の機能だけで HTTP サーバーを立て、chromium を `--headless --screenshot` で場面ごとに呼ぶ。新しい npm の依存は入れない。2 倍の解像度で撮り（スマホで見やすく）、ウィンドウの外は透明にする。大きさは `tauri.conf.json` の初期の大きさに合わせる。
  - 出力は `screenshots/out/<場面名>.png` と一覧の `index.json`（名前・説明・ファイル名・ブランチ・コミット）。`--out` で出力先を変えて「前と後」を比べられる。`--only` で一部だけ撮り直すときは、一覧のほかの場面を残す。`screenshots/build/`・`screenshots/out/` は git に入れない。
  - 設定画面は OS のライト・ダークに従う（CSS の `prefers-color-scheme`）ので、ダークは chromium の `--force-dark-mode` で撮る。
  - **限界**: 本物の WebKitGTK・WebView2 ではなく chromium で描くので、フォントや細かい描き方は実機と違うことがある。OS の影・Windows 11 の角の丸め・Windows 10 の四角い角（`data-corners`）は写らない。実機の確認は今までどおり確認リストで行う。
- **反映先**: `screenshots/preview/`、`scripts/screenshots.mjs`、`package.json`（`screenshots`）、`.gitignore`、`tsconfig.json`・`biome.json`（プレビューのコードも型検査・静的検査に入れる）、[development.md](development.md) 3.2、[CHANGELOG.md](../CHANGELOG.md)

## Q-028: ショートカットキーを増やす（常に最前面の切り替え・全画面）。ホットキーで隠したら設定画面も消す（2026-12-10）

- **相談**（ユーザーの要望。まとめ役からの依頼。イシュー #21・#22）: 「ショートカットキーの種類を増やそう。全画面とか、最前面をやる・やめるあたり」「ショートカットキーで隠したら、設定画面も消えるようにしたい」。
- **前の状態**: メモは常に最前面で、切り替えはできなかった（要件 F-002「切り替えはしない」、範囲外に「最前面固定の ON/OFF の切り替え」）。キーは表示・非表示のグローバルホットキーだけ。メモを隠しても、開いていた設定のウィンドウは残っていた。
- **回答/検討**:
  - **全画面か最大化か**: 全画面（F11）にする。理由: (1) ユーザーの言葉が「全画面」。(2) F11 はブラウザ・エクスプローラーなどで「全画面の切り替え」として広く知られている。(3) メモは枠なしのウィンドウで、タイトルバーのダブルクリックや最大化ボタンがないので、最大化を選ぶ利点（タスクバーが見える・OS の操作で戻せる）が小さい。全画面からは同じ F11 で戻せ、表示・非表示のキーでも隠せる。
  - **キーの効く範囲**: 2 つともメモのウィンドウにフォーカスがあるときだけ効く（グローバルにしない）。理由: 目の前のメモに対する操作なので、どこからでも効く必要がない。グローバルにすると、ほかのアプリの F11（ブラウザの全画面）や Ctrl+Alt+T を奪ってしまう。隠れているメモを全画面にしたい場面もない。
  - **既定のキー**: 常に最前面の切り替えは **Ctrl+Alt+T**（Topmost の T）、全画面は **F11**。Windows の標準のショートカットと重ならない。メモの中の文字の操作（Ctrl+A・C・V・X・Z・Y など）とも重ならない。表示・非表示の既定のキー（Win+Shift+E）とも違う。判定は文字ではなく物理キー（`KeyboardEvent.code`）で、修飾キーがちょうどその組み合わせのときだけ（Ctrl+Alt+Shift+T などでは動かない）。注意: AltGr は Ctrl+Alt として届くので、AltGr+T で文字を打つ配列（ルーマニア語など）では文字が入らなくなる。日本語・英語の配列では影響はない。
  - **キーを設定で変えられるようにするか**: 今は変えない（固定）。理由: メモの中だけで効くキーはほかのアプリとぶつからないので、変える必要が小さい。変えられるようにすると、表示・非表示のキーと重ならないかの検証、F11 のように修飾キーのないキーの扱い（今のキーの検証は修飾キーを必須にしている）などが増える。要望があれば、表示・非表示のキーと同じ形で足せる。キーの一覧は設定画面の新しいまとまり「ショートカットキー」に出す（読むだけ）。
  - **最前面の状態を保存するか**: 保存する（`settings.json` の `alwaysOnTop`、既定 `true`）。起動し直しても、外したまま・入れたままになる。古い `settings.json`（この項目がない）は既定の `true`（今までどおり最前面）として読む。設定画面の `update_settings` では変えない（設定画面が古い値を送っても、キーで切り替えた状態を戻さないため。`saveDir`・`windowSize` と同じ扱い）。
  - **全画面の状態を保存するか**: 保存しない（起動すると通常の大きさで中央に出る。F-008 のまま）。全画面の間の大きさは、覚えている大きさ（F-007）に書かない。
  - **最前面の状態の見せ方**（まとめ役の決定）: トレイのメニューにチェック付きの「常に最前面」を足す（押すと切り替わる。キーで切り替えたときもチェックが合う）。メモの上のバーにはアイコンを足さない（ユーザーが「右上の歯車が閉じるボタンに見える」と言って、上のバーからアイコンを外す方向を選んだばかりで、同じ見え方の問題が起きるため。#19 のステータスバーの作業ともぶつかる）。**メモの上での状態の表示は、ステータスバー（Q-027、#19）に載せる予定。#19 のあとで追加する**。そのために、画面から状態を読むコマンド `get_always_on_top` と、切り替わったときの知らせ `always-on-top-changed` を用意しておく。
  - **隠したときの設定のウィンドウ**: 表示・非表示のキー（トレイの左クリック・「表示／隠す」も同じ処理）でメモを隠したら、設定のウィンドウが開いていれば閉じる。もう一度メモを出しても、設定のウィンドウは戻さない（出したいのはメモで、設定まで出てくると邪魔になるため。歯車・トレイからすぐ開き直せる）。隠すのではなく閉じる（破棄する）のは、隠している間の常駐メモリに設定の WebView を残さないため（詳細設計 8.1「設定ウィンドウは開いている間だけメモリを使う」）。設定は変えたその場で保存しているので、閉じても失うものはない。
- **決定**: 上のとおり（まとめ役の確認済み）。
- **反映先**: [01_requirements.md](01_requirements.md) 3 章・F-002・F-009・F-011・F-013・F-017、[basic_design.md](02_design/basic_design.md) 1 章・5 章・7.4・7.5・10 章、[detailed_design.md](02_design/detailed_design.md) 2 章・3.1・3.3・4.2、[03_usage.md](03_usage.md)、[README.md](../README.md)、`crates/core/src/settings.rs`、`src-tauri/src/`（`window.rs`・`tray.rs`・`commands.rs`・`lib.rs`・`state.rs`・`e2e.rs`）、`src/lib/memoShortcuts.ts`・`ipc.ts`・`settings.ts`、`src/memo/`、`src/settings/main.ts`、`src/styles/settings.css`、`tests/`、`e2e/specs/`、`scripts/screenshots.mjs`（設定画面の全体の場面を縦に伸ばした）

## Q-030: ショートカットキーをもっと増やし、キーを変える別のウィンドウを作る（2026-12-11）

- **相談**（ユーザーの要望。まとめ役からの依頼。PR #28 に足す）: 「ショートカットキーは候補が少なすぎる」。まとめ役が候補を出し、ユーザーが次を選んだ（メモの色の順送り・Ctrl+S は選ばれなかったので入れない）。さらに「ショートカットキーは『変更』を押したら別の窓が開くようにしたい。そうしないと、メニューを増やしたら増やしただけ設定画面が長くなってしまう」。
- **選ばれたキー**（メモにフォーカスがあるときだけ効く。既定のキー。Q-028 の 2 つはそのまま）:

  | 操作の ID | 操作 | 既定のキー |
  |---|---|---|
  | `alwaysOnTop` | 常に最前面の切り替え（Q-028） | Ctrl+Alt+T |
  | `fullscreen` | 全画面の切り替え（Q-028） | F11 |
  | `fontLarger` / `fontSmaller` / `fontReset` | 文字を大きく / 小さく / 元の大きさ | Ctrl+= / Ctrl+- / Ctrl+0 |
  | `opacityUp` / `opacityDown` | 透明度を濃く / 薄く（10% ずつ） | Ctrl+Alt+↑ / Ctrl+Alt+↓ |
  | `toggleScheme` | ライト・ダークの切り替え | Ctrl+Shift+L |
  | `insertDate` / `insertTime` | 今日の日付 / 今の時刻を入れる | Ctrl+; / Ctrl+Shift+; |
  | `openSettings` | 設定を開く | Ctrl+, |
  | `hideMemo` | メモを隠す | Esc |

- **回答/検討・決定**（まとめ役の依頼の範囲でワーカーが決めた）:
  - **キーの判定（code か key か）**: 物理キー（`KeyboardEvent.code`）で判定する（Q-028 と同じ。Alt を押すと `key` の文字が変わる配列があるため）。キーの名前は英語配列（US）の刻印で書く（`=`・`-`・`;`・`,` など）。ただし **記号のキーだけは、物理キーで合わなければ、押して出た文字（`key`）でも合わせる（このときは Shift を見ない）**。理由: Ctrl+= は日本語配列では `=` が Shift+`-` の位置にあり、物理キーだけで見ると、刻印の `=` を押しても効かない。両方の配列で確かめた押し方:
    - 英語配列: Ctrl+=（`=` のキー）・Ctrl+-・Ctrl+0・Ctrl+;・Ctrl+Shift+;（`:`）・Ctrl+,。
    - 日本語配列: Ctrl+=（Ctrl+Shift+`-`。出る文字 `=` で合う。`^` のキーでも、英語配列の `=` と同じ位置なので効く）・Ctrl+-・Ctrl+0・Ctrl+;（`;` のキー）・Ctrl+Shift+;（`+` が出るが、物理キーで合う）・Ctrl+,。
    - 物理キーでの一致を先に見るので、日本語配列の Ctrl+Shift+;（出る文字 `+`）は「時刻を入れる」になる（文字で見る「大きく」にはならない）。
  - **日付・時刻の書式**: 日付は `2026-12-11`（`YYYY-MM-DD`）、時刻は `14:05`（24 時間、`HH:MM`、0 で埋める）。PC の時刻（ローカルの時刻）を使う。カーソルの位置に入れ、文字を選んでいれば置き換える。ブラウザの `insertText` の操作で入れるので、元に戻す（Ctrl+Z）で消せる（使えないときは `setRangeText` で入れ、`input` の知らせを出して保存させる）。
  - **文字の大きさ・透明度・表示モード**: キーで変えたら `settings.json` に保存し、`settings-changed` でメモと（開いていれば）設定画面の表示を合わせる。範囲は今の設定の検証のまま: 文字の大きさは 1px ずつ 10〜32px（端では変わらない）、「元の大きさ」は既定の 14px。透明度は 10% ずつ 30〜100%（95% で濃くすると 100%、35% で薄くすると 30% に止める）。ライト・ダークの切り替えは、今メモに出ている配色（「システム」なら OS の配色）の反対を「ライト」か「ダーク」として保存する（「システム」には戻らない。戻すのは設定画面で）。値の計算は core（`apply_step`）で、メモの画面はコマンド `step_setting` を呼ぶだけにした（設定画面と同時に変えても、鍵の中で今の値から計算するので食い違わない）。
  - **キーを変える画面**: 設定画面の「ショートカットキー」は、一覧をやめて 1 行（名前・表示・非表示のキーの表示・「変更…」ボタン）にした。「変更…」で別のウィンドウ「ショートカットキー」（`shortcuts.html`、ラベル `shortcuts`）を開く。1 つだけで、2 回目は前に出す。設定画面と同じく、隠したまま作り（`visible: false`）、最初の描画が終わったらコマンド `shortcuts_ready` で見せる（届かなければ 2 秒で見せる）。#27（Q-029）の設定画面と同じ作り。メモを隠したら（表示・非表示のキー・トレイ・Esc）、設定のウィンドウと同じく閉じる。
  - **表示・非表示のキー（グローバル）の置き場所**: ショートカットキーのウィンドウへ移す（一覧の先頭のまとまり「どこからでも効くキー」）。設定画面からはキーの入力欄を外し、1 行の中に今のキーを見せるだけにした。キーを登録できなかったときの注意は、設定画面の 1 行の下と、ショートカットキーのウィンドウの行の下の両方に出す。保存の形は今のまま `hotkey`（古い設定と合わせるため）。表示・非表示のキーの検証（Ctrl・Alt・Win のどれかが要る、Windows の予約の組み合わせは選べない）も今のまま。
  - **入力モード**: 各行の「変更」を押すと、その行のキーの欄の枠が強調色になり「キーを押してください（Esc でやめる）」と出る。修飾キーだけを押している間は待つ。主キーを押したら、その組み合わせを欄に見せて、すぐに決める（検証に通れば保存、通らなければ注意を出して元のキーのまま。もう一度押し直せる）。Esc でやめると元のまま。欄の外を押す・別の行の「変更」を押す・ウィンドウからフォーカスが外れる、でもやめる。Esc はやめるのに使うので、押して選ぶことはできない（「既定に戻す」で Esc に戻せる）。Tab もフォーカスの移動に使うので選べない。
  - **ほかのキーとぶつかったとき**: **注意を出して決めさせない**（入れ替えはしない）。注意は「Ctrl+Alt+T は『常に最前面の切り替え』で使っています。先にそちらを変えてください」の形。理由: 入れ替えると、押していないほうの操作のキーが黙って変わり、気づきにくい。表示・非表示のキーとメモの中のキーがぶつかるときも同じ（グローバルのキーが先に取ってしまい、メモの中のキーが効かなくなるため）。
  - **選べないキー**（メモの中で効くキー）: 文字入力の基本の操作 Ctrl+A・Ctrl+C・Ctrl+V・Ctrl+X・Ctrl+Z・Ctrl+Y・Ctrl+Shift+Z・Ctrl+Shift+V、カーソルの移動・選択に使う Ctrl（+Shift）+矢印、Windows が使う Alt+F4・Alt+Space。修飾キーなしで選べるのは F1〜F24 と Esc だけ（文字・数字・記号・矢印・スペースは Ctrl か Alt と組み合わせる。Shift だけは F キーとだけ組み合わせられる）。Win キーを含む組み合わせは選べない（OS が先に使うものが多く、ウィンドウに届かないため）。使える主キーは、文字・数字・F1〜F24・スペース・Esc・矢印（↑↓←→）・記号（`=` `-` `;` `,` `.` `/` `'` `[` `]` `\` `` ` ``）。表示・非表示のキー（グローバル）は今までどおり文字・数字・F キー・スペースだけ。
  - **既定に戻す**: 行ごとの「既定に戻す」と、全部を「すべて既定に戻す」。行ごとのとき、既定のキーがほかの操作で使われていればぶつかったときと同じ注意を出して戻さない。「すべて既定に戻す」は、表示・非表示のキーも既定（Win+Shift+E）に戻す。
  - **保存の形**: `settings.json` に `shortcuts` を足す。操作の ID ごとのキーの文字列（例: `"shortcuts": {"alwaysOnTop": "Ctrl+Alt+T", "fontLarger": "Ctrl+=", ...}`）。空の文字列 `""` は「なし」（効くキーがない）。古い `settings.json` は寛容に読む: `shortcuts` が無い・オブジェクトでなければ全部を既定に、知らない ID は捨て、無い ID・壊れた値（読めない・選べないキー）はその ID だけ既定に。そのあと、表示・非表示のキーと、ID の順（上の表の順）に見て前の操作とぶつかるものは「なし」にする（両方とも残すと、どちらが効くか分からないため）。どんな入力でも、結果は検証を通る（プロパティベースのテストで確かめる）。設定画面の `update_settings` では `shortcuts` を変えない（`alwaysOnTop` と同じ。古い値で上書きしないため）。変えるのはコマンド `set_shortcut`・`reset_shortcuts` だけ。
  - **メモの上のバーのキーの札**: 表示・非表示のキーを変えたら、今までどおり `hotkey-status` の知らせで札が変わる（ショートカットキーのウィンドウで変えても同じ処理）。
  - **AltGr の注意**: Q-028 と同じく、AltGr は Ctrl+Alt として届く。日本語・英語の配列では影響はない。
  - **WebView の拡大**: Ctrl+=・Ctrl+-・Ctrl+0 は WebView の拡大・縮小のキーと同じ。Tauri の既定（`zoomHotkeysEnabled: false`）で WebView の拡大は切られており、さらに画面でキーを止める（`preventDefault`）。実機の確認リストに残す。
- **PR #28 の CI（e2e (ubuntu-24.04)）が落ちた原因と直し方**: 「メモで Ctrl+Alt+T を押すと最前面が外れる」の場面で、Linux だけ「最前面が外れない」と落ちた。キーは届いていて、アプリの状態と `settings.json` は切り替わっている。原因は、Linux の Tauri（tao）の `is_always_on_top()` が、ウィンドウマネージャーから届く状態の知らせ（`_NET_WM_STATE_ABOVE`）でしか値を変えないこと。CI の Xvfb にはウィンドウマネージャーがないので、`set_always_on_top(false)` のあとも作ったときの `true` のまま返る。直し方: E2E は、アプリの状態（`get_always_on_top`）と `settings.json` で確かめ、OS のウィンドウの状態（`is_always_on_top`）で確かめるのは Windows だけにした。
- **PR #28 のレビューの指摘への対応**（2026-12-11。まとめ役の判断）:
  - **全画面の印が立ったまま残る**: 全画面の切り替えの向きを、OS の値（`is_fullscreen()`）ではなく自分の印（`AppState.fullscreen`）で決めるようにした。Linux（tao）では、最前面の件（上の CI の件）と同じく、OS の値がウィンドウマネージャーの知らせのあとで変わるので、F11 を速く 2 回押すと読み違えるため。F11 以外（ウィンドウマネージャーのキーなど）で全画面が解けたときは、`Resized` で「印は立っているのに OS は全画面でない」に気づき、1 秒待ってもそのままで、その間に F11 を押していなければ印を下ろす（すぐ下ろさないのは、Linux で全画面にした直後の `Resized` では OS の値がまだ変わっていないことがあるため）。全画面の間は大きさを覚えない、の決まりはそのまま。
  - **押しっぱなしのたびに fsync つきで保存していた**: 文字の大きさ・透明度などのキーは、値の反映（`settings-changed`）はすぐ、`settings.json` への保存は大きさの保存と同じ間引き（最後の変更から 500 ミリ秒で 1 度だけ、メインスレッドではないスレッドで書く）にした。書く前に終了したときは、終了の手順で必ず書く。あわせて、設定の書き込みを鍵で 1 本ずつにし、書く直前の今の値を書くようにした（別のスレッドの書き込みと重なっても、古い値が後に残らない）。
  - **決めた直後に欄が一瞬前のキーに戻る**: 入力モードを抜けてから押したキーを出し、結果が返ったら結果のキー（変えられなかったときは今のキー）で合わせるようにした。
  - **2 秒の保険が作り直したウィンドウを早く見せる**: #27（Q-029）の設定画面の `SettingsReveal` と同じ形（`ShortcutsReveal`）で直した。ウィンドウを作るたびに世代の番号を進め、見せるのはその世代で一度だけ（`shortcuts_ready` か保険の先のほう）。保険のスレッドは自分の世代のときだけ見せる。まだ見せていない（描画中の）ウィンドウは、開き直し（「変更…」をもう一度押すなど）では見せない。開く処理は鍵で 1 本ずつ通し、「変更…」を速く 2 回押しても 2 回作ろうとして失敗しないようにした。
  - **読み上げで「変更」ボタンから今のキーが聞こえない**: 「変更」ボタンに `aria-describedby` で今のキーの欄を結び付けた。
  - **既定の Ctrl+Alt+↑/↓ が OS・ドライバーに取られる環境がある**: 古い Intel のグラフィックドライバー（Windows）は Ctrl+Alt+矢印で画面を回転させ、GNOME では Ctrl+Alt+↑/↓ がワークスペースの切り替え。既定のキーは**変えない**（ユーザーが選んだ組み合わせのため）。README と 03_usage に「効かないときはショートカットキーのウィンドウで変えられる」と書いた。
- **#26（ステータスバー）が develop に入ったあとでやること**: 最前面かどうかの表示（最前面のときにピンの小さな印。押すと切り替え、`title` で説明）をステータスバーに足す。要件の ID を合わせ直す（#26 は新しい ID を使っていないので、F-017 の全画面はそのまま）。
- **反映先**: [01_requirements.md](01_requirements.md) F-002・F-009・F-013・F-017・F-018・F-019、[basic_design.md](02_design/basic_design.md) 5 章・7.2・7.4・7.5・10 章、[detailed_design.md](02_design/detailed_design.md)、[03_usage.md](03_usage.md)、[README.md](../README.md)、`crates/core/src/`（`hotkey.rs`・`shortcuts.rs`・`settings.rs`）、`src-tauri/`、`shortcuts.html`、`src/shortcuts/`、`src/lib/`、`src/memo/`、`src/settings/main.ts`、`src/styles/`、`tests/`、`e2e/specs/`、`screenshots/preview/`・`scripts/screenshots.mjs`

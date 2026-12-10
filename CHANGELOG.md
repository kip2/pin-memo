# 変更履歴

形式は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/) に準拠する。
分類: 追加 / 変更 / 修正 / 削除 / セキュリティ

## [Unreleased]

### 追加

- 2026-12-10: 文字の色を、付箋の色（テーマ）とは別に選べるようにした（F-016、Q-022）。「テーマに合わせる」（既定）・既定の色 10 色・自由な色から選ぶ。テーマに合わせる以外は表示モードにかかわらずその色で表示し、背景とのコントラスト比が 4.5:1 未満なら設定画面に注意を出す。`settings.json` に `fontColor` を足した（古い設定は「テーマに合わせる」として読む）。「自由に選ぶ」は選んだだけでは保存せず、色の選択欄の出発点は今の文字の色にする。
- 2026-12-09: プロジェクトの雛形を作成（claude-project-template の new-project スキル）。
  - ドキュメント: 要件定義・基本設計・詳細設計・使い方・Q&A ログ・安全ルール・変更履歴
  - Claude Code の作業ルール（`CLAUDE.md`）
  - git のブランチ運用（main / develop の保護、`.githooks/`）
- 2026-12-09: 要件定義（F-001〜F-013、非機能要件）と基本設計（構成、技術選定、テスト方針、CI）を作成。
- 2026-12-10: 自動保存の TLA+ 仕様（`spec/AutoSave.tla`・`spec/AutoSave.cfg`）と、tla2tools.jar を版固定・チェックサム確認で取得して TLC を流す `scripts/tlc.sh` を追加。
- 2026-12-10: 詳細設計を作成し、Tauri v2・Vite・TypeScript の雛形を追加。
- 2026-12-10: core（`pin-memo-core`）に設定・原子的な保存・キーの解釈・配置の計算・自動保存の状態・表示の状態・テーマ解決を実装。ユニット・結合・プロパティベース（proptest）・モデルベース（proptest-state-machine）のテストを追加。
- 2026-12-10: 付箋の色（F-015）: シンプルな色 10 色と人気のテーマ 9 つ（全 36 配色、出典とライセンスは `docs/06_themes.md`）。全配色のコントラスト比のテストを追加。
- 2026-12-10: メモウィンドウ（バー・キーの表示・歯車・本文・自動保存）と設定ウィンドウ。Vitest + fast-check のユニット・プロパティ・モデルベースのテストを追加。
- 2026-12-10: Tauri の接続層（書き込みを 1 本ずつ流す保存役、終了時の保存、画面の中央への配置、大きさの記憶、表示・非表示、タスクトレイ、グローバルホットキー、自動起動、保存先の選択、二重起動の防止）と、E2E 用の feature `e2e`。
- 2026-12-10: WebdriverIO + tauri-driver の E2E、StrykerJS の設定（`stryker.config.json`）。
- 2026-12-10: GitHub Actions の CI（`ci.yml`、`ci-ok` にまとめる）・ミューテーション（`mutation.yml`）と cargo-deny の設定（`deny.toml`）。
- 2026-12-10: `docs/03_usage.md` に使い方・開発のしかた・テストの流し方・Windows の実機の確認リストを追加。
- 2026-12-10: 計測の仕組み。環境変数 `PIN_MEMO_PERF=1` で起動すると、起動・ホットキーから表示・書き込みの時間を `perf.log` に書く（`perf_mark` コマンド・`perf-ping` イベント）。Windows で常駐メモリ（WebView2 を含む）と入力中の CPU を計る手順を `docs/03_usage.md` 5.5 に追加。
- 2026-12-10: 依存を足さないベンチマーク（`crates/core/tests/bench.rs`、`--ignored` で流す）。
- 2026-12-10: 要件に性能の計る項目とメモリの項目、基本設計 11 章・詳細設計 8 章に性能とメモリの方針を追加（Q-014）。
- 2026-12-10: リリースのワークフロー（`.github/workflows/release.yml`、Q-020）。タグ `v*` を push すると、タグと版を検査し（`scripts/check-release-version.sh`）、Windows のインストーラー（NSIS、署名なし）と `SHA256SUMS.txt` を作って GitHub Release に載せる。`-` 付きのタグ（`v0.1.0-rc.1` など）はプレリリース、`-` なしは main に含まれるコミットだけの正式リリース。本文は CHANGELOG から作る（`scripts/release-notes.sh`）。配るものの組み立てではキャッシュを使わない。リリースの出し方（Release ができたあとのやり直し、rc でもファイル名と中の版は同じことを含む）を `docs/03_usage.md` 8 章、基本設計 8.6 に追加。
- 2026-12-10: MIT ライセンス（`LICENSE`、`Copyright (c) 2026 kip2`）を追加。`package.json` に `"license": "MIT"`、`src-tauri/tauri.conf.json` に `bundle.licenseFile` を足し、インストーラーにライセンスの画面が出るようにした（Q-021）。
- 2026-12-10: 付箋の色で使った外部のテーマの出典・ライセンス・著作権者をまとめた `THIRD_PARTY_NOTICES.md` を追加（Q-021）。
- 2026-12-10: 開発者向けの入口 `docs/development.md`（開発に必要なツール・セットアップとビルド・テストと CI・ドキュメント一覧・ブランチ運用・Claude Code の起動方法）を追加（Q-021）。

### 変更

- 2026-12-10: README.md を使う人向けに書き直した（主な機能・動作環境・インストール・使い方・設定とデータの保存先・アンインストール・ライセンス）。ビルド・テスト・CI・ドキュメント一覧・ブランチ運用・Claude Code の起動方法は `docs/development.md` に移した。`CLAUDE.md` の進め方 4・6 を、README は使う人向け・開発向けは `docs/development.md` という分け方に合わせて直した（Q-021）。
- 2026-12-10: PR #9 のレビューの指摘で、インストーラーの画面を日本語と英語にし（`bundle.windows.nsis.languages`）、`THIRD_PARTY_NOTICES.md` をインストーラーに入れた（`bundle.resources`）。上流から外れた Osaka Jade の出典をコミット b987526c に固定した（`THIRD_PARTY_NOTICES.md`・`docs/06_themes.md`・`themes.json`。配色の値は変えていない）。README の SHA256 の確かめ方を `SHA256SUMS.txt` と比べる形にした（Q-021）。
- 2026-12-10: README.md を雛形から、今の実装に合わせて書き直した（概要・主な機能・動作環境・セットアップとビルド・使い方・テストと CI を追加、ドキュメント一覧に `docs/06_themes.md` を追加）。`CLAUDE.md` の進め方に、使い方・機能・セットアップ・テストの方法が変わったら README も更新すること、作業の終わりに README の「主な機能」「動作環境」「セットアップとビルド」「使い方」「テスト」が実装と合っているかを見ることを足した（Q-019）。PR #7 のレビューの指摘で、`docs/03_usage.md` 5.3 に core のカバレッジの行を足し、README の clippy の行を 03_usage に揃えた。
- 2026-12-10: PR は Orca のレビュー役がレビューし、ユーザーはレビューのコメントと CI がそろってからマージする決まりを、`CLAUDE.md` 2 章、基本設計 8.5・10 章、`docs/03_usage.md` に追加（Q-016）。
- 2026-12-10: 速度とメモリの改善（Q-014）。
  - 入力のたびに本文全体を読まず、保存するときだけ読む。前に送った中身と同じなら保存の要求を送らない（終了のときは送る）。
  - 起動時の画面の待ち受けをまとめて待つ。自動起動の OS への反映を別スレッドに回す。
  - core の自動保存が本文を `Arc<str>` で共有し、保存のたびに複製しない。
  - Vite でソースマップを出さないことを明示し、modulePreload のポリフィルを外した。
  - TLA+ の仕様に、同じ中身を送らない判定（`Revert`・`sent`・`SentIsLatest`・`NoUnsentInput`）を足した。

### 削除

- 2026-12-10: 使っていない `@tauri-apps/plugin-dialog`（JavaScript 側）を依存から外した（ダイアログは Rust 側から開く）。

### 修正

- 2026-12-10: テーマのレビューの指摘で、Nord をダークだけにし（上流にライトの配色がない）、文字を nord4 に、Osaka Jade の出典を omacom/omarchy に、Kanagawa Lotus のバーの文字を上流どおりに、Everforest Light の accent を blue に直した。Flexoki の帰属表示を追加。

- 2026-12-10: PR #3 のレビューの指摘（Q-017）。起動時の自動起動の反映（別スレッド）と設定の切り替えが重なると、OS と設定が食い違うことがあったのを直した（OS への読み書きを 1 つの鍵で囲み、欲しい値は鍵を取ったあとに今の設定から読む。`src-tauri/src/autostart.rs`）。`save_memo` の本文を `Arc<str>` にする変換を、保存のロックを取る前に行うようにした。設計書とベンチの「保存のたびに複製しない」を「core の中では複製しない（IPC で受け取った本文からの 1 回は残る）」に直し、ベンチを「複製 1 回 対 2 回」で比べるようにした。自動保存の「古い送信の失敗で新しい送信を忘れない」条件のテスト、`perf.log` を計り終えたら消す旨の説明を足し、詳細設計の対応表と Q-014 の章番号を直した。

### セキュリティ

- 2026-12-09: プロジェクト用の安全設定を追加。
  - サンドボックス（書き込みはプロジェクト内のみ、通信は許可したドメインのみ）
  - 権限ルール（パッケージ操作の禁止、通信・依存追加・commit の事前確認）
  - git のフック（main / develop への直接の push・commit を拒否）
- 2026-12-09: サンドボックスの許可ドメインに crates.io・index.crates.io・static.crates.io を追加（Tauri の Rust ライブラリの取得用）。
- 2026-12-10: サンドボックスの外で動かすコマンドに `orca worktree *` と `orca orchestration *` を追加（Orca のワークツリーの作成とワーカーへの指示のため。この 2 つにはサンドボックスの守りがかからない。GUI 操作などほかの orca のコマンドは足さない）。
- 2026-12-10: 権限ルールの確認から `Bash(git commit *)` を外した（git の履歴から元に戻せるため。ユーザーの決定、Q-018）。`CLAUDE.md` の事前確認の対象を git の push・PR の作成にした。main / develop での commit は、これまでどおり安全フックと `.githooks/` で止める（ほかのチェックアウトを `git -C` や `cd` で指した commit は `.githooks/` が止める。`docs/05_safety.md` 6 章に限界として記載）。
- 2026-12-10: サンドボックスの外で動かすコマンドに `gh issue create *`・`gh issue list *`・`gh issue comment *`・`gh issue edit *` を追加（サンドボックスの中では `gh` に GitHub の認証が渡らず、イシューを作れないため。この 4 つにはサンドボックスの守りがかからない。`close`・`delete`・`transfer`・`lock` などは足さない。ユーザーの明示の OK 済み、Q-025）。

# 変更履歴

形式は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/) に準拠する。
分類: 追加 / 変更 / 修正 / 削除 / セキュリティ

## [Unreleased]

### 追加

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

### 変更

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

### セキュリティ

- 2026-12-09: プロジェクト用の安全設定を追加。
  - サンドボックス（書き込みはプロジェクト内のみ、通信は許可したドメインのみ）
  - 権限ルール（パッケージ操作の禁止、通信・依存追加・commit の事前確認）
  - git のフック（main / develop への直接の push・commit を拒否）
- 2026-12-09: サンドボックスの許可ドメインに crates.io・index.crates.io・static.crates.io を追加（Tauri の Rust ライブラリの取得用）。
- 2026-12-10: サンドボックスの外で動かすコマンドに `orca worktree *` と `orca orchestration *` を追加（Orca のワークツリーの作成とワーカーへの指示のため。この 2 つにはサンドボックスの守りがかからない。GUI 操作などほかの orca のコマンドは足さない）。

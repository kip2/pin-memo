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

### セキュリティ

- 2026-12-09: プロジェクト用の安全設定を追加。
  - サンドボックス（書き込みはプロジェクト内のみ、通信は許可したドメインのみ）
  - 権限ルール（パッケージ操作の禁止、通信・依存追加・commit の事前確認）
  - git のフック（main / develop への直接の push・commit を拒否）
- 2026-12-09: サンドボックスの許可ドメインに crates.io・index.crates.io・static.crates.io を追加（Tauri の Rust ライブラリの取得用）。
- 2026-12-10: サンドボックスの外で動かすコマンドに `orca worktree *` と `orca orchestration *` を追加（Orca のワークツリーの作成とワーカーへの指示のため。この 2 つにはサンドボックスの守りがかからない。GUI 操作などほかの orca のコマンドは足さない）。

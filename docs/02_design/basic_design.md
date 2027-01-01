# 基本設計書

| 項目 | 内容 |
|---|---|
| 版 | 0.2 |
| 最終更新 | 2026-12-09 |
| 対応する要件 | [01_requirements.md](../01_requirements.md) |

## 目次

本文は、章ごと（8 章の一部は節ごと）のファイルに分けてある。

章や節を足すときは、ファイル名を必ず小文字の `basic_` で始め（例: `basic_12_〜.md`）、下の表に足す。`.github/merge-gate.json` の `protect` が `docs/02_design/basic_` で始まるパスを守っているため、ほかの名前にすると守りから外れる。

| 章・節 | 中の節 |
|---|---|
| [1. システム概要](basic_01_overview.md) | — |
| [2. 全体構成](basic_02_architecture.md) | — |
| [3. 技術選定](basic_03_tech.md) | — |
| [4. 外部インターフェース](basic_04_interfaces.md) | — |
| [5. 機能一覧（要件との対応）](basic_05_features.md) | — |
| [6. セキュリティ方針](basic_06_security.md) | — |
| [7. テスト方針](basic_07_testing.md) | 7.1 テストの種類、7.2 プロパティベーステストで確かめる性質、7.3 モデルベーステストで確かめること、7.4 E2E の場面、7.5 自動テストで確かめきれないもの（実機の確認リスト）、7.6 TLA+ で確かめること |
| [8. CI（GitHub Actions）](basic_08_ci.md) | 8.1 ワークフロー、8.2 ci.yml の仕事、8.3 CI の安全の決まり、8.4 必須のチェックを有効にする順番 |
| [8.5 PR のレビュー](basic_08_5_review.md) | — |
| [8.6 リリース（release.yml、Q-020）](basic_08_6_release.md) | — |
| [8.7 テストの結果の比べとマージの関門（Q-038）](basic_08_7_merge_gate.md) | — |
| [9. 開発環境で要るもの](basic_09_environment.md) | — |
| [10. 設計上の決定事項](basic_10_decisions.md) | — |
| [11. 性能とメモリの方針](basic_11_performance.md) | — |

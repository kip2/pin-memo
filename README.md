# pin-memo

Windows でも使える Tauri 製のメモツール。Notey のような付箋風のメモで、ウィンドウを常に最前面に固定したまま動かせる。
メモは 1 枚だけ、プレーンテキストで、入力が止まると自動で保存する。

## 主な機能

要件（[docs/01_requirements.md](docs/01_requirements.md) の F-001〜F-015）はすべて実装済み。Windows の実機での確認は未了（確認リストは [docs/03_usage.md](docs/03_usage.md) 5.4）。

- 付箋風の枠なしウィンドウ（1 枚だけ）を、常に最前面に表示する
- 上部のバーをつかんでドラッグで移動、端をドラッグで大きさを変更（大きさは記憶する）
- 起動するたびに、マウスのある画面の中央に表示する（位置は記憶しない）
- 自動保存: 入力が止まって 0.5 秒で保存。隠す・終了のときはすぐ保存する
- 保存先を設定で変えられる（例: OneDrive のフォルダ）
- グローバルホットキーで表示・非表示（既定は **Win+Shift+E**。設定で変更可）。キーはバーにいつも表示する
- タスクトレイのアイコン（左クリックで表示・非表示、右クリックで「表示／隠す」「設定を開く」「終了」）
- 設定ウィンドウ（バーの歯車から開く）: 付箋の色（シンプルな色 10 色と人気のテーマ 9 つ）、表示モード（システムに合わせる・ライト・ダーク）、ホットキー、保存先、文字の大きさ、フォント、透明度、Windows の起動時に起動するか
- 二重起動の防止（2 つ目を起動すると、今のメモが前に出る）

## 動作環境

- 対象 OS: **Windows**（配布はインストーラー（NSIS）。CI は `windows-2025` で組み立て・テスト・E2E を流す）
- 開発・CI では Linux（`ubuntu-24.04`）でも組み立て・テスト・E2E を流している

開発に必要なツール（版はリポジトリの設定から）:

| ツール | 版 | 出どころ |
|---|---|---|
| Rust | 1.80 以上（CI は stable） | `Cargo.toml` の `rust-version` |
| Node.js | 24 以上 | CI の `NODE_VERSION` |
| pnpm | 12（12.15.0） | `package.json` の `packageManager` |
| Tauri | v2 | `src-tauri/Cargo.toml`、`@tauri-apps/cli` |
| webkit2gtk-4.1 など（Linux だけ） | — | CI の `TAURI_LINUX_DEPS` |
| Java 11 以上（TLA+ の検査だけ） | CI は 21 | [docs/03_usage.md](docs/03_usage.md) 7 章 |
| WebKitWebDriver（Linux）・tauri-driver（E2E だけ） | tauri-driver 2.1.0（CI） | CI の `TAURI_DRIVER_VERSION` |

前提ソフトウェアの一覧と確認コマンドは [docs/03_usage.md](docs/03_usage.md) 3 章を参照。

## セットアップとビルド

```bash
pnpm install                                          # 依存を入れる（Rust の依存は初回の cargo build で取得する）
pnpm tauri dev                                        # 開発モードで起動（画面の変更をすぐ反映）
pnpm tauri build                                      # リリースビルド（Windows では NSIS のインストーラー）
pnpm tauri build --debug --no-bundle --features e2e   # E2E 用の組み立て（テスト用のコマンド入り。配らない）
```

- ワークスペースなので、成果物は直下の `target/` にできる（インストーラーは `target/release/bundle/nsis/`）。
- サンドボックスの中で cargo や pnpm が書き込みに失敗するときの対処は [docs/03_usage.md](docs/03_usage.md) 4 章を参照。
- アプリは秘密情報を使わないので、`.env` は要らない。

## 使い方

- 表示・非表示: **Win+Shift+E**（既定）、またはタスクトレイのアイコンを左クリック
- 移動: 上のバーをドラッグ。大きさ: 端をドラッグ
- 設定: バーの歯車、またはトレイの右クリック →「設定を開く」（変えるとすぐ保存・反映される）
- 終了: トレイの右クリック →「終了」（メモウィンドウに閉じるボタンはない）
- 保存先の既定: `%APPDATA%\com.pinmemo.app\memo.txt`（設定は同じフォルダの `settings.json`）

詳しくは [docs/03_usage.md](docs/03_usage.md) を参照。

## テスト

| 種類 | 対象・道具 | コマンド |
|---|---|---|
| Rust のユニット・結合・プロパティベース・モデルベース | core と接続層。proptest、proptest-state-machine | `cargo test --workspace` |
| Rust の書式・静的検査 | rustfmt、clippy | `cargo fmt --all --check`、`cargo clippy --workspace --all-targets -- -D warnings`（`-p pin-memo --features e2e` も） |
| 画面のユニット・プロパティベース・モデルベース | Vitest、fast-check | `pnpm test` |
| 画面のカバレッジ（行 80% 以上） | Vitest（v8） | `pnpm test:coverage` |
| core のカバレッジ（行 80% 以上） | cargo-llvm-cov | `cargo llvm-cov -p pin-memo-core --fail-under-lines 80` |
| TypeScript の型検査・書式・静的検査 | tsc、Biome | `pnpm typecheck`、`pnpm lint` |
| E2E | WebdriverIO、tauri-driver | E2E 用の組み立てのあと `pnpm test:e2e`（画面のない Linux では `xvfb-run pnpm test:e2e`） |
| ミューテーション（画面側） | StrykerJS | `pnpm mutation` |
| ミューテーション（core） | cargo-mutants | `cargo mutants -p pin-memo-core` |
| 形式検証（自動保存） | TLA+（TLC）、`spec/AutoSave.tla` | `scripts/tlc.sh` |
| ベンチマーク（core の書き込みと自動保存） | 依存なし | `cargo test --release -p pin-memo-core --test bench -- --ignored --nocapture` |

詳しい流し方は [docs/03_usage.md](docs/03_usage.md) 5.3・7 章を参照。

### CI（GitHub Actions）

- `ci.yml`（develop・main への PR と push）: `lint`、`test-rust`（Linux・Windows）、`test-frontend`、`coverage`、`e2e`（Linux・Windows）、`audit`（cargo-deny、`pnpm audit --prod`）、`secrets`（gitleaks で全履歴）、`tla`、`build-windows`（インストーラーを作って成果物に残す）。すべての結果を `ci-ok` にまとめる。
- `mutation.yml`（週 1 回と手動）: cargo-mutants（core）と StrykerJS。結果を成果物に残す。

## ドキュメント一覧

| ドキュメント | 内容 |
|---|---|
| [docs/01_requirements.md](docs/01_requirements.md) | 要件定義（何を作るか・なぜ作るか） |
| [docs/02_design/basic_design.md](docs/02_design/basic_design.md) | 基本設計（全体構成・技術選定） |
| [docs/02_design/detailed_design.md](docs/02_design/detailed_design.md) | 詳細設計（モジュール・データ・処理の流れ） |
| [docs/03_usage.md](docs/03_usage.md) | 使い方（セットアップ・起動・運用） |
| [docs/04_qa_log.md](docs/04_qa_log.md) | Q&A ログ（相談内容と決定事項） |
| [docs/05_safety.md](docs/05_safety.md) | 安全ルールとサンドボックス |
| [docs/06_themes.md](docs/06_themes.md) | 付箋の色（テーマ）の出典とライセンス |
| [CHANGELOG.md](CHANGELOG.md) | 変更履歴 |
| [CLAUDE.md](CLAUDE.md) | Claude Code 向けの作業ルール |

## ブランチ運用

`main` と `develop` には直接変更せず、`develop` から作業ブランチ（`feature/〜`、`fix/〜`、`docs/〜`）を切って、`develop` への PR で取り込む。

## Claude Code の起動方法（安全モード）

```bash
./scripts/claude-safe.sh
```

詳しくは [docs/05_safety.md](docs/05_safety.md) を参照。

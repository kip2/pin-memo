# 開発に参加する人へ

pin-memo の開発者向けの入口。使う人向けの説明は [README.md](../README.md) にある。

| 項目 | 内容 |
|---|---|
| 最終更新 | 2026-12-10 |
| 構成 | Tauri v2（Rust）＋ Vite・TypeScript。Rust はワークスペース（`crates/core` の `pin-memo-core` と、`src-tauri` の接続層） |
| ライセンス | MIT（[LICENSE](../LICENSE)） |

## 1. 開発に必要なツール

版はリポジトリの設定から。

| ツール | 版 | 出どころ |
|---|---|---|
| Rust | 1.80 以上（CI は stable） | `Cargo.toml` の `rust-version` |
| Node.js | 24 以上 | CI の `NODE_VERSION` |
| pnpm | 12（12.15.0） | `package.json` の `packageManager` |
| Tauri | v2 | `src-tauri/Cargo.toml`、`@tauri-apps/cli` |
| webkit2gtk-4.1 など（Linux だけ） | — | CI の `TAURI_LINUX_DEPS` |
| Java 11 以上（TLA+ の検査だけ） | CI は 21 | [03_usage.md](03_usage.md) 7 章 |
| WebKitWebDriver（Linux）・tauri-driver（E2E だけ） | tauri-driver 2.1.0（CI） | CI の `TAURI_DRIVER_VERSION` |
| cargo-about（第三者のライセンスの一覧を作るときだけ） | 0.9.3 | CI の `CARGO_ABOUT_VERSION`、`scripts/gen-third-party-licenses.sh` |

- 対象 OS は Windows（配布は NSIS のインストーラー）。開発・CI では Linux（`ubuntu-24.04`）でも組み立て・テスト・E2E を流している。
- 前提ソフトウェアの一覧（Claude Code・サンドボックスまわりを含む）と確認コマンドは [03_usage.md](03_usage.md) 3 章。

## 2. セットアップとビルド

```bash
pnpm install                                          # 依存を入れる（Rust の依存は初回の cargo build で取得する）
pnpm tauri dev                                        # 開発モードで起動（画面の変更をすぐ反映）
pnpm tauri build                                      # リリースビルド（Windows では NSIS のインストーラー）
pnpm tauri build --debug --no-bundle --features e2e   # E2E 用の組み立て（テスト用のコマンド入り。配らない）
```

- ワークスペースなので、成果物は直下の `target/` にできる（インストーラーは `target/release/bundle/nsis/`）。
- インストーラーには `LICENSE` が入り、ライセンスの画面が出る（`src-tauri/tauri.conf.json` の `bundle.licenseFile`）。`THIRD_PARTY_NOTICES.md`（テーマの出典とライセンスの本文）と `THIRD_PARTY_LICENSES.md`（依存のライセンスの一覧）もインストール先に入る（`bundle.resources`）。画面は日本語と英語（`bundle.windows.nsis.languages`）。

### 2.1 第三者のライセンスの一覧（THIRD_PARTY_LICENSES.md）

インストーラーで配る物に組み込まれる依存（Rust の crate と、画面に同梱される npm の `dependencies`）のライセンスの本文の一覧。`scripts/gen-third-party-licenses.sh` が作り、git に入れる（手で編集しない。Q-033）。

```bash
pnpm install                                          # npm の側の一覧に要る
bash scripts/gen-third-party-licenses.sh              # THIRD_PARTY_LICENSES.md を作り直す
bash scripts/gen-third-party-licenses.sh --check      # 最新かを確かめるだけ（CI の audit と release.yml の verify）
```

- Rust の側は cargo-about（設定 `about.toml`、テンプレート `about.hbs`）で作る。許可するライセンスは `deny.toml` の許可リストと同じにする（片方だけ変えない）。数えるのは Windows（`x86_64-pc-windows-msvc`）に入る crate だけで、dev-dependencies は外す。各 crate の crates.io の URL を載せる（MPL-2.0 の crate のソースの入手先を示すため）。
- npm の側は `pnpm licenses list --prod --json` と、各パッケージの LICENSE ファイルから作る。パッケージの `external/` に同梱された別のプログラム（`@tauri-apps/api` の tslib）の先頭の著作権表示も載せる。同じパッケージが複数の版で入っていれば版ごとに 1 件にする。LICENSE のファイル名は大文字・小文字を問わない（LICENSE・License.md など）。LICENSE か同梱のプログラムの表示が見つからなければ失敗する。
- 並びと文字の扱いを手元と CI でそろえるため、スクリプトは `LC_ALL=C` で動く。行末の空白と空行の連続はそろえる（ライセンスの本文の中の空行の連続も 1 つになる）。
- **依存（`Cargo.lock`・`pnpm-lock.yaml`）を変えたら、作り直してコミットする。** 古いままだと CI の `audit` が落ち、タグを打っても `release.yml` の `verify` で止まる。
- Vim モード（実験。Q-036）の `@replit/codemirror-vim` の版を上げたら、リポジトリの直下の `vim_keys.json`（Vim の既定のキーの表。core がメモのキーとのぶつかりを調べるのに使う）も合わせる。食い違うと `tests/vimKeys.test.ts` が落ちる。npm の依存の版は固定し、公開から 2 週間以上たったものを選ぶ。
- cargo-about は版 0.9.3 に固定する（版が違うと出力が変わりうるため。スクリプトが版を確かめる）。手元に入れるなら `cargo install --locked cargo-about@0.9.3`、または CI と同じく公式のリリースのバイナリ（`cargo-about-0.9.3-x86_64-unknown-linux-musl.tar.gz`）を SHA-256 を確かめて使う。手元に無ければ、CI の `audit` の結果で確かめてもよい。
- サンドボックスの中で cargo や pnpm が書き込みに失敗するときの対処は [03_usage.md](03_usage.md) 4 章。
- アプリは秘密情報を使わないので、`.env` は要らない。
- リリース（タグ `v*` の push で GitHub Release にインストーラーと `SHA256SUMS.txt` を載せる。`.github/workflows/release.yml`）の出し方は [03_usage.md](03_usage.md) 8 章を参照。

## 3. テスト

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

- 詳しい流し方は [03_usage.md](03_usage.md) 5.3・7 章。Windows の実機の確認リストは 5.4、速さとメモリの計り方は 5.5。

### 3.1 CI（GitHub Actions）

- `ci.yml`（develop・main・まとめ用ブランチ `batch/〜` への PR と、develop・main への push）: `lint`、`test-rust`（Linux・Windows）、`test-frontend`、`coverage`、`e2e`（Linux・Windows）、`audit`（cargo-deny、`pnpm audit --prod`、`THIRD_PARTY_LICENSES.md` が最新か）、`secrets`（gitleaks で全履歴）、`tla`、`build-windows`（インストーラーを作って成果物に残す）、`docs`（Q&A の一覧 `docs/04_qa_log.md` が `docs/qa/` と合っているか。`bash scripts/gen-qa-index.sh --check`）。すべての結果を `ci-ok` にまとめる。
  - PR では、ほかに `results-base`・`results-head`・`results-compare`・`results-kept` が動き、画面のテストの結果を向き先の版と比べる。テストか網羅率が減ると `results-kept` が飛ばされる（CI は成功のまま）。何が減ったかは、`results-compare` のまとめに出る（[基本設計 8.7](02_design/basic_08_7_merge_gate.md)）。
  - 手元で測れるかを確かめるには `bash .github/ci/results.sh measure <リポジトリの外の新しいフォルダ>`（相対パスは、流した場所から数える。中の `tests.xml`・`lcov.info`・`root`・`status` は上書きする）。フォルダの `status` が `ok` なら測れている。
  - CI の仕事の名前を変えたら、`.github/merge-gate.json` の `stages` も直す。
- `mutation.yml`（週 1 回と手動）: cargo-mutants（core）と StrykerJS。結果を成果物に残す。
- `release.yml`（タグ `v*` の push）: タグと版・`THIRD_PARTY_LICENSES.md` が最新かの検査（`verify`）、Windows のインストーラーと `SHA256SUMS.txt` の組み立て（`build-windows`）、GitHub Release への公開（`release`）。手順は [03_usage.md](03_usage.md) 8 章。

### 3.2 画面のスクリーンショットを撮る

PR を出す前に、画面の見た目を画像で確かめるための仕組み（開発用。配るアプリには入れない。Q-026）。

```bash
pnpm screenshots                                      # screenshots/out/ に撮る（node scripts/screenshots.mjs）
node scripts/screenshots.mjs --out screenshots/out/before # 出力先を変える（「前と後」を比べるとき。screenshots/out/ の下にする）
node scripts/screenshots.mjs --only memo-teal         # 名前に memo-teal を含む場面だけ撮り直す
node scripts/screenshots.mjs --skip-build             # ビルドを飛ばして撮る
```

- 仕組み: プレビュー（`screenshots/preview/`）を、本番とは別の Vite の設定（`screenshots/preview/vite.config.ts`）で `screenshots/build/` に静的にビルドする。この設定は `@tauri-apps/api/core`・`@tauri-apps/api/event`・`@tauri-apps/api/app` を偽物（`fakeCore.ts`・`fakeEvent.ts`・`fakeApp.ts`。版は `package.json` のもの）に差し替え、見本の設定とメモを返す。スクリプトは小さな HTTP サーバーを立て、headless の chromium で場面ごとにページを開いて PNG を撮る。本番のビルド（`pnpm build`・`dist/`）には偽物は入らない。
- 撮る場面は `scripts/screenshots.mjs` の `SCENES` にある（メモの色 4 つ×ライト・ダーク、人気のテーマ 3 つ、入力中、常に最前面がオフ（ステータスバーのピンが薄い線。ライト・ダーク。Q-028。ほかのメモの場面はオンでピンが塗りつぶし）、知らせ、文字の色、ステータスバーの「保存中…」・読み込めなかったとき・キーの知らせと保存の状態を並べたとき（いちばん狭い幅も）、いちばん狭い幅、長い本文（100 行）の先頭・最後まで、設定のライト・ダーク、設定で文字の色を選んでからメモの色を変えたあと、ショートカットキーのウィンドウ（ふつう・入力モード・修飾キーを押している途中・ぶつかったときの注意 × ライト・ダーク。Q-030））。長い本文の場面（`scrollbars: true`）は、スクロールバーを隠さずに撮る。PNG は 2 倍の解像度で、ウィンドウの外（角丸の外）は透明。大きさは `src-tauri/tauri.conf.json` の初期の大きさ（メモ 320×240、設定 560×600。ショートカットキーのウィンドウは一覧が入るよう 560×800 で撮る。初期は 560×640）。
- 出力先には `<場面名>.png` と、場面の一覧（名前・説明・ファイル名、撮ったブランチ・コミット）の `index.json` ができる。撮った画像は git に入れない。`.gitignore` で `screenshots/` の中は仕組みの本体の `screenshots/preview/` のほかを全部無視している（`build/`・`out/`、前と後を比べるときの `before*/`・`after*/` など。Q-031）。出力先を変えるときも `screenshots/out/` の下にすると、片付けのときに `screenshots/out/` を 1 つ消せば済む。
- 場面の引数（プレビューの URL の引数）: `theme`（テーマの ID）、`appearance`（`system`・`light`・`dark`）、`fontColor`（`theme` か `#rrggbb`）、`fontSize`、`text`（本文）、`lines`（本文を n 行の見本にする）、`focus`（`1`・`0`）、`notice`（`none`・`hotkey`・`load`・`save`）、`type`（`1` なら起動のあと打ったことにする）、`save`（`hang` なら保存の要求に返事をせず「保存中…」のまま）、`scroll`（`top`・`end`）、`onTop`（`1`・`0`。常に最前面か。既定は `1`）、`capture`（ショートカットキーのウィンドウで入力モードにする行の ID。例 `fontLarger`）、`press`（そのとき押すキー。例 `Ctrl+Alt+T`。修飾キーだけなら `Ctrl+Alt+`）、`steps`（設定画面で起動のあとに行う操作。カンマ区切りで `font:<値>`・`theme:<ID>`・`mode:<モード>`。偽の `update_settings` は本物と同じく `settings-changed` を送り返すので、保存のあとの再描画まで写る。Q-029）。設定画面のダークは chromium の `--force-dark-mode` で OS のダークの代わりにする。
- chromium は環境変数 `PIN_MEMO_CHROMIUM` で指定できる。無ければ Playwright の `chrome-headless-shell`、Playwright の chromium、`/usr/bin/chromium` の順に探す。Claude Code のサンドボックスの中では、chromium 本体は起動の仕組み（プロセスのソケット）が止められて落ちるので、`chrome-headless-shell` を使う。
- **限界**: 本物の WebKitGTK（Linux）・WebView2（Windows）ではなく chromium で描くので、フォント・文字の太さ・角の描き方など細かいところは実機と違うことがある。OS の影やウィンドウの角（Windows 11 の丸め）も写らない。実機での確認は [03_usage.md](03_usage.md) 5.4 の確認リストで行う。

## 4. ドキュメント一覧

| ドキュメント | 内容 |
|---|---|
| [README.md](../README.md) | 使う人向けの説明（機能・インストール・使い方） |
| [01_requirements.md](01_requirements.md) | 要件定義（何を作るか・なぜ作るか） |
| [02_design/basic_design.md](02_design/basic_design.md) | 基本設計（全体構成・技術選定）の目次。本文は同じフォルダの `basic_〜.md` に、章・節ごとに分けてある |
| [02_design/detailed_design.md](02_design/detailed_design.md) | 詳細設計（モジュール・データ・処理の流れ） |
| [03_usage.md](03_usage.md) | 使い方（セットアップ・起動・テストの流し方・運用） |
| [04_qa_log.md](04_qa_log.md) | Q&A ログの一覧（`scripts/gen-qa-index.sh` で作る。手で編集しない） |
| [qa/](qa/) | Q&A ログの本体（相談内容と決定事項。1 件 1 ファイル） |
| [05_safety.md](05_safety.md) | 安全ルールとサンドボックス |
| [06_themes.md](06_themes.md) | メモの色（テーマ）の配色の出典 |
| [CHANGELOG.md](../CHANGELOG.md) | 変更履歴（リリースした版） |
| [changes/](../changes/) | 未リリースの変更履歴（PR ごとに 1 ファイル。リリースのときに `scripts/collect-changes.sh` で CHANGELOG へまとめる） |
| [CLAUDE.md](../CLAUDE.md) | Claude Code 向けの作業ルール |
| [LICENSE](../LICENSE) | pin-memo のライセンス（MIT） |
| [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) | 外部のテーマの出典・ライセンス・著作権者とライセンスの本文（インストール先にも入る） |
| [THIRD_PARTY_LICENSES.md](../THIRD_PARTY_LICENSES.md) | 依存（Rust の crate・npm のパッケージ）のライセンスの本文の一覧（`scripts/gen-third-party-licenses.sh` で作る。インストール先にも入る） |

## 5. ブランチ運用

`main` と `develop` には直接変更せず、`develop` から作業ブランチ（`feature/〜`、`fix/〜`、`docs/〜`）を切って、`develop` への PR で取り込む。`develop` への PR は、マージの関門を全部通り、レビューの「直すべき」が 0 なら Claude がマージしてよい。CI・安全設定・`.github/merge-gate.json` の `protect` の場所を変える PR、テストが減った PR などと、`main` への PR は、人がマージする。PR のレビューとマージの流れは [CLAUDE.md](../CLAUDE.md) 2 章と [03_usage.md](03_usage.md) 2 章。

並行する作業が 2 つ以上あるときは、まとめ用ブランチ `batch/<名前>` を develop から切り、各作業の PR を batch へ向ける。CI が通り、レビューで直すべき指摘がない PR は Claude が batch へマージしてよい。最後に `batch/<名前>` → `develop` の PR を 1 つ作る。この PR のマージは、上の `develop` への PR と同じ決まりに従う（詳しくは [CLAUDE.md](../CLAUDE.md) の「まとめ用ブランチ」）。

```bash
git switch -c batch/<名前> origin/develop
git push -u origin batch/<名前>
git switch -c feature/<内容> batch/<名前>   # 各作業
gh pr create --base batch/<名前> --fill
```

### 記録の書き方（Q&A ログ・変更履歴）

並行する PR が同じファイルに書き足してぶつからないように、記録は 1 件 1 ファイルにする（Q-031）。

| 記録 | 書く場所 | まとめ方 |
|---|---|---|
| Q&A ログ | `docs/qa/Q-XXX.md`（1 件 1 ファイル） | `bash scripts/gen-qa-index.sh` で一覧 `docs/04_qa_log.md` を作り直してコミットする。CI（`ci.yml` の `docs`）が `--check` で一覧が最新かを確かめる。一覧は `.gitattributes` で `merge=union` にしてあり、手元の merge では両方の行が残ってぶつからない。並びがずれたり行が重なったりしうるので、取り込んだあともスクリプトで作り直す |
| 変更履歴 | `changes/<ブランチ名の / を - にしたもの>.md`（PR ごとに 1 ファイル） | リリースのときに `bash scripts/collect-changes.sh <版>` で `CHANGELOG.md` へまとめる（かけらは消える）。`--preview` で未リリースの変更を見られる。まとめる前のタグ（rc など）でも、Release の本文は `scripts/release-notes.sh` が `changes/` から作る |

## 6. Claude Code の起動方法（安全モード）

```bash
./scripts/claude-safe.sh
```

詳しくは [05_safety.md](05_safety.md)。

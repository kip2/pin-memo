## 8. CI（GitHub Actions）

8.5〜8.7 は別のファイルにある: [8.5 PR のレビュー](basic_08_5_review.md)、[8.6 リリース](basic_08_6_release.md)、[8.7 テストの結果の比べとマージの関門](basic_08_7_merge_gate.md)。

### 8.1 ワークフロー

| ファイル | いつ動くか | 中身 |
|---|---|---|
| `ci.yml` | develop / main / まとめ用ブランチ `batch/〜` への PR、develop / main への push | 下の 8.2 の仕事をすべて行う |
| `mutation.yml` | 週 1 回、手動 | cargo-mutants と StrykerJS。結果を成果物として残す（初めは数値の下限を設けず、様子を見て決める） |
| `release.yml` | タグ `v*` の push だけ | タグと版を検査し、Windows のインストーラーを作って GitHub Release に載せる（8.6） |

### 8.2 ci.yml の仕事

| 仕事 | 動く OS | 中身 | 落ちる条件 |
|---|---|---|---|
| lint | Linux | `cargo fmt --check`、`cargo clippy -D warnings`、`tsc --noEmit`、Biome | 1 つでも指摘がある |
| test-rust | Windows、Linux | ユニット・結合・プロパティベース・モデルベース | テストの失敗 |
| test-frontend | Linux | Vitest（ユニット・プロパティベース・モデルベース） | テストの失敗 |
| coverage | Linux | cargo-llvm-cov（core）、Vitest の v8 カバレッジ | 行のカバレッジが下限（初めは 80%）を下回る |
| e2e | Windows、Linux | アプリを組み立てて、WebdriverIO ＋ tauri-driver で 7.4 を流す。Linux は xvfb の上で動かす。Windows の msedgedriver は WebView2 の版に合わせる（8.3。Q-039） | 場面の失敗 |
| audit | Linux | cargo-deny（脆弱性・ライセンス・取得元）、`pnpm audit --prod`、`THIRD_PARTY_LICENSES.md` が依存と合っているか（cargo-about。Q-033） | 既知の脆弱性がある・許可していないライセンスがある・ライセンスの一覧が古い |
| secrets | Linux | gitleaks（全履歴） | 秘密情報らしきものがある |
| tla | Linux | TLC で `spec/` の仕様を調べる（tla2tools.jar は版を固定し、チェックサムを確かめて取得） | 不変条件・性質が破れる |
| build-windows | Windows | `tauri build` で Windows のインストーラー（NSIS）を作り、成果物として残す | 組み立ての失敗 |
| docs | Linux | Q&A の一覧 `docs/04_qa_log.md` が `docs/qa/` の記録と合っているか（`bash scripts/gen-qa-index.sh --check`。Q-031） | 一覧が古い・記録の 1 行目の形が違う |
| ci-ok | Linux | 上のすべてが成功したかをまとめる | どれかが失敗 |
| results-base・results-head・results-compare・results-kept | Linux | PR のときだけ、画面のテストの結果を向き先の版と比べる（8.7） | 減っても落ちない（results-kept が飛ばされる） |

- **ci-ok** を、develop と main の ruleset の「必須のチェック」にする。仕事の名前が増えても、ruleset を直さずに済む。
- インストーラーは署名しない。実機で開くと SmartScreen の警告が出る（個人用なので受け入れる）。
- インストーラー（NSIS）の画面は日本語と英語（`bundle.windows.nsis.languages`。Windows の表示言語に合わせ、どちらでもなければ日本語）。インストーラーには `LICENSE`（ライセンスの画面）と、`THIRD_PARTY_NOTICES.md`（テーマの出典とライセンスの本文）・`THIRD_PARTY_LICENSES.md`（依存のライセンスの本文の一覧）（`bundle.resources`）を入れる（Q-021・Q-033）。
- `THIRD_PARTY_LICENSES.md` は `scripts/gen-third-party-licenses.sh`（Rust は cargo-about、npm は `pnpm licenses list --prod`）で作り、git に入れる。CI では作り直して食い違わないかだけを確かめる（手元・CI の組み立てで同じファイルが使え、PR の差分で依存のライセンスの変化が見えるため）。cargo-about は版と SHA-256 を固定した公式のバイナリを使う（gitleaks と同じ。`cargo install` で組み立てるより速いため）。

### 8.3 CI の安全の決まり

- ワークフローの権限は `contents: read` だけにする。秘密情報（secrets）は使わない。
  - 例外は `release.yml` の release の仕事だけ。Release を作るために `contents: write` を持ち、`GITHUB_TOKEN` を使う（8.6）。
- `pull_request` で動かす（`pull_request_target` は使わない）。
- 外部の Action は、コミットの SHA で固定し、横に版を書く。checkout は `persist-credentials: false` にする。
- タグ名などの外から来る値は `env:` で渡し、`run:` に `${{ }}` で直接埋め込まない。
- 外から取るバイナリは、版と SHA-256 を固定する。例外は e2e（Windows）の msedgedriver だけ。ランナーの WebView2 Runtime と版をそろえる必要があり、版を固定できないので、Microsoft の配布元から取り、実行する前に Microsoft の署名（Authenticode）を確かめる。ランナーのイメージにある msedgedriver のメジャー版が合えば、それを使い、外からは取らない（Q-039）。
- キャッシュは Rust と pnpm の分だけ。results-base と results-head では使わない（8.7）。

### 8.4 必須のチェックを有効にする順番

ruleset に「ci-ok が必須」を足すのは、CI が develop に入ったあとにする。先に足すと、CI のない PR（今の docs/requirements など）がマージできなくなるため。ruleset の変更は管理の権限が要るので、ユーザーが行う（Claude は変えない）。

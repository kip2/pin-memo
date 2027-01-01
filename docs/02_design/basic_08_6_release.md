### 8.6 リリース（release.yml、Q-020）

タグを push すると、Windows のインストーラーを作って GitHub Release に載せる。別の環境（Windows の実機）で確かめるため。

**タグの決まり**

| タグ | 例 | 出し方 | 付けてよいコミット |
|---|---|---|---|
| `vMAJOR.MINOR.PATCH` | `v0.1.0` | 正式リリース | `origin/main` に含まれるコミットだけ |
| `vMAJOR.MINOR.PATCH-<プレリリース>` | `v0.1.0-rc.1` | プレリリース | どのブランチでもよい（develop で試す） |

- タグの版（`v` と `-` 以降を除いたもの）は、`package.json`・`src-tauri/tauri.conf.json`・ルートの `Cargo.toml`（`[workspace.package]`）の版とすべて同じにする。
- タグを作って push するのはユーザー（外への操作なので Claude はしない）。手順は [使い方 8 章](../03_usage.md)。

**仕事の流れ**

| 仕事 | 動く OS | 中身 | 権限 |
|---|---|---|---|
| verify | Linux | `scripts/check-release-version.sh` でタグの形・3 つのファイルの版・正式リリースなら `origin/main` に含まれるかを確かめる。`THIRD_PARTY_LICENSES.md` が依存と合っているかも確かめる（`scripts/gen-third-party-licenses.sh --check`。Q-033） | `contents: read` |
| build-windows | Windows | `ci.yml` の build-windows と同じ手順（同じ Action・同じ SHA。キャッシュは使わない）で `tauri build`。インストーラーと `SHA256SUMS.txt` を成果物にする | `contents: read` |
| release | Linux | 成果物を受け取り、ハッシュを確かめ直し、`scripts/release-notes.sh` で本文を作り、ランナーにある `gh` で Release を作る（`--verify-tag`。`-` 付きは `--prerelease`） | `contents: write`（この仕事だけ） |

- Release を作るのに外部の Action は使わない。トークンは `GITHUB_TOKEN` だけ。
- 本文は、CHANGELOG にその版の節（`## [0.1.0]`）があればそれを、なければ未リリースの変更のかけら（`changes/`）をまとめたものを、それもなければ `[Unreleased]` の中身を使う。署名していないので SmartScreen の警告が出ることと、SHA256 の確かめ方を必ず書く。
- `ci.yml` とは共通化しない（重複は許す）。build-windows を直すときは両方を直す。
- 配るものの組み立て（release.yml の build-windows）では、キャッシュ（rust-cache、setup-node の `cache: pnpm`）を使わない。キャッシュの汚染が配布物に入るのを避けるため（遅くなるのは受け入れる）。
- rc（`v0.1.0-rc.1` など）でも、インストーラーのファイル名とアプリの中の版は `0.1.0` になる（タグの `-` 以降は版のファイルに書かないため）。どの rc かは Release のページと `SHA256SUMS.txt` で見分ける。
- 任意の設定（ユーザーが GitHub で行う）: タグ `v*` を消せない・書き換えられないようにする ruleset。

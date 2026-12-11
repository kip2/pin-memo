#!/usr/bin/env bash
# 配る物に入る第三者のライセンスの一覧（THIRD_PARTY_LICENSES.md）を作る（Q-033、基本設計 8.6）。
# インストーラーは THIRD_PARTY_LICENSES.md をインストール先に入れる（src-tauri/tauri.conf.json の bundle.resources）。
#
#   - Rust の crate: cargo-about（about.toml ＋ about.hbs）で作る
#   - 画面に同梱される npm のパッケージ（dependencies だけ）: `pnpm licenses list --prod --json` と、
#     各パッケージの LICENSE ファイルから作る
#
# 使い方（プロジェクトのどこからでもよい。先に `pnpm install` が要る）:
#   bash scripts/gen-third-party-licenses.sh          # THIRD_PARTY_LICENSES.md を作り直す
#   bash scripts/gen-third-party-licenses.sh --check  # 最新かを確かめるだけ（CI 用。古ければ終了コード 1）
#
# 要るもの: cargo-about 0.9.3（版が違うと出力が変わりうるので固定する）、pnpm、jq。
# 依存（Cargo.lock・pnpm-lock.yaml）を変えたら、作り直してコミットする。

set -euo pipefail

CARGO_ABOUT_VERSION="0.9.3"

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/THIRD_PARTY_LICENSES.md"

check=false
case "${1:-}" in
  --check) check=true ;;
  "") ;;
  *) echo "使い方: bash scripts/gen-third-party-licenses.sh [--check]" >&2; exit 2 ;;
esac

if ! version="$(cargo about --version 2>/dev/null)"; then
  echo "cargo-about が見つからない。版 ${CARGO_ABOUT_VERSION} を入れる（docs/development.md の「第三者のライセンスの一覧」）" >&2
  exit 1
fi
if [ "$version" != "cargo-about ${CARGO_ABOUT_VERSION}" ]; then
  echo "cargo-about の版が違う（今: ${version}、要るもの: ${CARGO_ABOUT_VERSION}）" >&2
  exit 1
fi

npm_section() {
  local json
  json="$(cd "$root" && pnpm licenses list --prod --json)"
  cat <<'HEAD'
## npm のパッケージ（画面に同梱されるもの）

画面（`dist/`）に組み込まれている npm のパッケージ（package.json の dependencies）と、そのライセンスの本文。
開発のときだけ使うもの（devDependencies）は配らないので載せない。

HEAD
  # 名前の順に並べる
  jq -r '[.[][] | {name, version: (.versions | join(", ")), license, homepage, path: .paths[0]}]
         | sort_by(.name) | .[] | [.name, .version, .license, (.homepage // ""), .path] | @tsv' <<<"$json" |
    while IFS=$'\t' read -r name ver license homepage path; do
      echo "### ${name} ${ver}"
      echo
      echo "- ライセンス: ${license}"
      echo "- 入手先: https://www.npmjs.com/package/${name}/v/${ver}"
      if [ -n "$homepage" ]; then
        echo "- ホームページ: ${homepage}"
      fi
      echo
      local found=false f
      for f in "$path"/LICEN[CS]E* "$path"/COPYING*; do
        [ -f "$f" ] || continue
        found=true
        echo "#### $(basename "$f")"
        echo
        echo '````text'
        cat "$f"
        echo '````'
        echo
      done
      if [ "$found" = false ]; then
        echo "LICENSE ファイルが見つからない: ${name}" >&2
        exit 1
      fi
      # パッケージの中に同梱された別のプログラム（external/ の下。例: @tauri-apps/api の tslib）の著作権表示
      local dir first
      for dir in "$path"/external/*/; do
        [ -d "$dir" ] || continue
        first="$(find "$dir" -maxdepth 1 -type f -name '*.js' | sort | head -n 1)"
        [ -n "$first" ] || continue
        echo "#### 同梱: $(basename "$dir")（${name} の external/ の中。ファイルの先頭の表示）"
        echo
        echo '````text'
        # 先頭のコメント（/* から */ まで）を取り出す
        awk 'NR==1 && !/^\/\*/ {exit} {print} /\*\// {exit}' "$first"
        echo '````'
        echo
      done
    done
}

generate() {
  cat <<'HEAD'
# 第三者のライセンスの一覧

<!-- このファイルは scripts/gen-third-party-licenses.sh が作る。手で編集しない。 -->

pin-memo のインストーラーで配る物に組み込まれている第三者のソフトウェアと、そのライセンスの本文。
pin-memo 本体のライセンスは MIT（LICENSE）。メモの色のテーマの配色の出典と著作権表示は THIRD_PARTY_NOTICES.md にある。

HEAD
  (cd "$root" && cargo about generate --workspace --locked --fail -c about.toml about.hbs)
  echo
  npm_section
}

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
# 行末の空白をそろえ、空行の連続を 1 つにする（テンプレートの空白の出方に左右されないように）
generate | sed -e 's/[[:space:]]*$//' | cat -s >"$tmp"

if [ "$check" = true ]; then
  if ! diff -u "$out" "$tmp" >/dev/null 2>&1; then
    echo "THIRD_PARTY_LICENSES.md が古い。bash scripts/gen-third-party-licenses.sh で作り直してコミットする" >&2
    diff -u "$out" "$tmp" | head -n 60 >&2 || true
    exit 1
  fi
  echo "THIRD_PARTY_LICENSES.md は最新"
else
  cp "$tmp" "$out"
  echo "THIRD_PARTY_LICENSES.md を作り直した"
fi

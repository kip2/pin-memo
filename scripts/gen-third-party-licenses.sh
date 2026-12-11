#!/usr/bin/env bash
# 配る物に入る第三者のライセンスの一覧（THIRD_PARTY_LICENSES.md）を作る（Q-033。作り方とコミットの考え方は基本設計 8.2、リリースでの確かめは 8.6）。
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

# 並び（sort・glob）と sed の文字の扱いを、手元（ja_JP.UTF-8 など）と CI でそろえる
export LC_ALL=C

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
  # 名前の順に並べる。同じパッケージが複数の版で入っていれば、版ごとに 1 件にする。
  # 区切りはタブでなく \x1f（US）にする。タブは read が空白として扱い、空の欄（homepage が無いなど）が詰まってずれるため
  jq -r '[.[][] | . as $p | range(0; $p.versions | length) as $i
          | {name: $p.name, version: $p.versions[$i], license: $p.license, homepage: ($p.homepage // ""), path: $p.paths[$i]}]
         | sort_by(.name, .version) | .[] | [.name, .version, .license, .homepage, .path] | join("\u001f")' <<<"$json" |
    while IFS=$'\x1f' read -r name ver license homepage path; do
      if [ ! -d "$path" ]; then
        echo "パッケージのフォルダが無い: ${name} ${ver}（${path:-パスが空}）。先に pnpm install を流す" >&2
        exit 1
      fi
      echo "### ${name} ${ver}"
      echo
      echo "- ライセンス: ${license}"
      echo "- 入手先: https://www.npmjs.com/package/${name}/v/${ver}"
      if [ -n "$homepage" ]; then
        echo "- ホームページ: ${homepage}"
      fi
      echo
      # LICENSE・License.md・license なども拾えるよう、大文字・小文字を区別しない（while はパイプの中のサブシェルなので外には響かない）
      shopt -s nocaseglob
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
      local dir file header
      for dir in "$path"/external/*/; do
        [ -d "$dir" ] || continue
        # 先頭がコメント（/* から */ まで）で、Copyright か license を含む .js ファイルのうち、
        # 名前の順で最初のものから表示を取り出す（/* eslint-disable */ などを表示と取り違えないように）
        header=""
        while IFS= read -r file; do
          header="$(awk 'NR==1 && !/^\/\*/ {exit} {print} /\*\// {exit}' "$file")"
          if printf '%s' "$header" | grep -qiE 'copyright|license'; then
            break
          fi
          header=""
        done < <(find "$dir" -maxdepth 1 -type f -name '*.js' | sort)
        if [ -z "$header" ]; then
          echo "同梱のプログラムの著作権表示が見つからない: ${dir}（先頭が Copyright か license を含むコメントの .js ファイルが無い）" >&2
          exit 1
        fi
        echo "#### 同梱: $(basename "$dir")（${name} の external/ の中。ファイルの先頭の表示）"
        echo
        echo '````text'
        printf '%s\n' "$header"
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
# 行末の空白をそろえ、空行の連続を 1 つにする（テンプレートの空白の出方に左右されないように）。
# ライセンスの本文の中の空行の連続も 1 つになるが、文の中身（語句・改行の位置）は変えない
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

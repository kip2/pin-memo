#!/usr/bin/env bash
# リリースのタグを検査する（基本設計 8.6、release.yml の verify の仕事）。
#
# 使い方: scripts/check-release-version.sh <タグ>
#   例:   scripts/check-release-version.sh v0.1.0-rc.1
#
# 確かめること:
#   1. タグの形が vMAJOR.MINOR.PATCH、または vMAJOR.MINOR.PATCH-<プレリリース>（例 v0.1.0-rc.1）。
#   2. タグの版（v と - 以降を除いたもの）が、package.json・src-tauri/tauri.conf.json・
#      ルートの Cargo.toml（[workspace.package]）の版とすべて一致する。
#   3. - なし（正式リリース）なら、タグの指すコミットが main（既定 origin/main）に含まれる。
#      - 付き（プレリリース）は、どのブランチのコミットでもよい。
#
# 環境変数:
#   RELEASE_MAIN_REF  正式リリースで含まれているべきブランチ（既定 origin/main）
#   RELEASE_COMMIT    検査するコミット（既定: タグがあればタグのコミット、なければ HEAD）
#   GITHUB_OUTPUT     あれば version= と prerelease= を書き出す（GitHub Actions 用）
#
# 終了コード: 0 = 合格、1 = 不合格、2 = 使い方の誤り
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "使い方: $0 <タグ>（例 v0.1.0、v0.1.0-rc.1）" >&2
  exit 2
fi

tag="$1"
root="$(cd "$(dirname "$0")/.." && pwd)"
main_ref="${RELEASE_MAIN_REF:-origin/main}"
errors=0

fail() {
  echo "NG: $*" >&2
  errors=$((errors + 1))
}

# 1. タグの形（ビルドメタデータ + は認めない）
num='(0|[1-9][0-9]*)'
pre_id='[0-9A-Za-z-]+'
re="^v${num}\.${num}\.${num}(-${pre_id}(\.${pre_id})*)?$"
if ! [[ "$tag" =~ $re ]]; then
  echo "NG: タグ「$tag」は決まりに合わない（vMAJOR.MINOR.PATCH か vMAJOR.MINOR.PATCH-rc.N など）" >&2
  exit 1
fi

core="${tag#v}"
version="${core%%-*}"
if [ "$core" != "$version" ]; then
  prerelease=true
else
  prerelease=false
fi
echo "タグ: $tag（版 $version、プレリリース: $prerelease）"

# 2. 3 つのファイルの版
json_version() {
  # 外の道具に頼らず、最初の "version": "..." を読む
  sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$1" | head -n 1
}

cargo_version() {
  # [workspace.package] の節の version = "..." を読む
  awk '
    /^\[/ { in_section = ($0 == "[workspace.package]") ; next }
    in_section && /^[[:space:]]*version[[:space:]]*=/ {
      line = $0
      sub(/^[^"]*"/, "", line)
      sub(/".*$/, "", line)
      print line
      exit
    }
  ' "$1"
}

check_file() {
  local label="$1" found="$2"
  if [ -z "$found" ]; then
    fail "$label の版が読めない"
  elif [ "$found" != "$version" ]; then
    fail "$label の版 $found がタグの版 $version と違う"
  else
    echo "OK: $label の版 $found"
  fi
}

check_file "package.json" "$(json_version "$root/package.json")"
check_file "src-tauri/tauri.conf.json" "$(json_version "$root/src-tauri/tauri.conf.json")"
check_file "Cargo.toml（[workspace.package]）" "$(cargo_version "$root/Cargo.toml")"

# 3. 正式リリースは main に含まれること
if [ "$prerelease" = false ]; then
  if [ -n "${RELEASE_COMMIT:-}" ]; then
    commit="$RELEASE_COMMIT"
  elif git -C "$root" rev-parse -q --verify "refs/tags/$tag^{commit}" >/dev/null; then
    commit="$(git -C "$root" rev-parse "refs/tags/$tag^{commit}")"
  else
    commit="$(git -C "$root" rev-parse HEAD)"
  fi
  if ! git -C "$root" rev-parse -q --verify "$main_ref^{commit}" >/dev/null; then
    fail "$main_ref が見つからない（git fetch origin main を先に流す）"
  elif git -C "$root" merge-base --is-ancestor "$commit" "$main_ref"; then
    echo "OK: コミット $commit は $main_ref に含まれる"
  else
    fail "正式リリースのコミット $commit が $main_ref に含まれない（main に取り込んでからタグを付ける。試すときは -rc.N を付ける）"
  fi
else
  echo "OK: プレリリースなので、ブランチは問わない"
fi

if [ "$errors" -gt 0 ]; then
  echo "不合格（$errors 件）" >&2
  exit 1
fi

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "version=$version"
    echo "prerelease=$prerelease"
  } >>"$GITHUB_OUTPUT"
fi
echo "合格"

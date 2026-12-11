#!/usr/bin/env bash
# GitHub Release の本文を作る（基本設計 8.6、release.yml の release の仕事）。
#
# 使い方: scripts/release-notes.sh <タグ> [CHANGELOG のパス]
#   例:   scripts/release-notes.sh v0.1.0-rc.1 > notes.md
#
# CHANGELOG.md に「## [<版>]」の節があればその中身を使う。
# なければ、未リリースの変更のかけら（changes/*.md。scripts/collect-changes.sh --preview でまとめたもの）を使う。
# かけらもなければ「## [Unreleased]」の中身を使う。
# そのあとに、SmartScreen の警告と SHA256 の確かめ方を足す。
set -euo pipefail

if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
  echo "使い方: $0 <タグ> [CHANGELOG のパス]" >&2
  exit 2
fi

tag="$1"
root="$(cd "$(dirname "$0")/.." && pwd)"
changelog="${2:-$root/CHANGELOG.md}"
core="${tag#v}"
version="${core%%-*}"

# 「## [名前]」の節の中身（次の「## 」の手前まで）を出す
section() {
  awk -v want="## [$1]" '
    index($0, want) == 1 { found = 1; next }
    found && /^## / { exit }
    found { print }
  ' "$changelog"
}

body="$(section "$version")"
source_label="CHANGELOG の $version の節"
if [ -z "$(printf '%s' "$body" | tr -d '[:space:]')" ]; then
  # rc など、collect-changes.sh でまとめる前のタグ。かけらがあればそれを使う
  if body="$(bash "$root/scripts/collect-changes.sh" --preview 2>/dev/null)" &&
    [ -n "$(printf '%s' "$body" | tr -d '[:space:]')" ]; then
    source_label="changes/ の未リリースの変更"
  else
    body="$(section "Unreleased")"
    source_label="CHANGELOG の [Unreleased] の内容"
  fi
fi

cat <<EOF
# pin-memo $tag

Windows 用のインストーラー（NSIS）です。

## インストールの前に

- **署名していません。** 初めて開くと、Windows の SmartScreen が「Windows によって PC が保護されました」と警告を出します。「詳細情報」を押し、「実行」を押すとインストールが始まります。
- ダウンロードしたファイルが壊れていないか・すり替わっていないかは、\`SHA256SUMS.txt\` のハッシュと比べて確かめられます。PowerShell で次を流し、出てきた値が \`SHA256SUMS.txt\` の同じファイル名の行と同じなら大丈夫です（大文字・小文字は問いません）。

\`\`\`powershell
Get-FileHash .\\pin-memo_${version}_x64-setup.exe -Algorithm SHA256
\`\`\`

## 変更内容（${source_label}）
EOF
printf '%s\n' "$body"

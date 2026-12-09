#!/usr/bin/env bash
# TLC で spec/ の TLA+ 仕様を調べる（ローカルと CI の両方から使う）。
#
# - tla2tools.jar は版を固定し、SHA-256 が合ったものだけを .tools/ に置く。
#   チェックサムが合わなければ止まる。jar は Java で動かすだけ（スクリプトとして実行しない）。
# - 不変条件・性質の違反、デッドロック、仕様の誤りがあれば 0 以外で終わる。
#
# 使い方: scripts/tlc.sh [仕様の名前（既定: AutoSave）]
set -euo pipefail

TLA_VERSION="v1.7.4"
TLA_URL="https://github.com/tlaplus/tlaplus/releases/download/${TLA_VERSION}/tla2tools.jar"
TLA_SHA256="936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLS_DIR="${ROOT}/.tools"
JAR="${TOOLS_DIR}/tla2tools-${TLA_VERSION}.jar"
SPEC_NAME="${1:-AutoSave}"
SPEC="${ROOT}/spec/${SPEC_NAME}.tla"
CFG="${ROOT}/spec/${SPEC_NAME}.cfg"

die() {
    echo "tlc.sh: $*" >&2
    exit 1
}

command -v java >/dev/null 2>&1 || die "java が見つからない（Java 11 以上が必要）"
[[ -f "${SPEC}" ]] || die "仕様がない: ${SPEC}"
[[ -f "${CFG}" ]] || die "設定がない: ${CFG}"

verify() {
    echo "${TLA_SHA256}  $1" | sha256sum --check --status
}

if [[ ! -f "${JAR}" ]] || ! verify "${JAR}"; then
    mkdir -p "${TOOLS_DIR}"
    tmp="$(mktemp "${TOOLS_DIR}/tla2tools.XXXXXX")"
    trap 'rm -f "${tmp}"' EXIT
    echo "tla2tools.jar ${TLA_VERSION} を取得する"
    curl -fsSL --retry 3 -o "${tmp}" "${TLA_URL}" || die "取得に失敗した: ${TLA_URL}"
    if ! verify "${tmp}"; then
        actual="$(sha256sum "${tmp}" | cut -d' ' -f1)"
        die "チェックサムが合わない（期待: ${TLA_SHA256}、実際: ${actual}）。止める"
    fi
    mv "${tmp}" "${JAR}"
    trap - EXIT
fi

# TLC の作業ファイル（状態の記録）は一時フォルダに置く（-cleanup で TLC が片付ける）
META_DIR="$(mktemp -d)"

cd "${ROOT}/spec"
# Java の一時フォルダも TMPDIR に合わせる（標準モジュールの展開先。/tmp が書けない環境のため）
java -XX:+UseParallelGC -Djava.io.tmpdir="${TMPDIR:-/tmp}" -cp "${JAR}" tlc2.TLC \
    -config "${CFG}" \
    -metadir "${META_DIR}" \
    -workers auto \
    -cleanup \
    "${SPEC_NAME}.tla"

### 追加

- 2026-12-11: 依存（Rust の crate と、画面に同梱される npm のパッケージ）のライセンスの本文の一覧 `THIRD_PARTY_LICENSES.md` を追加し、インストール先に入れるようにした。`scripts/gen-third-party-licenses.sh`（cargo-about 0.9.3 と `pnpm licenses list --prod`）で作り、CI の `audit` と `release.yml` の `verify` で最新かを確かめる（Q-033）。

### 変更

- 2026-12-11: `THIRD_PARTY_NOTICES.md` に各テーマの著作権表示とライセンスの本文（MIT・Apache-2.0）をそのまま載せた。各テーマの配色は元のプロジェクトのライセンスに従って使っており、元のプロジェクトの公式のものではなく提携もしていない旨を、`THIRD_PARTY_NOTICES.md`・`docs/06_themes.md`・README に書いた（Q-033）。
- 2026-12-11: リリースの手引き（docs/03_usage.md 8 章）に、`verify` で「THIRD_PARTY_LICENSES.md が古い」と落ちたときの直し方を足した（Q-033）。

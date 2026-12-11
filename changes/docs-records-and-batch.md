### 追加

- 2026-12-11: Q&A の一覧を作る `scripts/gen-qa-index.sh` と、変更履歴のかけらをリリースのときに CHANGELOG へまとめる `scripts/collect-changes.sh` を追加した（Q-031。claude-project-template の雛形と同じもの）。
- 2026-12-11: CI（`ci.yml`）に `docs` の仕事（Q&A の一覧が `docs/qa/` と合っているか）を足し、`ci-ok` に含めた。まとめ用ブランチ `batch/〜` に向けた PR でも CI が流れるようにした。
- 2026-12-11: まとめ用ブランチ `batch/〜` の決まりを `CLAUDE.md` 2 章と `docs/development.md` に足した（並行する作業の小さな PR を batch に集め、条件を満たせば Claude が batch へマージし、batch → develop の PR はユーザーがマージする）。

### 変更

- 2026-12-11: Q&A ログ（Q-001〜Q-030）を `docs/qa/Q-0xx.md` に 1 件 1 ファイルで分け、`docs/04_qa_log.md` は自動で作る一覧にした。ほかの文書の Q&A へのリンクを各ファイルへ直した（Q-031）。
- 2026-12-11: 変更履歴を PR ごとに `changes/` へ 1 ファイルで書く形にした。今までの `[Unreleased]` の中身は `changes/unreleased-before-fragments.md` に移した。リリースの本文（`scripts/release-notes.sh`）は、CHANGELOG に版の節がなければ `changes/` のかけらから作る（Q-031）。
- 2026-12-11: `.gitignore` で `screenshots/` の中を `screenshots/preview/` のほかは全部無視するようにした（前と後を比べるときの `screenshots/before*` などが片付けのときに残らないように）。手引きの例の出力先を `screenshots/out/before` にした（Q-031）。

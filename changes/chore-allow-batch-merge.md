### セキュリティ

- 2026-12-11: `gh pr merge *` をサンドボックスの外で動かすコマンド（`sandbox.excludedCommands`）に足した。batch/〜 向けの PR を Claude がマージできるようにするため。通す PR は安全フックが決める（develop・main 向けは止めたまま）。

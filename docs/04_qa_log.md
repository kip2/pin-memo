# Q&A ログ

相談内容・質問・回答・決定事項を時系列で残す。新しいものを下に追記する。

記入形式:

```markdown
## Q-XXX: 件名（YYYY-MM-DD）

- **質問/相談**: …
- **回答/検討**: …
- **決定**: …（未決なら「未決」）
- **反映先**: 更新したドキュメントへのリンク
```

---

## Q-001: プロジェクトの開始（2026-12-09）

- **相談**: pin-memo を始める。
- **回答/検討**: new-project スキルで雛形を作成した（ドキュメント一式、安全設定、git のブランチ運用）。
- **決定**:
  - プロジェクト名: pin-memo
  - 概要: Windows でも使える Tauri 製のメモツール。Notey のようなメモで、ウィンドウを最前面に固定したまま動かせる
  - 追加で許可した通信先: crates.io、index.crates.io、static.crates.io（Tauri の Rust ライブラリの取得用）
  - GitHub: Public で上げる
  - コミットのメールアドレス: このリポジトリだけ GitHub の noreply アドレスに設定した（Public で公開されるため）
- **反映先**: [README.md](../README.md), [CLAUDE.md](../CLAUDE.md), [05_safety.md](05_safety.md)

## 9. 開発環境で要るもの

- Rust（rustup）、Node.js、pnpm：入っている
- Linux で Tauri を組み立てるための webkit2gtk-4.1 など、Linux で E2E を流すための WebKitWebDriver：ユーザーが `pacman` で入れる（Claude はシステムのパッケージを入れない）
- カバレッジ用の `llvm-tools-preview`、cargo の道具（cargo-llvm-cov、cargo-deny、cargo-mutants、tauri-driver、cargo-about）：入れるときに通信先（`static.rust-lang.org` など）が要れば、許可ドメインに足すかをユーザーに聞く
- Windows の E2E は CI だけで流す

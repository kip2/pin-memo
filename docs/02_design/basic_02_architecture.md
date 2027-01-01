## 2. 全体構成

```mermaid
flowchart LR
  user([利用者])
  subgraph app[pin-memo（Tauri v2）]
    subgraph fe[画面（TypeScript）]
      memo[メモウィンドウ<br/>バー・本文・ステータスバー]
      settingsWin[設定ウィンドウ]
    end
    subgraph be[Rust]
      adapter[Tauri との接続層<br/>コマンド・トレイ・ホットキー・ウィンドウ]
      core[core<br/>設定・保存・キー・配置・自動保存<br/>（Tauri に依存しない）]
    end
  end
  fs[(メモのファイル<br/>設定のファイル)]
  os[Windows<br/>通知領域・ホットキー・自動起動]

  user --> memo
  user --> os
  memo <-- IPC --> adapter
  settingsWin <-- IPC --> adapter
  adapter --> core
  core --> fs
  adapter <--> os
```

- **core** は Tauri にも OS にも依存しない、純粋な Rust のモジュールにする。判断と計算（設定の検証、キーの解釈、表示位置の計算、自動保存の状態の移り変わり、ファイルの安全な書き込み）は、すべてここに置く。テストの大半はここに対して行う。
- **接続層** は、core の結果を Tauri の API（ウィンドウ、トレイ、グローバルショートカット、自動起動）につなぐだけの薄い層にする。
- 画面側も同じ考え方で、判断を持つ処理（自動保存のタイミング、ショートカットの表示文字列、設定フォームの検証）を DOM から切り離したモジュールにする。

# 詳細設計書

| 項目 | 内容 |
|---|---|
| 版 | 0.2 |
| 最終更新 | 2026-12-12 |
| 対応する基本設計 | [basic_design.md](basic_design.md) |

## 1. ディレクトリ構成

```text
pin-memo/
├── Cargo.toml               # Cargo のワークスペース（core と src-tauri）
├── package.json             # 画面（Vite + TypeScript）、テスト、E2E の道具
├── pnpm-lock.yaml
├── tsconfig.json
├── biome.json
├── vite.config.ts           # Vite と Vitest の設定
├── stryker.config.json      # StrykerJS（ミューテーション、画面側）
├── deny.toml                # cargo-deny の設定
├── about.toml               # cargo-about の設定（許可するライセンスは deny.toml と同じ。Q-033）
├── about.hbs                # cargo-about のテンプレート（THIRD_PARTY_LICENSES.md の Rust の部分）
├── THIRD_PARTY_NOTICES.md   # テーマの出典・著作権表示・ライセンスの本文（インストール先に入る）
├── THIRD_PARTY_LICENSES.md  # 依存のライセンスの本文の一覧（scripts/gen-third-party-licenses.sh で作る。インストール先に入る）
├── themes.json              # テーマの配色（画面と core が同じものを読む。唯一の出どころ）
├── index.html               # メモウィンドウ
├── settings.html            # 設定ウィンドウ
├── shortcuts.html           # ショートカットキーのウィンドウ（Q-030）
├── src/                     # 画面（TypeScript）
│   ├── lib/                 # 判断を持つモジュール（DOM に触らない。テストの主な対象）
│   │   ├── autosave.ts      # 入力が止まってからの保存（デバウンス）と、すぐの保存（flush）
│   │   ├── status.ts        # ステータスバーの文字（保存の状態・文字数・版。Q-027）
│   │   ├── appearance.ts    # 表示モード × OS のテーマ × テーマの持つ配色 → 使う配色
│   │   ├── themes.ts        # themes.json の読み込み、CSS 変数への変換、コントラスト比
│   │   ├── fontColor.ts     # 文字の色（F-016）の既定の色・検証・読みにくさの判定
│   │   ├── hotkeyLabel.ts   # キーの文字列 → バーに出す表示（Win+Shift+E など）
│   │   ├── hotkeyCapture.ts # キーボードの入力 → キーの文字列（ショートカットキーのウィンドウ・メモの判定）
│   │   ├── memoShortcuts.ts # メモの中で効くキーの一覧・判定・日付と時刻の形（Q-028・Q-030）
│   │   ├── shortcutCapture.ts # ショートカットキーのウィンドウの入力モード（押されたキーの扱い）
│   │   ├── textInsert.ts    # 本文のカーソルの位置に文字を入れる（元に戻せる形で）
│   │   ├── windowStartup.ts # 隠して作ったウィンドウを、最初の描画のあとで見せる
│   │   ├── settingsForm.ts  # 設定フォームの値の検証と、設定オブジェクトへの変換
│   │   ├── settingsStartup.ts # 設定ウィンドウの開き方（描き終えてから見せる。Q-029）
│   │   ├── settingsWidgets.ts # 設定画面の部品（切り替えボタン・色見本・スイッチ。ここだけ DOM の部品を作る。jsdom でテスト）
│   │   ├── windowCorners.ts # メモのウィンドウの角（Windows 10 では角丸を 0。Q-024）
│   │   ├── settings.ts      # 設定の型と既定値（core と同じ形）
│   │   └── ipc.ts           # Tauri のコマンドと知らせ（イベント）の名前と呼び方
│   ├── memo/main.ts         # メモウィンドウの組み立て（DOM とモジュールをつなぐだけ）
│   ├── memo/controller.ts   # メモ画面の動き（DOM から切り離した部分。モデルベーステストの対象）
│   ├── settings/main.ts     # 設定ウィンドウの組み立て
│   ├── shortcuts/main.ts    # ショートカットキーのウィンドウの組み立て（Q-030）
│   └── styles/              # CSS（CSS 変数でテーマを当てる）
├── tests/                   # 画面側のテスト（Vitest + fast-check）
├── crates/core/             # core のクレート（pin-memo-core、Tauri に依存しない）
│   ├── src/
│   │   ├── lib.rs
│   │   ├── settings.rs      # 設定の型・既定値・検証・寛容な読み込み
│   │   ├── storage.rs       # 原子的な書き込み、メモと設定の読み書き
│   │   ├── hotkey.rs        # キーの解釈・正規化・禁止の組み合わせ
│   │   ├── shortcuts.rs     # メモの中で効くキーの表（寛容な読み込み・ぶつかりの判定。Q-030）
│   │   ├── placement.rs     # 画面の選択、中央の位置と大きさの計算
│   │   ├── autosave.rs      # 自動保存の状態の移り変わり（TLA+ の仕様と同じ動作）
│   │   ├── visibility.rs    # 表示・非表示の状態
│   │   └── theme.rs         # テーマの一覧と配色の決め方（themes.json を埋め込む）
│   └── tests/               # 結合・プロパティベース・モデルベースのテスト
├── src-tauri/               # アプリのクレート（Tauri との接続層）
│   ├── Cargo.toml           # feature `e2e` を持つ
│   ├── tauri.conf.json
│   ├── capabilities/        # ウィンドウごとの権限（使うものだけ）
│   ├── icons/
│   └── src/
│       ├── main.rs
│       ├── lib.rs           # 組み立て（プラグイン、ウィンドウ、トレイ、ホットキー）
│       ├── commands.rs      # IPC のコマンド
│       ├── autostart.rs     # 自動起動の OS への読み書きを鍵で囲む（Tauri に依存しない）
│       ├── saver.rs         # core の AutoSave を使って書き込みを 1 本ずつ流す（Tauri に依存しない）
│       ├── state.rs         # アプリの状態（AppState）
│       ├── quit.rs          # 終了の手順（Flush を待ち、書き終えてから終わる）
│       ├── window.rs        # メモウィンドウの表示・非表示・配置・大きさ
│       ├── tray.rs          # タスクトレイ
│       ├── shortcut.rs      # グローバルホットキーの登録
│       ├── browser_args.rs  # feature `e2e` のときだけ: WebDriver の引数を WebView2 に届ける
│       ├── perf.rs          # 時間の記録（PIN_MEMO_PERF=1 のときだけ。8 章）
│       └── e2e.rs           # feature `e2e` のときだけ入るテスト用のコマンド
├── spec/                    # TLA+（AutoSave.tla、AutoSave.cfg）
├── e2e/                     # WebdriverIO + tauri-driver の E2E
├── scripts/tlc.sh           # TLC をローカルで流す（tla2tools.jar を版固定・チェックサム確認で取得）
├── scripts/check-release-version.sh  # リリースのタグと版の検査（release.yml の verify。ローカルでも流せる）
├── scripts/release-notes.sh # Release の本文を CHANGELOG（なければ changes/）から作る（release.yml の release）
├── scripts/gen-qa-index.sh  # Q&A の一覧 docs/04_qa_log.md を docs/qa/ から作る（--check は CI の docs）
├── scripts/collect-changes.sh # 変更履歴のかけら changes/*.md をリリースのときに CHANGELOG.md へまとめる
├── scripts/gen-third-party-licenses.sh # THIRD_PARTY_LICENSES.md を作る（--check は CI の audit と release.yml の verify）
├── changes/                 # 未リリースの変更履歴（PR ごとに 1 ファイル）
├── .github/workflows/       # ci.yml、mutation.yml、release.yml
└── docs/                    # ドキュメント（Q&A ログは docs/qa/ に 1 件 1 ファイル、一覧は 04_qa_log.md）
```

ビルドの道具（`.cargo-home/`、`.tools/`、`target/`、`node_modules/`、`dist/`）は `.gitignore` に入れる。

## 2. モジュール設計

### 2.1 core（`crates/core`、クレート名 `pin-memo-core`）

| モジュール | 責務 | 主な関数・型 |
|---|---|---|
| `settings` | 設定の型・既定値・検証。壊れた JSON でも落ちずに既定値で埋める | `Settings`、`Settings::default()`、`Settings::from_json_lenient(&str) -> (Settings, Vec<Warning>)`、`Settings::validate(&self) -> Result<(), Vec<SettingsError>>`、`Settings::to_json()` |
| `storage` | ファイルを壊さずに書く。メモ・設定の読み書き | `write_atomic(path, bytes) -> io::Result<()>`、`read_memo(dir) -> io::Result<String>`、`write_memo(dir, &str)`、`load_settings(path) -> LoadedSettings`、`save_settings(path, &Settings)`、`memo_path(dir)`、`cleanup_stale_temp(dir)` |
| `hotkey` | キーの文字列の解釈・正規化・禁止の判定 | `Hotkey { mods: Modifiers, key: Key }`（`Key` は文字・数字・F キー・Space・Esc・矢印・記号）、`Hotkey::parse(&str)`（表示・非表示のキー。文字・数字・F キー・Space だけ）、`Hotkey::parse_memo(&str)`（メモの中のキー。Q-030）、`Hotkey::parse_syntax`、`Hotkey::to_string()`（正規化した形）、`is_reserved`・`is_text_editing`、`normalize`・`normalize_memo`、`DEFAULT_HOTKEY = "Super+Shift+E"` |
| `shortcuts` | メモの中で効くキーの表（Q-030） | `Action`（12 の操作。`ALL`・`id()`・`label()`・`default_keys()`）、`Target`（`Visibility` か `Memo(Action)`。ID `toggleVisibility`）、`Shortcuts`（全部の操作のキー。`""` は「なし」。`from_value_lenient(value, hotkey)`・`validate(hotkey)`・`assign`・`user_of`）、`AssignError`（`Invalid`・`Conflict { keys, with }`） |
| `placement` | マウスのある画面の作業領域の中央に、収まる大きさで置く | `Monitor { work_area: Rect, scale: f64 }`、`place_window(monitors, cursor, logical_size, min) -> Option<Placement>`、`clamp_size(...)` |
| `autosave` | 保存の要求・書き込み・保存先の変更・終了の状態の移り変わり | `AutoSave`、`submit`、`start_write`、`finish_write`、`change_dir`、`request_quit`、`flush_received`、`can_quit`。詳しくは 3.2 |
| `visibility` | メモの表示・非表示 | `Visibility { Shown, Hidden }`、`toggle() -> VisibilityAction` |
| `theme` | テーマの一覧と、表示モードからの配色の決め方 | `ThemeCatalog::builtin()`、`theme_ids()`、`resolve_scheme(theme, mode, os_dark) -> Scheme` |

### 2.2 接続層（`src-tauri`）

| モジュール | 責務 |
|---|---|
| `lib.rs` | プラグイン（global-shortcut、autostart、dialog、single-instance）の登録、状態（`AppState`）の用意、起動時の設定の読み込み・ウィンドウの配置・ホットキーの登録 |
| `commands.rs` | 3.1 の IPC コマンド |
| `autostart.rs` | 自動起動の OS への読み書きを 1 つの鍵（`AutostartLock`）で囲む。欲しい値は鍵を取ったあとに読む。OS への読み書きは `Launcher` で渡すので、Tauri なしでテストできる（8.1） |
| `saver.rs` | `Mutex<AutoSave>` を持ち、専用のスレッドが書き込みを 1 本ずつ流す（同時に 2 つ書かない）。失敗したら 5 秒後か次の要求で書き直す。知らせは関数で外へ出すので、Tauri なしでテストできる |
| `state.rs` | `AppState`（設定のフォルダ、既定の保存先、設定、自動起動の鍵、`Saver`、表示の状態、キーの状態、起動時の知らせ、設定の保存の間引き（`DeferredSave`。世代と「書いていない変更がある」の印）と書き込みの鍵、全画面の印と切り替えの世代、設定ウィンドウとショートカットキーのウィンドウをいつ見せるか（それぞれ `window::WindowReveal`。世代と見せた印）と、2 つのウィンドウを開く処理の鍵 `window_open`）。`persist_settings` は書き込みの鍵の中で、書く直前の今の設定を書く（重なっても古い値が後に残らない）。`persist_pending_settings` は間引き中の変更があれば書く（終了時） |
| `quit.rs` | 終了の手順（3.2 末尾） |
| `window.rs` | ウィンドウの作成（属性は `tauri.conf.json` の `app.windows` に `create: false` で書き、`from_config` で作る。メモも設定も同じ）、表示・非表示（表示し直すときに設定の `alwaysOnTop` で最前面を付け直す。隠すときは設定ウィンドウを閉じる）、常に最前面の切り替え（`set_always_on_top`・`toggle_always_on_top`。設定に保存し、トレイのチェックを合わせ、`always-on-top-changed`・`settings-changed` を出す）、全画面の切り替え（`toggle_fullscreen`。向きは OS の `is_fullscreen()` ではなく自分の印 `AppState.fullscreen` で決める（Linux では OS の値が遅れて変わるため）。全画面の間は印を立て、`Resized` で大きさを覚えない。印が立っているのに `Resized` で OS が全画面でないと言うときは、1 秒待ってもそのままで、その間に切り替えていなければ印を下ろす（F11 以外で全画面が解けたとき。Q-030））、メモを隠す（`hide`。Esc。隠すときは設定・ショートカットキーのウィンドウを閉じる）、設定ウィンドウ・ショートカットキーのウィンドウを開く（`open_settings`・`open_shortcuts`。どちらも `open_hidden(label)` で、開く処理は鍵 `window_open` で 1 本ずつ通す。隠したまま作り、`settings_ready`・`shortcuts_ready`（`reveal(label, None)`）で見せる。届かなければ 2 秒後に見せる予備がある。見せ方はウィンドウごとの `WindowReveal`: 作るたびに世代を進め、見せるのはその世代で一度だけ（`*_ready` か予備の先のほう）。予備は自分の世代のときだけ見せる（作り直したウィンドウを前の回の予備が早く見せない）。まだ見せていない（描画中の）ウィンドウは開き直しでも見せない。Q-029・Q-030。2 つは #27 と #28 で別々の型 `SettingsReveal`・`ShortcutsReveal` だったが、同じ作りなので 1 つにまとめた）、起動時の配置（Windows の見えない枠の分を引いて、見える部分を中央に置く）、設定の保存の間引き（`save_settings_later`。大きさの変更とメモのキーの文字の大きさ・透明度などが使う。最後の変更から 500 ミリ秒で 1 度だけ、メインスレッドではないスレッドで書く。終わる前に終了したら終了の手順で書く）。メモの `CloseRequested`（Alt+F4 など）は閉じずに隠す |
| `tray.rs` | トレイのアイコンとメニュー（表示／隠す、常に最前面（`CheckMenuItem`。状態として持ち、`show_always_on_top` でチェックを合わせる）、設定を開く、終了） |
| `shortcut.rs` | core の `Hotkey` を Tauri の `Shortcut` に変えて登録。失敗したら知らせを出す |
| `browser_args.rs` | feature `e2e` のときだけ。環境変数 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`（msedgedriver が渡す）を wry の既定の引数につなげて `additional_browser_args` に、`--user-data-dir` は `data_directory` に渡す。WebView2 はアプリが引数を明示すると環境変数を無視するため（Q&A Q-015） |
| `perf.rs` | 環境変数 `PIN_MEMO_PERF=1` のときだけ、時間を設定のフォルダの `perf.log` に書く（8.2）。オフのときは何もしない。Tauri に依存しない |
| `e2e.rs` | feature `e2e` のときだけ。`e2e_toggle_visibility`（ホットキー・トレイと同じ処理）、`e2e_window_state`（表示・最前面・枠・全画面・設定ウィンドウが見えているか・大きさ・中央からのずれ）、`e2e_disk_state`（ディスクのメモと設定）、`e2e_set_size`（端のドラッグの代わり）を提供する |

### 2.3 画面

| モジュール | 責務 | 主な関数 |
|---|---|---|
| `autosave.ts` | 入力が止まって 500 ミリ秒たったら保存。隠す・終了のときはすぐ保存 | `createAutosaver({ delayMs, save, timers, initial, onUnchanged })`、`.input(text \| () => string)`（関数を渡すと、本文は送るときに初めて読む）、`.flush(always?)`（always は終了の Flush。送っていない入力がなくても今の本文を送る）。前に送った中身と同じなら送らない（always のときは送る）。送らなかったときは `onUnchanged` を呼ぶ（画面の「保存中…」を戻すため。Q-027）。`save` が `false` を返したら届かなかったとみなし、次は同じ中身でも送る、`.freeze()`（Flush のあと入力を止める）、`.dispose()` |
| `appearance.ts` | 使う配色（ライト／ダーク）を決める | `resolveScheme(mode, osDark, theme) -> { scheme, fixed }` |
| `themes.ts` | 配色のデータ、CSS 変数、コントラスト比 | `THEMES`、`findTheme(id)`、`isHexColor(s)`（`#rrggbb` かの判定。画面ではここだけで行う）、`bodyFg(palette, fontColor)`（本文の文字の色）、`themeVars(theme, scheme, opacity, fontColor?)`（`fontColor` が `#rrggbb` なら `--fg` だけをその色にする。`--border` はテーマの `fg` から作り、`fontColor` に従わない）、`borderColor(palette)`、`focusBorderColor(palette)`（フォーカス中の枠。`--border-focus`）、`mixHex(a, b, t)`、`contrastRatio(a, b)` |
| `fontColor.ts` | 文字の色（F-016）の既定の色の一覧、値の検証、読みにくさの判定、設定画面の文字の色の欄の決めごと | `FONT_COLOR_PRESETS`、`FONT_COLOR_THEME`（`"theme"`）、`normalizeFontColor(raw) -> string \| null`、`displayedFg(theme, mode, osDark, fontColor)`（今メモに出ている文字の色）、`lowContrastBackgrounds(fontColor, theme, mode) -> { scheme, bg, ratio }[]`（4.5:1 未満の背景。「システムに合わせる」なら OS のライト・ダークの両方で出うる背景を調べるので OS の状態は要らない）、`lowContrastMessage(lows) -> string \| null`（注意の文）、`chooseFontColorOption(option, displayed)`・`fontColorSelection(saved, keepCustom)`・`formFontColor(selection, picker, pickerChosen, saved)`（下の決めごと） |
| `windowCorners.ts` | メモのウィンドウの角（Q-024）。Windows 10 では角丸を 0 にする | `cornersFor(platform, platformVersion) -> 'round' \| 'square'`（Windows で `platformVersion` の先頭の数が 1〜12（13 より前）なら `square`）、`readPlatformVersion(navigator)`（User-Agent Client Hints の `platformVersion`。取れなければ `null`）。`memo/main.ts` が起動の後で `<html data-corners>` に当てる（起動は待たせない） |
| `settingsWidgets.ts` | 設定画面の部品（Q-024） | `segmented(id, labelledBy, choices)`（切り替えボタン。ラジオボタンの組で、各ボタンの id は `<id>-<値>`）、`swatches(id, labelledBy, items)`（丸い色見本。ラジオボタンの組。`.setColors(colors)` で塗り直す）、`switchInput(id)`（`role="switch"` のチェックボックス）。組は `.value`（選ばれた値。なければ `''`。知らない値を入れるとどれも選ばない）と `.onChange(fn)`（利用者が選び直したときだけ呼ぶ） |
| `hotkeyLabel.ts` | バーの表示文字列 | `hotkeyLabel(hotkey, platform) -> string` |
| `status.ts` | ステータスバーの文字（Q-027） | `SaveState`（`loading`・`saved`・`saving`・`failed`・`readonly`）、`saveStateLabel(state)`（読み込み中… / 保存済み / 保存中… / 保存できませんでした / 編集できません）、`countChars(text)`（コードポイントで数える。配列を作らない）、`charCountLabel(n)`（「1,234 文字」）、`versionLabel(v)`（「v0.1.0」。`null` なら空） |
| `hotkeyCapture.ts` | キー入力をキーの文字列に | `hotkeyFromEvent(ev) -> string \| null`、`mainKeyFromCode(code)`（文字・数字・F キー・Space・Esc・矢印・記号 `SYMBOL_CODES`）、`modifierNames(ev)` |
| `memoShortcuts.ts` | メモの中だけで効くキー（Q-028・Q-030） | `MEMO_SHORTCUTS`（`{ action, defaultKeys, label }[]`。core の `Action::ALL` と同じ順・同じ既定）、`DEFAULT_SHORTCUTS`、`memoShortcutFromEvent(ev, map)`（1. 物理キー `code` と修飾キーがちょうど合う操作。2. 無ければ記号のキーだけ、出た文字 `key` で合わせ、Shift は見ない。日本語配列の Ctrl+= のため）、`isRepeatable(action)`（文字の大きさ・透明度だけ押しっぱなしで繰り返す）、`parseKeys`、`dateStamp(d)`（`YYYY-MM-DD`）・`timeStamp(d)`（`HH:MM`）。`memo/main.ts` が `document` の `keydown`（IME の変換中は除く）で `controller.shortcuts()` の表と合わせ、当たれば既定の動きを止めて `controller.shortcut(action)` |
| `shortcutCapture.ts` | ショートカットキーのウィンドウの入力モード（Q-030） | `captureStep(ev, platform)` → `cancel`（Esc）・`pass`（Tab）・`pending`（修飾キーだけ。`Ctrl+Alt+…` と出す。使えないキーも）・`done`（キーの文字列） |
| `textInsert.ts` | 本文に文字を入れる（Q-030） | `insertAtCursor(textarea, text, document)`。`execCommand('insertText')` で入れ（元に戻せる）、使えなければ `setRangeText` と `input` の知らせ |
| `windowStartup.ts` | 隠して作ったウィンドウを見せる（Q-030） | `startHiddenWindow({ load, reveal, ready, onError })`。読み込み → 2 回先の描画 → `reveal`（`data-loading` を外す）→ `ready`（`shortcuts_ready`）。失敗しても見せる |
| `settingsForm.ts` | 設定フォームの検証（core と同じ範囲。最終的な検証は core） | `toFormValues(settings)`、`parseForm(values, base) -> { ok: Settings } \| { errors }`（保存先と大きさは base のまま）、`renderTextField(next, current, rendered, focused) -> { value, rendered }`（再描画で文字の欄に入れる値と、最後に描いた値。編集中＝フォーカスがあり最後に描いた値から変えた、なら今の値のまま） |
| `settingsSync.ts` | 設定画面と接続層の設定の食い違いを防ぐ（Q-029） | `createSettingsSync()`、`.receive(settings) -> 画面に出す設定`、`.view()`、`.send(next) -> { seq, payload, changed } \| null`（変えた項目が無ければ null）、`.settled(seq, stored?)`、`.failed(seq)`。項目ごとに「送ったが、まだ知らせで確かめていない値（返事待ち）」を持ち、返事待ちの項目はそれより前の知らせでは描き直さない |
| `memo/controller.ts` | メモ画面の動き（本文の入力・設定の反映・知らせの表示・保存の要求） | `createMemoController({ view, backend, platform, osDark, timers })`、`.start()`、`.input(text \| () => string)`、`.openSettings()`、`.toggleAlwaysOnTop()`（ステータスバーのピン。`toggle_always_on_top`。失敗しても知らせは出さない）、`.shortcut(action)`（最前面・全画面は `toggle_always_on_top`・`toggle_fullscreen`、文字の大きさ・透明度・ライト/ダークは `step_setting(action, osDark)`、設定を開くは `open_settings`、隠すは `hide_memo`、日付・時刻は `view.insertText`（編集できるときだけ）。失敗しても知らせは出さない）、`.shortcuts()`（今の設定の `shortcuts`）、`.setOsDark(dark)`、`.dispose()`。`MemoView` は `setText`・`setHotkeyLabel`・`setNotice(message, replacesSaveState)`・`applyStyle`・`setReadOnly`・`insertText`・`setSaveState`・`setCharCount`・`setVersion`（この 3 つはステータスバー。Q-027）・`setAlwaysOnTop(on, keys)`（ステータスバーのピン。`settings-changed` の `alwaysOnTop` と `always-on-top-changed` の両方で合わせ、変わったときだけ呼ぶ。`keys` は切り替えのキーの表示。Q-028） |

メモ画面の決めごと（`memo/controller.ts`）:

- 知らせは 1 つだけ出す。優先は「保存の失敗」→「キーを登録できない」→「メモを読み込めない」→「退避した」。出す場所はステータスバーの保存の状態の後ろ（Q-027）。`setNotice(message, replacesSaveState)` の `replacesSaveState` で、保存の状態を隠すかを controller が決める（Vitest で押さえる）。隠すのは、出す知らせが保存の失敗か読み込みの失敗のとき（知らせが状態と同じことを言うため）だけ。キーの知らせ・退避の知らせは消えないことがあるので、保存の状態を隠さず並べる。知らせがある間は版を隠す（`memo/main.ts`）。
- 画面に出る保存の状態の文字: 「保存できませんでした」（`failed`）は状態の文字としては出ず、保存の失敗の知らせ（`保存できませんでした: 理由`）が代わりに出る（`failed` は `data-state` と状態の値として持つ）。「編集できません」（`readonly`）は、読み込めず、上の優先の知らせ（キーを登録できない）が出ているときに、その知らせと並べて出る。読み込めないの知らせだけのときは、知らせが代わりに出る。
- 幅が足りないとき（`styles/memo.css`）: 知らせがある間は版を隠し、知らせを「…」で省略する（`flex: 1 1 auto`・`min-width: 0`・全文は `title`）。歯車・保存の状態・文字数は縮めない（`flex: 0 0 auto`）。
- 知らせの `#notice`（`role="status"`）は、空でも描画したままにし、中の文字だけを入れ替える（`display: none` から出ると読み上げられないことがあるため）。空のときは先頭の点を出さず、残りの幅を埋めて文字数と版を右に寄せる。保存の状態はライブリージョンにしない（入力のたびに読み上げないため）。
- 保存の状態（Q-027）: 起動したら `loading`。読み込めたら、保存の失敗（`save-error` の `message` か `save_memo` の失敗）があれば `failed`、送っていない入力（`hasPending()`）か返事待ちの `save_memo` があれば `saving`、なければ `saved`。入力・`save_memo` を送る・返事・`save-error`・`onUnchanged` のたびに決め直し、変わったときだけ `setSaveState` を呼ぶ。読み込めなかったら `readonly`。`save_memo` が返るのは core が受け取ったときで、書き終えたときではない（core はすぐ書き、失敗は `save-error` で届く）ので、`saved` は「送り終えて、失敗の知らせがない」の意味。
- 文字数は、`save_memo` を送るとき（と起動時）に `countChars` で数えて `setCharCount` に渡す。キーを打つたびには数えない（8.1）。
- 版は起動のときに `backend.appVersion()`（Tauri の `getVersion()`）で取り、読み込みは待たせない。取れなければ `setVersion(null)`。
- メモを読み込めなかったときは本文を読み取り専用にする（空のまま入力されて上書きするのを防ぐ）。終了を求められたら、送らずに `flush_done` だけ返す。
- `flush-request(quit)` を受けたら、`flush(true)` → `freeze()` → 本文を読み取り専用 → `flush_done` の順。2 回目は何もしない。
- 設定ウィンドウは値を変えるとすぐに `update_settings` を呼ぶ（保存ボタンは置かない）。
- `settings-changed` での再描画では、編集中の文字の欄（文字の大きさ・フォント。フォーカスがあり、最後に描いた値から変えた）の値を書き換えない（`renderTextField`）。前の項目の保存の知らせが入力のあとに届くと、入力中の値が消え、欄を離れても `change` が起きず保存されなかったため（Q-029 の PR #27 の E2E で見つかった）。編集中の値は欄を離れたとき（`change`）に保存され、その知らせで描き直される。フォーカスがあっても編集していなければ、外からの変更（メモの側のキーなど）を入れる。
- 保存は変えた項目だけ（`settingsSync.ts`。Q-029）: 画面に出している値と違う項目だけを返事待ちにし、`update_settings` の `changed` でその項目だけを変えてもらう。返事待ちの項目は、知らせの値が送った値（返事の `settings` で分かれば、実際に入った値）と同じになるまで、それより前の知らせでは描き直さない。知らせは保存の返事より遅れて届くことがあり（WebView2）、古い知らせで確定済みの欄が巻き戻り、次の保存がその古い値を送っていたため。送るのに失敗したら返事待ちを外し、知らせの値に戻す。 メモの側のキー（`step_setting`）は接続層の鍵の中で今の値から一歩変えて知らせるので、設定画面にとっては外からの変更と同じに扱える。設定画面が同じ項目を保存しても、`changed` に挙げた項目しか変えないので、ほかの項目を古い値で戻さず、同じ項目は後に届いたほうが残る（`tests/settingsSync.test.ts` の性質テストで、設定画面の保存とメモの側のキーを入り混ぜて確かめる。Q-030）。
- 文字の色の欄: 「テーマに合わせる」・既定の色はすぐ保存する。「自由に選ぶ」は、今メモに出ている文字の色（`displayedFg`）を色の選択欄に入れ、その色をすぐ保存する（今の背景で読める色なので見た目は変わらない。保存しないと、選択欄は「自由に選ぶ」なのに保存は「テーマに合わせる」のままで、メモの色や表示モードを変えると文字の色が追随していた。Q-029）。色の選択欄で色を決めたとき（`change`）にも保存する。フォームに渡す値は、「自由に選ぶ」なら色の選択欄の色（`formFontColor`）。「自由に選ぶ」を選んだあとは、保存後の再描画で既定の色と同じ値になっても選択欄を「自由に選ぶ」のまま保つ（保存が「テーマに合わせる」なら「テーマに合わせる」にする）。表示・非表示のキーは設定画面では変えない（見せるだけ。Q-030）。

メモ画面の見た目（`styles/memo.css`、[Q-023](../qa/Q-023.md)・[Q-024](../qa/Q-024.md) の案 B「すっきりしたモダン」）:

- ウィンドウの縁の枠: `.memo`（ウィンドウ全体の箱）に `border: 1px solid var(--border)` を付ける。`box-sizing: border-box` なので枠は内側に収まり、バー（ドラッグ）と本文の大きさは枠の分だけ縮むだけで、はみ出さない。端のリサイズは OS がウィンドウの外周で判定するので、枠の影響を受けない。
- 枠の色 `--border` は `borderColor(palette)` = 背景 `bg` を文字色 `fg` の方へ 40%（`BORDER_MIX`）寄せた色。ライトでは背景より暗く、ダークでは背景より明るくなる。全配色で、背景とのコントラスト比 1.5 以上・バーとの 1.4 以上をテストで確かめる。透明度は当てない（背景が透けていても縁が見える）。枠はテーマの `fg` から作り、文字の色（F-016）には従わない（自由に選べる文字の色から作ると、全配色で確かめた枠のコントラストが保てないため。枠はメモの色に属する）。
- フォーカス中の枠: メモのウィンドウにフォーカスがある間（`.memo:focus-within`。本文または歯車にフォーカスがあるとき）は、枠の色を `--border-focus` = `focusBorderColor(palette)`（背景 `bg` を強調色 `accent` の方へ 55%（`FOCUS_BORDER_MIX`）寄せた不透明の色）に 0.2 秒で変える。入力欄のフォーカスの枠（消したもの）の代わりに、今どこに打っているかを示す。強調色そのものにしないのは、白黒（ダーク）で白い枠（Q-023 で消したもの）に戻らないようにするため。全配色で背景と 1.5 以上・バーと 1.4 以上をテストで確かめる。
- 角丸: Windows 11 は枠なしウィンドウ（`decorations: false`、`shadow: true`）の角を丸めて切り抜くので、`.memo` にも同じ `border-radius: 8px`（`--radius`）と `overflow: hidden` を付け、枠が角で欠けないようにする。**Windows 10 では角丸を 0 にする**（Q-024）: OS が角を丸めず、影と縁が四角いまま残るので、CSS だけ丸めると四角い影の内側に角の透明な隙間ができるため。`memo/main.ts` が `windowCorners.ts` で Windows 10 と見分けたら `<html data-corners="square">` にし、CSS が `--radius: 0px` にする。見分けられないときは 8px のまま。`tauri.conf.json` は変えない（影はこれまでどおり OS が付ける）。
- 上部のバー（高さ 30px）: 左から、つかめる場所の印（6 点の SVG。`pointer-events: none` で、押すとバーのドラッグに届く）、キーの説明「表示/非表示キー」（11px、75% の濃さ。狭いときは「…」で省略）、ショートカットの札（等幅 11px、`barFg` の 8% の地と 14% の縁。省略しない）。説明と札をまとめた `.bar__key` に `title`「メモの表示/非表示を切り替えるショートカットキー」。右側は空けてドラッグの場所にする（Q-027）。本文との境目に `barFg` の 10% の 1px の線。派生の色は `color-mix()` で作る。
- ステータスバー（`footer.status`、高さ 24px、Q-027）: 地は `--bar`、文字は `--bar-fg`（文字の色の設定には従わない）。本文との境目に `barFg` の 10% の 1px の線。左から、線画の歯車のボタン（26×22px、絵 17px・線 1.5px。普段 85% の濃さ、ホバーで 100% と `barFg` の 12% の地、押すと 20%、動きは 0.12 秒。`:focus-visible` は 2px の枠）、「常に最前面」のピンのボタン（`#always-on-top`。歯車と同じ作りで 22×22px、絵 13px。最前面のときは `aria-pressed="true"` で塗りつぶし、そうでないときは線だけで 40% の濃さ（ホバー・フォーカスで 85%）。`title` に「常に最前面: オン/オフ。押すと切り替えます（キー）」、`aria-label` に「常に最前面に表示する（キー）」。Q-028）、保存の状態（11px、75% の濃さ）または知らせ（11px の太字、文字は `barFg`、先頭に `accent` の点。強調色の文字はバーとのコントラストが 3:1 に届かない配色があるため）、文字数・版（75% の濃さ、数字は等幅）。状態と知らせは残りの幅を使い、はみ出したら「…」で省略する（知らせの全文は `title`）。帯と文字には `data-tauri-drag-region` を付け、歯車とピンには付けない。`prefers-reduced-motion` では動きを止める。
- 長い本文（Q-027）: `.memo__text` は `flex: 1 1 auto`・`min-height: 0`・`overflow-y: auto` で、上のバーとステータスバーの間で伸び縮みし、本文の中だけでスクロールする。スクロールバーは `scrollbar-width: thin` と `scrollbar-color`（テーマの `fg` の 30%）。本文はウィンドウの角に触れないので、角丸（8px）でスクロールバーの端が欠けない。
- 本文: 余白は上下 10px・左右 12px、行間 1.6。
- 本文（`.memo__text`）は、通常・`:focus`・`:focus-visible` のどれでも `outline: none` と `box-shadow: none` にする。入力中かどうかはキャレット（`accent` の色）でわかる。歯車ボタン（ステータスバー）の `:focus-visible` の枠は、キーボードで操作するときのために残す。

設定画面の見た目（`settings/main.ts`・`styles/settings.css`、Q-024）:

- 項目を「見た目」（メモの色・色見本・表示モード・文字の色・透明度）、「文字」（大きさ・フォント）、「ショートカットキー」（1 行だけ。名前「表示・非表示のキー」、今のキーの札 `#hotkey`、ショートカットキーのウィンドウを開く「変更…」`#open-shortcuts`、説明と、キーを登録できなかったときの注意 `#hotkey-note`。Q-030）、「保存・起動」（保存先・Windows の起動時に起動する）のまとまりに分け、それぞれを角丸 8px の、区切り線の並ぶリストにする。注意やエラーは項目の下に出す。最後に「変更はすぐに保存されます」の一言と、保存の結果（`#status`）。
- メモの色は `select`（`#theme`。人気のテーマもここから）を残し、その下にシンプルな 10 色の丸い色見本（`#theme-swatches`）を並べる。見本の色は、今の表示モード（「システム」なら OS）での各テーマの `bg`。OS のライト・ダークが変わったら塗り直す。見本を選ぶと `#theme` を同じ値にして保存する。人気のテーマを選んでいるときは、どの見本も選ばない。
- 表示モードは 3 つの切り替えボタン（`#appearance`、各ボタンは `#appearance-system`・`-light`・`-dark`）。自動起動はスイッチ（`#autostart`）。どちらもブラウザ標準の入力なので、キーボード（矢印キー・Space）で操作できる。
- 色は OS のライト・ダークに合わせる（`prefers-color-scheme`）。地・カード・線・文字は無彩色、強調色は `themes.json` のティールの `accent`（ライト `#0f766e`・ダーク `#5eead4`）。入力・ボタン・切り替えボタン・色見本の `:focus-visible` には 2px の枠を出す（消さない）。
- 設定の値と保存の形（`settings.json`）は変えない（Q-028 で `alwaysOnTop`、Q-030 で `shortcuts` を足した。どちらも設定画面では変えない）。

ショートカットキーのウィンドウ（`shortcuts.html`・`shortcuts/main.ts`・`styles/shortcuts.css`。`settings.css` の上に重ねる。Q-030）:

- まとまりは「どこからでも効くキー」（表示・非表示。`toggleVisibility`）と「メモを選んでいるときに効くキー」（`MEMO_SHORTCUTS` の順）。各行は名前・キーの欄 `#keys-<ID>`（`なし` もある）・「変更」`#change-<ID>`・「既定に戻す」`#reset-<ID>`（既定のままなら押せない。`title` に既定のキー）。下に「すべて既定に戻す」`#reset-all` と結果 `#status`。
- 入力モード: 「変更」を押すと行に `shortcut--capturing` を付け、欄の枠を強調色に、欄に「キーを押してください」、行の下に「Esc でやめる（ほかの場所を押してもやめます）」`#hint-<ID>` を出し、ボタンを「やめる」にする。`document` の `keydown`（捕捉の段階）で `captureStep` に渡し、`done` なら `set_shortcut(ID, keys)` を呼ぶ。修飾キーだけの間は `Ctrl+Alt+…` と出す。Esc・行の外を押す・行からフォーカスが外れる・ウィンドウからフォーカスが外れる、でやめる（元のキーを出し直す）。
- 決めたとき: 先に入力モードを抜けてから、押したキーを欄に出す（逆の順だと、抜けるときに前のキーで書き戻してしまう）。結果が返ったら、変えたときは結果のキー、変えられなかったときは今のキーで欄を合わせる（`settings-changed` が結果より後に届いても前のキーに戻さないため）。
- 結果: 変えられなかったら行の下に理由 `#error-<ID>`（`role="alert"`）を出し、ぶつかった相手の行に `shortcut--conflict`（左に赤い線）を付ける。変えたら `settings-changed` で全部の行を出し直す。
- 読み上げ: 「変更」ボタンに `aria-describedby="keys-<ID>"` を付け、ボタンの名前（「『…』のキーを変更」）のあとに今のキーが読まれるようにする（ロールのない `kbd` の名前は読まれないことが多いため）。
- 開くときのちらつき対策: `<html data-loading>` で作り、`startHiddenWindow` で描いてから `data-loading` を外し、`shortcuts_ready` を呼ぶ（それまで CSS の動きを止める）。

## 3. 処理フロー

### 3.1 IPC（画面 ⇔ 接続層）

コマンド（画面 → 接続層。`invoke`）:

| コマンド | 引数 | 戻り値 | 用途 |
|---|---|---|---|
| `load_memo` | なし | `{ text: string, notice: string \| null }` | 起動時の本文（`Saver` が受け取った最新の中身）。読めなかったメモを退避したときは `notice` に知らせ |
| `save_memo` | `{ text: string }` | `void` | 保存の要求（core の `submit`）。書き込みは裏で流す |
| `get_settings` | なし | `Settings` | 今の設定 |
| `update_settings` | `{ settings: Settings, changed?: string[] }` | `UpdateResult`（`{ hotkeyRegistered: bool, errors: string[], settings: Settings }`。`settings` は実際に入れた設定） | 設定の保存と反映。`changed`（項目の JSON のキー）があれば、その項目だけを `settings` から取り、ほかは今の値のまま（`only_changed`。設定画面が知らない間に外で変わった値を上書きしない。Q-029）。検証は core。検証に通らない項目は今の値のまま、ほかの項目は保存する（キーの登録に失敗しても同じ）。`saveDir`・`windowSize`・`alwaysOnTop`・`hotkey`・`shortcuts` はここでは変えない（今の値のまま。設定画面が古い値を送っても、キー・ショートカットキーのウィンドウで変えた値を戻さない。Q-028・Q-030） |
| `choose_save_dir` | なし | `string \| null` | dialog でフォルダを選び、保存先を変える（core の `change_dir`）。先に今の中身を書いてみて、書けなければ変えずにエラーを返す |
| `open_settings` | なし | `void` | 設定ウィンドウを開く（1 つだけ）。初めて開くときは隠したまま作る（`window::open_hidden`。開く処理は鍵 `window_open` で 1 本ずつ通す） |
| `settings_ready` | なし | `void` | 設定ウィンドウの画面が最初の描画を終えた。ウィンドウを見せて前に出す（その世代でまだ見せていなければ。Q-029） |
| `open_shortcuts` | なし | `void` | ショートカットキーのウィンドウを開く（1 つだけ。設定ウィンドウと同じ `open_hidden` で隠したまま作る。Q-030） |
| `shortcuts_ready` | なし | `void` | ショートカットキーのウィンドウの最初の描画が終わった。設定ウィンドウと同じく、その世代でまだ見せていなければ見せて前に出す |
| `hide_memo` | なし | `bool`（隠したか） | メモの Esc。表示・非表示のキーと同じ隠す処理（設定などのウィンドウも閉じる） |
| `step_setting` | `{ action: "fontLarger" \| "fontSmaller" \| "fontReset" \| "opacityUp" \| "opacityDown" \| "toggleScheme", osDark: bool }` | `Settings`（変えたあと） | メモのキーで一歩変える（core の `Settings::apply_step`）。鍵の中で今の値から計算し、変わったらすぐ `settings-changed`。保存は間引く（押しっぱなしのたびに fsync つきで書かない。最後の変更から 500 ミリ秒で別のスレッドが 1 度書き、終了時には必ず書く） |
| `set_shortcut` | `{ target: string, keys: string }` | `ShortcutResult`（`{ keys: string \| null, error: string \| null, conflictWith: string \| null, hotkeyRegistered: bool }`） | キーを変える（core の `assign_shortcut`）。`target` は操作の ID か `toggleVisibility`。使えない・ぶつかるキーなら変えずに理由を返す。表示・非表示のキーを変えたら登録し直す |
| `reset_shortcuts` | `{ target: string \| null }` | `ShortcutResult` | 既定のキーに戻す。`null` なら全部（表示・非表示のキーも） |
| `hotkey_status` | なし | `{ hotkey: string, registered: bool }` | バーの表示と知らせ |
| `flush_done` | なし | `void` | 終了前の保存を送り終えた（core の `flush_received`） |
| `get_always_on_top` | なし | `bool` | 常に最前面か（Q-028。ステータスバーの表示に使う予定） |
| `toggle_always_on_top` | なし | `bool`（切り替えたあと） | メモのキー（既定 Ctrl+Alt+T）。トレイの「常に最前面」と同じ処理 |
| `toggle_fullscreen` | なし | `bool`（切り替えたあと） | メモのキー（既定 F11）。切り替えられなければエラー |
| `perf_mark` | `{ name: "ready" \| "shown" }` | `bool`（計測が有効か） | 計測（8.2）。`ready` は起動して入力を受け付けたとき、`shown` は `perf-ping` のあと画面が描かれたとき。計測が無効なら何もせず `false` |
| `plugin:app\|version`（Tauri の `getVersion()`） | なし | `string` | アプリの版（`tauri.conf.json` の `version`）。メモのステータスバーに出す（Q-027）。メモのウィンドウの権限 `core:app:allow-version` で許す |

知らせ（接続層 → 画面。`emit`）:

| イベント | 中身 | 用途 |
|---|---|---|
| `settings-changed` | `Settings` | メモ・設定の両ウィンドウに反映 |
| `hotkey-status` | `{ hotkey, registered }` | バーの表示と、登録できなかったときの知らせ |
| `flush-request` | `{ reason: "hide" \| "quit" }` | 隠す前・終了前に、待たずに保存してもらう |
| `save-error` | `{ message: string \| null }` | 書き込みに失敗した（ステータスバーに知らせを出す）。失敗のあと書けたら `null` で知らせを消す |
| `always-on-top-changed` | `bool` | 常に最前面が切り替わった（メモのキー・ステータスバーのピン・トレイのどこからでも。メモのステータスバーのピンを合わせる。Q-028） |
| `perf-ping` | なし | 計測が有効なときだけ、ホットキーで出したあとに送る。画面は次の描画で `perf_mark("shown")` を返す（8.2） |

### 3.2 自動保存（core の `AutoSave` と TLA+ の対応）

画面は入力のたびにデバウンスし、止まって 500 ミリ秒で `save_memo` を呼ぶ。接続層は要求を core の `AutoSave` に入れ、書き込みを 1 本ずつ流す。

```mermaid
sequenceDiagram
  participant UI as 画面（autosave.ts）
  participant A as 接続層（saver.rs）
  participant C as core（AutoSave）
  participant D as ディスク
  UI->>A: save_memo(text)
  A->>C: submit(text)
  loop 書くものがある間
    A->>C: start_write()
    C-->>A: WriteJob（中身・保存先）
    A->>D: write_atomic
    A->>C: finish_write(結果)
  end
  Note over A,UI: 終了: request_quit → flush-request → UI が save_memo と flush_done → can_quit で終わる
```

`AutoSave` の状態:

| 項目 | 意味 |
|---|---|
| `pending: Option<Arc<str>>` | まだ書いていない最新の要求（新しい要求が来たら置き換える） |
| `writing: Option<WriteJob>` | 書き込み中の仕事（1 つまで）。`WriteJob.content` も `Arc<str>` で、`pending`・`latest` と同じ本文を共有する（複製しない。8.1） |
| `latest: Arc<str>` | 受け取った最新の中身（保存先を変えたとき、新しい場所に書く） |
| `target: PathBuf` | 今の保存先のフォルダ |
| `phase: Running \| Quitting { flushed } \| Done` | 終了の進み具合 |

仕様（`spec/AutoSave.tla`）と実装の対応表:

| TLA+ の動作 | core（`autosave.rs`） | 画面 | モデルベーステストの操作 |
|---|---|---|---|
| `Type(v)` | —（画面の中だけ） | `autosaver.input` | `Type` |
| `Revert` | —（画面の中だけ） | `autosaver.input`（前にあった中身に戻す入力。例: 打って消す） | `Type`（短い文字列の組から選ぶので、前と同じ中身がよく出る） |
| `TimerFire` | `submit` | デバウンスの時間切れ → `save_memo`（前に送った中身と同じなら送らない） | `Tick` |
| `Hide` | `submit`（`flush-request` hide のあと） | `autosaver.flush`（同じなら送らない） | `Hide` |
| `StartWrite` | `start_write` | — | `StartWrite` |
| `FinishWrite` | `finish_write(Ok)` | — | `FinishWrite` |
| `ChangeDir(p)` | `change_dir` | `choose_save_dir` | `ChangeDir` |
| `RequestQuit` | `request_quit` | — | `Quit` の前半 |
| `Flush` | `submit` ＋ `flush_received` | `flush` ＋ `flush_done` | `Quit` の中 |
| `QuitDone` | `can_quit` が真 → 終了 | — | `Quit` の後半 → `Restart` |

不変条件と性質（TLA+ とモデルベーステストで同じものを確かめる）:

- `AtMostOneWrite`: 書き込み中の仕事は 1 つまで
- `DiskHoldsTypedContent`: どの保存先のディスクの中身も、いつか入力された中身（または空）
- `QuitSavesLatest`: 終了が終わったら、今の保存先のディスクの中身は最後に入力した中身
- `IdleMeansSaved`: 要求も書き込み中もないとき、今の保存先には受け取った最新の中身がある（保存先を変えた直後も含む）
- `SentIsLatest`: 画面が前に送った中身は、core が受け取った最新の中身と同じ（同じ中身を送らなくてよい根拠）
- `NoUnsentInput`: 送っていない入力がなければ（タイマーが止まっていれば）、core は画面の今の中身を受け取っている（同じ中身を送らない判定が、送るべき中身を落としていない）
- `QuitEventuallyDone`（活性）: 終了を求めたら、いつか終わる（公平性の下で）

仕様の変数と実装の項目の対応:

| TLA+ の変数 | 実装 | 補足 |
|---|---|---|
| `editor` | 画面の本文（`autosaver` が持つ今の中身） | 中身は版番号で表す。0 は起動時の中身、入力のたびに 1 増える |
| `typed` | —（仕様だけの記録） | これまでに画面にあった中身の集合。`DiskHoldsTypedContent` に使う |
| `timerArmed` | 画面のデバウンスのタイマー | 真なら、まだ送っていない入力がある |
| `sent` | `autosaver` の前に送った中身 | 同じ中身なら送らない判定に使う。`SentIsLatest`（`sent = latest`）が成り立つので、送らなくても core はその中身を持っている。IPC の失敗は仕様で扱わず、画面は失敗したら `sent` を忘れる（次は送る） |
| `pending` | `AutoSave.pending` | `None` は `Option::None` |
| `writing` | `AutoSave.writing`（`WriteJob` の中身・保存先） | |
| `disk` | 保存先ごとのファイルの中身 | 書き込みはアトミック（`FinishWrite` で一度に置き換わる） |
| `target` | `AutoSave.target` | |
| `latest` | `AutoSave.latest` | 仕様では起動時の中身（0）から始まるので `Option` ではない |
| `phase` | `AutoSave.phase` | `"flushing"` = `Quitting { flushed: false }`、`"quitting"` = `Quitting { flushed: true }` |
| `frontendFrozen` | 接続層の 2 秒の待ち（3.2 末尾） | `RequestQuit` のときに真偽どちらにもなりうる |

仕様の決めごと:

- 画面が固まっている場合は、`RequestQuit` で `frontendFrozen` が真になる並びとして扱う。そのときの `Flush` は「接続層が 2 秒待って先へ進む」を表し、新しい中身は届かない。このため `QuitSavesLatest` は「ディスク = `latest`」を常に、「ディスク = `editor`」は画面が応答していたときだけ求める。
- `Flush` のあと、画面は入力を受け付けない（`Type`・`TimerFire` は `running` と `flushing` の間だけ）。
- `Hide` は、まだ送っていない入力があるときだけ送る。`TimerFire` と `Hide` は、本文が前に送った中身（`sent`）と同じなら送らない（タイマーだけ止める）。終了の `Flush` は同じでも送る。
- `Revert` は、本文を前にあった中身（`typed` のどれか）に戻す入力（打って消すなど）。前に送った中身に戻る並びも含み、同じ中身を送らない判定が働く・働かない両方の並びを作る。
- `ChangeDir` は `running` の間だけ。書き込み中の仕事は古い保存先に書き終え、新しい保存先へは `pending`（なければ `latest`）を書く。
- 終了したあとは `Terminated`（足踏み）だけが起きる。これで TLC のデッドロックの検査を有効のまま使える（`-deadlock` は付けない。本当に動けなくなる状態は見つけられる）。
- `AtMostOneWrite` は、`writing` が 1 つの値なので今の形では必ず成り立つ。書き込みを複数持つ形に変えたときの見張りとして残す。
- 弱公平性は `StartWrite`・`FinishWrite`・`Flush`・`QuitDone` に付ける。
- 定数は `MaxEdits = 3`、`Paths = {p1, p2}`。36,922 状態で 1 秒ほどで終わる（2026-12-10、TLC 2.19 / tla2tools v1.7.4。`Revert` と `sent` を足す前は 2,592 状態）。

検査が働くことの確認（2026-12-10）。次のようにわざと壊した版で TLC を流し、どれも反例を出して 0 以外で終わることを確かめた（壊した版はコミットしていない）:

| 壊し方 | TLC の結果 |
|---|---|
| `QuitDone` で `pending = None` を求めない | `QuitSavesLatest` の違反 |
| `ChangeDir` で新しい保存先への要求を積まない | `IdleMeansSaved` の違反 |
| 画面が応答しているのに `Flush` で中身を送らない | `QuitSavesLatest` の違反 |
| `FinishWrite` の弱公平性を外す | `QuitEventuallyDone` の違反（時相の反例） |
| `Submit` で `sent` を更新しない | `SentIsLatest` の違反 |
| 同じかの判定を、前に送った中身ではなくディスクの中身と比べる | `NoUnsentInput` の違反 |
| 同じかの判定を「前にあった中身のどれかと同じ」にする | `NoUnsentInput` の違反 |

書き込みの失敗（読み取り専用など）は TLA+ では扱わず、core のテストで確かめる。失敗したら、その中身を `pending` に戻し（新しい要求があればそちらを優先）、`save-error` を出す。次の要求か 5 秒後の再試行で書き直す。

終了のときに画面が応答しない場合（固まった等）は、接続層が 2 秒待ってから、受け取っている最新の中身を書いて終わる。

終了の手順（`quit.rs`）: トレイの「終了」または OS からの終了の求め（`RunEvent::ExitRequested` で、`app.exit` から来たものでないとき）→ `request_quit` → `flush-request(quit)` → `flush_done` を最大 2 秒待つ（来なければ `flush_received` で先へ進む）→ 書き終えるのを最大 10 秒待つ（失敗の待ち時間は飛ばしてすぐ書き直す）→ 間引きでまだ書いていない設定を書く（`persist_pending_settings`）→ `mark_done` → `app.exit(0)`。書き込みが失敗し続けると終われないので、10 秒の上限を設けた。上限を過ぎたら、書けていない中身があってもログに残して終わる。

### 3.3 表示・非表示

- ホットキー・トレイの左クリック・トレイのメニュー「表示／隠す」は、同じ `toggle_visibility` を呼ぶ。
- メモウィンドウは起動時に 1 度だけ作り、隠す・出すで作り直さない。ホットキーの処理の中ではファイルや設定を読まない（8.1）。
- 隠すとき: `flush-request(hide)` を出し、ウィンドウを隠す（保存は裏で続く）。設定ウィンドウ・ショートカットキーのウィンドウが開いていれば閉じる（破棄する。隠している間のメモリに残さないため。設定は変えたその場で保存しているので失うものはない）。全画面は戻さない（出し直すと全画面のまま）。
- 表示するとき: ウィンドウを出し、最前面を設定の `alwaysOnTop` のとおりに付け直し、本文にフォーカスを当てる。設定ウィンドウは戻さない（Q-028）。

### 3.4 起動

1. 設定ファイルを読む（壊れていれば既定値で埋め、壊れたファイルは `settings.json.broken` に退避）。
2. 保存先の残りかすの一時ファイル（`.memo.txt.tmp-*`）を消す。
3. メモウィンドウを `tauri.conf.json` の設定から作り、大きさを設定から決め、マウスのある画面の作業領域の中央に置く（`place_window`。外枠と見える部分の差を引いて置き直す）。
4. ホットキーを登録する。失敗したら `hotkey-status` で知らせる。
5. トレイを出す。自動起動の設定を OS に合わせる（Windows ではレジストリを読み書きするので、別スレッドで行い、起動の流れを待たせない。`update_settings` との競合を防ぐため、OS への読み書きは鍵で囲み、欲しい値は鍵を取ったあとに今の設定から読む。8.1）。
6. 画面は、知らせの待ち受け（`listen` 4 つ）をまとめて待ち、そのあと `load_memo`・`get_settings`・`hotkey_status` をまとめて待つ。本文を出して入力を受け付けたら `perf_mark("ready")` を送る。

設定ウィンドウは起動時には作らない。`open_settings` で初めて作り、閉じたら破棄する（メモを隠したときも閉じる。8.1）。ショートカットキーのウィンドウも同じ（`open_shortcuts` で初めて作る。Q-030）。

開くときのちらつきを防ぐ（Q-029）: `tauri.conf.json` で設定ウィンドウを `visible: false` にし、隠したまま作る。画面（`settings/main.ts` → `lib/settingsStartup.ts` の `startSettingsWindow`）は、知らせの待ち受け・設定とキーの状態の読み込み・最初の描画を終えてから、読み込み中の印（`<html data-loading>`。この間は CSS の `transition` を止める）を外し、`settings_ready` を呼ぶ。接続層はそこでウィンドウを見せる。読み込みに失敗しても知らせを出して見せる。画面から知らせが来ないとき（スクリプトが読めないなど）に備え、作ってから 2 秒たってもまだ見せていなければ接続層が見せる。見せるのは、ウィンドウを作るたびに進める世代（`window.rs` の `WindowReveal`。ショートカットキーのウィンドウと同じ型）ごとに一度だけ（`settings_ready` と予備の先のほう）。予備のスレッドは自分の世代のときだけ見せる（閉じてすぐ開き直した別のウィンドウを早く見せない）。予備で見せたあとに `settings_ready` が届いても前に出し直さない。ウィンドウがあるときに開くと、見せたあとならそのまま前に出し、まだ見せていない（描画中）なら何もしない。

## 4. データ設計

### 4.1 メモ

- `<保存先>/memo.txt`、UTF-8、BOM なし。改行は入力されたまま（変換しない）。
- 原子的な書き込み: 同じフォルダに `.memo.txt.tmp-<乱数>` を作って書き、`sync_all` してから `rename` で置き換える（Windows でも `std::fs::rename` は置き換えができる）。失敗したら一時ファイルを消す。
- 保存先の既定: アプリのデータフォルダ（`%APPDATA%\com.pinmemo.app`）。

### 4.2 設定（`settings.json`）

置き場所はアプリの設定フォルダ（保存先を変えても動かさない）。キーは camelCase。

| 項目 | 型 | 既定値 | 検証（外れたら既定値） |
|---|---|---|---|
| `version` | number | `1` | 1 だけ |
| `theme` | string | `"mono"` | `themes.json` の ID のどれか |
| `appearance` | `"system" \| "light" \| "dark"` | `"system"` | 3 つのどれか |
| `hotkey` | string | `"Super+Shift+E"` | `Hotkey::parse` が通り、禁止の組み合わせでない |
| `saveDir` | string \| null | `null`（既定のフォルダ） | 絶対パス。null は既定 |
| `fontSize` | number | `14` | 10〜32 の整数 |
| `fontFamily` | string | `"system"` | 1〜64 文字。制御文字と `;{}<>"\` を含まない。`"system"` は OS の標準フォント |
| `fontColor` | string | `"theme"` | `"theme"`（テーマに合わせる）か `#rrggbb`（16 進 6 桁。大文字も受け付け、小文字にして持つ）。ない・外れた値は `"theme"`（F-016、Q-022） |
| `opacity` | number | `100` | 30〜100 の整数（%） |
| `autostart` | boolean | `false` | — |
| `alwaysOnTop` | boolean | `true` | ない・真偽値でなければ `true`（古い設定は今までどおり最前面。Q-028） |
| `windowSize` | `{ width, height }` | `{ 320, 240 }` | 論理ピクセル。幅 200〜4000、高さ 120〜4000 |
| `shortcuts` | `{ [操作の ID]: string }` | 下の表 | 操作ごとのメモの中のキー（`""` は「なし」）。ない・オブジェクトでなければ全部を既定に。知らない ID は捨て、無い ID・`Hotkey::parse_memo` が通らない値はその ID だけ既定に。そのあと、`hotkey` と、一覧の順に前の操作とぶつかるものを `""` にする（Q-030） |
| `vimMode` | boolean | `false` | ない・真偽値でなければ `false`（Vim モード。実験。9.7。Q-036） |
| `vimrcPath` | string \| null | `null`（設定フォルダの `vimrc`） | 絶対パス。null は既定（9.7） |

`shortcuts` の既定（一覧の順。core の `shortcuts::Action`、画面の `MEMO_SHORTCUTS`）: `alwaysOnTop` `Ctrl+Alt+T`、`fullscreen` `F11`、`fontLarger` `Ctrl+=`、`fontSmaller` `Ctrl+-`、`fontReset` `Ctrl+0`、`opacityUp` `Ctrl+Alt+Up`、`opacityDown` `Ctrl+Alt+Down`、`toggleScheme` `Ctrl+Shift+L`、`insertDate` `Ctrl+;`、`insertTime` `Ctrl+Shift+;`、`openSettings` `Ctrl+,`、`hideMemo` `Esc`。

キーで一歩変える値（`Settings::apply_step`）: 文字の大きさは ±1px（10〜32 で止める）、元の大きさは 14px（`DEFAULT_FONT_SIZE`）。透明度は ±10%（`OPACITY_STEP`。30〜100 で止める）。ライト・ダークは、今の配色（「システム」なら OS）の反対を `light` か `dark` にする。

寛容な読み込み: JSON として読めなければ全部を既定値に、読めれば項目ごとに検証して、外れた項目だけ既定値にする。知らない項目は捨てる。

### 4.3 キーの文字列

- 形: 修飾キーを `Super`、`Ctrl`、`Alt`、`Shift` の順に `+` でつなぎ、最後に主キー。例: `Super+Shift+E`（Windows の書き方「Win + Shift + E」に合わせて Win キーを先に出す）。
- 読むときは大文字・小文字を区別せず、別名（`Control`、`Win`、`Cmd`、`Meta`、`Option`）も受け付けて、上の形に正規化する。
- 主キー: `A`〜`Z`、`0`〜`9`、`F1`〜`F24`、`Space`。メモの中のキー（Q-030）だけ、さらに `Esc`、矢印（`Up`・`Down`・`Left`・`Right`。`ArrowUp` なども読む）、記号 `=` `-` `;` `,` `.` `/` `'` `[` `]` `\` `` ` ``（英語配列の刻印。`+` は区切りなので使わない）。
- メモの中のキー（`Hotkey::parse_memo`）で弾くもの: `Super` を含む。`Ctrl`・`Alt` のどちらもない（ただし F キーは Shift だけ・修飾なしでよく、`Esc` は修飾なしでよい）。文字入力の基本の操作（`Ctrl+A`・`C`・`V`・`X`・`Z`・`Y`、`Ctrl+Shift+Z`・`V`、`Ctrl`（+`Shift`）+矢印）。表示・非表示のキーと同じ Windows の予約（`Alt+F4`・`Alt+Space` など）。
- 表示・非表示のキー（`Hotkey::parse`）は `Esc`・矢印・記号を弾く（`NotForGlobal`）。
- 弾くもの:
  - 修飾キーがない、または `Shift` だけ（文字入力と区別できない）。ただし `F1`〜`F24` は修飾キーなしも弾く。
  - Windows が使う組み合わせ: `Super` だけ＋文字・数字（Win+E、Win+L など全般）、`Super+Shift+S`、`Super+Shift+M`、`Super+Shift+<数字>`、`Super+Ctrl+D`、`Super+Ctrl+F4`、`Super+Alt+<文字・数字>`（Xbox Game Bar）、`Super+Ctrl+Shift+B`、`Alt+F4`、`Alt+Space`。
- 表示（バー）: Windows では `Super` を `Win` と出す（`Win+Shift+E`）。macOS・Linux では `Super`。矢印は `↑` `↓` `←` `→`、`Esc` はそのまま。

### 4.4 テーマ（`themes.json`）

```json
{
  "themes": [
    {
      "id": "catppuccin",
      "name": "Catppuccin",
      "group": "popular",
      "source": "https://github.com/catppuccin/catppuccin",
      "license": "MIT",
      "variants": {
        "light": { "label": "Latte", "bg": "#eff1f5", "fg": "#4c4f69", "bar": "#e6e9ef", "barFg": "#4c4f69", "accent": "#1e66f5" },
        "dark":  { "label": "Mocha", "bg": "#1e1e2e", "fg": "#cdd6f4", "bar": "#181825", "barFg": "#cdd6f4", "accent": "#89b4fa" }
      }
    }
  ]
}
```

- `group` は `simple`（シンプルな色）か `popular`（人気のテーマ）。
- `variants` は `light` と `dark` の少なくとも片方。片方だけのテーマは、表示モードにかかわらずその配色を使い、設定画面に「このテーマはダークだけです」などと出す。
- 色は `bg`（本文の背景）、`fg`（本文の文字）、`bar`（バーの背景）、`barFg`（バーの文字）、`accent`（本文のカーソルと選択の色）。ウィンドウの縁の枠の色は `bg` と `fg` から、フォーカス中の枠の色は `bg` と `accent` から計算する（2.3 の「メモ画面の見た目」）。`fg/bg` と `barFg/bar` のコントラスト比は 4.5:1 以上、`accent/bg` は 3:1 以上（テストで全組み合わせを確かめる）。
- 透明度はウィンドウ全体ではなく背景色の不透明度として当てる（文字は薄くしない）。
- 設定の文字の色（`fontColor`）が `#rrggbb` のときは、`fg` だけをその色に置き換える（`--fg`。本文の文字と、選んだ文字の色）。表示モード・OS のテーマでは変えない。`barFg`・`accent`・縁の枠（`--border`）はテーマのまま。設定画面は、出うる背景（`resolveScheme` を OS のライト・ダークの両方で求めたもの）と比べ、コントラスト比が 4.5:1 未満なら「背景（ダーク）とのコントラスト比が 2.1:1 で、読みにくいかもしれません」のような注意を出す。保存は止めない。
- 出典とライセンスは [docs/06_themes.md](../06_themes.md) に記す。

## 5. 設定値・環境変数

アプリがふだん使う環境変数はない。計測用（`PIN_MEMO_PERF`）と開発用の環境変数だけがある。

| 変数名 | 説明 | 必須 | 例 |
|---|---|---|---|
| `CARGO_HOME` | サンドボックスで `~/.cargo` に書けないとき、プロジェクトの中に向ける | 任意 | `$PWD/.cargo-home` |
| `PIN_MEMO_PERF` | `1` のとき、時間を設定のフォルダの `perf.log` に書く（8.2）。リリース版でも使える。ふだんは付けない | 任意 | `1` |
| `PIN_MEMO_CONFIG_DIR` | E2E の組み立て（feature `e2e`）だけが読む。設定・メモの置き場所を一時フォルダに向ける | E2E のみ | `/tmp/pin-memo-e2e` |
| `TLA2TOOLS_VERSION` | `scripts/tlc.sh` が取得する tla2tools.jar の版（既定はスクリプトに固定） | 任意 | `1.8.0` |

## 6. エラー処理・ログ

| 起きること | 扱い |
|---|---|
| 設定ファイルが壊れている | 既定値で埋めて起動し、壊れたファイルを `settings.json.broken` に退避する |
| メモの書き込みに失敗 | 中身を捨てずに持ち続け、`save-error` でバーに知らせ、5 秒後と次の入力で書き直す |
| メモの読み込みに失敗（ファイルがない） | 空のメモで始める |
| メモの読み込みに失敗（読めない・UTF-8 でない） | 空で始めると上書きしてしまうので、`memo.txt` を `memo.txt.unreadable-<時刻>` に退避してから空で始め、知らせる（`load_memo` の `notice`）。退避もできなければ起動を止める |
| ホットキーの登録に失敗 | 他の設定はそのまま。バーと設定画面に「キーを登録できませんでした」と出す |
| 保存先の変更で新しい場所に書けない | 保存先を元に戻し、設定画面に知らせる |

ログは標準エラーに出す（`log` の代わりに `eprintln!`。依存を増やさないため）。

## 7. テスト方針

| 種類 | 対象 | 方法・置き場所 |
|---|---|---|
| ユニット（Rust） | core の各モジュール | 各モジュールの `#[cfg(test)]` |
| 結合（Rust） | core ＋ 実ファイル | `crates/core/tests/storage_it.rs`（`tempfile`） |
| プロパティベース（Rust） | 基本設計 7.2 の core の性質 | `crates/core/tests/properties.rs`（`proptest`） |
| モデルベース（Rust） | 自動保存・表示・設定・保存先・再起動 | `crates/core/tests/model.rs`（`proptest-state-machine`）。操作の名前は 3.2 の対応表 |
| ユニット・プロパティ・モデル（画面） | `src/lib/`、`src/memo/controller.ts` | `tests/*.test.ts`（Vitest + jsdom + fast-check） |
| コントラスト | すべてのテーマ × 配色、文字の色の注意 | `tests/themes.test.ts`、`tests/fontColor.test.ts` と core の `theme` のテスト |
| E2E | 組み立てたアプリ | `e2e/`（WebdriverIO + tauri-driver、feature `e2e`）。設定は `e2e/wdio.conf.ts`、場面は `e2e/specs/memo.e2e.ts`。失敗したときの画面は `e2e/.artifacts/` |
| 形式検証 | 自動保存 | `spec/AutoSave.tla`、`scripts/tlc.sh` |
| ベンチマーク | core の書き込み・自動保存 | `crates/core/tests/bench.rs`（`#[ignore]`。8.4） |
| Vim モード（実験） | `vimrc.rs`・`vim_keys.rs`、`src/lib/vimStatus.ts` など、E2E の Vim モードの場面 | 9 章と [基本設計 12.4](basic_12_vim.md)。CodeMirror につなぐ `src/memo/vimEditor.ts` は E2E で確かめ、カバレッジと Stryker の対象にしない |
| ミューテーション | core と `src/lib/`・`src/memo/controller.ts` | cargo-mutants、StrykerJS（`stryker.config.json`、`mutation.yml`）。スコアでは落とさない |

## 8. 性能とメモリ

方針は [基本設計 11 章](basic_11_performance.md)、経緯は [Q-014](../qa/Q-014.md)。数値の目標は、実機で計ってから決める（要件の未決事項 2）。

### 8.1 入れた削り方

| 対象 | やっていること | 効くはずのもの |
|---|---|---|
| ホットキー | メモウィンドウは起動時に 1 度だけ作り、隠す・出すは `hide`・`show` だけにする。ホットキーの処理（`window::on_hotkey` → `toggle`）は、表示の状態を切り替えて、表示・最前面・フォーカス（隠すときは `flush-request` と `hide`）を呼ぶだけ。ファイル・設定は読まない | ホットキーから表示まで |
| 起動（接続層） | 自動起動の OS への反映（Windows ではレジストリの読み書き）を別スレッドに回し、setup を待たせない。OS への読み書きは `AppState.autostart`（`autostart.rs` の `AutostartLock`）の鍵で囲み、欲しい値は鍵を取ったあとに今の設定から読む。`update_settings` の切り替えも同じ鍵の中で行う（起動の直後に設定を変えても、OS と設定が食い違わない）。そのため `update_settings`（メインスレッドで走る）は、起動時の反映と重なったとき、自動起動の鍵を待つことがある（レジストリの読み書きの間だけ）。設定ウィンドウは起動時に作らない | 起動 |
| 起動（画面） | 待ち受け（`listen`）4 つを `Promise.all` でまとめて待つ（IPC の往復が 4 回分から 1 回分に）。そのあと `load_memo`・`get_settings`・`hotkey_status` もまとめて待つ（前から） | 起動 |
| 入力 | キーを打つたびに走るのは、デバウンスのタイマーの掛け直しだけ。本文全体（`textarea.value`）は読まず、読む関数を渡す。読むのは送るときだけ | 入力中の CPU（メモが大きいほど効く） |
| 保存 | 前に送った中身と同じなら `save_memo` を送らない（打って消したとき、隠すとき）。終了の Flush は同じでも送る。書き込みは今のまま専用のスレッド（`saver.rs`）で行う | 入力・保存の軽さ（IPC・ディスクの書き込みを減らす） |
| メモリ（core） | `AutoSave` の `pending`・`latest`・`WriteJob.content` は `Arc<str>` で同じ本文を共有し、core の中では複製しない。IPC で受け取った `String` から `Arc<str>` への変換（複製 1 回）は残り、`Saver::submit` がロックを取る前に行う（ロックの中で行うと、大きなメモの間、保存のスレッドや `load_memo` を待たせる）。前は 1 回の保存で本文を 2 回複製し、書き込み中は最大 3 つ持っていた。`Saver::latest` も複製せずに返す（ただし `load_memo` は画面へ渡すために `String` へ 1 回複製する。起動と画面の読み直しのときだけなので軽い） | 保存のときのメモリと時間（メモが大きいほど効く） |
| メモリ（WebView） | 設定ウィンドウ（とショートカットキーのウィンドウ）は `open_settings`（`open_shortcuts`）で初めて作り、閉じたら破棄する（Tauri の既定。`on_window_event` はメモウィンドウの閉じるだけを止める）。開いていない間は WebView のメモリを使わない | 常駐メモリ |
| メモリ（タイマー） | 隠している間に動くものは置かない（画面はデバウンスのタイマーだけで、入力がなければ動かない。接続層の保存のスレッドは要求が来るまで眠る。大きさの保存の待ちは、大きさを変えたときだけ） | 隠しているときの CPU |
| 画面の依存 | 実行時の依存は `@tauri-apps/api` だけ（使っていなかった `@tauri-apps/plugin-dialog` を外した。ダイアログは Rust 側から開く） | 組み立ての大きさ |
| 組み立て | 8.3 | 起動・大きさ |

### 8.2 計測の仕組み（`PIN_MEMO_PERF`）

環境変数 `PIN_MEMO_PERF=1` で起動したときだけ、設定のフォルダの `perf.log`（Windows は `%APPDATA%\com.pinmemo.app\perf.log`）に 1 行ずつ追記する。オフのとき（ふだん）は、有効かを見るだけで何もしない（画面も `perf-ping` を待ち受けない）。リリース版のまま計れる。

1 行の形: `<UNIX 時刻（ミリ秒）>\t<名前>\t<ミリ秒>`

| 名前 | 計る区間 | 記録する場所 |
|---|---|---|
| `startup.setup_ms` | 起動（`run` の始まり）→ setup の終わり（設定・メモの読み込み、配置、ホットキー、トレイ） | `lib.rs` |
| `startup.ready_ms` | 起動 → 画面が本文を出して入力を受け付けた（`perf_mark("ready")`） | `commands::perf_mark` |
| `hotkey.show_ms` | ホットキーを受けた → 出す処理（表示・最前面・フォーカス）が戻った | `window::on_hotkey` |
| `hotkey.painted_ms` | ホットキーを受けた → 出した画面が次の描画を終えた（`perf-ping` → `requestAnimationFrame` → `perf_mark("shown")`） | `commands::perf_mark` |
| `hotkey.hide_ms` | ホットキーを受けた → 隠す処理が戻った | `window::on_hotkey` |
| `save.write_ms` | メモ 1 回の書き込み（一時ファイルに書き、`sync_all`、置き換え） | `saver.rs` |

- 「起動」は、プロセスが `run` に入った時刻。OS がプロセスを作ってから `main` までの時間は入らない。実機では、ストップウォッチやタスクマネージャーと合わせて見る（[使い方 5.5](../03_usage.md)）。
- 計測の印は `perf_mark` コマンドで受け取る。知らない名前は無視する。
- 常駐メモリと入力中の CPU は、アプリの中からは計らない（WebView2 のプロセスはアプリの外にあるため）。タスクマネージャーで計る（使い方 5.5）。

### 8.3 組み立ての設定

`Cargo.toml` の `[profile.release]`: `codegen-units = 1`、`lto = true`、`opt-level = "s"`、`panic = "abort"`、`strip = true`（前から入っていた）。

`opt-level` の比べ（2026-12-10、Linux x86_64 での `cargo build --release -p pin-memo` の実行ファイル。Windows の大きさとは違うが、差の向きは同じはず）:

| `opt-level` | 実行ファイルの大きさ |
|---|---|
| `"s"`（採用） | 5,057,680 バイト（約 4.8 MiB） |
| `3` | 6,833,424 バイト（約 6.5 MiB、+35%） |
| `"z"` | 4,683,872 バイト（約 4.5 MiB。この変更のあとのコードで比べた。同じコードの `"s"` は 5,064,800 バイトなので -7.5%） |

`"s"` にした。`"z"` はさらに小さいが、ループの最適化なども抑えるので、差の小ささ（約 0.4 MiB）に見合わないと判断した。アプリの重い部分は WebView（アプリの外のプロセス）とディスクの書き込みで、Rust の計算の速さはほとんど効かない。小さい方が読み込み（起動）とメモリ（コードの分）に効く。実機の計測で起動が遅ければ、3 と比べ直す。

画面（Vite）: 最小化する、ソースマップを出さない、`modulePreload` のポリフィルを入れない（WebView2・WebKitGTK は対応済み）。

### 8.4 ベンチマーク

依存を足さず、`#[ignore]` を付けた計測用のテスト（`crates/core/tests/bench.rs`）で置く。

```bash
cargo test --release -p pin-memo-core --test bench -- --ignored --nocapture
```

| 計るもの | 結果（2026-12-10、Linux・tmpfs の上。ディスクの速さは実機と違う） |
|---|---|
| `write_memo`（1 KB・100 KB・1 MB） | 0.024 ms・0.070 ms・0.330 ms（中央値） |
| `save_memo` の道筋（`String` → `Arc<str>` の複製 1 回 ＋ `submit` → `start_write` → `finish_write`） | 1 MB で 16.37 µs、100 KB で 1.40 µs。共有する前の複製 2 回は 1 MB で 32.66 µs、100 KB で 2.73 µs（約半分になった） |

### 8.5 計ってから決めること（未決）

- 数値の目標（要件の未決事項 2）。
- WebView2 の `MemoryUsageTargetLevel`（隠している間、WebView2 にメモリを減らすよう頼む）。Windows だけのコード（`webview2-com`）が要り、このサンドボックスでは Windows 向けに組み立てて確かめられない。出すときに戻す時間がかかるおそれもあるので、実機の値を見てから決める。
- WebView2 の起動の引数（`additional_browser_args`）でメモリを減らす案。描画や透明のウィンドウへの影響を実機で確かめてから決める。
- メモ画面の JS（約 13 KB、テーマの一覧を含む）を、さらに分ける・HTML に埋め込む案。読み込むファイルの数が起動に効くかを、計測の結果を見てから決める。

## 9. Vim モード（実験。F-020〜F-023）

方針と方式の比較は [基本設計 12 章](basic_12_vim.md)、経緯と決定は [Q-036](../qa/Q-036.md)。方式 A（Vim モードのときだけ CodeMirror 6 と `@replit/codemirror-vim`）で実装した。

### 9.1 足した依存

画面の `dependencies` に足した（インストーラーに入る。版は固定）。版は、公開から 2 週間以上たったもののうちいちばん新しいもの（2026-12-12 の時点）。`@codemirror/view` の最新 6.44.3 は 2026-12-10 の公開なので、6.44.2 にした。大きさは npm の tarball の ESM のファイル（最小化の前）と、それを `gzip -9` した値。

| パッケージ | 版 | 公開日 | ライセンス | 大きさ（最小化の前 / gzip） | 直接足すか |
|---|---|---|---|---|---|
| `@replit/codemirror-vim` | 6.4.0 | 2026-07-29 | MIT | 59 KB / 14 KB | 直接 |
| `@replit/codemirror-vim-core` | 0.1.0 | 2026-07-28 | MIT | 265 KB / 60 KB | 間接（上の依存） |
| `@codemirror/view` | 6.44.2 | 2026-11-26 | MIT | 504 KB / 121 KB（6.44.3 の値） | 直接（上の peer） |
| `@codemirror/state` | 6.7.6 | 2026-09-22 | MIT | 147 KB / 35 KB | 直接（peer） |
| `@codemirror/commands` | 6.11.2 | 2026-11-25 | MIT | 85 KB / 17 KB | 直接（peer） |
| `@codemirror/language` | 6.13.1 | 2026-10-07 | MIT | 97 KB / 25 KB | 直接（peer） |
| `@codemirror/search` | 6.7.3 | 2026-11-25 | MIT | 49 KB / 12 KB | 直接（peer） |
| `@lezer/common` | 1.5.7 | 2026-11-25 | MIT | 86 KB / 21 KB | 間接 |
| `@lezer/highlight` | 1.2.5 | 2026-09-28 | MIT | 30 KB / 8 KB | 間接 |
| `@lezer/lr` | 1.4.13 | 2026-11-25 | MIT | 73 KB / 18 KB | 間接 |
| `@codemirror/streamparser` | 6.0.0 | 2026-10-07 | MIT | 5 KB / 2 KB | 間接 |
| `style-mod` | 4.1.5 | 2026-11-17 | MIT | 8 KB / 3 KB | 間接 |
| `w3c-keyname` | 2.2.8 | 2023-06-07 | MIT | 3 KB / 1 KB | 間接 |
| `crelt` | 1.0.7 | 2026-06-27 | MIT | 1 KB / 0.5 KB | 間接 |
| `@marijn/find-cluster-break` | 1.0.4 | 2026-08-21 | MIT | 小さい | 間接 |

- 実際にビルドした大きさは、遅れて読むかたまり（`dist/assets/vimEditor-*.js`）で 405 KB（gzip 131 KB）。メモ画面の最初の JS は 27.5 KB（gzip 11.6 KB。足す前は 20.5 KB・gzip 8.6 KB）。
- 著作権者は、CodeMirror と Lezer の各パッケージが Marijn Haverbeke ほか、`@replit/codemirror-vim(-core)` も同じ MIT の本文（CodeMirror の Vim のキーの割り当てから来ている）。
- `THIRD_PARTY_LICENSES.md` の npm の部を作り直した（依存を変えたら `bash scripts/gen-third-party-licenses.sh` で作り直す）。
- 基本設計 11 章の「画面の依存は `@tauri-apps/api` だけにする」は、Vim モードのかたまりだけの例外にした（メモ画面の最初に読むかたまりには入れない）。

### 9.2 モードの切り替え

| モジュール | 責務 |
|---|---|
| `src/lib/bodyEditor.ts` | 本文の入れ物の型 `BodyEditor`（`getText`・`setText`・`insertText`・`setReadOnly`・`focus`・`hasFocus`・`cursor`・`setCursor`・`destroy`）と、今の textarea を包む `textareaEditor` |
| `src/memo/vimEditor.ts` | Vim モードの入れ物 `createVimEditor(opts)`。CodeMirror の `EditorView` に `vim()`・`history()`・`drawSelection()`・`EditorView.lineWrapping`・テーマ（9.9）・関所（9.5）を付ける。`applyConfig(cfg)` で vimrc を当てる。ex コマンド（`:w`・`:q`・`:wq`・`:x`）とクリップボード（9.4）もここ。`main.ts` が `import('./vimEditor')` で読む（Vite が別のかたまりにする） |
| `src/lib/vimConfig.ts` | 画面の決めごと（DOM にも CodeMirror にも触らない）: 結果の型、モードの札 `vimModeLabel`、ぶつかりの知らせ `conflictNotice`、vimrc の知らせ `vimrcNotice`、Vim に任せる操作 `vimOwnedActions`、Vim の API の呼び出し `vimCalls`、set の反映 `editorSettings`、入力を捨てるか `blocksChange` |
| `src/lib/vimInputGuard.ts` | 関所の `transactionFilter`（`inputGuard`）と、pin-memo が入れる変更の印 `pinMemoChange`（`load`・`insert`）。遅れて読むかたまりに入る |
| `src/memo/controller.ts` | Vim モードの状態を受けて画面に渡す（`setVimConfig`・`setVimNotices`）。`vimOwns(action)`・`saveNow()` |

- **切っているとき**は今の textarea のまま。`vimConfig` も呼ばない（vimrc を読まない）。
- **起動**: 本文を読み込んだあと、設定の `vimMode` が真なら `vim_config` を呼び、結果を画面に渡す。読み込む前に `vim-config-changed` が届いたら、読み込んでから渡す。読み込めなかったとき（編集できない）は渡さない。
- **起動したままの切り替え**: `update_settings` で `vimMode` が変わると、接続層が `vim-config-changed` を出す（入れたときは vimrc を読み直す）。`main.ts` は入れ物を替える。替える前に本文・カーソルの位置・フォーカスを取り、新しい入れ物に渡す（本文は同じなので保存は起きない）。textarea は消さずに隠す。読み込んでいる間に状態が変わったら、読み終えてから新しい状態に合わせる。
- **読み込みに失敗したら**、textarea のままにし、ステータスバーに「Vim モードを読み込めませんでした」と出す。
- **カーソル**: ノーマルモードで始まる。引き継いだカーソルが行末（最後の文字の後ろ）なら、最後の文字の上に置く（Vim と同じ。`normalCursor`）。
- **モードの表示**: `vim-mode-change` の知らせから、ステータスバーの保存の状態の左に `NORMAL` などの札を出す。コマンド行（`:`・`/`）は CodeMirror の下の小さな枠に出る。
- **ex コマンド**: `Vim.defineEx` で `write`（`w`。今の本文を必ず送って保存し、その保存の結果を待つ `controller.saveNow()`。前に失敗した保存のやり直しにもなる）・`quit`（`q`。メモを隠す）・`wq`・`xit`（`x`。保存できたときだけ隠す。保存できなければ隠さず、知らせが見える）を足した。使っている間に打った `:mapclear` 系・`:unmap` も、覚えている割り当てと合わせて扱うように差し替えた（Vim の既定のキーは外さない）。
- **編集できないとき**（読み込めなかった・終了の保存のあと）は、`EditorState.readOnly` を真にし、挿入モードでも contenteditable にしない。
- **メモの中のキー**: `main.ts` の `keydown` の待ち受けは今のまま。Vim が処理したキーは `@replit/codemirror-vim` が止めるので届かない。届いたキーでも、ぶつかっている操作（`controller.vimOwns`）で、Vim の本文が読み込まれていて本文の中で押されたときは、メモの操作をせず Vim に任せる（歯車などの上・読み込みの途中・読み込めなかったときは、今までどおりメモの操作をする）。ぶつかっていないキー（`Ctrl+=` など）は今までどおり効く。
- **挿入モードの Tab**: 字下げの文字を入れる（`set` の expandtab・shiftwidth・tabstop から決めた `indentUnit`。無ければタブ）。入れないと、フォーカスが本文の外へ出るため。
- **日付・時刻の入力**: `insertText` は `pinMemoChange.of('insert')` の印を付けた変更で入れる（どのモードでも入り、元に戻せ、保存の要求が出る）。

### 9.3 vimrc の置き場所と読み込み方

決定は案 1（ファイルのパス。Q-036 の決定 4）。

| 案 | 内容 | 良いところ | 気になるところ |
|---|---|---|---|
| 1（採用） | ファイルのパス。既定は設定フォルダの `vimrc`（`settings.json` の隣）。設定画面の「ファイルを選ぶ…」でほかのファイル（手元の `_vimrc` など）を選べ、「既定に戻す」で戻す | ふだん使っているエディタで書ける。手元の `_vimrc` をそのまま指せる（読めない行は飛ばして知らせる）。設定の JSON が長くならない | ファイルの場所を探す手間。ファイルの変化は見張らないので、書き換えたら「読み直す」を押す |
| 2 | 設定画面に貼る。中身を `settings.json` の `vimrc`（文字列）に持つ | ファイルを探さなくてよい | 設定画面に複数行の入力欄が要り、画面が長くなる（Q-030 の方針に反する） |
| 3 | 1 と 2 の両方 | どちらでも使える | どちらが効いているか分かりにくい |

- 読む時: Vim モードを入れたとき、起動して画面が `vim_config` を求めたとき（入れているときだけ）、`vimrcPath` を変えたとき、設定画面の「読み直す」を押したとき。ファイルの見張りはしない（常駐の仕事を増やさないため）。読んだ結果は接続層が覚え（`AppState.vim`）、パスが同じなら読み直さない。
- 読むのは接続層（`src-tauri/src/vim.rs` の `read_vimrc`）。ファイルを読むことがあるコマンドは async にし、同期のコマンド（`update_settings`・`set_shortcut`）からの知らせは別のスレッドで作る（OneDrive の上の遅いファイルでもメインスレッドを止めない）。知らせには世代を付け、比べることと知らせることを 1 つの鍵の中で行い、作っている間に新しい知らせが始まっていれば古い状態は出さない。設定画面とショートカットキーのウィンドウは、起動のときに取った状態より先に知らせが届いていれば、取った方を描かない。Vim モードを切ったら OS のクリップボードも読まない。大きさは 256 KB まで（超えたら読まずに理由を返す）。UTF-8 として読み、読めない文字は置き換える。ファイルが無ければ「結果なし・知らせなし」。読めなかった（権限・フォルダなど）ときは理由を返す。
- 解釈は core（`vimrc::parse(text) -> VimrcResult`）。ぶつかりは core（`vim_keys::conflicts`）。

### 9.4 vimrc の読み方（`crates/core/src/vimrc.rs`）

行ごとに読む。行の先頭と末尾の空白は無視する。先頭の `:` は読み飛ばす（`:set` も読む）。`\` で始まる続きの行は、前の行につなげてから読む（行番号は始まりの行）。先頭の BOM と CRLF も扱う。

| 行 | 扱い |
|---|---|
| 空の行、`"` で始まる行 | 読まずに通す（飛ばした行に数えない） |
| `let mapleader = ","`・`let g:mapleader = '\\'`・`let mapleader = "\<Space>"` | 以降の `<Leader>` をその文字に置き換える（Vim と同じく、その行より後の割り当てだけ）。既定は `\`。空の値は既定に戻す（Vim と同じ）。空白は `<Space>` にする |
| `let maplocalleader = …` | 以降の `<LocalLeader>` を置き換える。どちらも値の後ろの ` "…`（コメント）は除く |
| ほかの `let`、値が `'…'`・`"…"` でない `let` | 飛ばす |
| `map` 系・`noremap` 系（略し方も。`nn`・`ino` など） | 下の表のモードに割り当てる。`noremap` 系は `noremap: true` |
| `unmap` 系（`nunmap`・`iu` など） | その vimrc で前の行に同じモードで足した割り当て（いちばん新しいもの）を外す。合うものが無い（Vim の既定のキーなど）行は飛ばす |
| `mapclear` 系 | そのモードの vimrc の割り当てを全部外す |
| `set` / `se` / `setlocal` / `setglobal` | 下の表のとおり。1 行に複数（`set ts=4 sw=4 et`）も読む。行の後ろの ` "…`（コメント）は除く。読めない項目は、その項目だけ飛ばした行として出す |
| ほかの行（`Plug`・`call`・`function`・`autocmd`・`if`・`syntax`・`colorscheme`・`source`・`command` など） | 飛ばす（「pin-memo では使えないコマンドです」） |

| vimrc | 割り当てるモード（`@replit/codemirror-vim` の context） |
|---|---|
| `map` / `noremap` / `unmap` / `mapclear` | なし（ノーマル・ビジュアル・オペレーター待ち） |
| `nmap` / `nnoremap` / `nunmap` / `nmapclear` | `normal` |
| `vmap` / `vnoremap`、`xmap` / `xnoremap` など | `visual`（select モードはないので、x と v を同じに扱う） |
| `omap` / `onoremap` など | `operatorPending` |
| `imap` / `inoremap`、`map!` / `noremap!` など | `insert`（`map!` のコマンド行の分は無い） |
| `smap`・`cmap`・`lmap`・`tmap` 系 | 飛ばす（「pin-memo にはそのモードがありません」） |

- 割り当ての引数: `<silent>`・`<nowait>`・`<unique>`・`<buffer>`・`<special>` は読んで捨てる。`<expr>`・`<script>` がある行は飛ばす。引数は大文字・小文字を問わず、間に空白が無くてもよい（`<silent><expr>`。Vim と同じ）。
- 左辺・右辺の `<…>` の書き方は、`@replit/codemirror-vim` がキーの押し下げから作る名前にそろえる（`normalize_keys`。修飾キーは `C-`・`A-`・`M-`（Win）・`S-` の順、文字は `S-` が無ければ小文字、`<cr>` → `<CR>`、`<space>` → `<Space>` など）。Vim は `<C-J>` と `<c-j>` を同じに読むが、codemirror-vim は文字列をそのまま比べるため。`<Bslash>` は `\` にする。英字で始まる知らない `<…>`（`<Help>`・`<Plug>` など）がある割り当ては、押しても効かないので飛ばして知らせる（`<a>` のような 1 文字や記号を含むものは、文字としてそのまま残す）。左辺・右辺の `<Leader>`・`<LocalLeader>`（大文字・小文字を問わない）は置き換える。`\|` と `<Bar>` は `|` にして Vim に渡す。そのままの `|`（コマンドの区切り）がある行は飛ばす。`:` で始まる左辺（ex コマンドの割り当て）も飛ばす。左辺・右辺が無い行は飛ばす。

| set の項目 | 効き方 |
|---|---|
| `tabstop` / `ts`（1〜32） | CodeMirror の `tabSize` |
| `shiftwidth` / `sw`（0〜32。0 は tabstop と同じ）、`expandtab` / `et` | 字下げの単位（`indentUnit`）。noexpandtab ならタブ、そうでなければ空白 |
| `textwidth` / `tw`（0〜1000） | `gq` で折り返す幅（`Vim.setOption('textwidth')`） |
| `clipboard` / `cb` | 値に `unnamed` か `unnamedplus` を含めば、名前のないレジスタ（`"`）を OS のクリップボードにつなぐ（Q-036 の決定 6）。Vim と同じく `=` は置き換え（含まなければつながない）、`+=`・`^=` は足す（含まなければ前のまま）、`-=` は除く（`unnamed` を除けばつながない）。core は `unnamed`・空・`keep`（前のまま）を返す |
| `ignorecase` / `ic`、`smartcase` / `scs` | 読む（`@replit/codemirror-vim` の検索はいつもこの動き）。`noignorecase`・`nosmartcase` は効かないので飛ばす |
| ほか（`number`・`wrap`・`hlsearch`・`nocompatible` など） | 飛ばす（「知らない set の項目です」） |

クリップボードは、`@replit/codemirror-vim` のレジスタの管理（`registerController`）の `pushText`・`getRegister` に 1 度だけ差し込み、つないでいる間だけ、名前のないレジスタへのヤンク・削除を `navigator.clipboard.writeText` で書き、`p` は OS のクリップボードの文字を貼る。Windows は改行を CRLF にするので、読んだ文字は LF にそろえてから比べる（自分で書いた文字なら、行ごと・矩形のヤンクだったことを覚えておく）。名前のないレジスタに入る文字は、ヤンク・削除もビジュアルモードの `p` で置き換えた文字も `unnamedRegister.setText` を通るので、そこで書く（名前つきのレジスタ `"a` などへのヤンクは書かない）。OS のクリップボードは、ウィンドウにフォーカスが来たときと、本文の中でコピー・切り取りをしたときにも読み直す。読んでいる間にヤンクしたら、読んだ古い中身は捨てる。貼り付けは同期で行われるので、OS のクリップボードはウィンドウにフォーカスが来たときと、つないだときに先に読んでおく（`readText`）。

結果の形（`VimrcResult`、JSON でも同じ形）:

```text
{
  leader: "\\",
  mappings: [{ line: 3, kind: "map" | "unmap" | "mapclear", context: "normal" | "visual" | "insert" | "operatorPending" | null, lhs: "<Space>w", rhs: ":w<CR>", noremap: true }],
  options:  [{ line: 5, name: "tabstop", value: 4 }],
  skipped:  [{ line: 7, text: "Plug 'tpope/vim-surround'", reason: "pin-memo では使えないコマンドです" }],
}
```

- 画面は `applyConfig` で、`Vim.mapclear()` で前の割り当てを外してから、書いた順に `Vim.map`・`Vim.noremap`・`Vim.unmap` を呼ぶ。Vim の既定のキーは `unmap` しないので、`Vim.mapclear()` は足した割り当てだけを正しく外す。モードつきの `mapclear`（`nmapclear` など）は、`Vim.mapclear(ctx)` がモードなしの割り当てを挿入モードにまで写してしまうので使わず、そのモードに足した割り当て（覚えておく）を新しい順に `Vim.unmap` で外す。使っている間に打った `:unmap` も、足した割り当てだけを外す（`Vim.defineEx` で差し替えた）。Vim の側で弾かれた割り当ては飛ばす。`textwidth` は書かれていない・0・1 なら既定（80）に戻す。
- `unmap` 系で外せるのは、その vimrc で前の行に同じモードで割り当てたキーだけ（いちばん新しいもの）。Vim の既定のキーは外せない（その行は飛ばして知らせる。`@replit/codemirror-vim` で既定のキーを外すと、割り当ての表の数え方が崩れ、`mapclear` が既定のキーまで消すため）。
- 飛ばした行は、設定画面の Vim モードの欄に「何行目・その行（80 文字まで）・理由」で一覧にする。ステータスバーには「vimrc: N 行を飛ばしました」と出し、説明（`title`）に最初の 5 行を出す。0 行なら出さない。

### 9.5 挿入以外のモードで文字を入れない（IME を含む）

IME を OS の API で切ることはしない（Q-036）。

1. **contenteditable にしない**: 本文（`.cm-content`）は、挿入モード（置き換えを含む）で編集できるときだけ contenteditable にする（`EditorView.editable` を `Compartment` で切り替える）。ほかのモードでは contenteditable にせず、`tabindex="0"` でフォーカスとキーだけを受ける。入力できる欄でないので、打った文字・貼り付け・ドロップが入らず、IME もその間は働かない（日本語入力を入れたままでも、打ったキーは Vim のキーとして届く）。モードの知らせは CodeMirror の更新の途中に来ることがあるので、切り替えはマイクロタスクで行う（次のキーより先に終わる）。
2. **関所（`transactionFilter`）**: それでも届いた変更を捨てる。捨てるのはブラウザの入力から来た変更だけ（`userEvent` が `input.type`・`input.paste*`・`input.drop*`・`move*`（本文の中でのドラッグ）・`delete*`、IME の変換中の `input.type.compose*`）。`@replit/codemirror-vim` のコマンドの変更（`x`・`p` など。`input.type.compose` が付く）、元に戻す・やり直し、`pinMemoChange` の印の付いた変更は通す。判定は `blocksChange`（純粋な関数。テストしやすいように分けた）。

打鍵ごとに走るのは、モードと変換中かの真偽を見るだけで、本文は読まない（軽い）。headless の chromium で、CDP の IME の入力（`Input.imeSetComposition` と `Input.insertText`）を送り、ノーマルでは入らず、挿入では入り、Esc で戻ると入らないこと、フォーカスが本文に残ることを確かめた（開発のときの確認。リポジトリには入れていない）。実機の MS-IME での確認は基本設計 12.4 の実機の確認に入れた。

### 9.6 ぶつかりの見つけ方と知らせ方

- **Vim が使うキーの表**: `vim_keys.json`（リポジトリの直下）。`keymap` は `@replit/codemirror-vim-core` の既定の割り当てのうち `<` で始まるもの（`<` だけを除く）とモード。`fixed` は表の外で Vim が必ず使う Esc（ノーマルなどと挿入）。core が `include_str!` で読み、画面のテスト（`tests/vimKeys.test.ts`）が入っている版の `vim.js` から取り出したものと比べる（版を上げて食い違ったら落ちる）。
- **vimrc の割り当て**: `map` 系は左辺をそのモードで足す。`unmap` 系は、足した割り当てのうちキーとモードがちょうど合ういちばん新しいものを外す（`@replit/codemirror-vim` と同じ。既定のキーの `unmap` は vimrc.rs が飛ばすので、既定のキーは残る）。`mapclear` 系は vimrc で足したものだけを外す。Esc も外せない。
- **判定（`crates/core/src/vim_keys.rs`）**: メモの中のキー（`shortcuts`。表示・非表示のグローバルなキーは OS が先に取るので含めない）を、押したときに `@replit/codemirror-vim` が付ける名前にする（`vim_name`。`vimKeyFromEvent` と同じ作り方で、修飾キーは `C-`・`A-`・`M-`（Win）・`S-` の順、文字は押して出た文字（英語配列とみなす）。Ctrl+R → `<C-r>`、Ctrl+Shift+L → `<C-S-L>`、Alt+X → `<A-x>`、Esc → `<Esc>`）。Vim の割り当ては文字列をそのまま比べるので、各割り当ての 1 打目（`<C-r><register>` なら `<C-r>`。vimrc の割り当ては vimrc.rs が名前をそろえたもの）とその名前がちょうど同じものをぶつかりとする（`<M-x>` は Win+X の意味なので、Alt+X とはぶつからない）。`conflicts(shortcuts, vimrc) -> [{ action, keys }]` で一覧の順に返す。モードは分けない（Q-036 の決定 5）。既定のキーでは「メモを隠す（Esc）」がぶつかる。
- **知らせ方**:
  - ステータスバー: 保存の状態の後ろに `status__conflict`（赤。CSS 変数 `--danger`）で「ぶつかり: Esc（メモを隠す）」。2 件以上なら「ほか N 件」を付け、説明（`title`）に全部と直し方を 1 行ずつ。幅が足りなければ「…」で省略する（少なくとも頭の 2 文字ほどは出す）。Vim の知らせがある間は、版を隠す（知らせを長く見せる）。Vim モードで幅が 300px 以下のときは文字数も隠す。
  - `--danger` は `themes.ts` の `dangerColor`: 赤（バーが明るければ `#d32f2f`、暗ければ `#ff6b6b`）を、バーの色との比が 4.5:1 に届くまでバーの文字の色の方へ寄せる。全部のテーマと配色で 4.5:1 以上・赤みが残ることを `tests/themes.test.ts` で確かめる。
  - 設定画面: Vim モードの欄に、ぶつかりの一覧（キーと操作、直し方）を赤い枠と赤い字で出す。
  - ショートカットキーのウィンドウ: ぶつかっている行に赤い印と「Vim のキーと重なっています（Vim モードでは Vim が優先されます）」。キーを選ぶときは止めない。
  - Vim モードを切っているときは、どこにも出さない。メモのキーを変えたら（`set_shortcut`・`reset_shortcuts`）、接続層が `vim-config-changed` を出し直す。

### 9.7 設定の項目（`settings.json` に足した）

| 項目 | 型 | 既定値 | 検証（外れたら既定値） |
|---|---|---|---|
| `vimMode` | boolean | `false` | ない・真偽値でなければ `false`（古い設定は今までどおり） |
| `vimrcPath` | string \| null | `null`（設定フォルダの `vimrc`） | 絶対パスで制御文字を含まない。null は既定。ファイルが無くてもよい |

- `vimMode` は設定画面（`update_settings` の `changed` に `vimMode`）で変える。`vimrcPath` は `choose_vimrc`・`reset_vimrc_path` だけで変え、`update_settings` では変えない（設定画面が古い値を送っても戻さない。`merge_settings`）。
- 設定画面は「Vim モード（実験）」のまとまりに、スイッチ、vimrc のパスと「ファイルを選ぶ…」「既定に戻す」「読み直す」、読んだ結果（件数・読めなかった理由・ファイルが無いこと）、ぶつかりの一覧、飛ばした行の一覧を置く。

### 9.8 IPC（足したもの）

| 種類 | 名前 | 中身 |
|---|---|---|
| コマンド | `vim_config` | `VimConfig`: `{ enabled, path, defaultPath, result: VimrcResult \| null, error: string \| null, conflicts: [{ action, keys }] }`。切っているときは vimrc を読まず、`result` は null、`conflicts` は空 |
| コマンド | `reload_vimrc` | ファイルを読み直し、`vim-config-changed` を出して `VimConfig` を返す |
| コマンド | `choose_vimrc` | ファイルを選ぶ（dialog）。選べば `vimrcPath` を変えて保存し、`settings-changed` と `vim-config-changed` を出す。やめたら null |
| コマンド | `reset_vimrc_path` | `vimrcPath` を null（既定）に戻し、同じく知らせる |
| 知らせ | `vim-config-changed` | `VimConfig`。`vimMode` が変わったとき（入れたときは読み直す）、メモのキーが変わったとき（入れているとき）、vimrc の場所を変えた・読み直したときに出す |

### 9.9 見た目

CodeMirror のテーマ（`EditorView.theme`。`Prec.highest`）は、今の CSS 変数を参照するだけにする（`color: var(--fg)`・背景は透明・`font-size: var(--font-size)`・`font-family: var(--font-family)`・行の高さ 1.6・内側の余白は textarea と同じ）。こうすると、文字の色（F-016）・テーマ（F-015）・透明度・文字の大きさのキーは、今の `applyStyle` のまま効く。ノーマルモードのブロックのカーソルは `var(--accent)` の色にし、中の文字は `var(--bg)` にする。フォーカスがないときは枠だけにする。選んだ範囲・検索の一致は強調色を薄くした色。入力欄の枠（フォーカスの枠）は今と同じく出さない（F-001）。スクロールバーは textarea と同じく細く、文字の色から作る。モードの札（`status__vim`）は等幅の小さな札にする。

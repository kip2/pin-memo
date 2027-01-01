# 使い方

| 項目 | 内容 |
|---|---|
| 最終更新 | 2026-12-10 |

## 1. 開発環境で Claude Code を使う

安全モードで起動する（推奨）:

```bash
./scripts/claude-safe.sh
```

`claude` をそのまま起動しても、`.claude/settings.json` の安全設定（サンドボックス・権限ルール）は効く。
`claude-safe.sh` はそれに加えて、起動前のチェックと、より厳しいネットワーク制限をかける。違いは [05_safety.md](05_safety.md) を参照。

## 2. git の作業の流れ

```bash
git switch develop
git pull
git switch -c feature/<内容>   # 作業ブランチを切る
# … 作業・コミット …
git push -u origin feature/<内容>
gh pr create --base develop --fill
```

- `develop` への PR は、マージの関門（テスト・レビュー・CI）を全部通り、レビューの「直すべき」が 0 なら、Claude がマージする（基本設計 [8.5](02_design/basic_08_5_review.md)・[8.7](02_design/basic_08_7_merge_gate.md)）。
- 次の PR は Claude がマージしないので、レビュー役のコメントと CI（ci-ok）の両方がそろってから、GitHub の画面で自分がマージする。
  - `main` への PR（リリース）
  - CI・安全設定・テストや点検の設定・`.github/merge-gate.json` の `protect` の場所を変える PR、テストを消す・緩める PR、依存を足す PR など（全部の一覧は [CLAUDE.md](../CLAUDE.md) 2 章）
  - 画面のテストか網羅率が減った PR（`results-kept` が飛ばされる。何が減ったかは、CI の `results-compare` のまとめに出る）
- Claude にマージさせたくない PR には、`hold` のラベルを付ける。
- `main` / `develop` に直接 push・commit しようとすると、git のフック（`.githooks/`）が止める。

## 3. 前提ソフトウェア

| ソフト | 用途 | 確認コマンド |
|---|---|---|
| Claude Code | 開発支援 | `claude --version` |
| bubblewrap | サンドボックス | `bwrap --version` |
| socat | サンドボックスのネットワーク中継 | `socat -V` |
| jq | 安全フックの JSON 解析 | `jq --version` |
| gh | GitHub の操作 | `gh --version` |
| Rust（rustup） | core と接続層 | `cargo --version` |
| Node.js 24 以上・pnpm 12 | 画面・テスト・E2E | `node --version`、`pnpm --version` |
| webkit2gtk-4.1 など | Linux で Tauri を組み立てる | `pkg-config --modversion webkit2gtk-4.1` |
| Java 11 以上 | TLA+ の検査（TLC） | `java -version` |
| WebKitWebDriver（Linux）・tauri-driver | E2E（ローカルで流すときだけ） | `which WebKitWebDriver tauri-driver` |

## 4. セットアップ

1. 依存を入れる: `pnpm install`（Rust の依存は初回の `cargo build` で取得する）。
2. サンドボックスの中で `~/.cargo` に書けないときは、`export CARGO_HOME=$PWD/.cargo-home` にしてから cargo を使う（`.cargo-home/` は git に入れない）。
3. pnpm がストアのロックで失敗するときは、`export XDG_RUNTIME_DIR=$TMPDIR/xdgrt; mkdir -p $XDG_RUNTIME_DIR` にしてから使う。
4. アプリは秘密情報を使わないので、`.env` は要らない。

## 5. 起動・停止

### 5.1 アプリの使い方

- 起動すると、マウスのある画面の中央にメモが出る（既定は常に最前面、OS のタイトルバーなし）。大きさは前回のまま。
- メモの縁には、メモの色に合わせた細い枠が付く（背景に溶けないように）。本文に入力している間は、枠が強調色に寄った色になる（今どのメモに打っているかが分かる）。入力欄そのものに枠は出ない。角は Windows 11 では丸く（8px）、Windows 10 では四角い。
- 上のバーをつかむと動かせる（左端の 6 つの点が、つかめる場所の印。下のステータスバーの歯車・ピン以外の場所でも動かせる）。上のバーには「表示/非表示キー」の説明と、ショートカットのキーが小さな札で出ている。端をドラッグすると大きさを変えられる。
- 下のステータスバー: 左下に設定を開く歯車と常に最前面のピン（最前面のときは塗りつぶし、そうでないときは薄い線。押すと切り替わり、Ctrl+Alt+T やトレイで切り替えても合わせて変わる。マウスを乗せると、今の状態と切り替えのキーが出る。Q-028）、続けて保存の状態（「保存済み」「保存中…」など）、知らせ、本文の文字数、アプリの版（v0.1.0 など）が出る。知らせ（キーを登録できなかった など）は保存の状態の後ろに太字で出て、入力すれば保存の状態も変わる。保存できなかったとき・メモを読み込めなかったときは、知らせ（「保存できませんでした: 理由」「メモを読み込めませんでした」）が保存の状態の代わりに出る。幅が狭いと、知らせは「…」で省略される（全文はマウスを乗せると出る）。
- 本文が長いときは、本文の中だけがスクロールする（上のバーとステータスバーはいつも見えている）。
- 本文は入力が止まって 0.5 秒で自動で保存される（ステータスバーが「保存中…」から「保存済み」に変わる）。隠す・終了のときはすぐ保存する。
- 表示・非表示: 既定は **Win+Shift+E**（バーにいつも出ている）。タスクトレイのアイコンの左クリックでも切り替わる。隠すと、開いていた設定ウィンドウ・ショートカットキーのウィンドウも閉じる（出し直しても出ない）。
- メモを選んでいるときだけ効くキー（既定。Q-028・Q-030）:
  - 常に最前面の切り替え: **Ctrl+Alt+T**（ステータスバーのピン、トレイの右クリック →「常に最前面」でも）。状態は `settings.json` の `alwaysOnTop` に残り、次の起動も同じになる。
  - 全画面: **F11**。もう一度で元の大きさ・位置に戻る。全画面かどうかは覚えない。
  - 文字を大きく・小さく・元の大きさ: **Ctrl+=**・**Ctrl+-**・**Ctrl+0**（1px ずつ 10〜32px、元は 14px）。
  - 透明度を濃く・薄く: **Ctrl+Alt+↑**・**Ctrl+Alt+↓**（10% ずつ 30〜100%）。古いグラフィックドライバーの画面の回転や、デスクトップのワークスペースの切り替えにこのキーが取られて効かないときは、ショートカットキーのウィンドウで別のキーに変える（Q-030）。
  - ライト・ダークの切り替え: **Ctrl+Shift+L**（今出ている配色の反対を「ライト」か「ダーク」として保存する）。
  - 今日の日付・今の時刻を入れる: **Ctrl+;**・**Ctrl+Shift+;**（`2026-12-11`・`14:05` の形でカーソルの位置に入れる。Ctrl+Z で消せる）。
  - 設定を開く: **Ctrl+,**。メモを隠す: **Esc**（IME で変換している間の Esc は変換の取り消しになる）。
  - キーで変えた文字の大きさ・透明度・表示モードは `settings.json` に保存され、設定画面が開いていれば表示も合う。日本語配列でも刻印のとおりに押せば効く（Ctrl+= は Ctrl+Shift+「-」や「^」のキーでも効く）。
- ショートカットキーの変更（Q-030）: 設定画面の「ショートカットキー」の「変更…」で、別のウィンドウ「ショートカットキー」が開く。表示・非表示のキーとメモの中のキーが一覧になっている。
  - 行の「変更」を押すと入力モード（欄の枠が強調色になり「キーを押してください」と出る）。使いたい組み合わせを押すと決まり、すぐ保存される。Esc・ほかの場所を押すとやめる（元のまま）。
  - ほかの操作で使っているキーを押すと「〇〇 は『△△』で使っています」と注意が出て、変わらない（先に相手のキーを変える）。文字の入力に使うキー（Ctrl+A・C・V・X・Z・Y、Ctrl+Shift+Z・V、Ctrl+矢印）、Win キーを含む組み合わせは選べない。メモの中のキーは Ctrl か Alt と組み合わせる（F キーと Esc はそのままでもよい）。表示・非表示のキーは今までどおり Ctrl・Alt・Win のどれかと、文字・数字・F キー・Space。
  - 行ごとの「既定に戻す」、全部の「すべて既定に戻す」（表示・非表示のキーも Win+Shift+E に戻る）。
  - キーは `settings.json` の `shortcuts`（操作の ID ごとのキー。`""` は「なし」）に入る。古い・壊れた値は既定のキーとして読む。
- 設定: ステータスバーの左下の歯車、メモの中の **Ctrl+,**、またはトレイの右クリック →「設定を開く」。値を変えるとすぐに保存・反映される（保存ボタンはない。画面の下にも「変更はすぐに保存されます」と出る）。開くときは中身を描き終えてから出る（ちらつかない）。
  - 項目は「見た目」「文字」「ショートカットキー」（今の表示・非表示のキーと「変更…」の 1 行）「保存・起動」のまとまりに分かれている。
  - メモの色（シンプルな色 10 色と人気のテーマ 9 つ。一覧から選ぶほか、シンプルな色は一覧の下の丸い色見本を押しても選べる。選んでいる見本には輪が付く）、表示モード（システム・ライト・ダークの 3 つの切り替えボタン）、文字の色（テーマに合わせる・既定の色 10 色・自由に選ぶ。テーマに合わせる以外は、メモの色や表示モードを変えてもその色のまま。「自由に選ぶ」を選ぶと、その時点の文字の色が保存され、右の色の欄で変えられる。背景との差が小さいと注意が出る）、保存先、文字の大きさ（10〜32）、フォント、透明度（30〜100%）、Windows の起動時に起動するか（スイッチ）。
  - 設定画面を開いたままメモの中のキーで文字の大きさなどを変えても、設定画面の表示が合わせて変わり、設定画面の古い値で戻ることはない（設定画面は変えた項目だけを保存する。Q-029・Q-030）。
  - Nord と Osaka Jade はダークだけのテーマで、表示モードにかかわらずダークで出る。
- Vim モード（実験。Q-036。既定は切る）: 設定画面の「Vim モード（実験）」のスイッチで入れると、本文を Vim のキーで編集できる。切ると今までの入力欄に戻る（本文とカーソルの位置はそのまま）。切っているときは Vim のための部品を読み込まない。
  - ノーマルモードで始まる。ステータスバーの左に今のモード（`NORMAL`・`INSERT`・`VISUAL`・`V-LINE`・`V-BLOCK`・`REPLACE`）が出る。`:w` は今すぐ保存（前に保存できなかったときのやり直しにもなる）、`:q` はメモを隠す、`:wq`・`:x` は保存してから隠す（保存できなかったときは隠さない）。
  - 挿入モードの Tab は字下げの文字を入れる（`set expandtab` などがあれば空白、無ければタブ）。
  - 挿入以外のモードでは本文に文字が入らない。日本語入力（IME）を入れたままでも文字は入らず、打ったキーは Vim のキーとして効く。OS の貼り付け（Ctrl+V など）とドラッグも入らない（Vim の `p` は使える）。
  - 自動保存・日付と時刻の入力（ノーマルモードでもカーソルの位置に入る）・文字の色・テーマ・文字の大きさ・透明度・全画面は今までどおり効く。
  - vimrc: 既定は設定フォルダの `vimrc`（Windows は `%APPDATA%\com.pinmemo.app\vimrc`。`settings.json` の隣）。無ければ何も割り当てない。設定画面の「ファイルを選ぶ…」で手元の `_vimrc` などを指せる（「既定に戻す」で戻る）。書き換えたら「読み直す」を押す（ファイルの変化は見張らない）。256 KB まで。
  - 読む行: `map`・`noremap`・`nmap`・`nnoremap`・`vmap`・`vnoremap`・`xmap`・`xnoremap`・`omap`・`onoremap`・`imap`・`inoremap`・`map!`・`noremap!`（略し方も）、`unmap` 系・`mapclear` 系、`let mapleader`・`let maplocalleader`、`set` の `tabstop`・`shiftwidth`・`expandtab`・`textwidth`・`clipboard`・`ignorecase`・`smartcase`。`set clipboard=unnamed`（か `unnamedplus`。`+=` で足してもよい）があるときだけ、ヤンク・削除・`p` が OS のクリップボードとつながる（名前つきのレジスタ `"a` などはつながない）。
  - 読めない行（プラグイン・関数・`autocmd`・`if`・知らない `set` の項目・`<expr>` の割り当て・`|` で続けたコマンド・`cmap` など）は飛ばす。ステータスバーに「vimrc: N 行を飛ばしました」と出て、設定画面に何行目をなぜ飛ばしたかの一覧が出る。検索はいつも ignorecase・smartcase の動きで、`noignorecase` は効かない。`unmap` 系で外せるのは、その vimrc で前の行に割り当てたキーだけで、Vim の既定のキーは外せない（その行は飛ばす）。`<C-J>` と `<c-j>`、`<space>` と `<Space>` のような書き方の違いは同じに読む（Vim と同じ）。`<M-x>` は Win キーの意味（Alt は `<A-x>`）。`<Help>`・`<Plug>` など pin-memo の Vim で読めないキーの名前がある割り当ては飛ばす。使っている間に打つ `:unmap` で外せるのは vimrc の割り当てだけ。
  - キーのぶつかり: Vim が使うキー（既定のキーと vimrc の割り当て）とメモの中のキーが重なると、Vim が優先される（そのキーではメモの操作をしない）。ステータスバーに赤い字で「ぶつかり: Esc（メモを隠す）」のように出て（マウスを乗せると全部と直し方）、設定画面の Vim モードの欄とショートカットキーのウィンドウの行にも赤く出る。キーは自動では変わらないので、ショートカットキーのウィンドウでメモのキーを変えるか、vimrc で Vim の側を外す。Vim を優先しないキー（Ctrl+= など、Vim が使わないもの）は今までどおり効く。
- 終了: トレイの右クリック →「終了」。メモウィンドウに閉じるボタンはない。
- 2 つ目を起動しようとすると、今のメモが手前に出る（メモが 2 枚にならない）。
- 保存先: 既定はアプリのデータフォルダ（Windows は `%APPDATA%\com.pinmemo.app\memo.txt`）。設定は `%APPDATA%\com.pinmemo.app\settings.json`。
  - `%APPDATA%` は、ふつう `C:\Users\<ユーザー名>\AppData\Roaming`。エクスプローラーのアドレス欄に `%APPDATA%\com.pinmemo.app` と入れると開ける。
  - 設定の「保存先」でメモの保存先（OneDrive のフォルダなど）を変えても、設定ファイルの場所は変わらない。
- 動作環境: Windows 10 / 11（64 ビット）。Microsoft Edge WebView2 ランタイムが要る（Windows 11 には最初から入っている。無いときはインストーラーがインターネットから取得して入れる）。
- インストールの細かいこと（README の「入れ方」の補足）:
  - 管理者の権限は要らない（使っている人のアカウントにだけ入る）。途中でライセンス（MIT）の画面が出る。
  - Releases ページに何も無いときは、まだ配布できる版を出していない。
  - ファイルが壊れていないか確かめるには、PowerShell で `Get-FileHash .\pin-memo_<版>_x64-setup.exe -Algorithm SHA256` を流し、同じ Release の Assets にある `SHA256SUMS.txt` の、同じファイル名の行の値と比べる（大文字・小文字は問わない）。
- アンインストールの細かいこと（README の「アンインストール」の補足。Q-021）:
  - アンインストーラーの確認画面に「アプリケーションデータを削除する」（英語の画面では「Delete the application data」）というチェックがある。画面は Windows の表示言語に合わせて日本語か英語で出る。
  - チェックを入れない（最初の状態）: メモと設定（`%APPDATA%\com.pinmemo.app`）は残る。
  - チェックを入れる: `%APPDATA%\com.pinmemo.app` をフォルダごと消す。画面の表示に使う WebView2 のデータ（`%LOCALAPPDATA%\com.pinmemo.app`）も消える。
  - メモの保存先を別のフォルダに変えていた場合、そのメモはどちらでも残る。
  - 「Windows の起動時に起動する」の登録は、アンインストールのときに消える。

### 5.2 開発のしかた

```bash
pnpm tauri dev                                        # 画面の開発サーバー＋アプリ（変更をすぐ反映）
pnpm tauri build                                      # リリース版（Windows では NSIS のインストーラー）
pnpm tauri build --debug --no-bundle --features e2e   # E2E 用（テスト用のコマンド入り。配らない）
```

### 5.3 テストと検査の流し方

CI（`.github/workflows/ci.yml`）と同じものをローカルで流せる。

| 検査 | コマンド |
|---|---|
| Rust の書式 | `cargo fmt --all --check` |
| Rust の静的検査 | `cargo clippy --workspace --all-targets -- -D warnings`（`-p pin-memo --features e2e` も） |
| Rust のテスト（ユニット・結合・プロパティ・モデル） | `cargo test --workspace` |
| TypeScript の型検査（`e2e/` も） | `pnpm typecheck` |
| 書式・静的検査（Biome） | `pnpm lint` |
| 画面のテスト（Vitest + fast-check） | `pnpm test` |
| 画面のカバレッジ（下限 80%） | `pnpm test:coverage` |
| core のカバレッジ（下限 80%） | `cargo llvm-cov -p pin-memo-core --fail-under-lines 80`（cargo-llvm-cov を入れたとき） |
| TLA+ の検査 | `scripts/tlc.sh`（7 章） |
| ベンチマーク（core の書き込みと自動保存） | `cargo test --release -p pin-memo-core --test bench -- --ignored --nocapture`（ふだんのテストでは流れない） |
| ミューテーション（画面側） | `pnpm mutation`（レポートは `reports/mutation/mutation.html`） |
| ミューテーション（core） | `cargo mutants -p pin-memo-core`（cargo-mutants を入れたとき） |
| E2E | 上の E2E 用の組み立てのあと `pnpm test:e2e`（Linux は WebKitWebDriver と tauri-driver が要る。画面のない環境では `xvfb-run pnpm test:e2e`） |

- E2E の設定とメモは、毎回新しい一時フォルダ（環境変数 `PIN_MEMO_CONFIG_DIR`）に置く。普段使いのメモには触れない。
- E2E が失敗したときの画面は `e2e/.artifacts/` に残る。

### 5.4 Windows の実機の確認リスト（基本設計 7.5）

自動テストで確かめきれないもの。リリースの前に Windows の実機で確かめる。

- [ ] グローバルホットキー（Win+Shift+E）を押すと、ほかのアプリを使っている最中でも表示・非表示になる
- [ ] 既定のキーが Windows のほかのショートカットと重ならず、左手だけで押せる（重なれば W・Q・F の順に試し、要件の未決事項 1 を閉じる）
- [ ] Windows のテーマ（ライト／ダーク）を切り替えると、「システムに合わせる」のメモが起動したまま追いかけて変わる
- [ ] バーをドラッグして動かせる。本文の上ではドラッグにならず、文字を選べる
- [ ] ほかのアプリの上に重なっても、メモが常に手前にある（隠して出し直したあとも）
- [ ] メモを選んで Ctrl+Alt+T を押すと最前面が外れ（ほかのウィンドウの後ろに回れる）、もう一度で戻る。トレイの「常に最前面」のチェックが合っている。トレイから切り替えても同じ。起動し直しても状態が残る（Q-028）
- [ ] F11 で全画面になり、もう一度 F11 で元の大きさ・位置に戻る。全画面のまま隠して出しても崩れない。次の起動の大きさは全画面の前のまま（Q-028）
- [ ] 設定ウィンドウを開いたまま Win+Shift+E（トレイの左クリックも）でメモを隠すと設定ウィンドウも閉じ、メモを出し直しても設定は出ない（Q-028）
- [ ] 日本語配列と英語配列のキーボードで、Ctrl+=（日本語配列は Ctrl+Shift+「-」と「^」のキー）・Ctrl+-・Ctrl+0・Ctrl+Alt+↑↓・Ctrl+Shift+L・Ctrl+;・Ctrl+Shift+;・Ctrl+,・Esc が効く。Ctrl+= などで WebView2 の拡大・縮小が起きない（Q-030）
- [ ] Ctrl+; で入れた日付・Ctrl+Shift+; で入れた時刻が、Ctrl+Z で消える。文字を選んでいるときは置き換わる（Q-030）
- [ ] IME で変換している間に Esc を押すと、変換の取り消しになり、メモは隠れない（Q-030）
- [ ] ショートカットキーのウィンドウがちらつかずに開く。入力モードの枠・注意の文字がライト・ダークで読める。メモの中のキーを変えると新しいキーで効き、前のキーは効かない。表示・非表示のキーを変えるとバーの札も変わる。メモを隠すとこのウィンドウも閉じる（Q-030）
- [ ] タスクトレイのアイコンの左クリックで表示・非表示、右クリックのメニュー（表示／隠す・常に最前面・設定を開く・終了）が動く
- [ ] 「Windows の起動時に起動する」を入れると、サインイン時に起動する（外すと起動しない）
- [ ] 複数の画面で、マウスのある画面の中央に出る。拡大率（125%・150%）の違う画面でも大きさが合う
- [ ] 透明度を下げても文字は薄くならない
- [ ] メモの縁の枠が、ライト・ダーク・透明度を下げたときのどれでも背景と見分けられ、角（Windows 11 の角丸）で欠けない
- [ ] 拡大率（125%・150%）を変えた画面でも、角で枠が欠けない
- [ ] Windows 10 で、角が四角（角丸 0）になり、OS の影・縁の角とそろっている（Q-024）。Windows 11 では角が丸く（8px）、OS の角とそろっている
- [ ] 本文に入力している間だけ枠が強調色に寄った色になり、ほかのウィンドウに切り替えると元の色に戻る（白黒のダークで白い枠にならない）
- [ ] バーのつかむ印・キーの説明と札、ステータスバーの状態・知らせ・文字数・版の上からでもドラッグできる。ステータスバーの歯車は押せて、マウスを乗せる・押すと反応する
- [ ] ステータスバーの版が `tauri.conf.json` の版と同じ。入力すると「保存中…」、0.5 秒ほどで「保存済み」になり、文字数が変わる
- [ ] 設定画面の切り替えボタン（表示モード）・スイッチ（自動起動）・色見本を、マウスでもキーボード（Tab・矢印キー・Space）でも操作でき、フォーカスの枠が見える（OS のライト・ダークの両方）
- [ ] 本文が長く（100 行ほど）スクロールバーが出るとき、最後まで読めて、スクロールバーが細く、端が角で欠けない（上のバーとステータスバーに隠れない）
- [ ] 本文をクリックしても、入力欄に白い枠などのフォーカスの枠が出ない。歯車を Tab で選んだときは枠が出る
- [ ] 文字の色を選ぶとメモの本文の色がすぐ変わり、表示モードやメモの色を切り替えてもその色のまま。「自由に選ぶ」を選んで色を変えずにメモの色を変えても、文字の色・色の欄はそのまま（Q-029）。「テーマに合わせる」に戻すとテーマの色に戻る
- [ ] 設定画面を開くとき、白い画面や空の画面、スイッチ・切り替えボタンが動くようすが一瞬も見えず、描き終えた画面がそのまま出る（OS のライト・ダークの両方。閉じてから開き直したときも）（Q-029）
- [ ] 保存先を OneDrive のフォルダに変えても保存できる
- [ ] 2 つ目を起動しても増えず、今のメモが前に出る

### 5.5 速さとメモリの計り方（Windows の実機）

要件の非機能要件（性能・メモリ）の値を計る。結果は数値の目標を決めるのに使う（要件の未決事項 2）。リリース版（インストーラーで入れたもの）で計る。

**準備**

1. トレイの右クリック →「終了」で、動いている pin-memo を終わらせる（動いたままだと、2 つ目の起動は今のメモを出すだけで、計測が有効にならない）。
2. PowerShell で、計測を有効にして起動する。

   ```powershell
   $env:PIN_MEMO_PERF = "1"
   & "$env:LOCALAPPDATA\pin-memo\pin-memo.exe"
   ```

   入れた場所が違うときは、スタートメニューの pin-memo を右クリック →「ファイルの場所を開く」で確かめる。
3. 時間は `%APPDATA%\com.pinmemo.app\perf.log` に追記される（1 行が `UNIX 時刻（ミリ秒）<Tab>名前<Tab>ミリ秒`）。
   `perf.log` は起動のたびに消えず、追記され続ける。計り終えたら消す（次に計るときも、前の結果と混ざらないよう先に消しておく）。

**時間（perf.log）**

| 名前 | 意味 | 計り方 |
|---|---|---|
| `startup.ready_ms` | 起動から、入力を受け付けるまで | 起動し直すたびに 1 行。PC を起動した直後（1 回目）と、2 回目以降を分けて 5 回ずつ |
| `startup.setup_ms` | 起動から、接続層の準備が終わるまで | 同上（`ready_ms` との差が画面の読み込みの時間） |
| `hotkey.show_ms` | ホットキーを受けてから、出す処理が終わるまで | Win+Shift+E で隠す・出すを 20 回ずつ。ほかのアプリ（ブラウザなど）を使っている最中にも押す |
| `hotkey.painted_ms` | ホットキーを受けてから、出したメモが描かれるまで | 同上（体感にいちばん近い） |
| `hotkey.hide_ms` | ホットキーを受けてから、隠す処理が終わるまで | 同上 |
| `save.write_ms` | メモ 1 回の書き込み | ふつうに打つ。保存先を OneDrive にしたときも |

まとめるときは、名前ごとに中央値と最大を出す:

```powershell
Import-Csv "$env:APPDATA\com.pinmemo.app\perf.log" -Delimiter "`t" -Header t,name,ms |
  Group-Object name | ForEach-Object {
    $v = $_.Group | ForEach-Object { [double]$_.ms } | Sort-Object
    [pscustomobject]@{ name = $_.Name; n = $v.Count; median = $v[[int][math]::Floor($v.Count / 2)]; max = $v[-1] }
  } | Format-Table
```

**常駐メモリ（WebView2 を含む合計）**

pin-memo の画面は WebView2 のプロセス（`msedgewebview2.exe`、いくつかある）が描いている。`pin-memo.exe` だけを見ると小さく見えるので、必ず子のプロセスを含めて合計する。

- タスクマネージャーで見る: 「プロセス」タブの「pin-memo」の行（左の矢印で開くと WebView2 のプロセスが並ぶ）の「メモリ」が合計。「詳細」タブで見るときは、`pin-memo.exe` と、その子の `msedgewebview2.exe` の「メモリ (アクティブなプライベート ワーキング セット)」を足す（ほかのアプリの `msedgewebview2.exe` を混ぜない）。
- PowerShell で合計する（`pin-memo.exe` とその子孫を足す）:

  ```powershell
  $all = Get-CimInstance Win32_Process
  $ids = @((Get-Process pin-memo).Id)
  do {
    $new = @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object ProcessId)
    $ids += $new
  } while ($new.Count -gt 0)
  Get-Process -Id $ids | Select-Object Name, Id, @{n='PrivateMB';e={[math]::Round($_.PrivateMemorySize64/1MB,1)}}, @{n='WorkingSetMB';e={[math]::Round($_.WorkingSet64/1MB,1)}} | Format-Table
  Get-Process -Id $ids | Measure-Object PrivateMemorySize64, WorkingSet64 -Sum | ForEach-Object { "{0}: {1:N1} MB" -f $_.Property, ($_.Sum / 1MB) }
  ```

計る場面（それぞれ 1 分待ってから）:

1. 起動した直後（出ている）
2. ホットキーで隠したあと
3. 設定を開いたとき
4. 設定を閉じて、隠したあと（3 の前の値に戻るか）
5. 半日ほど使ったあと、隠しているとき

**入力中の CPU**

```powershell
# 上の $ids を作ってから。30 秒の間、メモに打ち続ける
$before = (Get-Process -Id $ids | ForEach-Object { $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum
Start-Sleep 30
$after = (Get-Process -Id $ids | ForEach-Object { $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum
"CPU: {0:N1} %（論理プロセッサ 1 つ分を 100%）" -f (($after - $before) / 30 * 100)
```

メモが短いとき（数行）と長いとき（1 万行ほど貼り付けたあと）の両方で計る。

**結果の残し方**: PC の型番・CPU・メモリ・Windows の版と、上の値を Q&A ログに書く（または Claude に渡す）。

## 6. よくあるトラブル

| 症状 | 原因 | 対処 |
|---|---|---|
| 「安全フックによりブロック」と表示される | 危険と判定されるコマンドを実行しようとした | [05_safety.md](05_safety.md) の一覧を確認する。本当に必要なら自分のターミナルで実行する |
| フォルダを消してほしいのに Claude が消さない | フォルダの削除はユーザーが行うルール | Claude が示す候補と中身を確認し、自分のターミナルで消す |
| 起動時にサンドボックスのエラーで終了する | `bwrap` / `socat` がない | `sudo pacman -S bubblewrap socat`（自分で実行） |
| 新しいドメインへの通信で確認が出る（安全モードでは失敗する） | 許可リストにないドメイン | 必要なら safety-rules スキルで許可ドメインに追加する |
| `pre-push: develop への直接の push は禁止です` | ブランチ運用の保護 | 作業ブランチから PR を出す |
| ステータスバーに「キーを登録できませんでした」と出る | ほかのアプリが同じキーを使っている | 設定でほかのキーを選ぶ |
| ステータスバーに「保存できませんでした」と出る | 保存先に書けない（読み取り専用・ネットワークの切断など） | 中身は失われていない。書けるようになると 5 秒以内に書き直して消える。続くなら保存先を変える |
| 起動時に「メモを読めなかったので … に退避しました」と出る | `memo.txt` が UTF-8 でない・読めない | 退避したファイル（`memo.txt.unreadable-<時刻>`）を開いて中身を戻す |
| `pnpm install` が `ERR_PNPM_IGNORED_BUILDS` で止まる | インストール時スクリプトを許すかが決まっていない依存がある | `pnpm-workspace.yaml` の `allowBuilds` に、走らせるか（true/false）を足す |
| `pnpm mutation` が `.bash_profile` のコピーで止まる | Claude Code のサンドボックスの目印のファイル | `stryker.config.json` の `ignorePatterns` で写すものを絞っている。足したファイルがテストに要るなら許可リストに足す |

## 7. TLA+ の検査の流し方

自動保存の仕様（`spec/AutoSave.tla`）を TLC で調べる。Java 11 以上と curl が要る。

```bash
scripts/tlc.sh            # spec/AutoSave.tla を spec/AutoSave.cfg で調べる
```

- 初回は tla2tools.jar（v1.7.4、版は固定）を GitHub Releases から `.tools/` に取得し、SHA-256 を確かめる。合わなければ止まる。`.tools/` は git に入れない。
- 不変条件・性質の違反やデッドロックがあれば、反例の並びを表示して 0 以外で終わる。CI の `tla` の仕事も同じスクリプトを使う。
- jar の版を上げるときは、`scripts/tlc.sh` の `TLA_VERSION` と `TLA_SHA256` を一緒に直す。

## 8. リリースの出し方（Windows のインストーラー）

タグ `v*` を push すると、GitHub Actions の `Release`（`.github/workflows/release.yml`）が Windows のインストーラーを作り、GitHub Release に載せる（[基本設計 8.6](02_design/basic_08_6_release.md)）。タグを作って push するのは自分（Claude はしない）。

### 8.1 タグの決まり

| タグ | 例 | 出るもの | 付けてよいコミット |
|---|---|---|---|
| `vMAJOR.MINOR.PATCH` | `v0.1.0` | 正式リリース | `main` に取り込んだコミットだけ |
| `vMAJOR.MINOR.PATCH-rc.N` など `-` 付き | `v0.1.0-rc.1` | プレリリース | どのブランチでもよい（develop で試すとき） |

### 8.2 手順

1. **版を上げる**（同じ版にそろえる。違うと `verify` の仕事で止まる）。作業ブランチで次の 3 つを直し、PR で取り込む。
   - `package.json` の `"version"`
   - `src-tauri/tauri.conf.json` の `"version"`
   - ルートの `Cargo.toml` の `[workspace.package]` の `version`（直したあと `cargo build` で `Cargo.lock` も更新して一緒にコミットする）
   - 正式リリースのときは、同じ PR で `bash scripts/collect-changes.sh 0.1.0` を流し、`changes/` のかけらを `CHANGELOG.md` の `## [0.1.0] - YYYY-MM-DD` の節にまとめる（かけらは消える）。その節が Release の本文になる。まとめていないとき（rc など）は `changes/` のかけらをまとめたもの（`bash scripts/collect-changes.sh --preview` と同じ）を、かけらもなければ `[Unreleased]` の中身を使う。
2. **タグを付けるコミットに切り替える**。
   ```bash
   git switch develop          # 試すとき。正式リリースは main
   git pull --ff-only          # origin/main も取ってくる（正式リリースの検査に要る）
   ```
3. **手元で検査する**（任意）。
   ```bash
   scripts/check-release-version.sh v0.1.0-rc.1   # 「合格」なら OK
   ```
4. **タグを付けて push する**（自分で流す）。
   ```bash
   git tag -a v0.1.0-rc.1 -m "pin-memo v0.1.0-rc.1"
   git push origin v0.1.0-rc.1
   ```
5. **Actions を確かめる**: GitHub の「Actions」→「Release」で、`verify` → `build-windows` → `release` の順に緑になるのを待つ（組み立てに 15〜30 分ほど）。`gh run list --workflow release.yml` でも見られる。
   - `verify` で落ちたら、ログの「NG:」の行を読む（タグの形・版の食い違い・main に含まれない）。直したらタグを付け直す（次の 8.3）。
   - `verify` で「THIRD_PARTY_LICENSES.md が古い」と出たら、依存のライセンスの一覧が今の依存と食い違っている。作業ブランチで `bash scripts/gen-third-party-licenses.sh` を流してコミットし、PR で develop に取り込む（正式リリースなら develop → main の PR でも取り込む）。それからタグを付け直す（8.3）。
6. **ダウンロードする**: GitHub の「Releases」に `v0.1.0-rc.1`（プレリリースの印つき）ができる。`pin-memo_0.1.0_x64-setup.exe` と `SHA256SUMS.txt` を Windows の実機に落とす。
   - rc でも、ファイル名とアプリの中の版（「アプリと機能」の表示も）は `0.1.0` のまま。どの rc かは、Release のページ（タグ名）と `SHA256SUMS.txt` のハッシュで見分ける。
7. **ハッシュを確かめる**: PowerShell で `Get-FileHash .\pin-memo_0.1.0_x64-setup.exe -Algorithm SHA256` を流し、`SHA256SUMS.txt` の同じファイル名の行と同じか比べる（大文字・小文字は問わない）。
8. **インストールする**: 署名していないので、初回は SmartScreen が「Windows によって PC が保護されました」と出る。「詳細情報」→「実行」で進める。入れたら 5.4 の確認リストを流す。

### 8.3 失敗したときのやり直し

- `verify` や `build-windows` で落ちて Release ができなかったとき: 手元とリモートのタグを消してから、直したコミットに付け直す（自分で流す）。
  ```bash
  git tag -d v0.1.0-rc.1
  git push origin :refs/tags/v0.1.0-rc.1
  ```
- `release` の仕事で落ちたり、Re-run したりして、同じタグの Release がもうあるときは「already exists」で失敗する。Release ができてから作り直すときは、Release だけを消し（タグは残す）、Actions で `release` の仕事を再実行する（自分で流す）。
  ```bash
  gh release delete v0.1.0-rc.1   # タグは残る（--cleanup-tag は付けない）
  ```
- 一度出した版は、付け直さずに次の番号（`-rc.2` など）で出し直すのがよい（ダウンロード済みのものと中身が食い違わないため）。

### 8.4 任意の設定（GitHub で自分が行う）

- **タグの ruleset**: 「Settings」→「Rules」→「Rulesets」→「New tag ruleset」で、対象を `v*` にし、「Restrict deletions」と「Block force pushes」（と、必要なら「Restrict updates」）を入れる。出したリリースのタグを消したり別のコミットに付け替えたりできなくなる。入れると、8.3 のタグの付け直しもできなくなるので、そのときは次の番号で出す。Claude は設定しない。

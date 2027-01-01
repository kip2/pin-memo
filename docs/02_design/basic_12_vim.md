## 12. Vim モード（実験。F-020〜F-023）

経緯は [Q-036](../qa/Q-036.md)。取り込むかは、ユーザーが実験用のブランチ（`feature/vim-mode`）で触ってから決める（要件の未決事項 3）。設定の `vimMode` の既定は切る（`false`）で、切っていれば今と同じ動きにする。方式は A、vimrc はファイルのパス、ぶつかりは Vim を優先して知らせる、クリップボードは `set clipboard=unnamed` のときだけつなぐ、とユーザーが 2026-12-12 に決めた。

### 12.1 方式の比較

- A: Vim モードのときだけ、本文を CodeMirror 6 の入力欄にし、`@replit/codemirror-vim` を使う。切っているときは今の textarea のまま。CodeMirror の JS は別のかたまりにし、Vim モードを入れたときに初めて読み込む。
- B: 今の textarea のまま、Vim の一部（移動・オペレーター・モード・map）を自前で作る。

大きさは、npm の公開の tarball（2026-12-12 に取得）の ESM のファイル（`dist/index.js` など）を数えた値。最小化の前。最小化・tree-shaking のあとの値は見込みで、実装の最初に `vite build` で計り直す。

| 比べる点 | A: CodeMirror 6 ＋ `@replit/codemirror-vim` | B: textarea のまま自前 |
|---|---|---|
| 足す JS の大きさ | 最小化の前で約 1.46 MB（gzip 約 0.35 MB）。内訳は Vim のエンジン（`@replit/codemirror-vim-core`）265 KB、CodeMirror の表示（`@codemirror/view`）504 KB、状態（`state`）147 KB、そのほか（`commands`・`language`・`search`・`@lezer/*` など）。見込みは最小化と tree-shaking のあとで 0.55〜0.7 MB（gzip 0.18〜0.23 MB）。今のメモ画面の JS は約 13 KB | 15〜30 KB の見込み（扱うキーの数による） |
| 起動の時間 | 切っているとき: 変わらない（読み込まない）。入れているとき: 手元のファイルの JS の読み込み・解釈で数十ミリ秒の見込み（WebView2 はコードのキャッシュを持つので 2 回目からは短い）。CodeMirror の入力欄を作るのは 1 回だけ | ほぼ変わらない |
| メモリ | 切っているとき: 変わらない。入れているとき: JS のヒープで数 MB の見込み（実機で計る） | ほぼ変わらない |
| 入力の遅れ | CodeMirror は打鍵ごとに変わった行だけを描き直す。メモの大きさ（数十 KB まで）なら 1 打鍵 1〜2 ms 以内の見込み。本文全体を読むのは今と同じく保存のときだけ | textarea のまま。Vim のキーの処理は軽い。ただし行の移動などで毎回本文全体を探すと、長いメモで重くなる |
| Vim の再現の質 | 高い。Replit が保守し、多くのエディタで使われている。モード・数の前置き・オペレーター・テキストオブジェクト・`.` の繰り返し・レジスタ・マーク・検索・`:s` などの ex コマンド・ブロックのカーソルがある | 低い。textarea はブロックのカーソルを描けない（1 文字を選んで見せるなどの代わりになる）。ビジュアル行・テキストオブジェクト・`.`・レジスタ・検索・元に戻すの単位を全部作ることになり、手間が大きい |
| vimrc の map の流し込み | しやすい。`Vim.map` / `Vim.noremap` / `Vim.unmap` / `Vim.mapclear` がモード（normal・visual・insert）ごとにある。`:` で始まる右辺（`:w<CR>` など）もそのまま動く。`xmap`・`xnoremap` は visual に、`nunmap` などは `Vim.unmap(lhs, モード)` に読み替える。`<Leader>` は読み込む側で置き換える。足りない ex コマンド（`:w`・`:q`）は `Vim.defineEx` で足す | 自前の割り当ての表を作る。再帰の map（`nmap`）と `noremap` の区別、キーの列の待ち（`timeoutlen`）も自前 |
| IME の入力の止めやすさ | `@replit/codemirror-vim` は、ノーマルモードの IME の 1 文字をキーとして扱い、変換を終わらせる仕組みを持つ。ただし 2 文字以上の確定は本文に入るので、自前の関所（`inputHandler` と `transactionFilter`）で、挿入以外のモードの入力を全部捨てる（詳細設計 9.5）。CodeMirror は入力を自分で読み直すので、捨てた文字は画面からも消える | textarea を `readOnly` にすれば IME の文字も入らず、とても軽い。ただし Chromium の `readOnly` の textarea ではカーソルが出ないので、カーソルを自前で描くことになる |
| 今の機能への影響 | 切っているときはなし。入れているとき: 自動保存は `updateListener` の本文の変更から `controller.input` を呼ぶ（本文は保存のときだけ読む）。日付・時刻の入力（`textInsert`）は CodeMirror の変更として入れる（元に戻せる）。文字の色・テーマ・フォントは今の CSS 変数（`--fg` など）を CodeMirror のテーマから参照する。全画面は変わらない。メモの中のショートカットは今の `keydown` の待ち受けのまま、ぶつかるキーだけ飛ばす。e2e は今の場面を textarea のまま流し、Vim モードの場面を足す。Stryker は `src/lib/` の新しい純粋なモジュールが対象に増え、CodeMirror につなぐ薄い部分（`src/memo/vimEditor.ts`）は対象にしない（`main.ts` と同じ扱い） | textarea のままなので、自動保存・日付と時刻の入力・色・全画面は変わらない。Vim の処理は全部 `src/lib/` に置けるので、ユニット・プロパティ・Stryker の対象になる（テストは多くなる） |
| ライセンス | 足すパッケージはすべて MIT（詳細設計 9.1）。`THIRD_PARTY_LICENSES.md` の npm の部に 13 件増える（`gen-third-party-licenses.sh` で作り直す）。`pnpm audit --prod` の対象も増える | 変わらない |
| 保守 | CodeMirror は更新が多い（`@codemirror/view` は 2026-11〜12 で 4 版）。版は公開から 2 週間以上たったものを選ぶ。`@replit/codemirror-vim-core` は 2026-07 に分かれたばかり（0.1.0） | 自前のコードを保守する |

実装したあとの実際の大きさ（`vite build`。最小化後）: Vim モードを切っているときのメモ画面の JS は 27.5 KB（gzip 11.6 KB。足す前は 20.5 KB・gzip 8.6 KB。増えたのは入れ物の切り替え・知らせの文・設定の項目の分）。遅れて読む Vim の部分（`vimEditor-*.js`）は 405 KB（gzip 131 KB）で、上の見込みより小さかった。

### 12.2 おすすめ: A（採用。2026-12-12）

1. **切っている人の重さが今と変わらない。** CodeMirror と Vim の JS は、Vim モードを入れたときに初めて読み込む別のかたまりにする。既定は切るので、起動・メモリ・入力の速さは今のまま（非機能要件の「性能（Vim モード）」）。
2. **Vim の質が大きく違う。** Vim を使う人は、数の前置き・テキストオブジェクト・`.` の繰り返しなどが当たり前に動くことを期待する。B で同じ質にするには、textarea の上にカーソルを描くことも含めて大きな自前のコードが要り、実験の範囲を超える。
3. **vimrc の map をそのまま流せる。** モードごとの map・noremap・unmap の API がそろっていて、読み替えは薄い。
4. **IME の扱いに土台がある。** 変換を終わらせる仕組みがあり、足りない分（2 文字以上の確定）は CodeMirror の関所で捨てられる。

A の弱み（入れたときの JS が 0.55〜0.7 MB 増える見込み、依存が 13 個増える）は、実験として触ってもらい、実機の計測（起動・メモリ・入力）の結果で取り込むかを決める。もし入れたときの重さが受け入れられなければ、B に切り替えるか、Vim モードをやめる。

### 12.3 全体の形（A のとき）

```mermaid
flowchart LR
  settings[(settings.json<br/>vimMode・vimrcPath)]
  vimrc[(vimrc)]
  subgraph rust[Rust]
    core[core<br/>vimrc.rs: 行の解釈<br/>vim_keys.rs: ぶつかりの判定]
    adapter[接続層<br/>コマンド vim_config]
  end
  subgraph memoWin[メモの画面]
    ta[textarea<br/>（切っているとき）]
    cm[CodeMirror ＋ Vim<br/>（入れているとき。あとから読み込む）]
    status[ステータスバー<br/>モード・ぶつかり（赤）・飛ばした行]
  end
  settingsWin[設定画面・<br/>ショートカットキーのウィンドウ]

  settings --> adapter
  vimrc --> adapter
  adapter --> core
  adapter -- 割り当て・飛ばした行・ぶつかり --> memoWin
  adapter -- 飛ばした行・ぶつかり --> settingsWin
  cm --> status
```

- 判断（vimrc の解釈・ぶつかりの判定）は今までどおり core に置き、テストの大半をそこで行う。画面は結果を CodeMirror に流して出すだけにする。
- 設定画面とショートカットキーのウィンドウは、ぶつかりを出すために CodeMirror を読み込まない（core の結果を見るだけ）。

### 12.4 テストの方針

| 種類 | 対象 |
|---|---|
| ユニット・プロパティ（Rust） | `vimrc.rs`（どんな入力でも落ちない、読まずに通す行のほかは全部の行が「読んだ」か「飛ばした」に入る、`<Leader>` の置き換え、略し方・引数・set の項目）、`vim_keys.rs`（Vim の書き方からメモのキーへの読み替え、既定のキーと vimrc の足し引き、ぶつかりはメモのキーの一部で一覧の順）、`settings.rs`（`vimMode`・`vimrcPath` の寛容な読み込み）、接続層の `vim.rs`（ファイルが無い・大きすぎる・UTF-8 でない） |
| ユニット（画面） | `vimConfig.ts`（モードの札、ぶつかり・vimrc の知らせの文、Vim の API の呼び出し、set の反映、入力を捨てるかの判定）、`bodyEditor.ts`（textarea の入れ物）、`vimKeys.test.ts`（`vim_keys.json` が `@replit/codemirror-vim-core` の既定の割り当てと同じ） |
| 結合（画面・jsdom） | `vimEditor.test.ts`: 本物の CodeMirror と `@replit/codemirror-vim` に `Vim.handleKey` でキーを送る（ノーマルで打った文字・IME の文字・貼り付けが入らない、`i` で contenteditable になり Esc で戻る、x・dd・p・u、vimrc の割り当てと読み直し、`:w`・`:q`、clipboard=unnamed の切り替え） |
| 画面の動き | `memoController.test.ts`: 切っているときは Vim の状態を取らない、入れているときは本文を読み込んでから渡す、知らせで入れる・切る、ぶつかった操作は Vim に任せる、`:w` |
| E2E | `e2e/specs/vim.e2e.ts`: vimrc を置いて Vim モードを入れると入れ物が替わり、モード・ぶつかり・飛ばした行が出る。`o` で打って vimrc の `jk` で戻ると保存される。ノーマルでは contenteditable でなく文字が入らない。Esc でメモが隠れない。切ると textarea に戻る。切っているときの今の場面（`memo.e2e.ts`）はそのまま流す |
| 実機の確認 | Windows の日本語入力（MS-IME）を入れたまま、ノーマルモードで打っても文字が入らず、Vim のキーとして効くこと。クリップボードの読み取り（`navigator.clipboard.readText`）が WebView2 で許されるか。入れたときの起動の時間・常駐メモリ・入力の遅れ（非機能要件の計り方で、切ったときと比べる） |

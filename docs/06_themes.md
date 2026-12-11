# テーマの配色の出典

| 項目 | 内容 |
|---|---|
| 最終更新 | 2026-12-11 |
| 値の置き場所 | [themes.json](../themes.json)（画面と core が同じものを読む） |
| 関係する要件 | F-014（表示モード）、F-015（メモの色） |

## 1. 決まり

- 名前付きのテーマは、上流（公式のリポジトリ）が公開している配色の値をそのまま使う。値を作らない。
- 上流にない配色（ライト版のないテーマのライトなど）は作らない。そのテーマは片方だけを持ち、表示モードに従わない。
- 色は `bg`（本文の背景）、`fg`（本文の文字）、`bar`（バーの背景）、`barFg`（バーの文字）、`accent`（本文のカーソルと選択の色）。
- `fg/bg` と `barFg/bar` のコントラスト比は、すべて 4.5:1 以上。`accent/bg` は 3:1 以上（文字ではない部品の基準。WCAG 1.4.11）。`tests/themes.test.ts` で全 36 配色を確かめる。
- 値は 2026-12-10 に上流のファイルを読んで確かめた（下の「確かめたファイル」）。
- 各テーマの配色は、元のプロジェクトのライセンスに従って使う。pin-memo は各テーマの元のプロジェクトの公式のものではなく、提携もしていない。テーマの名前は、どの配色かを示すためだけに使い、ロゴは使わない。
- 著作権表示とライセンスの本文は [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) にそのまま載せる（インストール先にも入る）。テーマを足したら、そこに出典の LICENSE の本文も足す（Q-033）。

## 2. 人気のテーマ

| テーマ | 配色（上流の名前） | 出典 | ライセンス | 確かめたファイル |
|---|---|---|---|---|
| Tokyo Night | Day / Night | https://github.com/folke/tokyonight.nvim | Apache-2.0 | `extras/alacritty/tokyonight_day.toml`、`tokyonight_night.toml` |
| Catppuccin | Latte / Mocha | https://github.com/catppuccin/catppuccin | MIT | https://github.com/catppuccin/palette の `palette.json` |
| Gruvbox | Light / Dark | https://github.com/morhetz/gruvbox | MIT | `colors/gruvbox.vim` |
| Nord | ダークだけ（Polar Night） | https://github.com/nordtheme/nord | MIT | Nord の公開パレット（nord0〜nord15）、`nord.css` の「Main color for text」、nord.vim の `Normal` |
| Rosé Pine | Dawn / Main | https://github.com/rose-pine/rose-pine-theme | MIT | https://github.com/rose-pine/neovim の `lua/rose-pine/palette.lua` |
| Everforest | Light Medium / Dark Medium | https://github.com/sainnhe/everforest | MIT | `autoload/everforest.vim` |
| Kanagawa | Lotus / Wave | https://github.com/rebelot/kanagawa.nvim | MIT | `lua/kanagawa/colors.lua` |
| Osaka Jade | ダークだけ | https://github.com/omacom/omarchy/tree/b987526c1e049480c91fc52025aaa20611de513f/themes/osaka-jade（omacom/omarchy のコミット b987526c で固定。旧 basecamp/omarchy） | MIT | `themes/osaka-jade/colors.toml`（Omarchy 独自のテーマ） |
| Flexoki | Light / Dark | https://github.com/kepano/flexoki | MIT | `README.md` の色の表 |

### 2.1 使った色の名前

| テーマ | 配色 | bg | fg | bar | barFg | accent |
|---|---|---|---|---|---|---|
| Tokyo Night | Day | background `#e1e2e7` | foreground `#3760bf` | background（同じ） | foreground | blue `#2e7de9` |
| Tokyo Night | Night | background `#1a1b26` | foreground `#c0caf5` | normal black `#15161e` | foreground | blue `#7aa2f7` |
| Catppuccin | Latte | base | text | mantle | text | blue |
| Catppuccin | Mocha | base | text | mantle | text | blue |
| Gruvbox | Light | light0 `#fbf1c7` | dark1 `#3c3836` | light1 `#ebdbb2` | dark1 | faded_blue `#076678` |
| Gruvbox | Dark | dark0 `#282828` | light1 `#ebdbb2` | dark0_hard `#1d2021` | light1 | bright_blue `#83a598` |
| Nord | Polar Night | nord0 `#2e3440` | nord4 `#d8dee9` | nord1 `#3b4252` | nord4 | nord8 `#88c0d0` |
| Rosé Pine | Dawn | base `#faf4ed` | text `#464261` | overlay `#f2e9e1` | text | iris `#907aa9` |
| Rosé Pine | Main | base `#191724` | text `#e0def4` | surface `#1f1d2e` | text | iris `#c4a7e7` |
| Everforest | Light Medium | bg0 `#fdf6e3` | fg `#5c6a72` | bg1 `#f4f0d9` | fg | blue `#3a94c5` |
| Everforest | Dark Medium | bg0 `#2d353b` | fg `#d3c6aa` | bg_dim `#232a2e` | fg | green `#a7c080` |
| Kanagawa | Lotus | lotusWhite3 `#f2ecbc` | lotusInk1 `#545464` | lotusWhite4 `#e7dba0` | lotusInk1 | lotusBlue4 `#4d699b` |
| Kanagawa | Wave | sumiInk3 `#1f1f28` | fujiWhite `#dcd7ba` | sumiInk0 `#16161d` | fujiWhite | crystalBlue `#7e9cd8` |
| Osaka Jade | ダーク | background `#111c18` | foreground `#c1c497` | lighter_background `#23372b` | foreground | cyan `#2dd5b7` |
| Flexoki | Light | paper `#fffcf0` | black `#100f0f` | base-50 `#f2f0e5` | black | blue-600 `#205ea6` |
| Flexoki | Dark | black `#100f0f` | base-200 `#cecdc3` | base-950 `#1c1b1a` | base-200 | blue-400 `#4385be` |

### 2.2 調整したこと・注意

- **Tokyo Night Day**: 上流に本文の背景より濃いバー向けの色がなく、`bg_dark` に当たる色では文字とのコントラストが 4.5 を下回る。バーは本文と同じ背景にした（コントラスト比 4.52）。
- **Kanagawa Lotus**: バーの文字も本文と同じ lotusInk1（lotusWhite4 の上で 5.32:1）。以前はバーの文字だけ lotusInk2 にしていたが、理由（コントラスト不足）が事実と合わなかったので上流の組み合わせに戻した（2026-12-10、レビューの指摘）。
- **Rosé Pine Dawn**: 文字は今の上流の `text`（`#464261`）。以前の版の `#575279` ではない。
- **Gruvbox**: 上流の morhetz/gruvbox の値。Omarchy の gruvbox は gruvbox-material 寄りの値なので使っていない。
- **Nord**: 上流が配色として出しているのはダーク（Polar Night の背景）だけなので、ダークだけを持つ（1 章の「上流にない配色は作らない」）。文字は nord6 ではなく、上流が本文の文字に使う nord4（`nord.css` の「Main color for text」、nord.vim の `Normal`）。コントラスト比は本文 9.25、バー 7.45。
- **Everforest Light Medium**: accent は上流の blue（`#3a94c5`、背景との比 3.13）。green（`#8da101`）は 2.69 で、カーソルとフォーカスの枠に要る 3:1 に届かないため。
- **Osaka Jade**: Omarchy（omacom/omarchy。旧 basecamp/omarchy）が独自に持つテーマで、上流にライト版はない。ダークだけ。
  - 2026-10-25 のコミット a1ea6096（Replace Osaka Jade with Jade Horse）で上流から外れ、既定のブランチにはもうない。出典は外れる直前のコミット b987526c に固定した（2026-12-10、PR #9 のレビューの指摘）。そのコミットにあるのは `colors.toml` などで、`alacritty.toml` はない。色の名前は `colors.toml` に合わせて書き直した（値は変えていない）。

## 3. シンプルな色

`mono`（白黒）、`indigo`、`blue`、`teal`、`green`、`yellow`、`orange`、`rose`、`purple`、`gray` は pin-memo 独自の配色（ライセンスは pin-memo と同じ）。ライトは付箋らしい淡い背景に濃い文字、ダークは深い背景に淡い文字。白黒は要件どおり、ライトは白地に黒字、ダークは黒地に白字。

## 4. 帰属表示

- **Flexoki**: Flexoki の配色は Steph Ango（kepano）による。https://stephango.com/flexoki （上流の README が帰属表示を求めている）。

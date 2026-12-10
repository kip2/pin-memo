# 第三者の著作物の表示

pin-memo 本体のライセンスは MIT（[LICENSE](LICENSE)）。

メモの色の「人気のテーマ」（9 つ）は、各テーマの上流が公開している配色の値（色のコード）を使っている。テーマのプログラムのコードは使っていない。どの色の名前をどこに使ったかは [docs/06_themes.md](docs/06_themes.md) を参照。

著作権者は、2026-12-10 に各リポジトリの LICENSE（無いものは README など）を読んで、その記述どおりに書いた。

| テーマ | 出典 | ライセンス | 著作権者（LICENSE の記述） |
|---|---|---|---|
| Tokyo Night | https://github.com/folke/tokyonight.nvim | Apache-2.0 | LICENSE は Apache License 2.0 の本文のままで、著作権者の記載はない。出典のリポジトリの LICENSE を参照 |
| Catppuccin | https://github.com/catppuccin/catppuccin（値は https://github.com/catppuccin/palette） | MIT | Copyright (c) 2021 Catppuccin |
| Gruvbox | https://github.com/morhetz/gruvbox | MIT（README に「MIT/X11」） | リポジトリに LICENSE ファイルはない。出典のリポジトリの README を参照（`package.json` の author は Pavel Pertsev） |
| Nord | https://github.com/nordtheme/nord | MIT（既定のブランチ `develop` の `license`） | Copyright (c) 2016-present Sven Greb |
| Rosé Pine | https://github.com/rose-pine/rose-pine-theme（値は https://github.com/rose-pine/neovim） | MIT | Copyright (c) 2023 Rosé Pine |
| Everforest | https://github.com/sainnhe/everforest | MIT | Copyright (c) 2019 sainnhe |
| Kanagawa | https://github.com/rebelot/kanagawa.nvim | MIT | Copyright (c) 2021 Tommaso Laurenzi |
| Osaka Jade | https://github.com/omacom/omarchy/tree/b987526c1e049480c91fc52025aaa20611de513f/themes/osaka-jade（2026-10-25 に上流から外れた（Jade Horse に置き換え）ため、外れる直前のコミットで固定） | MIT | Copyright (c) David Heinemeier Hansson |
| Flexoki | https://github.com/kepano/flexoki | MIT | Copyright (c) 2023 Steph Ango |

## Apache-2.0 のもの（Tokyo Night）

- pin-memo が使っているのは、Tokyo Night の Day と Night の配色の値（`extras/alacritty/tokyonight_day.toml`・`tokyonight_night.toml` に書かれた色のコード）だけで、Tokyo Night のコードは使っていない。
- ライセンスの本文: https://www.apache.org/licenses/LICENSE-2.0 （出典のリポジトリの [LICENSE](https://github.com/folke/tokyonight.nvim/blob/main/LICENSE)）。
- 出典のリポジトリに NOTICE ファイルはない（2026-12-10 に確かめた）。

## MIT のもの

各テーマの MIT ライセンスの本文は、上の表の出典のリポジトリの LICENSE を参照。

## 帰属表示

- **Flexoki**: Flexoki の配色は Steph Ango（kepano）による。https://stephango.com/flexoki

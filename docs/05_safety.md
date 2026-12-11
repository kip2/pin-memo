# 安全ルールとサンドボックス

Claude Code が危険な操作をしないように、次の仕組みを重ねて防いでいる。上ほど「お願い」、下ほど「強制」。

| 層 | 仕組み | 場所 | 効く範囲 |
|---|---|---|---|
| ① ルール | Claude が毎回読む作業ルール | [CLAUDE.md](../CLAUDE.md) | このプロジェクト |
| ② 権限ルール | 特定のコマンド・ファイル操作を拒否または確認 | `~/.claude/settings.json` と `.claude/settings.json` | 全体 + このプロジェクト |
| ③ 安全フック | 実行前にコマンド全体を検査し、危険なら止める | `~/.claude/hooks/guard-bash.sh` | 全体 |
| ④ サンドボックス | OS レベルの隔離（bubblewrap） | `.claude/settings.json` の `sandbox` | このプロジェクト |
| ⑤ git のフック | main / develop への直接の push・commit を拒否 | `.githooks/` | このリポジトリ（Claude 以外の操作にも効く） |
| ⑥ GitHub のブランチ保護 | main / develop は PR でしか変更できない | GitHub の Rulesets（`.github/rulesets/`） | GitHub 上（Public か有料プランのみ） |
| ⑦ push 前の保護の確認 | push / PR 作成の前に⑥が有効かを確かめ、足りないとき・確認できないときは止める。Private で⑥がないときは毎回確認を出す | `~/.claude/hooks/check-remote-protection.sh`（③から呼ぶ） | 全体 |
| ⑧ 権限を絞ったトークン | gh / git が使うトークンは、選んだリポジトリの push と PR 作成だけができる | GitHub の Fine-grained token | GitHub 上 |

ユーザー全体の層（②の一部と③）は、テンプレートリポジトリ `claude-project-template` から `~/.claude` に入れたもの。

## 1. ルールの一覧

以下は自動生成。ルールを変えたら safety-rules スキル（`/safety-rules`）で作り直す。

<!-- BEGIN:rules（自動生成。手で編集しない。safety-rules スキルの sync-safety-doc.sh で作り直す） -->

### ユーザー全体（~/.claude/settings.json）

拒否:

- `Bash(sudo *)`
- `Bash(su *)`
- `Bash(doas *)`
- `Bash(mkfs *)`
- `Bash(dd *)`
- `Bash(fdisk *)`
- `Bash(parted *)`
- `Bash(wipefs *)`
- `Bash(shutdown *)`
- `Bash(reboot *)`
- `Bash(poweroff *)`
- `Bash(halt *)`
- `Bash(chmod -R 777 *)`
- `Bash(npm publish *)`
- `Bash(rm -r *)`
- `Bash(rm -R *)`
- `Bash(rm -rf *)`
- `Bash(rm -fr *)`
- `Bash(rm --recursive *)`
- `Bash(rmdir *)`
- `Bash(gio trash *)`
- `Bash(gio remove *)`
- `Bash(trash *)`
- `Bash(trash-put *)`
- `Bash(trash-empty *)`
- `Bash(shred *)`
- `Bash(git rm -r *)`
- `Bash(git rm -rf *)`
- `Bash(git rm -f *)`
- `Bash(git push --force *)`
- `Bash(git push -f *)`
- `Bash(git push * --force *)`
- `Bash(git push * -f *)`
- `Bash(git reset --hard *)`
- `Bash(git clean *)`
- `Bash(git branch -D *)`
- `Bash(git checkout .)`
- `Bash(git checkout -- .)`
- `Bash(git restore .)`
- `Bash(gh repo delete *)`
- `Bash(gh repo edit *)`
- `Bash(gh api *branches*protection*)`
- `Bash(gh api *rulesets*)`
- `Bash(gh ruleset *)`
- `Bash(gh auth token *)`
- `Bash(gh auth login *)`
- `Bash(gh auth logout *)`
- `Bash(gh auth refresh *)`
- `Bash(gh auth setup-git *)`
- `Bash(gh secret *)`
- `Bash(gh variable *)`
- `Bash(gh release create *)`
- `Bash(gh release delete *)`
- `Bash(gh release edit *)`
- `Bash(gh release upload *)`
- `Bash(gh workflow run *)`
- `Bash(gh workflow enable *)`
- `Bash(gh workflow disable *)`
- `Bash(gh repo set-default *)`
- `Bash(gh issue comment *--delete-last*)`
- `Bash(gh pr comment *--delete-last*)`
- `Bash(git remote add *)`
- `Bash(git remote set-url *)`
- `Bash(git remote rename *)`
- `Bash(git config credential.*)`
- `Bash(git config --global credential.*)`
- `Bash(GH_TOKEN=*)`
- `Bash(GITHUB_TOKEN=*)`
- `Bash(GH_CONFIG_DIR=*)`
- `Bash(export GH_*)`
- `Bash(export GITHUB_TOKEN*)`
- `Bash(bash *github-setup.sh*)`
- `Bash(sh *github-setup.sh*)`
- `Bash(bash *protect-existing-repos.sh*)`
- `Bash(sh *protect-existing-repos.sh*)`
- `Bash(secret-tool *)`
- `Read(~/.ssh/**)`
- `Read(~/.gnupg/**)`
- `Read(~/.aws/**)`
- `Read(~/.azure/**)`
- `Read(~/.kube/**)`
- `Read(~/.config/gh/**)`
- `Read(~/.git-credentials)`
- `Read(~/.docker/config.json)`
- `Read(~/.npmrc)`
- `Read(~/.pypirc)`
- `Read(~/.gem/credentials)`
- `Read(~/.local/share/keyrings/**)`
- `Read(~/.claude/.credentials.json)`
- `Read(./.env)`
- `Read(./.env.*)`
- `Edit(~/.ssh/**)`
- `Edit(~/.bashrc)`
- `Edit(~/.bash_profile)`
- `Edit(~/.zshrc)`
- `Edit(~/.profile)`
- `Edit(~/.config/fish/**)`
- `Edit(~/.gitconfig)`
- `Edit(//etc/**)`
- `Edit(//usr/**)`
- `Edit(./.env)`
- `Edit(./.env.*)`
- `Edit(./.githooks/**)`
- `Bash(gh auth status --show-token*)`
- `Bash(gh auth status -t*)`
- `Bash(git credential *)`
- `Bash(gh alias set *)`
- `Bash(gh alias import *)`
- `Bash(gh extension install *)`
- `Bash(gh extension upgrade *)`
- `Bash(gh extension exec *)`
- `Bash(gh ext install *)`
- `Bash(gh ext upgrade *)`
- `Bash(gh ext exec *)`

確認:

- `Bash(rm *)`
- `Bash(git checkout -- *)`
- `Bash(git restore *)`
- `Bash(git stash drop *)`
- `Bash(git stash clear *)`
- `Bash(git config *)`
- `Bash(gh pr comment *)`
- `Bash(gh pr edit *)`
- `Bash(gh pr ready *)`
- `Bash(gh repo create *)`
- `Bash(pacman *)`
- `Bash(yay *)`
- `Bash(paru *)`
- `Bash(systemctl *)`
- `Bash(docker *)`
- `Edit(~/.claude/settings.json)`
- `Edit(~/.claude/hooks/**)`
- `Edit(~/.claude/skills/**)`

### 安全フック（~/.claude/hooks/guard-bash.sh）の検出ルール

コマンドの途中（`&&` や `|` の後）に紛れていても止める。

- 権限昇格（sudo / su / doas）は禁止
- ディスク操作は禁止
- デバイスへの dd 書き込みは禁止
- デバイスへの直接書き込みは禁止
- fork 爆弾は禁止
- chmod 777 は禁止
- 電源操作は禁止
- systemctl による電源操作は禁止
- ダウンロードしたスクリプトの即実行は禁止
- 再帰的な削除（rm -r / -rf）は禁止
- ワイルドカードを使った rm は禁止（1 ファイルずつ確認できないため）
- rmdir は禁止
- find による一括削除は禁止
- xargs による一括削除は禁止
- ゴミ箱に入れる・完全に消すコマンドは禁止
- git rm -r / -f は禁止
- 強制 push は禁止
- git reset --hard は禁止
- git clean は禁止
- git branch -D（強制削除）は禁止
- git checkout .（作業中の変更をすべて捨てる）は禁止
- git checkout -f（作業中の変更を捨てる）は禁止
- --no-verify（git のフックを飛ばす）は禁止
- git commit -n（git のフックを飛ばす）は禁止
- リポジトリの削除・設定変更（公開範囲など）は禁止
- ブランチ保護の設定変更はユーザーが行う
- ブランチ保護（ruleset）の操作はユーザーが行う
- gh のログイン情報の表示・変更は禁止
- gh のトークンの表示（gh auth status --show-token）は禁止
- git の認証情報の読み出し（git credential）は禁止
- gh の別名の登録は禁止（別名で安全ルールを逃れられるため）
- gh の拡張機能の導入・実行は禁止
- GitHub の Secrets / Variables の操作は禁止
- リリースの作成・変更・削除はユーザーが行う
- ワークフローの実行・有効化・無効化はユーザーが行う
- gh の既定のリポジトリの変更は禁止
- コメントの削除（gh issue / pr comment --delete-last）は禁止（消したコメントは戻せないため）
- push 先（リモート）の追加・変更はユーザーが行う
- git の認証情報・push 先の URL の設定は禁止
- キーリングの秘密の読み書き（secret-tool）はユーザーが行う
- gh を別のログインやトークンで動かす指定は禁止
- GitHub のセットアップスクリプトはユーザーが自分のターミナルで実行する
- GitHub のセットアップスクリプトはユーザーが自分のターミナルで実行する
- .env の読み取り・送信は禁止
- 認証情報の読み取りは禁止
- SSH 鍵へのアクセスは禁止
- main / develop への push は禁止
- git restore .（作業中の変更をすべて捨てる。--staged だけなら許可）
- core.hooksPath の変更（.githooks 以外）
- main / develop にいるときの push・commit・merge・cherry-pick・revert・am・rebase
- gh api の書き込み（GET 以外。-f / -F / --input で値を渡すものも含む）
- gh pr merge（通すのは、向き先が batch/ で始まり、CI がすべて成功した作業ブランチの PR を「gh pr merge <番号> --squash [--delete-branch] --match-head-commit <SHA>」の形でマージするときと、自動化の対象のリポジトリ（~/.claude/hooks/automation-repos.txt）で条件を満たす develop 向けの PR だけ。それ以外の develop・main 向けと --admin・--auto は止める）
- push / PR 作成の前に GitHub 側の保護を確認し、足りないとき・確認できないときは止める（Private で保護がないときは毎回確認を出す）
- 判定の前に、引用符・コマンドのパス・git の全体オプション（-C / -c など）を取り除く（/usr/bin/gh、"gh"、git -C . push などのすり抜けを防ぐ）
- git -c での認証情報・push 先の URL の指定

### このプロジェクト（.claude/settings.json）

拒否:

- `Bash(pacman *)`
- `Bash(yay *)`
- `Bash(paru *)`
- `Bash(systemctl *)`

確認:

- `Bash(curl *)`
- `Bash(wget *)`
- `Bash(npm install *)`
- `Bash(npm i *)`
- `Bash(pnpm add *)`
- `Bash(yarn add *)`
- `Bash(pip install *)`
- `Bash(uv add *)`
- `Bash(cargo add *)`
- `Edit(./.claude/**)`
- `Edit(./CLAUDE.md)`

通信を許可しているドメイン:

- `registry.npmjs.org`
- `pypi.org`
- `files.pythonhosted.org`
- `github.com`
- `api.github.com`
- `*.githubusercontent.com`
- `crates.io`
- `index.crates.io`
- `static.crates.io`

サンドボックスの外で動かすコマンド（確認は出る）:

- `git push *`
- `git fetch *`
- `git pull *`
- `gh auth status *`
- `gh pr create *`
- `gh pr view *`
- `gh pr list *`
- `gh pr checks *`
- `gh pr comment *`
- `gh pr edit *`
- `gh pr ready *`
- `gh pr merge *`
- `gh issue create *`
- `gh issue list *`
- `gh issue comment *`
- `gh issue edit *`
- `gh run view *`
- `gh issue view *`
- `orca worktree *`
- `orca orchestration *`
- `orca chat rename *`

<!-- END:rules -->

## 2. サンドボックスの中身

Claude が実行する Bash コマンドは 1 つずつ bubblewrap の中で動く。

| 項目 | 制限 |
|---|---|
| 書き込み | プロジェクトディレクトリと一時ディレクトリのみ。`.claude/settings.json` はサンドボックス内から書き換え不可 |
| 読み取り | `.env`、SSH・GPG・クラウド・gh などの認証情報は読めない |
| ネットワーク | 許可リストのドメインのみ（1 章）。それ以外は確認が出る（安全モード起動では即拒否） |
| サンドボックス外での実行 | 禁止。ただし `git push` / `fetch` / `pull` と、`gh` の PR の作成・閲覧・コメント・編集、CI の結果や Issue の閲覧は、GitHub の認証情報を使うために外で動かす（読み取り以外は確認が出る） |
| サンドボックスが起動できない場合 | Claude Code を起動しない |

## 3. 削除のルール

- ファイルは Claude が 1 つずつ `rm <ファイル名>` で消す。毎回確認が出るので、ファイル名を見て許可する。
- フォルダは Claude が消さない。消す候補ごとに中身（ファイル数・サイズ・git で管理しているか・コミットしていない変更があるか）を示すので、自分のターミナルで消す。
- `rm -r`、ワイルドカード付きの `rm`、ゴミ箱に入れるコマンド、`find -delete` などは止まる。

## 4. 起動方法

| 方法 | 内容 |
|---|---|
| `claude` | ①〜⑤がすべて効く |
| `./scripts/claude-safe.sh`（推奨） | 上に加えて、許可リストにないドメインへの通信を確認なしで拒否する。権限チェックを飛ばすモードも使えない |

## 5. 設定を変えたいとき

- `/safety-rules` で、一覧の表示・追加・削除・点検ができる。
- 自分で編集する場合：許可ドメインは `.claude/settings.json` と `.claude/strict-settings.json` の **両方** に追加する。
- 自分だけの設定は `.claude/settings.local.json` に書く（git 管理外）。
- 変更したら、変更履歴のかけら（`changes/<ブランチ名>.md`）の「### セキュリティ」に記録する（[changes/README.md](../changes/README.md)）。

## 6. 限界（これで防げないもの）

- 権限ルールとフックは文字列の照合なので、難読化されたコマンドは見逃す可能性がある。その場合はサンドボックスが最後の砦になる。
- サンドボックスは **Bash コマンド** にかかる。Claude の Read / Edit ツールは権限ルールで制御している。
- サンドボックスの外で動かすコマンド（git の通信系と一部の gh）は、どのホストにも通信できる。
- Private リポジトリ（無料プラン）では、GitHub の画面からの直接の変更は防げない。
- 安全フックは、セッションの作業フォルダのブランチで main / develop かを判定している。`git -C` や `cd` でほかのチェックアウトを指した commit は、`.githooks/pre-commit` が止める（安全フックは止めない）。`git -C` と `cd` の先も見るように全体の安全フックを直す変更を、claude-dotfiles の PR #3 とテンプレートの PR #5 に入れている。

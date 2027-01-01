//! Vim モードのキーと、メモの中のキー（F-018）とのぶつかり（F-023。詳細設計 9.6。Q-036）。
//!
//! Vim が使うキーは、Vim の既定のキーの表（`vim_keys.json`）に vimrc の割り当てを足し引きして作る。
//! メモの中のキーのうち、Vim がどれかのモードで使うキーを「ぶつかり」とする（モードは分けない）。
//! ぶつかったら Vim を優先し、画面が知らせる（自動ではキーを変えない）。

use serde::{Deserialize, Serialize};

use crate::hotkey::{Arrow, Hotkey, Key};
use crate::shortcuts::{Action, Shortcuts};
use crate::vimrc::{MapKind, VimContext, VimrcResult};

/// Vim の既定のキーの表（リポジトリの直下。画面のテストが `@replit/codemirror-vim-core` と比べる）。
const VIM_KEYS_JSON: &str = include_str!("../../../vim_keys.json");

#[derive(Debug, Clone, Deserialize)]
struct Entry {
    keys: String,
    context: Option<VimContext>,
}

#[derive(Debug, Deserialize)]
struct Table {
    fixed: Vec<Entry>,
    keymap: Vec<Entry>,
}

/// メモのキーと Vim のキーのぶつかり。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Conflict {
    /// メモの操作の ID（`hideMemo` など）
    pub action: String,
    /// メモのキー（設定に保存してある形。`Esc` など）
    pub keys: String,
}

fn table() -> Table {
    // リポジトリに入れたファイルなので、読めなければ組み立ての誤り（テストで落とす）
    serde_json::from_str(VIM_KEYS_JSON).expect("vim_keys.json が読めない")
}

/// Vim のキーの書き方の 1 打目を取り出す（`<C-r><register>` なら `<C-r>`、`jk` なら `j`）。
pub fn first_key(keys: &str) -> Option<&str> {
    if keys.starts_with('<') {
        if let Some(end) = keys.find('>') {
            let inner = &keys[1..end];
            // `<` だけ（`<gv` など）は特別なキーではない
            if !inner.is_empty() && !inner.contains('<') && !inner.contains(char::is_whitespace) {
                return Some(&keys[..=end]);
            }
        }
    }
    let c = keys.chars().next()?;
    Some(&keys[..c.len_utf8()])
}

/// 英語配列で Shift を押したときに出る記号（`@replit/codemirror-vim` は押して出た文字 `key` で名前を作る）。
fn shifted(c: char) -> char {
    match c {
        '1' => '!',
        '2' => '@',
        '3' => '#',
        '4' => '$',
        '5' => '%',
        '6' => '^',
        '7' => '&',
        '8' => '*',
        '9' => '(',
        '0' => ')',
        '=' => '+',
        '-' => '_',
        ';' => ':',
        ',' => '<',
        '.' => '>',
        '/' => '?',
        '\'' => '"',
        '[' => '{',
        ']' => '}',
        '\\' => '|',
        '`' => '~',
        c => c,
    }
}

/// メモのキーを押したときに `@replit/codemirror-vim` が付ける名前（`vimKeyFromEvent` と同じ作り方）。
/// 修飾キーは C-・A-・M-（Win）・S- の順。文字は押して出た文字（英語配列とみなす）。
/// 名前が 2 文字以上なら `<…>` で囲む（`<C-r>`・`<Esc>`・`<C-S-L>`・`<A-x>` など）。
/// Vim の割り当ては文字列をそのまま比べるので、ぶつかりもこの名前で比べる。
pub fn vim_name(hk: &Hotkey) -> String {
    let m = hk.mods;
    let mut name = String::new();
    if m.ctrl {
        name.push_str("C-");
    }
    if m.alt {
        name.push_str("A-");
    }
    if m.super_key {
        name.push_str("M-");
    }
    let key = match hk.key {
        Key::Letter(c) if m.shift => c.to_ascii_uppercase().to_string(),
        Key::Letter(c) => c.to_ascii_lowercase().to_string(),
        Key::Digit(d) => {
            let c = char::from(b'0' + d);
            (if m.shift { shifted(c) } else { c }).to_string()
        }
        Key::Symbol(c) => (if m.shift { shifted(c) } else { c }).to_string(),
        Key::F(n) => format!("F{n}"),
        Key::Space => "Space".into(),
        Key::Escape => "Esc".into(),
        Key::Arrow(Arrow::Up) => "Up".into(),
        Key::Arrow(Arrow::Down) => "Down".into(),
        Key::Arrow(Arrow::Left) => "Left".into(),
        Key::Arrow(Arrow::Right) => "Right".into(),
    };
    if m.shift && (!name.is_empty() || key.chars().count() > 1) {
        name.push_str("S-");
    }
    name.push_str(&key);
    if name.chars().count() > 1 {
        format!("<{name}>")
    } else {
        name
    }
}

/// Vim が使うキーの一覧（vimrc の割り当てを足し引きしたあと）。
/// `(1 打目, モード)` の組。unmap は vimrc で足した割り当て（キーとモードがちょうど合う、いちばん新しいもの）を外す。
pub fn used_keys(vimrc: Option<&VimrcResult>) -> Vec<(String, Option<VimContext>)> {
    let t = table();
    let fixed: Vec<(String, Option<VimContext>)> =
        t.fixed.into_iter().map(|e| (e.keys, e.context)).collect();
    // (キー全体, モード, 利用者の割り当てか)
    let mut entries: Vec<(String, Option<VimContext>, bool)> = t
        .keymap
        .into_iter()
        .map(|e| (e.keys, e.context, false))
        .collect();
    for m in vimrc.map(|r| r.mappings.as_slice()).unwrap_or(&[]) {
        match m.kind {
            MapKind::Map => entries.push((m.lhs.clone(), m.context, true)),
            MapKind::Unmap => {
                // 外すのは足した割り当てのうちいちばん新しいもの（vimrc.rs が既定のキーの unmap は飛ばす）
                if let Some(i) = entries
                    .iter()
                    .rposition(|(k, c, user)| *user && *k == m.lhs && *c == m.context)
                {
                    entries.remove(i);
                }
            }
            MapKind::Mapclear => {
                entries.retain(|(_, c, user)| !*user || (m.context.is_some() && *c != m.context))
            }
        }
    }
    fixed
        .into_iter()
        .chain(entries.into_iter().map(|(k, c, _)| (k, c)))
        .filter_map(|(k, c)| first_key(&k).map(|f| (f.to_string(), c)))
        .collect()
}

/// メモの中のキーのうち、Vim が使うキー（ぶつかり）。メモの一覧の順に返す。
/// 「なし」のキー・読めないキーは見ない。
pub fn conflicts(shortcuts: &Shortcuts, vimrc: Option<&VimrcResult>) -> Vec<Conflict> {
    let vim: Vec<String> = used_keys(vimrc).into_iter().map(|(k, _)| k).collect();
    Action::ALL
        .iter()
        .filter_map(|&a| {
            let keys = shortcuts.get(a);
            let hk = Hotkey::parse_syntax(keys).ok()?;
            vim.contains(&vim_name(&hk)).then(|| Conflict {
                action: a.id().to_string(),
                keys: keys.to_string(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shortcuts::Target;
    use crate::vimrc;

    fn hk(s: &str) -> Hotkey {
        Hotkey::parse_syntax(s).unwrap()
    }

    #[test]
    fn table_is_readable() {
        let t = table();
        assert!(t.fixed.iter().any(|e| e.keys == "<Esc>"));
        assert!(t.keymap.len() > 30);
    }

    #[test]
    fn first_keys() {
        assert_eq!(first_key("<C-r><register>"), Some("<C-r>"));
        assert_eq!(first_key("<Esc>"), Some("<Esc>"));
        assert_eq!(first_key("jk"), Some("j"));
        assert_eq!(first_key("<gv"), Some("<"));
        assert_eq!(first_key("<"), Some("<"));
        assert_eq!(first_key("あい"), Some("あ"));
        assert_eq!(first_key(""), None);
    }

    #[test]
    fn memo_keys_are_named_like_codemirror_vim() {
        let n = |s: &str| vim_name(&hk(s));
        assert_eq!(n("Ctrl+A"), "<C-a>");
        assert_eq!(n("Ctrl+R"), "<C-r>");
        assert_eq!(n("Ctrl+Shift+L"), "<C-S-L>");
        assert_eq!(n("Alt+X"), "<A-x>");
        assert_eq!(n("Super+S"), "<M-s>");
        assert_eq!(n("Ctrl+Alt+T"), "<C-A-t>");
        assert_eq!(n("Ctrl+Alt+Up"), "<C-A-Up>");
        assert_eq!(n("Esc"), "<Esc>");
        assert_eq!(n("Shift+Esc"), "<S-Esc>");
        assert_eq!(n("F11"), "<F11>");
        assert_eq!(n("Shift+F5"), "<S-F5>");
        assert_eq!(n("Ctrl+["), "<C-[>");
        assert_eq!(n("Ctrl+;"), "<C-;>");
        assert_eq!(n("Ctrl+Shift+;"), "<C-S-:>");
        assert_eq!(n("Ctrl+="), "<C-=>");
        assert_eq!(n("Ctrl+-"), "<C-->");
        assert_eq!(n("Ctrl+0"), "<C-0>");
        assert_eq!(n("Ctrl+Shift+1"), "<C-S-!>");
        assert_eq!(n("Ctrl+Space"), "<C-Space>");
    }

    #[test]
    fn key_names_are_compared_after_vimrc_normalizes_them() {
        // <M-x> は Win+X の意味なので Alt+X とはぶつからない。<c-s-l> は vimrc.rs が <C-S-L> にそろえ、
        // Vim も受けるので Ctrl+Shift+L とぶつかる
        let mut s = crate::settings::Settings::default();
        s.assign_shortcut(Target::Memo(Action::OpacityUp), "Alt+X")
            .unwrap();
        let r = vimrc::parse("nnoremap <M-x> dd\nnnoremap <c-s-l> x");
        let ids: Vec<_> = conflicts(&s.shortcuts, Some(&r))
            .into_iter()
            .map(|c| c.action)
            .collect();
        assert_eq!(ids, ["toggleScheme", "hideMemo"]);
        let r = vimrc::parse("nnoremap <a-X> dd");
        let ids: Vec<_> = conflicts(&s.shortcuts, Some(&r))
            .into_iter()
            .map(|c| c.action)
            .collect();
        assert_eq!(ids, ["opacityUp", "hideMemo"]);
    }

    #[test]
    fn default_shortcuts_conflict_only_with_esc() {
        let c = conflicts(&Shortcuts::default(), None);
        assert_eq!(
            c,
            [Conflict {
                action: "hideMemo".into(),
                keys: "Esc".into()
            }]
        );
    }

    #[test]
    fn keys_used_by_vim_defaults_conflict() {
        let mut s = crate::settings::Settings::default();
        s.assign_shortcut(Target::Memo(Action::FontLarger), "Ctrl+R")
            .unwrap();
        s.assign_shortcut(Target::Memo(Action::HideMemo), "Ctrl+Alt+H")
            .unwrap();
        let c = conflicts(&s.shortcuts, None);
        assert_eq!(
            c,
            [Conflict {
                action: "fontLarger".into(),
                keys: "Ctrl+R".into()
            }]
        );
    }

    #[test]
    fn vimrc_maps_add_and_unmaps_remove() {
        let mut s = crate::settings::Settings::default();
        s.assign_shortcut(Target::Memo(Action::InsertDate), "Ctrl+Alt+D")
            .unwrap();
        s.assign_shortcut(Target::Memo(Action::FontLarger), "Ctrl+R")
            .unwrap();
        // Ctrl+Alt+D を Vim に割り当てると、日付の入力とぶつかる
        let r = vimrc::parse("inoremap <C-A-d> <Esc>");
        let ids: Vec<_> = conflicts(&s.shortcuts, Some(&r))
            .into_iter()
            .map(|c| c.action)
            .collect();
        assert_eq!(ids, ["fontLarger", "insertDate", "hideMemo"]);
        // Vim の既定のキーは vimrc で外せない（読まずに飛ばす）ので、ぶつかったまま
        let r = vimrc::parse("unmap <C-r>\niunmap <C-r><register>");
        assert_eq!(r.skipped.len(), 2);
        assert_eq!(conflicts(&s.shortcuts, Some(&r)).len(), 2);
        // 足した割り当てを外すと、そのキーはぶつからない
        let r = vimrc::parse("inoremap <C-A-d> <Esc>\niunmap <C-A-d>");
        let ids: Vec<_> = conflicts(&s.shortcuts, Some(&r))
            .into_iter()
            .map(|c| c.action)
            .collect();
        assert_eq!(ids, ["fontLarger", "hideMemo"]);
        // Esc は外せない
        let r = vimrc::parse("unmap <Esc>\niunmap <Esc>");
        assert!(conflicts(&s.shortcuts, Some(&r))
            .iter()
            .any(|c| c.action == "hideMemo"));
    }

    #[test]
    fn unmap_removes_the_newest_user_map_not_the_default() {
        // codemirror-vim と同じく、unmap は足した割り当てを外し、既定の <C-n> は残る
        let mut s = crate::settings::Settings::default();
        s.assign_shortcut(Target::Memo(Action::InsertDate), "Ctrl+N")
            .unwrap();
        let r = vimrc::parse("map <C-n> x\nunmap <C-n>\nmapclear");
        assert!(conflicts(&s.shortcuts, Some(&r))
            .iter()
            .any(|c| c.action == "insertDate"));
    }

    #[test]
    fn mapclear_removes_only_user_maps() {
        let mut s = crate::settings::Settings::default();
        s.assign_shortcut(Target::Memo(Action::InsertDate), "Ctrl+Alt+D")
            .unwrap();
        let r = vimrc::parse("nnoremap <C-A-d> x\nmapclear");
        assert!(!conflicts(&s.shortcuts, Some(&r))
            .iter()
            .any(|c| c.action == "insertDate"));
        let r = vimrc::parse("nnoremap <C-A-d> x\nimapclear");
        assert!(conflicts(&s.shortcuts, Some(&r))
            .iter()
            .any(|c| c.action == "insertDate"));
        let r = vimrc::parse("nnoremap <C-A-d> x\nnmapclear");
        assert!(!conflicts(&s.shortcuts, Some(&r))
            .iter()
            .any(|c| c.action == "insertDate"));
        // 既定の割り当ては mapclear で消えない
        let r = vimrc::parse("mapclear");
        assert_eq!(conflicts(&s.shortcuts, Some(&r)).len(), 1);
    }

    #[test]
    fn none_keys_never_conflict() {
        let v = serde_json::json!({ "hideMemo": "" });
        let (sc, _) = Shortcuts::from_value_lenient(Some(&v), crate::hotkey::DEFAULT_HOTKEY);
        assert_eq!(sc.get(Action::HideMemo), "");
        assert!(conflicts(&sc, None).is_empty());
    }
}

//! Vim モードのキーと、メモの中のキー（F-018）とのぶつかり（F-023。詳細設計 9.6。Q-036）。
//!
//! Vim が使うキーは、Vim の既定のキーの表（`vim_keys.json`）に vimrc の割り当てを足し引きして作る。
//! メモの中のキーのうち、Vim がどれかのモードで使うキーを「ぶつかり」とする（モードは分けない）。
//! ぶつかったら Vim を優先し、画面が知らせる（自動ではキーを変えない）。

use serde::{Deserialize, Serialize};

use crate::hotkey::{Arrow, Hotkey, Key, Modifiers, SYMBOLS};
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

/// Vim の書き方の 1 打（`<C-a>`・`<Esc>`・`<F5>` など）を、メモのキーと比べられる形にする。
/// メモのキーになりえないもの（修飾キーのない文字、Home など）は `None`。
pub fn to_hotkey(key: &str) -> Option<Hotkey> {
    let inner = key.strip_prefix('<')?.strip_suffix('>')?;
    // 最後の - より前が修飾キー（`<C-->` は Ctrl+- なので、末尾の - は主キー）
    let (mods_part, main) = match inner.rfind('-') {
        Some(i) if i + 1 < inner.len() => (&inner[..i], &inner[i + 1..]),
        Some(i) if i > 0 && inner.ends_with("--") => (&inner[..i - 1], "-"),
        _ => ("", inner),
    };
    let mut mods = Modifiers::default();
    if !mods_part.is_empty() {
        for m in mods_part.split('-') {
            match m.to_ascii_uppercase().as_str() {
                "C" => mods.ctrl = true,
                "S" => mods.shift = true,
                "A" | "M" => mods.alt = true,
                "D" => mods.super_key = true,
                _ => return None,
            }
        }
    }
    let lower = main.to_ascii_lowercase();
    let k = match lower.as_str() {
        "esc" => Key::Escape,
        "space" => Key::Space,
        "up" => Key::Arrow(Arrow::Up),
        "down" => Key::Arrow(Arrow::Down),
        "left" => Key::Arrow(Arrow::Left),
        "right" => Key::Arrow(Arrow::Right),
        _ => {
            let mut cs = main.chars();
            match (cs.next(), cs.next()) {
                (Some(c), None) if c.is_ascii_alphabetic() => {
                    // Ctrl と組むときは大文字・小文字を区別しない（Vim と同じ）。ほかは大文字が Shift
                    if c.is_ascii_uppercase() && !mods.ctrl {
                        mods.shift = true;
                    }
                    Key::Letter(c.to_ascii_uppercase())
                }
                (Some(c), None) if c.is_ascii_digit() => Key::Digit(c as u8 - b'0'),
                (Some(c), None) if SYMBOLS.contains(&c) => Key::Symbol(c),
                _ => {
                    let n = lower.strip_prefix('f')?.parse::<u8>().ok()?;
                    if !(1..=24).contains(&n) {
                        return None;
                    }
                    Key::F(n)
                }
            }
        }
    };
    // 修飾キーのない文字はメモのキーにならない（Esc・F キーなどは別）
    Some(Hotkey { mods, key: k })
}

/// Vim が使うキーの一覧（vimrc の割り当てを足し引きしたあと）。
/// `(1 打目, モード)` の組。unmap は `@replit/codemirror-vim` と同じく、キーとモードがちょうど合うものを外す。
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
                if let Some(i) = entries
                    .iter()
                    .position(|(k, c, _)| *k == m.lhs && *c == m.context)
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
    let vim: Vec<Hotkey> = used_keys(vimrc)
        .iter()
        .filter_map(|(k, _)| to_hotkey(k))
        .collect();
    Action::ALL
        .iter()
        .filter_map(|&a| {
            let keys = shortcuts.get(a);
            let hk = Hotkey::parse_syntax(keys).ok()?;
            vim.contains(&hk).then(|| Conflict {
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
    fn vim_notation_to_memo_keys() {
        assert_eq!(to_hotkey("<C-a>"), Some(hk("Ctrl+A")));
        assert_eq!(to_hotkey("<C-A>"), Some(hk("Ctrl+A")));
        assert_eq!(to_hotkey("<c-s-a>"), Some(hk("Ctrl+Shift+A")));
        assert_eq!(to_hotkey("<A-x>"), Some(hk("Alt+X")));
        assert_eq!(to_hotkey("<M-X>"), Some(hk("Alt+Shift+X")));
        assert_eq!(to_hotkey("<Esc>"), Some(hk("Esc")));
        assert_eq!(to_hotkey("<F11>"), Some(hk("F11")));
        assert_eq!(to_hotkey("<S-F5>"), Some(hk("Shift+F5")));
        assert_eq!(to_hotkey("<C-[>"), Some(hk("Ctrl+[")));
        assert_eq!(to_hotkey("<C-;>"), Some(hk("Ctrl+;")));
        assert_eq!(to_hotkey("<C-->"), Some(hk("Ctrl+-")));
        assert_eq!(to_hotkey("<C-=>"), Some(hk("Ctrl+=")));
        assert_eq!(to_hotkey("<C-0>"), Some(hk("Ctrl+0")));
        assert_eq!(to_hotkey("<C-A-Up>"), Some(hk("Ctrl+Alt+Up")));
        assert_eq!(to_hotkey("<C-Space>"), Some(hk("Ctrl+Space")));
        assert_eq!(to_hotkey("<D-s>"), Some(hk("Super+S")));
        // メモのキーになりえないもの
        for k in [
            "j",
            "<Home>",
            "<CR>",
            "<BS>",
            "<F0>",
            "<F25>",
            "<X-a>",
            "<lt>",
            "<C-r><register>",
        ] {
            assert_eq!(to_hotkey(k), None, "{k}");
        }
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
        // <C-r> の既定（モードなし）を外しても、挿入モードの <C-r><register> が残るのでぶつかる
        let r = vimrc::parse("unmap <C-r>");
        assert_eq!(conflicts(&s.shortcuts, Some(&r)).len(), 2);
        // 両方を外すと、文字を大きくするキーはぶつからない
        let r = vimrc::parse("unmap <C-r>\niunmap <C-r><register>");
        let ids: Vec<_> = conflicts(&s.shortcuts, Some(&r))
            .into_iter()
            .map(|c| c.action)
            .collect();
        assert_eq!(ids, ["hideMemo"]);
        // モードが違う unmap では外れない（codemirror-vim と同じ）
        let r = vimrc::parse("nunmap <C-r>");
        assert_eq!(conflicts(&s.shortcuts, Some(&r)).len(), 2);
        // Esc は外せない
        let r = vimrc::parse("unmap <Esc>\niunmap <Esc>");
        assert!(conflicts(&s.shortcuts, Some(&r))
            .iter()
            .any(|c| c.action == "hideMemo"));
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

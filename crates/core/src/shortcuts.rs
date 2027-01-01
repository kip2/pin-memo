//! ショートカットキーの表（F-018・F-019。Q-030）。
//!
//! メモの中で効く操作ごとのキーを持つ。`settings.json` では `shortcuts` に、操作の ID ごとの
//! キーの文字列で書く（空の文字列は「なし」）。表示・非表示のキー（グローバル）は今までどおり
//! `hotkey` に持ち、ここでは「ぶつからないか」を見るときだけ使う。詳細設計 4.2・4.3。

use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::Value;

use crate::hotkey::{self, Hotkey, HotkeyError};

/// メモの中で効く操作。並びは一覧の順（ぶつかったときは前の操作を残す）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Action {
    AlwaysOnTop,
    Fullscreen,
    FontLarger,
    FontSmaller,
    FontReset,
    OpacityUp,
    OpacityDown,
    ToggleScheme,
    InsertDate,
    InsertTime,
    OpenSettings,
    HideMemo,
}

impl Action {
    /// すべての操作（一覧の順）。
    pub const ALL: [Action; 12] = [
        Action::AlwaysOnTop,
        Action::Fullscreen,
        Action::FontLarger,
        Action::FontSmaller,
        Action::FontReset,
        Action::OpacityUp,
        Action::OpacityDown,
        Action::ToggleScheme,
        Action::InsertDate,
        Action::InsertTime,
        Action::OpenSettings,
        Action::HideMemo,
    ];

    /// `settings.json` と IPC で使う ID。
    pub fn id(self) -> &'static str {
        match self {
            Action::AlwaysOnTop => "alwaysOnTop",
            Action::Fullscreen => "fullscreen",
            Action::FontLarger => "fontLarger",
            Action::FontSmaller => "fontSmaller",
            Action::FontReset => "fontReset",
            Action::OpacityUp => "opacityUp",
            Action::OpacityDown => "opacityDown",
            Action::ToggleScheme => "toggleScheme",
            Action::InsertDate => "insertDate",
            Action::InsertTime => "insertTime",
            Action::OpenSettings => "openSettings",
            Action::HideMemo => "hideMemo",
        }
    }

    /// 利用者に見せる名前（ぶつかったときの注意に使う）。
    pub fn label(self) -> &'static str {
        match self {
            Action::AlwaysOnTop => "常に最前面の切り替え",
            Action::Fullscreen => "全画面の切り替え",
            Action::FontLarger => "文字を大きく",
            Action::FontSmaller => "文字を小さく",
            Action::FontReset => "文字を元の大きさに",
            Action::OpacityUp => "透明度を濃く",
            Action::OpacityDown => "透明度を薄く",
            Action::ToggleScheme => "ライト・ダークの切り替え",
            Action::InsertDate => "今日の日付を入れる",
            Action::InsertTime => "今の時刻を入れる",
            Action::OpenSettings => "設定を開く",
            Action::HideMemo => "メモを隠す",
        }
    }

    /// 既定のキー（Q-030）。空の文字列は「なし」（`HideMemo`。Q-037 で Esc から外した）。
    pub fn default_keys(self) -> &'static str {
        match self {
            Action::AlwaysOnTop => "Ctrl+Alt+T",
            Action::Fullscreen => "F11",
            Action::FontLarger => "Ctrl+=",
            Action::FontSmaller => "Ctrl+-",
            Action::FontReset => "Ctrl+0",
            Action::OpacityUp => "Ctrl+Alt+Up",
            Action::OpacityDown => "Ctrl+Alt+Down",
            Action::ToggleScheme => "Ctrl+Shift+L",
            Action::InsertDate => "Ctrl+;",
            Action::InsertTime => "Ctrl+Shift+;",
            Action::OpenSettings => "Ctrl+,",
            Action::HideMemo => "",
        }
    }

    pub fn from_id(id: &str) -> Option<Action> {
        Action::ALL.into_iter().find(|a| a.id() == id)
    }
}

/// キーを変える相手（表示・非表示のキーか、メモの中の操作か）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Target {
    /// 表示・非表示のキー（グローバル。設定の `hotkey`）
    Visibility,
    Memo(Action),
}

/// 表示・非表示のキーの ID（IPC で使う）。
pub const VISIBILITY_ID: &str = "toggleVisibility";

impl Target {
    pub fn id(self) -> &'static str {
        match self {
            Target::Visibility => VISIBILITY_ID,
            Target::Memo(a) => a.id(),
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Target::Visibility => "メモの表示・非表示",
            Target::Memo(a) => a.label(),
        }
    }

    pub fn from_id(id: &str) -> Option<Target> {
        if id == VISIBILITY_ID {
            Some(Target::Visibility)
        } else {
            Action::from_id(id).map(Target::Memo)
        }
    }
}

/// キーを割り当てられない理由。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AssignError {
    /// キーとして使えない
    Invalid(HotkeyError),
    /// ほかの操作が使っている
    Conflict { keys: String, with: Target },
}

impl fmt::Display for AssignError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            AssignError::Invalid(e) => write!(f, "{e}"),
            AssignError::Conflict { keys, with } => write!(
                f,
                "{keys} は「{}」で使っています。先にそちらを変えてください",
                with.label()
            ),
        }
    }
}

impl std::error::Error for AssignError {}

/// メモの中で効く操作ごとのキー。すべての操作を持つ（空の文字列は「なし」）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Shortcuts(BTreeMap<Action, String>);

impl Default for Shortcuts {
    fn default() -> Self {
        Shortcuts(
            Action::ALL
                .into_iter()
                .map(|a| (a, a.default_keys().to_string()))
                .collect(),
        )
    }
}

/// 2 つのキーの文字列が同じ組み合わせか（空・読めないものは何ともぶつからない）。
fn same_combo(a: &str, b: &str) -> bool {
    match (Hotkey::parse_syntax(a), Hotkey::parse_syntax(b)) {
        (Ok(x), Ok(y)) => x == y,
        _ => false,
    }
}

impl Shortcuts {
    /// その操作のキー（「なし」なら空の文字列）。
    pub fn get(&self, action: Action) -> &str {
        self.0.get(&action).map_or("", String::as_str)
    }

    pub fn iter(&self) -> impl Iterator<Item = (Action, &str)> {
        self.0.iter().map(|(a, k)| (*a, k.as_str()))
    }

    fn set(&mut self, action: Action, keys: String) {
        self.0.insert(action, keys);
    }

    /// その操作のキーを「なし」にする（既定が「なし」の操作を既定に戻すとき。Q-037）。
    pub fn clear(&mut self, action: Action) {
        self.set(action, String::new());
    }

    /// `keys` を使っている、`except` 以外の操作（表示・非表示のキー `hotkey` も見る）。
    pub fn user_of(&self, keys: &str, hotkey: &str, except: Target) -> Option<Target> {
        if except != Target::Visibility && same_combo(keys, hotkey) {
            return Some(Target::Visibility);
        }
        self.iter()
            .find(|(a, k)| Target::Memo(*a) != except && same_combo(keys, k))
            .map(|(a, _)| Target::Memo(a))
    }

    /// 寛容に読む（Q-030）。`hotkey` は表示・非表示のキー（ぶつかりを見るため。先に読んでおく）。
    ///
    /// 無い・オブジェクトでなければ全部を既定に。知らない ID は捨て、無い ID・壊れた値は既定に。
    /// そのあと、表示・非表示のキーと、一覧の順に前の操作とぶつかるものを「なし」にする。
    /// 2 つ目の値は、既定に置き換えた・捨てたものがあったか。結果は必ず `validate` を通る。
    pub fn from_value_lenient(value: Option<&Value>, hotkey: &str) -> (Shortcuts, bool) {
        let mut out = Shortcuts::default();
        let mut changed = false;
        match value {
            Some(Value::Object(map)) => {
                changed |= map.keys().any(|k| Action::from_id(k).is_none());
                for a in Action::ALL {
                    match map.get(a.id()) {
                        Some(Value::String(s)) if s.is_empty() => out.set(a, String::new()),
                        Some(Value::String(s)) => match hotkey::normalize_memo(s) {
                            Ok(n) => out.set(a, n),
                            Err(_) => changed = true,
                        },
                        _ => changed = true,
                    }
                }
            }
            _ => changed = true,
        }
        // ぶつかるものは「なし」にする（前の操作・表示・非表示のキーを残す）
        let mut used: Vec<String> = vec![hotkey.to_string()];
        for a in Action::ALL {
            let k = out.get(a).to_string();
            if k.is_empty() {
                continue;
            }
            if used.iter().any(|u| same_combo(u, &k)) {
                out.set(a, String::new());
                changed = true;
            } else {
                used.push(k);
            }
        }
        (out, changed)
    }

    /// 厳しく確かめる。すべての操作があり、値は空か正規化したメモのキーで、
    /// 表示・非表示のキーとも、ほかの操作とも、ぶつからない。
    pub fn validate(&self, hotkey: &str) -> Result<(), String> {
        if Action::ALL.iter().any(|a| !self.0.contains_key(a)) || self.0.len() != Action::ALL.len()
        {
            return Err("ショートカットキーの表が欠けています".into());
        }
        for (a, k) in self.iter() {
            if k.is_empty() {
                continue;
            }
            match hotkey::normalize_memo(k) {
                Ok(n) if n == k => {}
                Ok(_) => return Err(format!("「{}」のキーの書き方が違います", a.label())),
                Err(e) => return Err(format!("「{}」: {e}", a.label())),
            }
            if let Some(with) = self.user_of(k, hotkey, Target::Memo(a)) {
                return Err(AssignError::Conflict {
                    keys: k.to_string(),
                    with,
                }
                .to_string());
            }
        }
        Ok(())
    }

    /// メモの中の操作にキーを割り当てる（ぶつかれば割り当てない）。正規化したキーを返す。
    pub fn assign(
        &mut self,
        action: Action,
        keys: &str,
        hotkey: &str,
    ) -> Result<String, AssignError> {
        let n = hotkey::normalize_memo(keys).map_err(AssignError::Invalid)?;
        if let Some(with) = self.user_of(&n, hotkey, Target::Memo(action)) {
            return Err(AssignError::Conflict { keys: n, with });
        }
        self.set(action, n.clone());
        Ok(n)
    }
}

impl Serialize for Shortcuts {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeMap;
        let mut m = serializer.serialize_map(Some(self.0.len()))?;
        for (a, k) in self.iter() {
            m.serialize_entry(a.id(), k)?;
        }
        m.end()
    }
}

impl<'de> Deserialize<'de> for Shortcuts {
    /// 画面から来た値（`update_settings` は使わないが、形を合わせるため）。寛容に読む。
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let v = Value::deserialize(deserializer)?;
        Ok(Shortcuts::from_value_lenient(Some(&v), hotkey::DEFAULT_HOTKEY).0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const HK: &str = hotkey::DEFAULT_HOTKEY;

    #[test]
    fn defaults_are_valid_and_distinct() {
        let s = Shortcuts::default();
        assert_eq!(s.validate(HK), Ok(()));
        for a in Action::ALL {
            if a.default_keys().is_empty() {
                // 既定が「なし」の操作（Q-037）
                assert_eq!(a, Action::HideMemo);
            } else {
                assert_eq!(
                    hotkey::normalize_memo(a.default_keys()).as_deref(),
                    Ok(a.default_keys()),
                    "{a:?}"
                );
            }
            assert_eq!(Action::from_id(a.id()), Some(a));
            assert_eq!(Target::from_id(a.id()), Some(Target::Memo(a)));
            assert!(!a.label().is_empty());
        }
        assert_eq!(Target::from_id(VISIBILITY_ID), Some(Target::Visibility));
        assert_eq!(Target::from_id("nope"), None);
    }

    #[test]
    fn json_is_a_map_of_ids() {
        let v = serde_json::to_value(Shortcuts::default()).unwrap();
        assert_eq!(v["alwaysOnTop"], "Ctrl+Alt+T");
        assert_eq!(v["fontLarger"], "Ctrl+=");
        assert_eq!(v["hideMemo"], "");
        assert_eq!(v.as_object().unwrap().len(), Action::ALL.len());
        let back: Shortcuts = serde_json::from_value(v).unwrap();
        assert_eq!(back, Shortcuts::default());
    }

    #[test]
    fn lenient_reading() {
        let (s, changed) = Shortcuts::from_value_lenient(None, HK);
        assert_eq!(s, Shortcuts::default());
        assert!(changed);
        let (s, changed) = Shortcuts::from_value_lenient(Some(&json!([1, 2])), HK);
        assert_eq!(s, Shortcuts::default());
        assert!(changed);

        let v = json!({
            "alwaysOnTop": "ctrl+alt+p",
            "fontLarger": "Ctrl+C",
            "fontSmaller": 3,
            "insertDate": "",
            "mystery": "Ctrl+Q"
        });
        let (s, changed) = Shortcuts::from_value_lenient(Some(&v), HK);
        assert!(changed);
        assert_eq!(s.get(Action::AlwaysOnTop), "Ctrl+Alt+P");
        assert_eq!(s.get(Action::FontLarger), "Ctrl+=");
        assert_eq!(s.get(Action::FontSmaller), "Ctrl+-");
        assert_eq!(s.get(Action::InsertDate), "");
        assert_eq!(s.validate(HK), Ok(()));

        let full = serde_json::to_value(Shortcuts::default()).unwrap();
        let (_, changed) = Shortcuts::from_value_lenient(Some(&full), HK);
        assert!(!changed);
    }

    #[test]
    fn conflicts_on_load_keep_the_earlier_action() {
        let mut v = serde_json::to_value(Shortcuts::default()).unwrap();
        v["openSettings"] = json!("Ctrl+=");
        let (s, changed) = Shortcuts::from_value_lenient(Some(&v), HK);
        assert!(changed);
        assert_eq!(s.get(Action::FontLarger), "Ctrl+=");
        assert_eq!(s.get(Action::OpenSettings), "");
        assert_eq!(s.validate(HK), Ok(()));

        // 表示・非表示のキーと同じなら、メモの中のキーを「なし」にする
        let (s, _) = Shortcuts::from_value_lenient(Some(&full_default()), "Ctrl+Alt+T");
        assert_eq!(s.get(Action::AlwaysOnTop), "");
        assert_eq!(s.validate("Ctrl+Alt+T"), Ok(()));
    }

    #[test]
    fn hide_memo_has_no_default_but_saved_esc_is_kept() {
        // 既定は「なし」（Q-037）。メモで Esc を押しても何も起きない
        assert_eq!(Action::HideMemo.default_keys(), "");
        assert_eq!(Shortcuts::default().get(Action::HideMemo), "");
        // 前の版で保存された "Esc" は、そのまま読む（書き換えない）
        let mut v = full_default();
        v["hideMemo"] = json!("Esc");
        let (s, changed) = Shortcuts::from_value_lenient(Some(&v), HK);
        assert!(!changed);
        assert_eq!(s.get(Action::HideMemo), "Esc");
        assert_eq!(s.validate(HK), Ok(()));
        // hideMemo が無い設定は既定（なし）
        v.as_object_mut().unwrap().remove("hideMemo");
        let (s, changed) = Shortcuts::from_value_lenient(Some(&v), HK);
        assert!(changed);
        assert_eq!(s.get(Action::HideMemo), "");
        // clear で「なし」に
        let mut s = Shortcuts::default();
        s.assign(Action::HideMemo, "Esc", HK).unwrap();
        s.clear(Action::HideMemo);
        assert_eq!(s.get(Action::HideMemo), "");
    }

    fn full_default() -> Value {
        serde_json::to_value(Shortcuts::default()).unwrap()
    }

    #[test]
    fn assign_refuses_conflicts_and_bad_keys() {
        let mut s = Shortcuts::default();
        assert_eq!(
            s.assign(Action::FontLarger, "ctrl+alt+t", HK),
            Err(AssignError::Conflict {
                keys: "Ctrl+Alt+T".into(),
                with: Target::Memo(Action::AlwaysOnTop)
            })
        );
        assert_eq!(
            s.assign(Action::FontLarger, "Ctrl+V", HK),
            Err(AssignError::Invalid(HotkeyError::TextEditing))
        );
        assert_eq!(s.get(Action::FontLarger), "Ctrl+=");
        assert_eq!(
            s.assign(Action::FontLarger, "Ctrl+Alt+=", HK).as_deref(),
            Ok("Ctrl+Alt+=")
        );
        // 自分と同じキーはそのまま
        assert!(s.assign(Action::FontLarger, "Ctrl+Alt+=", HK).is_ok());
        assert_eq!(s.validate(HK), Ok(()));
        let e = s
            .assign(Action::HideMemo, "Ctrl+Alt+=", HK)
            .unwrap_err()
            .to_string();
        assert!(e.contains("文字を大きく"), "{e}");
    }

    #[test]
    fn validate_catches_problems() {
        let mut s = Shortcuts::default();
        s.0.insert(Action::FontSmaller, "Ctrl+=".into());
        assert!(s.validate(HK).is_err());
        let mut s = Shortcuts::default();
        s.0.insert(Action::FontSmaller, "ctrl+-".into());
        assert!(s.validate(HK).is_err());
        let mut s = Shortcuts::default();
        s.0.insert(Action::FontSmaller, "Ctrl+C".into());
        assert!(s.validate(HK).is_err());
        let mut s = Shortcuts::default();
        s.0.remove(&Action::FontSmaller);
        assert!(s.validate(HK).is_err());
        assert!(Shortcuts::default().validate("Ctrl+Alt+T").is_err());
    }
}

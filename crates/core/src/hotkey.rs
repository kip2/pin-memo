//! 表示・非表示のキー（グローバルホットキー）の解釈・正規化・禁止の判定（F-009）。
//!
//! 文字列の形は `Super+Shift+E`。修飾キーは Super・Ctrl・Alt・Shift の順。
//! 詳しくは詳細設計 4.3。

use std::fmt;

/// 既定のキー（要件 F-009、Q-007）。
pub const DEFAULT_HOTKEY: &str = "Super+Shift+E";

/// 修飾キーの組み合わせ。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub struct Modifiers {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    /// Windows キー（macOS の Command）
    pub super_key: bool,
}

impl Modifiers {
    /// 修飾キーが 1 つもないか。
    pub fn is_empty(self) -> bool {
        !(self.ctrl || self.alt || self.shift || self.super_key)
    }

    /// 文字入力と区別できる修飾キー（Ctrl・Alt・Super）を含むか。
    pub fn has_non_shift(self) -> bool {
        self.ctrl || self.alt || self.super_key
    }

    /// ちょうどこの組み合わせか（`ctrl, alt, shift, super`）。
    fn is(self, ctrl: bool, alt: bool, shift: bool, super_key: bool) -> bool {
        self == Modifiers {
            ctrl,
            alt,
            shift,
            super_key,
        }
    }
}

/// 主キー。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Key {
    /// `A`〜`Z`（大文字で持つ）
    Letter(char),
    /// `0`〜`9`
    Digit(u8),
    /// `F1`〜`F24`
    F(u8),
    /// スペース
    Space,
}

impl Key {
    fn parse(token: &str) -> Option<Key> {
        let upper = token.to_ascii_uppercase();
        let mut chars = upper.chars();
        match (chars.next(), chars.next()) {
            (Some(c), None) if c.is_ascii_uppercase() => return Some(Key::Letter(c)),
            (Some(c), None) if c.is_ascii_digit() => return Some(Key::Digit(c as u8 - b'0')),
            _ => {}
        }
        if upper == "SPACE" {
            return Some(Key::Space);
        }
        let n = upper.strip_prefix('F')?;
        if n.is_empty()
            || n.len() > 2
            || !n.bytes().all(|b| b.is_ascii_digit())
            || n.starts_with('0')
        {
            return None;
        }
        let n: u8 = n.parse().ok()?;
        (1..=24).contains(&n).then_some(Key::F(n))
    }

    fn is_letter_or_digit(self) -> bool {
        matches!(self, Key::Letter(_) | Key::Digit(_))
    }
}

impl fmt::Display for Key {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Key::Letter(c) => write!(f, "{c}"),
            Key::Digit(d) => write!(f, "{d}"),
            Key::F(n) => write!(f, "F{n}"),
            Key::Space => write!(f, "Space"),
        }
    }
}

/// キーの組み合わせ。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Hotkey {
    pub mods: Modifiers,
    pub key: Key,
}

/// キーの文字列を受け付けられない理由。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HotkeyError {
    /// 空
    Empty,
    /// 知らない部分がある（`Ctrl++` の空の部分も含む）
    UnknownToken(String),
    /// 同じ修飾キーが 2 回ある
    DuplicateModifier(String),
    /// 主キーがない
    MissingKey,
    /// 主キーが 2 つ以上ある
    MultipleKeys,
    /// Ctrl・Alt・Super のどれも含まない（文字入力と区別できない）
    NoModifier,
    /// Windows が使う組み合わせ
    Reserved,
}

impl fmt::Display for HotkeyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            HotkeyError::Empty => write!(f, "キーが空です"),
            HotkeyError::UnknownToken(t) => write!(f, "使えないキーです: {t}"),
            HotkeyError::DuplicateModifier(t) => write!(f, "修飾キーが重なっています: {t}"),
            HotkeyError::MissingKey => write!(f, "文字・数字・F キーなどの主キーがありません"),
            HotkeyError::MultipleKeys => write!(f, "主キーは 1 つだけにしてください"),
            HotkeyError::NoModifier => {
                write!(f, "Ctrl・Alt・Win のどれかと組み合わせてください")
            }
            HotkeyError::Reserved => write!(f, "Windows が使っている組み合わせです"),
        }
    }
}

impl std::error::Error for HotkeyError {}

impl Hotkey {
    /// 文字列を解釈し、使ってよい組み合わせかまで確かめる。
    ///
    /// 大文字・小文字は区別せず、別名（`Control`、`Win`、`Cmd`、`Meta`、`Option`）も受け付ける。
    pub fn parse(s: &str) -> Result<Hotkey, HotkeyError> {
        let hk = Self::parse_syntax(s)?;
        if !hk.mods.has_non_shift() {
            return Err(HotkeyError::NoModifier);
        }
        if hk.is_reserved() {
            return Err(HotkeyError::Reserved);
        }
        Ok(hk)
    }

    /// 書き方だけを確かめる（禁止の組み合わせかは見ない）。
    pub fn parse_syntax(s: &str) -> Result<Hotkey, HotkeyError> {
        if s.trim().is_empty() {
            return Err(HotkeyError::Empty);
        }
        let mut mods = Modifiers::default();
        let mut key = None;
        for raw in s.split('+') {
            let token = raw.trim();
            let lower = token.to_ascii_lowercase();
            let slot = match lower.as_str() {
                "ctrl" | "control" => Some(&mut mods.ctrl),
                "alt" | "option" => Some(&mut mods.alt),
                "shift" => Some(&mut mods.shift),
                "super" | "win" | "windows" | "cmd" | "command" | "meta" => {
                    Some(&mut mods.super_key)
                }
                _ => None,
            };
            if let Some(flag) = slot {
                if *flag {
                    return Err(HotkeyError::DuplicateModifier(token.to_string()));
                }
                *flag = true;
                continue;
            }
            let k =
                Key::parse(token).ok_or_else(|| HotkeyError::UnknownToken(token.to_string()))?;
            if key.replace(k).is_some() {
                return Err(HotkeyError::MultipleKeys);
            }
        }
        let key = key.ok_or(HotkeyError::MissingKey)?;
        Ok(Hotkey { mods, key })
    }

    /// Windows（と、よく使われる Windows の機能）が使う組み合わせか。詳細設計 4.3。
    pub fn is_reserved(&self) -> bool {
        let m = self.mods;
        let k = self.key;
        // Win + 文字・数字・スペース（Win+E、Win+L、Win+D、入力の切り替えなど全般）
        if m.is(false, false, false, true) && (k.is_letter_or_digit() || k == Key::Space) {
            return true;
        }
        // Win+Shift: S（切り取り）、M（最小化を戻す）、数字（タスクバーの新しい窓）、Space
        if m.is(false, false, true, true)
            && (matches!(k, Key::Letter('S' | 'M') | Key::Digit(_) | Key::Space))
        {
            return true;
        }
        // Win+Ctrl: D・F4（仮想デスクトップ）、C（色フィルター）、N（ナレーター）、
        // O（スクリーンキーボード）、Q（クイックアシスト）
        if m.is(true, false, false, true)
            && matches!(k, Key::Letter('C' | 'D' | 'N' | 'O' | 'Q') | Key::F(4))
        {
            return true;
        }
        // Win+Alt + 文字・数字（Xbox Game Bar）
        if m.is(false, true, false, true) && k.is_letter_or_digit() {
            return true;
        }
        // Win+Ctrl+Shift+B（グラフィックスの再起動）
        if m.is(true, false, true, true) && k == Key::Letter('B') {
            return true;
        }
        // Alt+F4（閉じる）、Alt+Space（ウィンドウのメニュー）
        if m.is(false, true, false, false) && matches!(k, Key::F(4) | Key::Space) {
            return true;
        }
        false
    }
}

impl fmt::Display for Hotkey {
    /// 正規化した形（`Super+Ctrl+Alt+Shift+E`。Windows の書き方に合わせて Win キーを先に出す）。
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let names = [
            (self.mods.super_key, "Super"),
            (self.mods.ctrl, "Ctrl"),
            (self.mods.alt, "Alt"),
            (self.mods.shift, "Shift"),
        ];
        for (on, name) in names {
            if on {
                write!(f, "{name}+")?;
            }
        }
        write!(f, "{}", self.key)
    }
}

/// 文字列を正規化した形にする（使ってよい組み合わせのときだけ）。
pub fn normalize(s: &str) -> Result<String, HotkeyError> {
    Hotkey::parse(s).map(|h| h.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_is_allowed_and_normalized() {
        let hk = Hotkey::parse(DEFAULT_HOTKEY).unwrap();
        assert_eq!(hk.to_string(), DEFAULT_HOTKEY);
        assert!(hk.mods.super_key && hk.mods.shift && !hk.mods.ctrl && !hk.mods.alt);
        assert_eq!(hk.key, Key::Letter('E'));
    }

    #[test]
    fn fallback_candidates_are_allowed() {
        for k in ["W", "Q", "F"] {
            assert!(Hotkey::parse(&format!("Super+Shift+{k}")).is_ok(), "{k}");
        }
    }

    #[test]
    fn aliases_and_case_are_normalized() {
        assert_eq!(normalize("shift + win + e").unwrap(), "Super+Shift+E");
        assert_eq!(normalize("Control+Option+f12").unwrap(), "Ctrl+Alt+F12");
        assert_eq!(normalize("cmd+ctrl+space").unwrap(), "Super+Ctrl+Space");
        assert_eq!(normalize("meta+alt+shift+9").unwrap(), "Super+Alt+Shift+9");
    }

    #[test]
    fn syntax_errors() {
        assert_eq!(Hotkey::parse(""), Err(HotkeyError::Empty));
        assert_eq!(Hotkey::parse("   "), Err(HotkeyError::Empty));
        assert_eq!(Hotkey::parse("Ctrl+Shift"), Err(HotkeyError::MissingKey));
        assert_eq!(Hotkey::parse("Ctrl+A+B"), Err(HotkeyError::MultipleKeys));
        assert_eq!(
            Hotkey::parse("Ctrl+Ctrl+A"),
            Err(HotkeyError::DuplicateModifier("Ctrl".into()))
        );
        assert_eq!(
            Hotkey::parse("Ctrl++A"),
            Err(HotkeyError::UnknownToken(String::new()))
        );
        assert_eq!(
            Hotkey::parse("Ctrl+Hyper+A"),
            Err(HotkeyError::UnknownToken("Hyper".into()))
        );
        for bad in ["F0", "F25", "F01", "F100", "AB", "é"] {
            assert!(
                matches!(
                    Hotkey::parse(&format!("Ctrl+{bad}")),
                    Err(HotkeyError::UnknownToken(_))
                ),
                "{bad}"
            );
        }
    }

    #[test]
    fn needs_a_non_shift_modifier() {
        assert_eq!(Hotkey::parse("E"), Err(HotkeyError::NoModifier));
        assert_eq!(Hotkey::parse("Shift+E"), Err(HotkeyError::NoModifier));
        assert_eq!(Hotkey::parse("F5"), Err(HotkeyError::NoModifier));
        assert_eq!(Hotkey::parse("Shift+F5"), Err(HotkeyError::NoModifier));
        assert!(Hotkey::parse("Ctrl+F5").is_ok());
    }

    #[test]
    fn windows_shortcuts_are_reserved() {
        for s in [
            "Super+E",
            "Super+L",
            "Super+D",
            "Super+1",
            "Super+Space",
            "Super+Shift+S",
            "Super+Shift+M",
            "Super+Shift+3",
            "Super+Ctrl+D",
            "Super+Ctrl+F4",
            "Super+Alt+R",
            "Super+Alt+G",
            "Super+Ctrl+Shift+B",
            "Alt+F4",
            "Alt+Space",
        ] {
            assert_eq!(Hotkey::parse(s), Err(HotkeyError::Reserved), "{s}");
        }
    }

    #[test]
    fn similar_but_free_combinations_are_allowed() {
        for s in [
            "Super+Shift+E",
            "Ctrl+Alt+M",
            "Ctrl+Shift+Space",
            "Super+F4",
            "Alt+F5",
            "Super+Ctrl+Shift+E",
        ] {
            assert!(Hotkey::parse(s).is_ok(), "{s}");
        }
    }

    #[test]
    fn error_messages_are_not_empty() {
        let errors = [
            HotkeyError::Empty,
            HotkeyError::UnknownToken("x".into()),
            HotkeyError::DuplicateModifier("Ctrl".into()),
            HotkeyError::MissingKey,
            HotkeyError::MultipleKeys,
            HotkeyError::NoModifier,
            HotkeyError::Reserved,
        ];
        for e in errors {
            assert!(!e.to_string().is_empty());
        }
    }
}

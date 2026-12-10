//! 設定の型・既定値・検証（F-006、F-007、F-009、F-013〜F-016）。
//!
//! 読み込みは寛容に行う。JSON として読めなければ全部を既定値に、読めれば項目ごとに
//! 確かめて、外れた項目だけ既定値にする。どんな入力でも落ちない。詳細設計 4.2。

use std::fmt;
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::{hotkey, theme};

/// 設定ファイルの形の版。
pub const SETTINGS_VERSION: u32 = 1;
/// 文字の大きさの範囲（px）。
pub const FONT_SIZE_RANGE: std::ops::RangeInclusive<u32> = 10..=32;
/// 透明度の範囲（%）。
pub const OPACITY_RANGE: std::ops::RangeInclusive<u32> = 30..=100;
/// ウィンドウの幅の範囲（論理ピクセル）。
pub const WIDTH_RANGE: std::ops::RangeInclusive<u32> = 200..=4000;
/// ウィンドウの高さの範囲（論理ピクセル）。
pub const HEIGHT_RANGE: std::ops::RangeInclusive<u32> = 120..=4000;
/// フォント名の最大の長さ（文字数）。
pub const FONT_FAMILY_MAX_CHARS: usize = 64;
/// OS の標準フォントを表すフォント名。
pub const SYSTEM_FONT: &str = "system";
/// 文字の色を「テーマに合わせる」とする値（F-016）。
pub const FONT_COLOR_THEME: &str = "theme";

/// 表示モード（F-014）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Appearance {
    /// システムに合わせる（既定）
    #[default]
    System,
    Light,
    Dark,
}

/// ウィンドウの大きさ（論理ピクセル）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct WindowSize {
    pub width: u32,
    pub height: u32,
}

impl WindowSize {
    /// 既定の大きさ。
    pub const DEFAULT: WindowSize = WindowSize {
        width: 320,
        height: 240,
    };
    /// 最小の大きさ。
    pub const MIN: WindowSize = WindowSize {
        width: *WIDTH_RANGE.start(),
        height: *HEIGHT_RANGE.start(),
    };

    /// 範囲に収める（大きさを変えたときの保存に使う）。
    pub fn clamped(self) -> WindowSize {
        WindowSize {
            width: self.width.clamp(*WIDTH_RANGE.start(), *WIDTH_RANGE.end()),
            height: self
                .height
                .clamp(*HEIGHT_RANGE.start(), *HEIGHT_RANGE.end()),
        }
    }

    fn is_valid(self) -> bool {
        WIDTH_RANGE.contains(&self.width) && HEIGHT_RANGE.contains(&self.height)
    }
}

/// 設定。JSON のキーは camelCase。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub version: u32,
    pub theme: String,
    pub appearance: Appearance,
    pub hotkey: String,
    /// メモの保存先のフォルダ（絶対パス）。`None` はアプリのデータフォルダ。
    pub save_dir: Option<String>,
    pub font_size: u32,
    pub font_family: String,
    /// 文字の色。`"theme"`（テーマに合わせる）か `#rrggbb`（小文字）。
    pub font_color: String,
    pub opacity: u32,
    pub autostart: bool,
    /// メモのウィンドウを常に最前面に置くか（F-002。Q-028）
    pub always_on_top: bool,
    pub window_size: WindowSize,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            version: SETTINGS_VERSION,
            theme: theme::DEFAULT_THEME.to_string(),
            appearance: Appearance::System,
            hotkey: hotkey::DEFAULT_HOTKEY.to_string(),
            save_dir: None,
            font_size: 14,
            font_family: SYSTEM_FONT.to_string(),
            font_color: FONT_COLOR_THEME.to_string(),
            opacity: 100,
            autostart: false,
            always_on_top: true,
            window_size: WindowSize::DEFAULT,
        }
    }
}

/// 設定の項目の名前（JSON のキー）。
pub const FIELDS: [&str; 12] = [
    "version",
    "theme",
    "appearance",
    "hotkey",
    "saveDir",
    "fontSize",
    "fontFamily",
    "fontColor",
    "opacity",
    "autostart",
    "alwaysOnTop",
    "windowSize",
];

/// 検証で見つかった問題。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SettingsError {
    /// 項目の名前（JSON のキー）
    pub field: &'static str,
    /// 利用者に見せる説明
    pub message: String,
}

impl fmt::Display for SettingsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.field, self.message)
    }
}

/// 寛容な読み込みで、既定値に置き換えたこと。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LoadWarning {
    /// JSON として読めない、またはオブジェクトでない（全部を既定値にした）
    NotAnObject,
    /// この項目がない、または外れた値だった（既定値にした）
    Field(&'static str),
}

/// フォント名として受け付けるか。
pub fn is_valid_font_family(s: &str) -> bool {
    let n = s.chars().count();
    (1..=FONT_FAMILY_MAX_CHARS).contains(&n)
        && !s.trim().is_empty()
        && !s
            .chars()
            .any(|c| c.is_control() || matches!(c, ';' | '{' | '}' | '<' | '>' | '"' | '\\'))
}

/// 文字の色として受け付けるなら、持つ形（`"theme"` か小文字の `#rrggbb`）にして返す。
pub fn normalize_font_color(s: &str) -> Option<String> {
    if s == FONT_COLOR_THEME {
        return Some(s.to_string());
    }
    let hex = s.strip_prefix('#')?;
    (hex.len() == 6 && hex.bytes().all(|b| b.is_ascii_hexdigit()))
        .then(|| format!("#{}", hex.to_ascii_lowercase()))
}

/// 保存先のフォルダとして受け付けるか（絶対パスで、制御文字を含まない）。
pub fn is_valid_save_dir(s: &str) -> bool {
    !s.is_empty() && !s.chars().any(char::is_control) && Path::new(s).is_absolute()
}

impl Settings {
    /// 寛容に読む。どんな文字列でも落ちず、結果は必ず `validate` を通る。
    pub fn from_json_lenient(text: &str) -> (Settings, Vec<LoadWarning>) {
        match serde_json::from_str::<Value>(text) {
            Ok(Value::Object(map)) => Self::from_map_lenient(&map),
            _ => (Settings::default(), vec![LoadWarning::NotAnObject]),
        }
    }

    fn from_map_lenient(map: &Map<String, Value>) -> (Settings, Vec<LoadWarning>) {
        let mut s = Settings::default();
        let mut warnings = Vec::new();
        let mut warn = |field: &'static str| warnings.push(LoadWarning::Field(field));

        let uint = |key: &str| map.get(key).and_then(Value::as_u64);
        let string = |key: &str| map.get(key).and_then(Value::as_str);

        match uint("version") {
            Some(v) if v == u64::from(SETTINGS_VERSION) => {}
            _ => warn("version"),
        }
        match string("theme") {
            Some(t) if theme::is_known_theme(t) => s.theme = t.to_string(),
            _ => warn("theme"),
        }
        match map
            .get("appearance")
            .and_then(|v| serde_json::from_value::<Appearance>(v.clone()).ok())
        {
            Some(a) => s.appearance = a,
            None => warn("appearance"),
        }
        match string("hotkey").map(hotkey::normalize) {
            Some(Ok(h)) => s.hotkey = h,
            _ => warn("hotkey"),
        }
        match map.get("saveDir") {
            Some(Value::Null) => {}
            Some(Value::String(d)) if is_valid_save_dir(d) => s.save_dir = Some(d.clone()),
            _ => warn("saveDir"),
        }
        match uint("fontSize") {
            Some(n) if FONT_SIZE_RANGE.contains(&(n.min(u64::from(u32::MAX)) as u32)) => {
                s.font_size = n as u32
            }
            _ => warn("fontSize"),
        }
        match string("fontFamily") {
            Some(f) if is_valid_font_family(f) => s.font_family = f.to_string(),
            _ => warn("fontFamily"),
        }
        match string("fontColor").and_then(normalize_font_color) {
            Some(c) => s.font_color = c,
            None => warn("fontColor"),
        }
        match uint("opacity") {
            Some(n) if OPACITY_RANGE.contains(&(n.min(u64::from(u32::MAX)) as u32)) => {
                s.opacity = n as u32
            }
            _ => warn("opacity"),
        }
        match map.get("autostart").and_then(Value::as_bool) {
            Some(b) => s.autostart = b,
            None => warn("autostart"),
        }
        // Q-028 より前の settings.json にはない（既定の「最前面」に落ちる。今までと同じ動き）
        match map.get("alwaysOnTop").and_then(Value::as_bool) {
            Some(b) => s.always_on_top = b,
            None => warn("alwaysOnTop"),
        }
        match map
            .get("windowSize")
            .and_then(|v| serde_json::from_value::<WindowSize>(v.clone()).ok())
        {
            Some(ws) if ws.is_valid() => s.window_size = ws,
            _ => warn("windowSize"),
        }
        (s, warnings)
    }

    /// 厳しく確かめる（設定画面から来た値に使う）。
    pub fn validate(&self) -> Result<(), Vec<SettingsError>> {
        let mut errors = Vec::new();
        let mut err =
            |field: &'static str, message: String| errors.push(SettingsError { field, message });
        if self.version != SETTINGS_VERSION {
            err("version", format!("版は {SETTINGS_VERSION} だけです"));
        }
        if !theme::is_known_theme(&self.theme) {
            err("theme", format!("知らないテーマです: {}", self.theme));
        }
        if let Err(e) = hotkey::Hotkey::parse(&self.hotkey) {
            err("hotkey", e.to_string());
        }
        if let Some(d) = &self.save_dir {
            if !is_valid_save_dir(d) {
                err("saveDir", "保存先はフォルダの絶対パスにしてください".into());
            }
        }
        if !FONT_SIZE_RANGE.contains(&self.font_size) {
            err(
                "fontSize",
                format!(
                    "文字の大きさは {}〜{} にしてください",
                    FONT_SIZE_RANGE.start(),
                    FONT_SIZE_RANGE.end()
                ),
            );
        }
        if !is_valid_font_family(&self.font_family) {
            err(
                "fontFamily",
                format!(
                    "フォント名は {FONT_FAMILY_MAX_CHARS} 文字までで、記号 ; {{ }} < > \" \\ は使えません"
                ),
            );
        }
        if normalize_font_color(&self.font_color).is_none() {
            err(
                "fontColor",
                "文字の色は「テーマに合わせる」か #rrggbb の形にしてください".into(),
            );
        }
        if !OPACITY_RANGE.contains(&self.opacity) {
            err(
                "opacity",
                format!(
                    "透明度は {}〜{}% にしてください",
                    OPACITY_RANGE.start(),
                    OPACITY_RANGE.end()
                ),
            );
        }
        if !self.window_size.is_valid() {
            err(
                "windowSize",
                format!(
                    "大きさは幅 {}〜{}、高さ {}〜{} にしてください",
                    WIDTH_RANGE.start(),
                    WIDTH_RANGE.end(),
                    HEIGHT_RANGE.start(),
                    HEIGHT_RANGE.end()
                ),
            );
        }
        if errors.is_empty() {
            Ok(())
        } else {
            Err(errors)
        }
    }

    /// キーの文字列を正規化した形にする（解釈できなければそのまま）。
    pub fn normalized(mut self) -> Settings {
        if let Ok(h) = hotkey::normalize(&self.hotkey) {
            self.hotkey = h;
        }
        if let Some(c) = normalize_font_color(&self.font_color) {
            self.font_color = c;
        }
        self
    }

    /// 整形した JSON にする。
    pub fn to_json(&self) -> String {
        // 型が決まっているので失敗しない
        serde_json::to_string_pretty(self).unwrap_or_else(|_| String::from("{}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_follow_requirements() {
        let s = Settings::default();
        assert_eq!(s.theme, "mono");
        assert_eq!(s.appearance, Appearance::System);
        assert_eq!(s.hotkey, "Super+Shift+E");
        assert_eq!(s.save_dir, None);
        assert_eq!(s.opacity, 100);
        assert!(!s.autostart);
        assert!(s.always_on_top);
        assert_eq!(s.validate(), Ok(()));
    }

    #[test]
    fn json_keys_are_camel_case() {
        let v: Value = serde_json::from_str(&Settings::default().to_json()).unwrap();
        let keys: Vec<_> = v.as_object().unwrap().keys().cloned().collect();
        let mut expected: Vec<_> = FIELDS.iter().map(|s| s.to_string()).collect();
        expected.sort();
        let mut keys_sorted = keys;
        keys_sorted.sort();
        assert_eq!(keys_sorted, expected);
    }

    #[test]
    fn default_roundtrips_without_warnings() {
        let (s, w) = Settings::from_json_lenient(&Settings::default().to_json());
        assert_eq!(s, Settings::default());
        assert!(w.is_empty(), "{w:?}");
    }

    #[test]
    fn garbage_gives_defaults() {
        for text in ["", "not json", "[]", "42", "null", "\"x\""] {
            let (s, w) = Settings::from_json_lenient(text);
            assert_eq!(s, Settings::default());
            assert_eq!(w, vec![LoadWarning::NotAnObject]);
        }
    }

    #[test]
    fn bad_fields_fall_back_individually() {
        let text = r#"{
            "version": 1, "theme": "nord", "appearance": "neon", "hotkey": "Super+L",
            "saveDir": "relative/dir", "fontSize": 99, "fontFamily": "x;y", "fontColor": "red",
            "opacity": 10, "autostart": "yes", "alwaysOnTop": "no",
            "windowSize": {"width": 50, "height": 300}
        }"#;
        let (s, w) = Settings::from_json_lenient(text);
        assert_eq!(s.theme, "nord");
        let d = Settings::default();
        assert_eq!(s.appearance, d.appearance);
        assert_eq!(s.hotkey, d.hotkey);
        assert_eq!(s.save_dir, d.save_dir);
        assert_eq!(s.font_size, d.font_size);
        assert_eq!(s.font_family, d.font_family);
        assert_eq!(s.font_color, d.font_color);
        assert_eq!(s.opacity, d.opacity);
        assert_eq!(s.autostart, d.autostart);
        assert_eq!(s.always_on_top, d.always_on_top);
        assert_eq!(s.window_size, d.window_size);
        assert_eq!(w.len(), 10, "{w:?}");
        assert!(!w.contains(&LoadWarning::Field("theme")));
    }

    #[test]
    fn hotkey_is_normalized_on_load() {
        let mut v: Value = serde_json::from_str(&Settings::default().to_json()).unwrap();
        v["hotkey"] = Value::String("win + shift + w".into());
        let (s, _) = Settings::from_json_lenient(&v.to_string());
        assert_eq!(s.hotkey, "Super+Shift+W");
    }

    #[test]
    fn floats_and_huge_numbers_are_rejected() {
        let mut v: Value = serde_json::from_str(&Settings::default().to_json()).unwrap();
        v["fontSize"] = serde_json::json!(14.5);
        v["opacity"] = serde_json::json!(u64::MAX);
        let (s, w) = Settings::from_json_lenient(&v.to_string());
        assert_eq!(s.font_size, 14);
        assert_eq!(s.opacity, 100);
        assert_eq!(w.len(), 2);
    }

    #[test]
    fn validate_reports_every_bad_field() {
        let s = Settings {
            version: 2,
            theme: "nope".into(),
            hotkey: "E".into(),
            save_dir: Some("rel".into()),
            font_size: 9,
            font_family: String::new(),
            font_color: "#12345".into(),
            opacity: 29,
            window_size: WindowSize {
                width: 199,
                height: 119,
            },
            ..Settings::default()
        };
        let errors = s.validate().unwrap_err();
        let fields: Vec<_> = errors.iter().map(|e| e.field).collect();
        assert_eq!(
            fields,
            [
                "version",
                "theme",
                "hotkey",
                "saveDir",
                "fontSize",
                "fontFamily",
                "fontColor",
                "opacity",
                "windowSize"
            ]
        );
        assert!(errors.iter().all(|e| !e.to_string().is_empty()));
    }

    #[test]
    fn range_edges() {
        let mut s = Settings {
            font_size: 10,
            opacity: 30,
            window_size: WindowSize::MIN,
            ..Settings::default()
        };
        assert_eq!(s.validate(), Ok(()));
        s.font_size = 32;
        s.opacity = 100;
        s.window_size = WindowSize {
            width: 4000,
            height: 4000,
        };
        assert_eq!(s.validate(), Ok(()));
        s.font_size = 33;
        assert!(s.validate().is_err());
    }

    #[test]
    fn font_family_rules() {
        assert!(is_valid_font_family("system"));
        assert!(is_valid_font_family("Noto Sans JP"));
        assert!(is_valid_font_family(&"あ".repeat(64)));
        assert!(!is_valid_font_family(&"あ".repeat(65)));
        assert!(!is_valid_font_family(""));
        assert!(!is_valid_font_family("   "));
        for bad in [";", "{", "}", "<", ">", "\"", "\\", "\n", "\u{7}"] {
            assert!(!is_valid_font_family(&format!("a{bad}b")), "{bad:?}");
        }
    }

    #[test]
    fn window_size_clamped() {
        let big = WindowSize {
            width: 9999,
            height: 1,
        }
        .clamped();
        assert_eq!(
            big,
            WindowSize {
                width: 4000,
                height: 120
            }
        );
    }

    #[test]
    fn default_font_color_follows_theme() {
        assert_eq!(Settings::default().font_color, "theme");
    }

    #[test]
    fn old_settings_without_font_color_follow_theme() {
        // Q-022 より前の settings.json（fontColor がない）
        let text = r#"{
            "version": 1, "theme": "nord", "appearance": "dark", "hotkey": "Super+Shift+E",
            "saveDir": null, "fontSize": 16, "fontFamily": "system",
            "opacity": 80, "autostart": false, "windowSize": {"width": 320, "height": 240}
        }"#;
        let (s, w) = Settings::from_json_lenient(text);
        assert_eq!(s.font_color, FONT_COLOR_THEME);
        assert_eq!(s.theme, "nord");
        assert_eq!(s.font_size, 16);
        assert_eq!(s.opacity, 80);
        assert_eq!(
            w,
            vec![
                LoadWarning::Field("fontColor"),
                LoadWarning::Field("alwaysOnTop")
            ]
        );
    }

    #[test]
    fn old_settings_without_always_on_top_stay_on_top() {
        // Q-028 より前の settings.json（alwaysOnTop がない）は、今までどおり最前面にする
        let mut v: Value = serde_json::from_str(&Settings::default().to_json()).unwrap();
        v["opacity"] = serde_json::json!(70);
        v.as_object_mut().unwrap().remove("alwaysOnTop");
        let (s, w) = Settings::from_json_lenient(&v.to_string());
        assert!(s.always_on_top);
        assert_eq!(s.opacity, 70);
        assert_eq!(w, vec![LoadWarning::Field("alwaysOnTop")]);
    }

    #[test]
    fn always_on_top_is_read() {
        let mut v: Value = serde_json::from_str(&Settings::default().to_json()).unwrap();
        v["alwaysOnTop"] = Value::Bool(false);
        let (s, w) = Settings::from_json_lenient(&v.to_string());
        assert!(!s.always_on_top);
        assert!(w.is_empty(), "{w:?}");
        for bad in [
            serde_json::json!("false"),
            serde_json::json!(0),
            serde_json::json!(null),
        ] {
            v["alwaysOnTop"] = bad.clone();
            let (s, w) = Settings::from_json_lenient(&v.to_string());
            assert!(s.always_on_top, "{bad}");
            assert_eq!(w, vec![LoadWarning::Field("alwaysOnTop")], "{bad}");
        }
    }

    #[test]
    fn font_color_is_read_and_normalized() {
        let mut v: Value = serde_json::from_str(&Settings::default().to_json()).unwrap();
        v["fontColor"] = Value::String("#AbCdEf".into());
        let (s, w) = Settings::from_json_lenient(&v.to_string());
        assert_eq!(s.font_color, "#abcdef");
        assert!(w.is_empty(), "{w:?}");
        for bad in [
            serde_json::json!("red"),
            serde_json::json!("#abc"),
            serde_json::json!("#abcdeg"),
            serde_json::json!("abcdef"),
            serde_json::json!("#abcdef0"),
            serde_json::json!("Theme"),
            serde_json::json!(null),
            serde_json::json!(123),
        ] {
            v["fontColor"] = bad.clone();
            let (s, w) = Settings::from_json_lenient(&v.to_string());
            assert_eq!(s.font_color, FONT_COLOR_THEME, "{bad}");
            assert_eq!(w, vec![LoadWarning::Field("fontColor")], "{bad}");
        }
    }

    #[test]
    fn font_color_rules() {
        assert_eq!(normalize_font_color("theme").as_deref(), Some("theme"));
        assert_eq!(normalize_font_color("#000000").as_deref(), Some("#000000"));
        assert_eq!(normalize_font_color("#FFFFFF").as_deref(), Some("#ffffff"));
        for bad in [
            "",
            "#",
            "#fff",
            "#gggggg",
            "ffffff",
            " #ffffff",
            "#ffffff ",
            "#ｆｆｆｆｆｆ",
        ] {
            assert_eq!(normalize_font_color(bad), None, "{bad:?}");
        }
        let s = Settings {
            font_color: "#ABCDEF".into(),
            ..Settings::default()
        };
        assert_eq!(s.validate(), Ok(()));
        assert_eq!(s.normalized().font_color, "#abcdef");
    }

    #[test]
    fn normalized_keeps_unparsable_hotkey() {
        let s = Settings {
            hotkey: "???".into(),
            ..Settings::default()
        };
        assert_eq!(s.normalized().hotkey, "???");
    }
}

//! テーマの一覧と、使う配色（ライト／ダーク）の決め方（F-014、F-015）。
//!
//! 配色の値そのものは `themes.json`（画面が読む）にある。core は設定の検証に使う
//! テーマの ID と、配色の決め方だけを持つ。ID が `themes.json` と食い違わないことは
//! `tests/themes_json.rs` で確かめる。

use crate::settings::Appearance;

/// 既定のテーマ（白黒）。
pub const DEFAULT_THEME: &str = "mono";

/// シンプルな色（要件 F-015 の (1)）。
pub const SIMPLE_THEMES: [&str; 10] = [
    "mono", "indigo", "blue", "teal", "green", "yellow", "orange", "rose", "purple", "gray",
];

/// 人気のエディタ・Linux のテーマ（要件 F-015 の (2)）。
pub const POPULAR_THEMES: [&str; 9] = [
    "tokyo-night",
    "catppuccin",
    "gruvbox",
    "nord",
    "rose-pine",
    "everforest",
    "kanagawa",
    "osaka-jade",
    "flexoki",
];

/// すべてのテーマの ID。
pub fn theme_ids() -> impl Iterator<Item = &'static str> {
    SIMPLE_THEMES.iter().chain(POPULAR_THEMES.iter()).copied()
}

/// 知っているテーマの ID か。
pub fn is_known_theme(id: &str) -> bool {
    theme_ids().any(|t| t == id)
}

/// 使う配色。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Scheme {
    Light,
    Dark,
}

/// テーマが持っている配色。少なくとも片方は持つ。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Availability {
    pub light: bool,
    pub dark: bool,
}

/// 決まった配色と、それが表示モードに従わない（テーマが片方しか持たない）か。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Resolved {
    pub scheme: Scheme,
    pub fixed: bool,
}

/// 表示モード・OS のテーマ・テーマの持つ配色から、使う配色を決める。
///
/// - 両方を持つテーマは表示モードに従う（「システムに合わせる」なら OS に合わせる）
/// - 片方しか持たないテーマは、表示モードにかかわらずその配色（`fixed`）
/// - どちらも持たない（壊れたデータ）ときは、表示モードに従う
pub fn resolve_scheme(avail: Availability, mode: Appearance, os_dark: bool) -> Resolved {
    let wanted = match mode {
        Appearance::System => {
            if os_dark {
                Scheme::Dark
            } else {
                Scheme::Light
            }
        }
        Appearance::Light => Scheme::Light,
        Appearance::Dark => Scheme::Dark,
    };
    match (avail.light, avail.dark) {
        (true, false) => Resolved {
            scheme: Scheme::Light,
            fixed: true,
        },
        (false, true) => Resolved {
            scheme: Scheme::Dark,
            fixed: true,
        },
        _ => Resolved {
            scheme: wanted,
            fixed: false,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const BOTH: Availability = Availability {
        light: true,
        dark: true,
    };
    const DARK_ONLY: Availability = Availability {
        light: false,
        dark: true,
    };

    #[test]
    fn nineteen_unique_themes() {
        let ids: Vec<_> = theme_ids().collect();
        assert_eq!(ids.len(), 19);
        let mut sorted = ids.clone();
        sorted.sort_unstable();
        sorted.dedup();
        assert_eq!(sorted.len(), 19);
        assert!(is_known_theme(DEFAULT_THEME));
        assert!(!is_known_theme("solarized"));
    }

    #[test]
    fn system_follows_os() {
        assert_eq!(
            resolve_scheme(BOTH, Appearance::System, true).scheme,
            Scheme::Dark
        );
        assert_eq!(
            resolve_scheme(BOTH, Appearance::System, false).scheme,
            Scheme::Light
        );
    }

    #[test]
    fn explicit_mode_wins_over_os() {
        assert_eq!(
            resolve_scheme(BOTH, Appearance::Light, true),
            Resolved {
                scheme: Scheme::Light,
                fixed: false
            }
        );
        assert_eq!(
            resolve_scheme(BOTH, Appearance::Dark, false).scheme,
            Scheme::Dark
        );
    }

    #[test]
    fn single_scheme_theme_is_fixed() {
        for mode in [Appearance::System, Appearance::Light, Appearance::Dark] {
            for os_dark in [true, false] {
                assert_eq!(
                    resolve_scheme(DARK_ONLY, mode, os_dark),
                    Resolved {
                        scheme: Scheme::Dark,
                        fixed: true
                    }
                );
            }
        }
        let light_only = Availability {
            light: true,
            dark: false,
        };
        assert_eq!(
            resolve_scheme(light_only, Appearance::Dark, true).scheme,
            Scheme::Light
        );
    }

    #[test]
    fn broken_availability_falls_back_to_mode() {
        let none = Availability {
            light: false,
            dark: false,
        };
        assert_eq!(
            resolve_scheme(none, Appearance::Dark, false),
            Resolved {
                scheme: Scheme::Dark,
                fixed: false
            }
        );
    }
}

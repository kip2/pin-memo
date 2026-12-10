//! プロパティベーステスト（基本設計 7.2 の core の性質）。

use pin_memo_core::hotkey::{Hotkey, HotkeyError, Key, Modifiers};
use pin_memo_core::placement::{place_window, Monitor, Rect};
use pin_memo_core::settings::{
    Appearance, Settings, WindowSize, FONT_SIZE_RANGE, HEIGHT_RANGE, OPACITY_RANGE, WIDTH_RANGE,
};
use pin_memo_core::storage::{read_memo, write_memo};
use pin_memo_core::theme::{self, resolve_scheme, Availability, Scheme};
use proptest::prelude::*;

// ---- 生成器 ----

fn arb_appearance() -> impl Strategy<Value = Appearance> {
    prop_oneof![
        Just(Appearance::System),
        Just(Appearance::Light),
        Just(Appearance::Dark)
    ]
}

fn arb_modifiers() -> impl Strategy<Value = Modifiers> {
    (any::<bool>(), any::<bool>(), any::<bool>(), any::<bool>()).prop_map(
        |(ctrl, alt, shift, super_key)| Modifiers {
            ctrl,
            alt,
            shift,
            super_key,
        },
    )
}

fn arb_key() -> impl Strategy<Value = Key> {
    prop_oneof![
        (b'A'..=b'Z').prop_map(|c| Key::Letter(c as char)),
        (0u8..=9).prop_map(Key::Digit),
        (1u8..=24).prop_map(Key::F),
        Just(Key::Space),
    ]
}

fn arb_hotkey() -> impl Strategy<Value = Hotkey> {
    (arb_modifiers(), arb_key()).prop_map(|(mods, key)| Hotkey { mods, key })
}

fn allowed_hotkey() -> impl Strategy<Value = Hotkey> {
    arb_hotkey().prop_filter("使ってよい組み合わせ", |h| {
        h.mods.has_non_shift() && !h.is_reserved()
    })
}

fn arb_font_family() -> impl Strategy<Value = String> {
    prop_oneof![
        Just("system".to_string()),
        "[A-Za-z][A-Za-z0-9 ]{0,30}[A-Za-z0-9]",
        "[ぁ-ん]{1,10}",
    ]
}

fn arb_font_color() -> impl Strategy<Value = String> {
    prop_oneof![
        Just("theme".to_string()),
        any::<[u8; 3]>().prop_map(|[r, g, b]| format!("#{r:02x}{g:02x}{b:02x}")),
    ]
}

fn arb_settings() -> impl Strategy<Value = Settings> {
    (
        proptest::sample::select(theme::theme_ids().collect::<Vec<_>>()),
        arb_appearance(),
        allowed_hotkey(),
        proptest::option::of("[a-z]{1,8}"),
        FONT_SIZE_RANGE,
        arb_font_family(),
        OPACITY_RANGE,
        (any::<bool>(), any::<bool>()),
        (WIDTH_RANGE, HEIGHT_RANGE, arb_font_color()),
    )
        .prop_map(
            |(
                theme,
                appearance,
                hk,
                dir,
                font_size,
                font_family,
                opacity,
                (autostart, always_on_top),
                (w, h, font_color),
            )| {
                Settings {
                    theme: theme.to_string(),
                    appearance,
                    hotkey: hk.to_string(),
                    save_dir: dir
                        .map(|d| std::env::temp_dir().join(d).to_string_lossy().into_owned()),
                    font_size,
                    font_family,
                    font_color,
                    opacity,
                    autostart,
                    always_on_top,
                    window_size: WindowSize {
                        width: w,
                        height: h,
                    },
                    ..Settings::default()
                }
            },
        )
}

/// JSON らしい形を含む、壊れていそうな文字列。
fn junk_json() -> impl Strategy<Value = String> {
    let leaf = prop_oneof![
        Just(serde_json::Value::Null),
        any::<bool>().prop_map(serde_json::Value::from),
        any::<i64>().prop_map(serde_json::Value::from),
        any::<f64>()
            .prop_filter("有限", |f| f.is_finite())
            .prop_map(serde_json::Value::from),
        ".{0,20}".prop_map(serde_json::Value::from),
        proptest::sample::select(vec![
            "Super+Shift+E",
            "dark",
            "nord",
            "/tmp/x",
            "system",
            "theme",
            "#A0b1C2",
        ])
        .prop_map(serde_json::Value::from),
    ];
    let value = leaf.prop_recursive(3, 24, 4, |inner| {
        prop_oneof![
            prop::collection::vec(inner.clone(), 0..4).prop_map(serde_json::Value::from),
            prop::collection::btree_map(
                proptest::sample::select(vec![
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
                    "width",
                    "height",
                    "extra"
                ])
                .prop_map(String::from),
                inner,
                0..10
            )
            .prop_map(|m| serde_json::Value::Object(m.into_iter().collect())),
        ]
    });
    prop_oneof![value.prop_map(|v| v.to_string()), ".{0,200}"]
}

fn arb_monitor() -> impl Strategy<Value = Monitor> {
    (
        -20_000i32..20_000,
        -20_000i32..20_000,
        1u32..8000,
        1u32..8000,
        prop_oneof![Just(1.0f64), Just(1.25), Just(1.5), Just(2.0), 0.5f64..4.0],
    )
        .prop_map(|(x, y, width, height, scale)| Monitor {
            work_area: Rect {
                x,
                y,
                width,
                height,
            },
            scale,
        })
}

// ---- 設定 ----

proptest! {
    #[test]
    fn settings_json_roundtrip(s in arb_settings()) {
        prop_assert_eq!(s.validate(), Ok(()));
        let (back, warnings) = Settings::from_json_lenient(&s.to_json());
        prop_assert!(warnings.is_empty(), "{:?}", warnings);
        prop_assert_eq!(back, s);
    }

    #[test]
    fn lenient_load_never_panics_and_is_always_valid(text in junk_json()) {
        let (s, _) = Settings::from_json_lenient(&text);
        prop_assert_eq!(s.validate(), Ok(()));
    }

    #[test]
    fn lenient_load_of_valid_settings_with_one_broken_field_keeps_the_rest(
        s in arb_settings(),
        field in proptest::sample::select(pin_memo_core::settings::FIELDS.to_vec()),
    ) {
        let mut v: serde_json::Value = serde_json::from_str(&s.to_json()).unwrap();
        v[field] = serde_json::json!({"broken": true});
        let (back, warnings) = Settings::from_json_lenient(&v.to_string());
        prop_assert_eq!(warnings.len(), 1);
        let mut expected: serde_json::Value = serde_json::from_str(&s.to_json()).unwrap();
        let defaults: serde_json::Value =
            serde_json::from_str(&Settings::default().to_json()).unwrap();
        expected[field] = defaults[field].clone();
        let back_v: serde_json::Value = serde_json::from_str(&back.to_json()).unwrap();
        prop_assert_eq!(back_v, expected);
    }
}

proptest! {
    /// 文字の色: どんな文字列でも落ちず、受け付けたら "theme" か小文字の #rrggbb になる。
    /// 受け付ける形（大文字・小文字の 16 進 6 桁）は必ず受け付ける。
    #[test]
    fn font_color_normalization(raw in prop_oneof![
        ".{0,10}",
        "#[0-9a-fA-F]{6}",
        "#[0-9a-zA-Z]{0,8}",
    ]) {
        let n = pin_memo_core::settings::normalize_font_color(&raw);
        if let Some(c) = &n {
            prop_assert!(
                c == "theme"
                    || (c.len() == 7
                        && c.starts_with('#')
                        && c[1..].bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
            );
            prop_assert_eq!(c.to_ascii_lowercase(), raw.to_ascii_lowercase());
            let again = pin_memo_core::settings::normalize_font_color(c);
            prop_assert_eq!(again.as_ref(), Some(c));
        }
        let well_formed = raw.len() == 7
            && raw.starts_with('#')
            && raw[1..].bytes().all(|b| b.is_ascii_hexdigit());
        prop_assert_eq!(n.is_some(), raw == "theme" || well_formed);
    }
}

// ---- キー ----

proptest! {
    #[test]
    fn hotkey_roundtrip_after_normalization(h in allowed_hotkey()) {
        let text = h.to_string();
        let parsed = Hotkey::parse(&text).unwrap();
        prop_assert_eq!(parsed, h);
        prop_assert_eq!(parsed.to_string(), text);
    }

    #[test]
    fn hotkey_parse_is_insensitive_to_case_spaces_and_order(
        h in allowed_hotkey(),
        lower in any::<bool>(),
        rotate in 0usize..5,
    ) {
        let text = h.to_string();
        let mut parts: Vec<String> = text.split('+').map(|p| format!(" {p} ")).collect();
        let len = parts.len();
        parts.rotate_left(rotate % len);
        let mut messy = parts.join("+");
        if lower {
            messy = messy.to_lowercase();
        }
        prop_assert_eq!(Hotkey::parse(&messy).unwrap(), h);
    }

    #[test]
    fn hotkey_without_ctrl_alt_or_super_is_rejected(shift in any::<bool>(), key in arb_key()) {
        let h = Hotkey { mods: Modifiers { shift, ..Modifiers::default() }, key };
        prop_assert_eq!(Hotkey::parse(&h.to_string()), Err(HotkeyError::NoModifier));
    }

    #[test]
    fn reserved_hotkeys_are_always_rejected(h in arb_hotkey().prop_filter("禁止", |h| h.is_reserved())) {
        let r = Hotkey::parse(&h.to_string());
        prop_assert!(r.is_err());
    }

    #[test]
    fn win_plus_letter_or_digit_alone_is_reserved(key in arb_key().prop_filter("文字・数字", |k| matches!(k, Key::Letter(_) | Key::Digit(_)))) {
        let h = Hotkey { mods: Modifiers { super_key: true, ..Modifiers::default() }, key };
        prop_assert_eq!(Hotkey::parse(&h.to_string()), Err(HotkeyError::Reserved));
    }

    #[test]
    fn hotkey_parse_never_panics(s in ".{0,40}") {
        let _ = Hotkey::parse(&s);
    }
}

// ---- 配置 ----

proptest! {
    #[test]
    fn window_fits_and_is_centered_on_chosen_monitor(
        monitors in prop::collection::vec(arb_monitor(), 1..4),
        cursor in (-30_000i32..30_000, -30_000i32..30_000),
        w in 0u32..10_000,
        h in 0u32..10_000,
    ) {
        let min = WindowSize::MIN;
        let p = place_window(&monitors, cursor, WindowSize { width: w, height: h }, min).unwrap();
        let m = monitors[p.monitor];
        let area = m.work_area;
        // 作業領域に収まる
        prop_assert!(area.contains_rect(p.rect), "{:?} は {:?} からはみ出す", p.rect, area);
        // 中央（左右・上下の余白の差は 1 ピクセルまで）
        let left = i64::from(p.rect.x) - i64::from(area.x);
        let right = i64::from(area.x) + i64::from(area.width) - i64::from(p.rect.x) - i64::from(p.rect.width);
        let top = i64::from(p.rect.y) - i64::from(area.y);
        let bottom = i64::from(area.y) + i64::from(area.height) - i64::from(p.rect.y) - i64::from(p.rect.height);
        prop_assert!((left - right).abs() <= 1 && (top - bottom).abs() <= 1);
        // 大きさは最小値以上（画面が最小値より小さいときは画面いっぱい）
        let scale = if m.scale.is_finite() && m.scale > 0.0 { m.scale.clamp(0.25, 8.0) } else { 1.0 };
        let min_w = (f64::from(min.width) * scale).round() as u32;
        let min_h = (f64::from(min.height) * scale).round() as u32;
        prop_assert!(p.rect.width >= min_w.min(area.width));
        prop_assert!(p.rect.height >= min_h.min(area.height));
        // カーソルが画面の中にあるなら、その画面を選ぶ
        if let Some(i) = monitors.iter().position(|m| m.work_area.contains(cursor)) {
            prop_assert_eq!(p.monitor, i);
        }
    }
}

// ---- 保存 ----

fn tricky_text() -> impl Strategy<Value = String> {
    prop_oneof![
        Just(String::new()),
        ".*",
        prop::collection::vec(
            prop_oneof![
                Just("\r\n".to_string()),
                Just("\n".to_string()),
                Just("\r".to_string()),
                Just("🍣".to_string()),
                Just("𠮷".to_string()),
                Just("\u{feff}".to_string()),
                Just("\0".to_string()),
                "[ -~]{0,5}",
                "[ぁ-ん]{0,5}",
            ],
            0..50
        )
        .prop_map(|v| v.concat()),
        (1usize..300_000).prop_map(|n| "あ".repeat(n / 3 + 1)),
    ]
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(64))]
    #[test]
    fn memo_roundtrip_is_exact(text in tricky_text()) {
        let dir = tempfile::tempdir().unwrap();
        write_memo(dir.path(), &text).unwrap();
        prop_assert_eq!(read_memo(dir.path()).unwrap(), text);
    }
}

// ---- テーマ ----

proptest! {
    #[test]
    fn resolved_scheme_is_one_of_light_or_dark_and_system_follows_os(
        light in any::<bool>(),
        dark in any::<bool>(),
        mode in arb_appearance(),
        os_dark in any::<bool>(),
    ) {
        let r = resolve_scheme(Availability { light, dark }, mode, os_dark);
        prop_assert!(matches!(r.scheme, Scheme::Light | Scheme::Dark));
        if light && dark && mode == Appearance::System {
            prop_assert_eq!(r.scheme, if os_dark { Scheme::Dark } else { Scheme::Light });
        }
        if light != dark {
            prop_assert!(r.fixed);
            prop_assert_eq!(r.scheme, if dark { Scheme::Dark } else { Scheme::Light });
        }
    }
}

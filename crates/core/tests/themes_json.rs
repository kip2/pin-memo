//! core のテーマの ID が、画面の読む themes.json と食い違わないこと。

use pin_memo_core::theme::{self, resolve_scheme, Availability};
use serde_json::Value;

fn themes_json() -> Value {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../themes.json");
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

#[test]
fn ids_match_in_the_same_order() {
    let json = themes_json();
    let ids: Vec<&str> = json["themes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["id"].as_str().unwrap())
        .collect();
    let core: Vec<&str> = theme::theme_ids().collect();
    assert_eq!(ids, core);
}

#[test]
fn every_theme_has_at_least_one_scheme_and_resolves_to_one_it_has() {
    for t in themes_json()["themes"].as_array().unwrap() {
        let v = &t["variants"];
        let avail = Availability {
            light: v.get("light").is_some(),
            dark: v.get("dark").is_some(),
        };
        assert!(avail.light || avail.dark, "{}", t["id"]);
        for os_dark in [false, true] {
            let r = resolve_scheme(avail, Default::default(), os_dark);
            let key = match r.scheme {
                theme::Scheme::Light => "light",
                theme::Scheme::Dark => "dark",
            };
            assert!(v.get(key).is_some(), "{} は {key} を持たない", t["id"]);
        }
    }
}

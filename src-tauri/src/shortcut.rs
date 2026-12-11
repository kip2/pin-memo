//! グローバルホットキーの登録（F-009）。core の `Hotkey` を Tauri の `Shortcut` に変える。

use pin_memo_core::hotkey::{Hotkey, Key};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut};

use crate::state::AppState;

/// `hotkey_status` の戻り値と `hotkey-status` の中身。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct HotkeyStatus {
    pub hotkey: String,
    pub registered: bool,
}

fn letter_code(c: char) -> Option<Code> {
    const LETTERS: [Code; 26] = [
        Code::KeyA,
        Code::KeyB,
        Code::KeyC,
        Code::KeyD,
        Code::KeyE,
        Code::KeyF,
        Code::KeyG,
        Code::KeyH,
        Code::KeyI,
        Code::KeyJ,
        Code::KeyK,
        Code::KeyL,
        Code::KeyM,
        Code::KeyN,
        Code::KeyO,
        Code::KeyP,
        Code::KeyQ,
        Code::KeyR,
        Code::KeyS,
        Code::KeyT,
        Code::KeyU,
        Code::KeyV,
        Code::KeyW,
        Code::KeyX,
        Code::KeyY,
        Code::KeyZ,
    ];
    let i = (c as u32).checked_sub('A' as u32)? as usize;
    LETTERS.get(i).copied()
}

fn key_code(key: Key) -> Option<Code> {
    const DIGITS: [Code; 10] = [
        Code::Digit0,
        Code::Digit1,
        Code::Digit2,
        Code::Digit3,
        Code::Digit4,
        Code::Digit5,
        Code::Digit6,
        Code::Digit7,
        Code::Digit8,
        Code::Digit9,
    ];
    const FKEYS: [Code; 24] = [
        Code::F1,
        Code::F2,
        Code::F3,
        Code::F4,
        Code::F5,
        Code::F6,
        Code::F7,
        Code::F8,
        Code::F9,
        Code::F10,
        Code::F11,
        Code::F12,
        Code::F13,
        Code::F14,
        Code::F15,
        Code::F16,
        Code::F17,
        Code::F18,
        Code::F19,
        Code::F20,
        Code::F21,
        Code::F22,
        Code::F23,
        Code::F24,
    ];
    match key {
        Key::Letter(c) => letter_code(c),
        Key::Digit(d) => DIGITS.get(usize::from(d)).copied(),
        Key::F(n) => FKEYS.get(usize::from(n).checked_sub(1)?).copied(),
        Key::Space => Some(Code::Space),
        // Esc・矢印・記号はメモの中のキーだけ（表示・非表示のキーには使えない。Q-030）
        Key::Escape | Key::Arrow(_) | Key::Symbol(_) => None,
    }
}

/// core のキーを Tauri の `Shortcut` に変える。
pub fn to_shortcut(hotkey: &Hotkey) -> Option<Shortcut> {
    let mut mods = Modifiers::empty();
    mods.set(Modifiers::SUPER, hotkey.mods.super_key);
    mods.set(Modifiers::CONTROL, hotkey.mods.ctrl);
    mods.set(Modifiers::ALT, hotkey.mods.alt);
    mods.set(Modifiers::SHIFT, hotkey.mods.shift);
    Some(Shortcut::new(Some(mods), key_code(hotkey.key)?))
}

/// キーを登録し直す（前のキーは外す）。結果を状態に入れ、`hotkey-status` を出す。
pub fn register<R: Runtime>(app: &AppHandle<R>, hotkey: &str) -> HotkeyStatus {
    let gs = app.global_shortcut();
    if let Err(e) = gs.unregister_all() {
        eprintln!("pin-memo: 前のキーを外せませんでした: {e}");
    }
    let registered = match Hotkey::parse(hotkey).ok().as_ref().and_then(to_shortcut) {
        Some(sc) => match gs.register(sc) {
            Ok(()) => true,
            Err(e) => {
                eprintln!("pin-memo: キー {hotkey} を登録できませんでした: {e}");
                false
            }
        },
        None => false,
    };
    let status = HotkeyStatus {
        hotkey: hotkey.to_string(),
        registered,
    };
    if let Some(state) = app.try_state::<AppState>() {
        *state.hotkey.lock().unwrap_or_else(|e| e.into_inner()) = status.clone();
    }
    let _ = app.emit("hotkey-status", &status);
    status
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_valid_key_maps_to_a_code() {
        for c in 'A'..='Z' {
            assert!(key_code(Key::Letter(c)).is_some(), "{c}");
        }
        for d in 0..=9 {
            assert!(key_code(Key::Digit(d)).is_some());
        }
        for n in 1..=24 {
            assert!(key_code(Key::F(n)).is_some());
        }
        assert_eq!(key_code(Key::F(0)), None);
        assert_eq!(key_code(Key::Letter('a')), None);
        assert_eq!(key_code(Key::Escape), None);
        assert_eq!(key_code(Key::Symbol('=')), None);
    }

    #[test]
    fn default_hotkey_is_super_shift_e() {
        let hk = Hotkey::parse(pin_memo_core::hotkey::DEFAULT_HOTKEY).unwrap();
        let sc = to_shortcut(&hk).unwrap();
        assert_eq!(
            sc,
            Shortcut::new(Some(Modifiers::SUPER | Modifiers::SHIFT), Code::KeyE)
        );
    }
}

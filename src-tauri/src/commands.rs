//! IPC のコマンド（詳細設計 3.1）。判断は core に任せ、ここは Tauri とつなぐだけ。

use std::path::PathBuf;

use pin_memo_core::settings::{Settings, SettingsError};
use pin_memo_core::storage;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime, State};
use tauri_plugin_dialog::DialogExt;

use crate::perf;
use crate::shortcut::{self, HotkeyStatus};
use crate::state::{lock, AppState};
use crate::window;

#[derive(Debug, Serialize)]
pub struct LoadedMemo {
    pub text: String,
    /// 読めなかったメモを退避したときの知らせ
    pub notice: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateResult {
    pub hotkey_registered: bool,
    pub errors: Vec<String>,
}

#[tauri::command]
pub fn load_memo(state: State<'_, AppState>) -> LoadedMemo {
    LoadedMemo {
        text: state.saver.latest().to_string(),
        notice: lock(&state.load_notice).clone(),
    }
}

#[tauri::command]
pub fn save_memo(state: State<'_, AppState>, text: String) {
    state.saver.submit(text);
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Settings {
    lock(&state.settings).clone()
}

#[tauri::command]
pub fn hotkey_status(state: State<'_, AppState>) -> HotkeyStatus {
    lock(&state.hotkey).clone()
}

#[tauri::command]
pub fn flush_done(state: State<'_, AppState>) {
    state.saver.flush_received();
}

/// 計測の印（詳細設計 8.2）。計測が無効なら何もせず `false`。
#[tauri::command]
pub fn perf_mark(name: String) -> bool {
    if !perf::enabled() {
        return false;
    }
    match name.as_str() {
        "ready" => perf::record(perf::names::STARTUP_READY, perf::since_start()),
        "shown" => {
            if let Some(d) = perf::take_since_hotkey() {
                perf::record(perf::names::HOTKEY_PAINTED, d);
            }
        }
        _ => {}
    }
    true
}

/// 「常に最前面」かどうか（Q-028。画面が状態を出すときに使う）。
#[tauri::command]
pub fn get_always_on_top(state: State<'_, AppState>) -> bool {
    lock(&state.settings).always_on_top
}

/// 「常に最前面」を切り替える（メモの Ctrl+Alt+T）。切り替えたあとの状態を返す。
#[tauri::command]
pub fn toggle_always_on_top<R: Runtime>(app: AppHandle<R>) -> bool {
    window::toggle_always_on_top(&app)
}

/// 全画面にする・戻す（メモの F11）。切り替えたあとの状態を返す。
#[tauri::command]
pub fn toggle_fullscreen<R: Runtime>(app: AppHandle<R>) -> Result<bool, String> {
    window::toggle_fullscreen(&app).ok_or_else(|| "全画面を切り替えられませんでした".to_string())
}

#[tauri::command]
pub async fn open_settings<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    window::open_settings(&app).map_err(|e| e.to_string())
}

/// 検証で問題のあった項目は今の値に戻し、ほかの項目は受け付ける。
/// 保存先・大きさ・最前面はここでは変えない（`choose_save_dir`・ウィンドウの大きさ・
/// `toggle_always_on_top` で変える。設定画面が古い値を送っても、切り替えた最前面を戻さないため）。
pub fn merge_settings(current: &Settings, requested: Settings) -> (Settings, Vec<SettingsError>) {
    let mut next = Settings {
        save_dir: current.save_dir.clone(),
        window_size: current.window_size,
        always_on_top: current.always_on_top,
        ..requested
    };
    let errors = next.validate().err().unwrap_or_default();
    for e in &errors {
        match e.field {
            "version" => next.version = current.version,
            "theme" => next.theme.clone_from(&current.theme),
            "appearance" => next.appearance = current.appearance,
            "hotkey" => next.hotkey.clone_from(&current.hotkey),
            "fontSize" => next.font_size = current.font_size,
            "fontFamily" => next.font_family.clone_from(&current.font_family),
            "fontColor" => next.font_color.clone_from(&current.font_color),
            "opacity" => next.opacity = current.opacity,
            _ => {}
        }
    }
    (next.normalized(), errors)
}

#[tauri::command]
pub fn update_settings<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    settings: Settings,
) -> UpdateResult {
    let (next, errors, prev) = {
        let mut cur = lock(&state.settings);
        let (next, errors) = merge_settings(&cur, settings);
        let prev = std::mem::replace(&mut *cur, next.clone());
        (next, errors, prev)
    };
    state.persist_settings(&next);

    let hotkey_registered = if next.hotkey != prev.hotkey {
        shortcut::register(&app, &next.hotkey).registered
    } else {
        lock(&state.hotkey).registered
    };
    if next.autostart != prev.autostart {
        // 起動時の反映（別スレッド）と同じ鍵の中で、今の設定に合わせる
        crate::sync_autostart(&app);
    }
    let _ = app.emit("settings-changed", &next);
    UpdateResult {
        hotkey_registered,
        errors: errors.iter().map(ToString::to_string).collect(),
    }
}

/// フォルダを選んで保存先を変える。新しい場所に書けなければ変えずにエラーを返す。
#[tauri::command]
pub async fn choose_save_dir<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
) -> Result<Option<String>, String> {
    let current = state.saver.target();
    let picked = app
        .dialog()
        .file()
        .set_title("メモの保存先を選ぶ")
        .set_directory(&current)
        .blocking_pick_folder();
    let Some(picked) = picked else {
        return Ok(None);
    };
    let dir: PathBuf = picked.into_path().map_err(|e| e.to_string())?;
    apply_save_dir(&app, &state, dir).map(Some)
}

/// 保存先を変える（`choose_save_dir` と E2E のコマンドが使う）。
pub fn apply_save_dir<R: Runtime>(
    app: &AppHandle<R>,
    state: &AppState,
    dir: PathBuf,
) -> Result<String, String> {
    let text = dir
        .to_str()
        .filter(|s| pin_memo_core::settings::is_valid_save_dir(s))
        .ok_or_else(|| "このフォルダは保存先に使えません".to_string())?
        .to_string();
    // 先に書けるか確かめる（書けなければ保存先を変えない。詳細設計 6 章）
    storage::write_memo(&dir, &state.saver.latest())
        .map_err(|e| format!("このフォルダに書けません: {e}"))?;
    state.saver.change_dir(dir.clone());
    let next = {
        let mut s = lock(&state.settings);
        s.save_dir = if dir == state.default_save_dir {
            None
        } else {
            Some(text.clone())
        };
        s.clone()
    };
    state.persist_settings(&next);
    let _ = app.emit("settings-changed", &next);
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invalid_fields_keep_current_values_and_valid_ones_apply() {
        // 絶対パスの形は OS で違う（Windows の "/memo" は絶対パスではない）ので、一時フォルダを使う
        let dir = std::env::temp_dir()
            .join("memo")
            .to_string_lossy()
            .into_owned();
        let current = Settings {
            save_dir: Some(dir.clone()),
            ..Settings::default()
        };
        let requested = Settings {
            font_size: 99,
            opacity: 50,
            hotkey: "Super+L".into(),
            save_dir: None,
            ..Settings::default()
        };
        let (next, errors) = merge_settings(&current, requested);
        assert_eq!(next.font_size, current.font_size);
        assert_eq!(next.hotkey, current.hotkey);
        assert_eq!(next.opacity, 50);
        assert_eq!(next.save_dir.as_deref(), Some(dir.as_str()));
        let fields: Vec<_> = errors.iter().map(|e| e.field).collect();
        assert!(fields.contains(&"fontSize"));
        assert!(fields.contains(&"hotkey"));
        assert!(next.validate().is_ok());
    }

    #[test]
    fn always_on_top_is_not_changed_by_the_settings_form() {
        let current = Settings {
            always_on_top: false,
            ..Settings::default()
        };
        let requested = Settings {
            always_on_top: true,
            opacity: 60,
            ..Settings::default()
        };
        let (next, errors) = merge_settings(&current, requested);
        assert!(errors.is_empty());
        assert!(!next.always_on_top);
        assert_eq!(next.opacity, 60);
    }

    #[test]
    fn valid_request_has_no_errors() {
        let current = Settings::default();
        let requested = Settings {
            theme: "nord".into(),
            ..Settings::default()
        };
        let (next, errors) = merge_settings(&current, requested);
        assert!(errors.is_empty());
        assert_eq!(next.theme, "nord");
    }

    #[test]
    fn font_color_is_normalized_or_kept_when_invalid() {
        let current = Settings {
            font_color: "#112233".into(),
            ..Settings::default()
        };
        let ok = Settings {
            font_color: "#AABBCC".into(),
            ..Settings::default()
        };
        let (next, errors) = merge_settings(&current, ok);
        assert!(errors.is_empty());
        assert_eq!(next.font_color, "#aabbcc");

        let bad = Settings {
            font_color: "red".into(),
            ..Settings::default()
        };
        let (next, errors) = merge_settings(&current, bad);
        assert_eq!(next.font_color, "#112233");
        assert_eq!(
            errors.iter().map(|e| e.field).collect::<Vec<_>>(),
            ["fontColor"]
        );
    }
}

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
    /// 実際に入れた設定（整形・却下のあと）。画面が知らせと突き合わせるのに使う（Q-029）
    pub settings: Settings,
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

#[tauri::command]
pub async fn open_settings<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    window::open_settings(&app).map_err(|e| e.to_string())
}

/// 設定ウィンドウの画面が最初の描画を終えた。隠して作ったウィンドウを見せる（Q-029）。
/// 予備（2 秒）ですでに見せていれば何もしない（前に出し直さない）。
#[tauri::command]
pub fn settings_ready<R: Runtime>(app: AppHandle<R>) {
    window::reveal_settings(&app, None);
}

/// 検証で問題のあった項目は今の値に戻し、ほかの項目は受け付ける。
/// 保存先と大きさはここでは変えない（`choose_save_dir`・ウィンドウの大きさで変える）。
pub fn merge_settings(current: &Settings, requested: Settings) -> (Settings, Vec<SettingsError>) {
    let mut next = Settings {
        save_dir: current.save_dir.clone(),
        window_size: current.window_size,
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

/// `changed` に挙げた項目（JSON のキー）だけを `requested` から取り、ほかは今の値のままにする。
/// 設定画面は変えた項目だけを渡す。画面が知らない間に外（メモの側のキーなど）で変わった値を、
/// 画面の古い値で上書きしないため（Q-029）。
pub fn only_changed(current: &Settings, requested: Settings, changed: &[String]) -> Settings {
    let has = |k: &str| changed.iter().any(|c| c == k);
    let mut next = current.clone();
    if has("theme") {
        next.theme = requested.theme;
    }
    if has("appearance") {
        next.appearance = requested.appearance;
    }
    if has("hotkey") {
        next.hotkey = requested.hotkey;
    }
    if has("fontSize") {
        next.font_size = requested.font_size;
    }
    if has("fontFamily") {
        next.font_family = requested.font_family;
    }
    if has("fontColor") {
        next.font_color = requested.font_color;
    }
    if has("opacity") {
        next.opacity = requested.opacity;
    }
    if has("autostart") {
        next.autostart = requested.autostart;
    }
    next
}

/// 設定を変える。`changed` があれば、その項目だけを変える（`only_changed`）。
#[tauri::command]
pub fn update_settings<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    settings: Settings,
    changed: Option<Vec<String>>,
) -> UpdateResult {
    let (next, errors, prev) = {
        let mut cur = lock(&state.settings);
        let requested = match &changed {
            Some(keys) => only_changed(&cur, settings, keys),
            None => settings,
        };
        let (next, errors) = merge_settings(&cur, requested);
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
        settings: next,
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
    fn only_changed_takes_listed_fields_and_keeps_the_rest() {
        let current = Settings {
            font_size: 21,
            theme: "nord".into(),
            ..Settings::default()
        };
        // 画面は古い大きさ（14）を持っているが、変えたのはフォントだけ
        let requested = Settings {
            font_size: 14,
            theme: "mono".into(),
            font_family: "Noto Sans JP".into(),
            ..Settings::default()
        };
        let next = only_changed(&current, requested, &["fontFamily".to_string()]);
        assert_eq!(next.font_size, 21);
        assert_eq!(next.theme, "nord");
        assert_eq!(next.font_family, "Noto Sans JP");

        let all = [
            "theme",
            "appearance",
            "hotkey",
            "fontSize",
            "fontFamily",
            "fontColor",
            "opacity",
            "autostart",
        ]
        .map(String::from);
        let requested = Settings {
            theme: "nord".into(),
            appearance: pin_memo_core::settings::Appearance::Dark,
            hotkey: "Super+L".into(),
            font_size: 20,
            font_family: "X".into(),
            font_color: "#112233".into(),
            opacity: 50,
            autostart: true,
            save_dir: Some("ignored".into()),
            ..Settings::default()
        };
        let next = only_changed(&Settings::default(), requested.clone(), &all);
        assert_eq!(
            next,
            Settings {
                save_dir: None,
                ..requested
            }
        );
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

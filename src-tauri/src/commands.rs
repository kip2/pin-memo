//! IPC のコマンド（詳細設計 3.1）。判断は core に任せ、ここは Tauri とつなぐだけ。

use std::path::PathBuf;

use pin_memo_core::settings::{Settings, SettingsError, Step};
use pin_memo_core::shortcuts::{AssignError, Target};
use pin_memo_core::storage;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime, State};
use tauri_plugin_dialog::DialogExt;

use crate::perf;
use crate::shortcut::{self, HotkeyStatus};
use crate::state::{lock, AppState};
use crate::vim::{self, VimConfig};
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

/// `set_shortcut`・`reset_shortcuts` の結果（Q-030）。
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutResult {
    /// 決まったキー（変えられなかったときは `None`。「すべて既定に戻す」は空の文字列）
    pub keys: Option<String>,
    /// 変えられなかった理由（利用者に見せる文）
    pub error: Option<String>,
    /// ぶつかった相手の操作の ID
    pub conflict_with: Option<String>,
    /// 表示・非表示のキーを登録できているか
    pub hotkey_registered: bool,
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

/// ショートカットキーのウィンドウを開く（設定画面の「変更…」。Q-030）。
#[tauri::command]
pub async fn open_shortcuts<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    window::open_shortcuts(&app).map_err(|e| e.to_string())
}

/// ショートカットキーのウィンドウの画面が最初の描画を終えた。隠して作ったウィンドウを見せる。
#[tauri::command]
pub fn shortcuts_ready<R: Runtime>(app: AppHandle<R>) {
    window::reveal(&app, window::SHORTCUTS, None);
}

/// メモを隠す（メモの中の Esc。Q-030）。表示・非表示のキーと同じ処理（設定などのウィンドウも閉じる）。
#[tauri::command]
pub fn hide_memo<R: Runtime>(app: AppHandle<R>) -> bool {
    window::hide(&app)
}

/// メモの中のキーで、文字の大きさ・透明度・表示モードを一歩変える（Q-030）。
/// 鍵の中で今の値から計算し、変わったら `settings-changed` ですぐ知らせる。変えたあとの設定を返す。
/// 保存は間引く（押しっぱなしのたびに fsync つきでメインスレッドで書かない。最後の変更から少し後に
/// 別のスレッドで 1 度だけ書き、終了時には必ず書く。Q-030）。
#[tauri::command]
pub fn step_setting<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    action: String,
    os_dark: bool,
) -> Result<Settings, String> {
    let step = Step::from_id(&action).ok_or_else(|| format!("知らない操作です: {action}"))?;
    let (next, changed) = {
        let mut cur = lock(&state.settings);
        let changed = cur.apply_step(step, os_dark);
        (cur.clone(), changed)
    };
    if changed {
        window::save_settings_later(&app);
        let _ = app.emit("settings-changed", &next);
    }
    Ok(next)
}

/// 設定を変えて（失敗なら変えずに）、保存・キーの登録・知らせまで行う（ショートカットキーの変更）。
fn change_shortcuts<R: Runtime>(
    app: &AppHandle<R>,
    state: &AppState,
    f: impl FnOnce(&mut Settings) -> Result<String, AssignError>,
) -> ShortcutResult {
    let (result, next, prev_hotkey) = {
        let mut cur = lock(&state.settings);
        let mut next = cur.clone();
        let result = f(&mut next);
        let prev_hotkey = cur.hotkey.clone();
        if result.is_ok() {
            *cur = next.clone();
        }
        (result, next, prev_hotkey)
    };
    let mut hotkey_registered = lock(&state.hotkey).registered;
    match result {
        Ok(keys) => {
            state.persist_settings();
            if next.hotkey != prev_hotkey {
                hotkey_registered = shortcut::register(app, &next.hotkey).registered;
            }
            let _ = app.emit("settings-changed", &next);
            if next.vim_mode {
                // メモのキーが変わると、Vim のキーとのぶつかりも変わる（Q-036）
                vim::notify_later(app, false);
            }
            ShortcutResult {
                keys: Some(keys),
                error: None,
                conflict_with: None,
                hotkey_registered,
            }
        }
        Err(e) => ShortcutResult {
            keys: None,
            conflict_with: match &e {
                AssignError::Conflict { with, .. } => Some(with.id().to_string()),
                AssignError::Invalid(_) => None,
            },
            error: Some(e.to_string()),
            hotkey_registered,
        },
    }
}

fn target_of(id: &str) -> Result<Target, String> {
    Target::from_id(id).ok_or_else(|| format!("知らない操作です: {id}"))
}

/// キーを変える（ショートカットキーのウィンドウ。Q-030）。`target` は操作の ID か `toggleVisibility`。
/// 使えない・ほかの操作とぶつかるキーなら変えずに理由を返す。
#[tauri::command]
pub fn set_shortcut<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    target: String,
    keys: String,
) -> Result<ShortcutResult, String> {
    let target = target_of(&target)?;
    Ok(change_shortcuts(&app, &state, |s| {
        s.assign_shortcut(target, &keys)
    }))
}

/// 既定のキーに戻す。`target` が無ければ全部（表示・非表示のキーも）を戻す。
#[tauri::command]
pub fn reset_shortcuts<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    target: Option<String>,
) -> Result<ShortcutResult, String> {
    let target = target.as_deref().map(target_of).transpose()?;
    Ok(change_shortcuts(&app, &state, |s| match target {
        Some(t) => s.reset_shortcut(t),
        None => {
            s.reset_all_shortcuts();
            Ok(String::new())
        }
    }))
}

/// 設定ウィンドウの画面が最初の描画を終えた。隠して作ったウィンドウを見せる（Q-029）。
/// 予備（2 秒）ですでに見せていれば何もしない（前に出し直さない）。
#[tauri::command]
pub fn settings_ready<R: Runtime>(app: AppHandle<R>) {
    window::reveal(&app, window::SETTINGS, None);
}

/// 検証で問題のあった項目は今の値に戻し、ほかの項目は受け付ける。
/// 保存先・大きさ・最前面・キー（表示・非表示とメモの中）はここでは変えない（`choose_save_dir`・
/// ウィンドウの大きさ・`toggle_always_on_top`・`set_shortcut` で変える。設定画面が古い値を送っても、
/// ほかの場所で変えた値を戻さないため。Q-028・Q-030）。
pub fn merge_settings(current: &Settings, requested: Settings) -> (Settings, Vec<SettingsError>) {
    let mut next = Settings {
        save_dir: current.save_dir.clone(),
        window_size: current.window_size,
        always_on_top: current.always_on_top,
        hotkey: current.hotkey.clone(),
        shortcuts: current.shortcuts.clone(),
        vimrc_path: current.vimrc_path.clone(),
        ..requested
    };
    let errors = next.validate().err().unwrap_or_default();
    for e in &errors {
        match e.field {
            "version" => next.version = current.version,
            "theme" => next.theme.clone_from(&current.theme),
            "appearance" => next.appearance = current.appearance,
            "fontSize" => next.font_size = current.font_size,
            "fontFamily" => next.font_family.clone_from(&current.font_family),
            "fontColor" => next.font_color.clone_from(&current.font_color),
            "opacity" => next.opacity = current.opacity,
            "vimrcPath" => next.vimrc_path.clone_from(&current.vimrc_path),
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
    if has("vimMode") {
        next.vim_mode = requested.vim_mode;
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
    state.persist_settings();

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
    if next.vim_mode != prev.vim_mode {
        // 入れたときは vimrc を読み直す（切ったときは読まずに「切った」を知らせる。Q-036）
        vim::notify_later(&app, next.vim_mode);
    }
    UpdateResult {
        hotkey_registered,
        errors: errors.iter().map(ToString::to_string).collect(),
        settings: next,
    }
}

/// Vim モードの状態（Q-036）。切っているときは vimrc を読まない。
/// ファイルを読むことがあるので、メインスレッドでは動かさない（async）。
#[tauri::command(async)]
pub fn vim_config(state: State<'_, AppState>) -> VimConfig {
    vim::config(&state, false)
}

/// vimrc を読み直す（設定画面の「読み直す」）。`vim-config-changed` でも知らせる。
#[tauri::command(async)]
pub fn reload_vimrc<R: Runtime>(app: AppHandle<R>) -> VimConfig {
    vim::notify(&app, true)
}

/// ファイルを選んで vimrc の場所を変える（設定画面の「ファイルを選ぶ…」）。やめたら `None`。
#[tauri::command]
pub async fn choose_vimrc<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
) -> Result<Option<VimConfig>, String> {
    let current = {
        let s = lock(&state.settings).clone();
        vim::vimrc_path(&state, &s)
    };
    let mut dialog = app.dialog().file().set_title("vimrc のファイルを選ぶ");
    if let Some(dir) = current.parent() {
        dialog = dialog.set_directory(dir);
    }
    let Some(picked) = dialog.blocking_pick_file() else {
        return Ok(None);
    };
    let path: PathBuf = picked.into_path().map_err(|e| e.to_string())?;
    vim::set_path(&app, Some(path)).map(Some)
}

/// vimrc の場所を既定（設定フォルダの vimrc）に戻す。
#[tauri::command(async)]
pub fn reset_vimrc_path<R: Runtime>(app: AppHandle<R>) -> Result<VimConfig, String> {
    vim::set_path(&app, None)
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
    state.persist_settings();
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
            font_color: "red".into(),
            save_dir: None,
            ..Settings::default()
        };
        let (next, errors) = merge_settings(&current, requested);
        assert_eq!(next.font_size, current.font_size);
        assert_eq!(next.font_color, current.font_color);
        assert_eq!(next.opacity, 50);
        assert_eq!(next.save_dir.as_deref(), Some(dir.as_str()));
        let fields: Vec<_> = errors.iter().map(|e| e.field).collect();
        assert!(fields.contains(&"fontSize"));
        assert!(fields.contains(&"fontColor"));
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
    fn keys_are_not_changed_by_the_settings_form() {
        // 設定画面が古いキーを送っても、ショートカットキーのウィンドウで変えたキーを戻さない（Q-030）
        let mut current = Settings::default();
        current
            .assign_shortcut(Target::Visibility, "Ctrl+Alt+M")
            .unwrap();
        current
            .assign_shortcut(
                Target::Memo(pin_memo_core::shortcuts::Action::FontLarger),
                "Ctrl+Alt+=",
            )
            .unwrap();
        let requested = Settings {
            hotkey: "Super+L".into(),
            font_size: 20,
            ..Settings::default()
        };
        let (next, errors) = merge_settings(&current, requested);
        assert!(errors.is_empty(), "{errors:?}");
        assert_eq!(next.hotkey, "Ctrl+Alt+M");
        assert_eq!(next.shortcuts, current.shortcuts);
        assert_eq!(next.font_size, 20);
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
            "vimMode",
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
            vim_mode: true,
            save_dir: Some("ignored".into()),
            vimrc_path: Some("ignored".into()),
            ..Settings::default()
        };
        let next = only_changed(&Settings::default(), requested.clone(), &all);
        assert_eq!(
            next,
            Settings {
                save_dir: None,
                vimrc_path: None,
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

    #[test]
    fn vimrc_path_is_not_changed_by_the_settings_form() {
        // vimrc の場所は「ファイルを選ぶ…」で変える。設定画面が古い値を送っても戻さない（Q-036）
        let dir = std::env::temp_dir()
            .join("vimrc")
            .to_string_lossy()
            .into_owned();
        let current = Settings {
            vimrc_path: Some(dir.clone()),
            ..Settings::default()
        };
        let requested = Settings {
            vim_mode: true,
            ..Settings::default()
        };
        let (next, errors) = merge_settings(&current, requested);
        assert!(errors.is_empty());
        assert!(next.vim_mode);
        assert_eq!(next.vimrc_path.as_deref(), Some(dir.as_str()));
    }
}

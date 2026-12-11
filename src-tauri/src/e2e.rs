//! E2E 用の組み立て（feature `e2e`）だけに入るテスト用のコマンド（基本設計 7.4）。
//! リリース用の組み立てには入らない。

use pin_memo_core::settings::{Settings, WindowSize};
use pin_memo_core::storage;
use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime, State};

use crate::state::AppState;
use crate::window;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
    pub visible: bool,
    pub always_on_top: bool,
    pub decorated: bool,
    pub fullscreen: bool,
    /// 設定のウィンドウが開いていて見えているか（閉じていれば false。Q-028）
    pub settings_visible: bool,
    /// ショートカットキーのウィンドウが開いていて見えているか（Q-030）
    pub shortcuts_visible: bool,
    /// 論理ピクセル
    pub width: f64,
    pub height: f64,
    /// 見える部分（内側）の中心の、作業領域の中央からのずれ（物理ピクセル。中央なら 0 に近い）
    pub offset_from_center: (i64, i64),
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskState {
    /// ディスクにあるメモ（今の保存先）
    pub memo: String,
    /// ディスクにある設定
    pub settings: Settings,
    /// 書くものも書き込み中もないか
    pub idle: bool,
}

/// 設定ウィンドウが見えているか（無ければ false）。開くときのちらつき対策の確認用（Q-029）。
#[tauri::command]
pub fn e2e_settings_visible<R: Runtime>(app: AppHandle<R>) -> bool {
    app.get_webview_window(window::SETTINGS)
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

/// 設定ウィンドウと、そこから開くショートカットキーのウィンドウを閉じる（無ければ何もしない）。
/// 次に開くときに「隠して作り、描き終えてから見せる」道を通すための確認用（Q-029）。
/// ショートカットキーのウィンドウ（Q-030）も閉じるのは、E2E がメモのウィンドウだけになるのを
/// 待つため（前の場面で開いたままのことがある）。
#[tauri::command]
pub fn e2e_close_settings<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    for label in [window::SETTINGS, window::SHORTCUTS] {
        if let Some(w) = app.get_webview_window(label) {
            w.destroy().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// ホットキー・トレイと同じ表示・非表示の処理を呼ぶ。
#[tauri::command]
pub fn e2e_toggle_visibility<R: Runtime>(app: AppHandle<R>) {
    let _ = window::toggle(&app);
}

#[tauri::command]
pub fn e2e_window_state<R: Runtime>(app: AppHandle<R>) -> Result<WindowState, String> {
    let w = window::memo(&app).ok_or("メモウィンドウがありません")?;
    let e = |e: tauri::Error| e.to_string();
    let scale = w.scale_factor().map_err(e)?;
    // 外枠ではなく見える部分（内側）で測る（Windows の見えない枠を含めない）
    let size = w.inner_size().map_err(e)?;
    let pos = w.inner_position().map_err(e)?;
    let monitor = w.current_monitor().map_err(e)?.ok_or("画面がありません")?;
    let area = monitor.work_area();
    let cx = i64::from(area.position.x) + i64::from(area.size.width) / 2;
    let cy = i64::from(area.position.y) + i64::from(area.size.height) / 2;
    let wx = i64::from(pos.x) + i64::from(size.width) / 2;
    let wy = i64::from(pos.y) + i64::from(size.height) / 2;
    let inner = w.inner_size().map_err(e)?.to_logical::<f64>(scale);
    Ok(WindowState {
        visible: w.is_visible().map_err(e)?,
        always_on_top: w.is_always_on_top().map_err(e)?,
        decorated: w.is_decorated().map_err(e)?,
        fullscreen: w.is_fullscreen().map_err(e)?,
        settings_visible: tauri::Manager::get_webview_window(&app, window::SETTINGS)
            .and_then(|s| s.is_visible().ok())
            .unwrap_or(false),
        shortcuts_visible: tauri::Manager::get_webview_window(&app, window::SHORTCUTS)
            .and_then(|s| s.is_visible().ok())
            .unwrap_or(false),
        width: inner.width,
        height: inner.height,
        offset_from_center: (wx - cx, wy - cy),
    })
}

/// 起動し直したときに読まれる中身（ディスクの上のメモと設定）。
#[tauri::command]
pub fn e2e_disk_state(state: State<'_, AppState>) -> DiskState {
    let target = state.saver.target();
    DiskState {
        memo: storage::read_memo(&target).unwrap_or_default(),
        settings: storage::load_settings(&state.settings_path()).settings,
        idle: state.saver.is_idle(),
    }
}

/// メモウィンドウの大きさを変える（端のドラッグの代わり。Resized の処理を通る）。
#[tauri::command]
pub fn e2e_set_size<R: Runtime>(app: AppHandle<R>, width: u32, height: u32) -> Result<(), String> {
    let w = window::memo(&app).ok_or("メモウィンドウがありません")?;
    w.set_size(tauri::LogicalSize::new(width, height))
        .map_err(|e| e.to_string())?;
    // 待たずに覚えさせる（Resized が来ない環境でも確かめられるように）
    window::remember_size(&app, WindowSize { width, height }.clamped());
    tauri::Manager::state::<AppState>(&app).persist_settings();
    Ok(())
}

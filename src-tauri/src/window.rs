//! メモウィンドウの表示・非表示・配置・大きさ・最前面・全画面（F-002・F-007・F-008・F-009・F-017）と、
//! 設定ウィンドウ・ショートカットキーのウィンドウ（F-013・F-019）。

use std::sync::atomic::Ordering;
use std::thread;
use std::time::{Duration, Instant};

use pin_memo_core::placement::{place_window, Monitor, Rect};
use pin_memo_core::settings::WindowSize;
use pin_memo_core::visibility::VisibilityAction;
use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Runtime, WebviewWindow,
    WebviewWindowBuilder, Window, WindowEvent,
};

use crate::state::{lock, AppState};
use crate::{perf, tray};

pub const MEMO: &str = "memo";
pub const SETTINGS: &str = "settings";
pub const SHORTCUTS: &str = "shortcuts";

/// 隠したまま作ったウィンドウの画面から「描き終えた」が届かないときに、それでも見せるまでの待ち（Q-030）。
const SHOW_FALLBACK: Duration = Duration::from_secs(2);

/// 大きさを変えてから保存するまでの待ち（ドラッグ中に何度も書かない）。
const RESIZE_SAVE_DELAY: Duration = Duration::from_millis(500);

#[derive(Debug, Clone, Serialize)]
pub struct FlushRequest {
    pub reason: &'static str,
}

pub fn memo<R: Runtime>(app: &AppHandle<R>) -> Option<WebviewWindow<R>> {
    app.get_webview_window(MEMO)
}

/// 起動時: 覚えている大きさで、マウスのある画面の作業領域の中央に置く。
pub fn place_at_startup<R: Runtime>(app: &AppHandle<R>, size: WindowSize) {
    let Some(w) = memo(app) else { return };
    let monitors: Vec<Monitor> = match w.available_monitors() {
        Ok(ms) => ms
            .iter()
            .map(|m| {
                let a = m.work_area();
                Monitor {
                    work_area: Rect {
                        x: a.position.x,
                        y: a.position.y,
                        width: a.size.width,
                        height: a.size.height,
                    },
                    scale: m.scale_factor(),
                }
            })
            .collect(),
        Err(e) => {
            eprintln!("pin-memo: 画面の一覧を取れませんでした: {e}");
            Vec::new()
        }
    };
    let cursor = app
        .cursor_position()
        .map(|p| (p.x.round() as i32, p.y.round() as i32))
        .unwrap_or((0, 0));
    match place_window(&monitors, cursor, size, WindowSize::MIN) {
        Some(p) => {
            let _ = w.set_size(PhysicalSize::new(p.rect.width, p.rect.height));
            let _ = w.set_position(PhysicalPosition::new(p.rect.x, p.rect.y));
            // set_position は外枠の位置。Windows の枠なし・影ありのウィンドウには見えない枠
            // （大きさを変えるための縁）があり、見える部分（内側）がその分ずれるので、ずれを引いて置き直す
            if let (Ok(inner), Ok(outer)) = (w.inner_position(), w.outer_position()) {
                let (dx, dy) = (inner.x - outer.x, inner.y - outer.y);
                if dx != 0 || dy != 0 {
                    let _ = w.set_position(PhysicalPosition::new(p.rect.x - dx, p.rect.y - dy));
                }
            }
        }
        None => {
            let _ = w.set_size(tauri::LogicalSize::new(size.width, size.height));
            let _ = w.center();
        }
    }
}

fn do_show<R: Runtime>(app: &AppHandle<R>, w: &WebviewWindow<R>) {
    let _ = w.show();
    let _ = w.unminimize();
    // 隠している間に外れることがあるので、出すたびに最前面を付け直す（設定で外していれば外す）
    let on_top = lock(&app.state::<AppState>().settings).always_on_top;
    let _ = w.set_always_on_top(on_top);
    let _ = w.set_focus();
}

fn do_hide<R: Runtime>(app: &AppHandle<R>, w: &WebviewWindow<R>) {
    // 待たずに保存してもらう（保存は裏で続く）
    let _ = app.emit_to(MEMO, "flush-request", FlushRequest { reason: "hide" });
    let _ = w.hide();
    // 設定とショートカットキーのウィンドウも消す。メモを出し直しても戻さない（Q-028・Q-030）。
    // 隠すのではなく閉じる（破棄する）: 隠している間の常駐メモリに WebView を残さないため（8.1）。
    // どちらも変えたその場で保存しているので、閉じても失うものはない
    for label in [SETTINGS, SHORTCUTS] {
        if let Some(s) = app.get_webview_window(label) {
            if let Err(e) = s.close() {
                eprintln!("pin-memo: {label} のウィンドウを閉じられませんでした: {e}");
            }
        }
    }
}

/// 表示・非表示を切り替える（ホットキー・トレイ・E2E のコマンドが同じものを呼ぶ）。
///
/// ウィンドウは作り直さず、見せ方を変えるだけ。ファイルや設定は読まない（詳細設計 8.1）。
pub fn toggle<R: Runtime>(app: &AppHandle<R>) -> Option<VisibilityAction> {
    let w = memo(app)?;
    let state = app.state::<AppState>();
    let action = lock(&state.visibility).toggle();
    match action {
        VisibilityAction::Show => do_show(app, &w),
        VisibilityAction::Hide => do_hide(app, &w),
    }
    Some(action)
}

/// ホットキーを受けたとき。計測が有効なら時間を記録し、出したときは画面に `perf-ping` を送る。
pub fn on_hotkey<R: Runtime>(app: &AppHandle<R>) {
    if !perf::enabled() {
        toggle(app);
        return;
    }
    let at = Instant::now();
    perf::hotkey_pressed(at);
    match toggle(app) {
        Some(VisibilityAction::Show) => {
            perf::record(perf::names::HOTKEY_SHOW, at.elapsed());
            let _ = app.emit_to(MEMO, "perf-ping", ());
        }
        Some(VisibilityAction::Hide) => {
            perf::record(perf::names::HOTKEY_HIDE, at.elapsed());
        }
        None => {}
    }
}

/// 出ていたら隠す（メモの中の Esc。Q-030）。隠したら `true`。
pub fn hide<R: Runtime>(app: &AppHandle<R>) -> bool {
    let shown = lock(&app.state::<AppState>().visibility).is_shown();
    shown && toggle(app) == Some(VisibilityAction::Hide)
}

/// 隠れていたら出す（2 つ目の起動、設定を開くとき）。
pub fn show<R: Runtime>(app: &AppHandle<R>) {
    let Some(w) = memo(app) else { return };
    let state = app.state::<AppState>();
    if lock(&state.visibility).show().is_some() {
        do_show(app, &w);
    } else {
        let _ = w.set_focus();
    }
}

/// 「常に最前面」を入れる・外す（F-002。Q-028）。設定に保存し、トレイのチェックと画面に知らせる。
pub fn set_always_on_top<R: Runtime>(app: &AppHandle<R>, on: bool) -> bool {
    let state = app.state::<AppState>();
    let next = {
        let mut s = lock(&state.settings);
        s.always_on_top = on;
        s.clone()
    };
    if let Some(w) = memo(app) {
        if let Err(e) = w.set_always_on_top(on) {
            eprintln!("pin-memo: 最前面を切り替えられませんでした: {e}");
        }
    }
    state.persist_settings(&next);
    tray::show_always_on_top(app, on);
    let _ = app.emit("always-on-top-changed", on);
    let _ = app.emit("settings-changed", &next);
    on
}

/// 「常に最前面」を切り替える（メモのキー・トレイのメニューが呼ぶ）。切り替えたあとの状態を返す。
pub fn toggle_always_on_top<R: Runtime>(app: &AppHandle<R>) -> bool {
    let now = lock(&app.state::<AppState>().settings).always_on_top;
    set_always_on_top(app, !now)
}

/// 全画面にする・戻す（F-017。Q-028）。全画面かどうかは覚えない（起動し直すと戻る）。
/// 切り替えたあとの状態を返す。
pub fn toggle_fullscreen<R: Runtime>(app: &AppHandle<R>) -> Option<bool> {
    let w = memo(app)?;
    let state = app.state::<AppState>();
    let next = !w.is_fullscreen().unwrap_or(false);
    // 全画面の間の大きさは覚えない（Resized より先に印を立てる）
    if next {
        state.fullscreen.store(true, Ordering::SeqCst);
    }
    if let Err(e) = w.set_fullscreen(next) {
        eprintln!("pin-memo: 全画面を切り替えられませんでした: {e}");
        state
            .fullscreen
            .store(w.is_fullscreen().unwrap_or(false), Ordering::SeqCst);
        return None;
    }
    if !next {
        state.fullscreen.store(false, Ordering::SeqCst);
    }
    let _ = w.set_focus();
    Some(next)
}

/// ウィンドウを作る。属性は tauri.conf.json の `app.windows`（`create: false`）だけに書き、
/// リリースと E2E の組み立ての両方がそこから作る（属性を 1 か所にまとめるため）。
pub fn build_from_config<R: Runtime>(
    app: &AppHandle<R>,
    label: &str,
) -> tauri::Result<WebviewWindow<R>> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == label)
        .cloned()
        .ok_or_else(|| tauri::Error::WindowNotFound)?;
    let builder = WebviewWindowBuilder::from_config(app, &config)?;
    // E2E の組み立てだけ: WebDriver（msedgedriver）の引数を WebView2 に届ける（Q&A Q-015）
    #[cfg(feature = "e2e")]
    let builder = match crate::browser_args::from_env() {
        Some(a) => {
            let b = builder.additional_browser_args(&a.args);
            match a.user_data_dir {
                Some(dir) => b.data_directory(dir),
                None => b,
            }
        }
        None => builder,
    };
    builder.build()
}

/// ショートカットキーのウィンドウを開く（1 つだけ。Q-030）。
///
/// 隠したまま作り（tauri.conf.json の `visible: false`）、画面の最初の描画が終わったら
/// `shortcuts_ready` で見せる（ちらつき対策。設定ウィンドウの Q-029 と同じ作り）。
/// 画面が知らせてこないときに備え、`SHOW_FALLBACK` のあとで隠れたままなら見せる。
pub fn open_shortcuts<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    if app.get_webview_window(SHORTCUTS).is_some() {
        show_window(app, SHORTCUTS);
        return Ok(());
    }
    build_from_config(app, SHORTCUTS)?;
    let bg = app.clone();
    thread::spawn(move || {
        thread::sleep(SHOW_FALLBACK);
        if let Some(w) = bg.get_webview_window(SHORTCUTS) {
            if !w.is_visible().unwrap_or(true) {
                show_window(&bg, SHORTCUTS);
            }
        }
    });
    Ok(())
}

/// ウィンドウを見せて前に出す（あれば）。
pub fn show_window<R: Runtime>(app: &AppHandle<R>, label: &str) {
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// 設定ウィンドウを開く（1 つだけ）。
pub fn open_settings<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window(SETTINGS) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        return Ok(());
    }
    build_from_config(app, SETTINGS)?;
    Ok(())
}

/// ウィンドウの知らせ。メモは閉じずに隠し、大きさを変えたら覚える。
pub fn on_window_event<R: Runtime>(window: &Window<R>, event: &WindowEvent) {
    if window.label() != MEMO {
        return;
    }
    let app = window.app_handle();
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            // 閉じるボタンはないが、OS の操作で閉じられたときは隠すだけにする（終了はトレイから）
            api.prevent_close();
            let state = app.state::<AppState>();
            if lock(&state.visibility).is_shown() {
                let _ = toggle(app);
            }
        }
        WindowEvent::Resized(size) => {
            if size.width == 0 || size.height == 0 || window.is_minimized().unwrap_or(false) {
                return;
            }
            // 全画面の大きさは覚えない（戻したときの大きさを覚えておく。Q-028）
            if app.state::<AppState>().fullscreen.load(Ordering::SeqCst)
                || window.is_fullscreen().unwrap_or(false)
            {
                return;
            }
            let scale = window.scale_factor().unwrap_or(1.0);
            let logical = size.to_logical::<f64>(scale);
            let ws = WindowSize {
                width: logical.width.round() as u32,
                height: logical.height.round() as u32,
            }
            .clamped();
            remember_size(app, ws);
        }
        _ => {}
    }
}

/// 大きさを覚える。続けて変わっている間は書かず、止まってから 1 度だけ書く。
pub fn remember_size<R: Runtime>(app: &AppHandle<R>, size: WindowSize) {
    let state = app.state::<AppState>();
    {
        let mut s = lock(&state.settings);
        if s.window_size == size {
            return;
        }
        s.window_size = size;
    }
    let gen = state.next_resize_gen();
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(RESIZE_SAVE_DELAY);
        let state = app.state::<AppState>();
        if state.resize_gen() != gen {
            return;
        }
        let settings = lock(&state.settings).clone();
        state.persist_settings(&settings);
    });
}

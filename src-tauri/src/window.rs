//! メモウィンドウの表示・非表示・配置・大きさ（F-002・F-007・F-008・F-009）と設定ウィンドウ。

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

use crate::perf;
use crate::state::{lock, AppState};

pub const MEMO: &str = "memo";
pub const SETTINGS: &str = "settings";

/// 設定ウィンドウの画面から「描き終えた」が届かないときに、それでも見せるまでの待ち（Q-029）。
const SETTINGS_SHOW_FALLBACK: Duration = Duration::from_secs(2);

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

fn do_show<R: Runtime>(w: &WebviewWindow<R>) {
    let _ = w.show();
    let _ = w.unminimize();
    // 隠している間に外れることがあるので、出すたびに最前面を付け直す
    let _ = w.set_always_on_top(true);
    let _ = w.set_focus();
}

fn do_hide<R: Runtime>(app: &AppHandle<R>, w: &WebviewWindow<R>) {
    // 待たずに保存してもらう（保存は裏で続く）
    let _ = app.emit_to(MEMO, "flush-request", FlushRequest { reason: "hide" });
    let _ = w.hide();
}

/// 表示・非表示を切り替える（ホットキー・トレイ・E2E のコマンドが同じものを呼ぶ）。
///
/// ウィンドウは作り直さず、見せ方を変えるだけ。ファイルや設定は読まない（詳細設計 8.1）。
pub fn toggle<R: Runtime>(app: &AppHandle<R>) -> Option<VisibilityAction> {
    let w = memo(app)?;
    let state = app.state::<AppState>();
    let action = lock(&state.visibility).toggle();
    match action {
        VisibilityAction::Show => do_show(&w),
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

/// 隠れていたら出す（2 つ目の起動、設定を開くとき）。
pub fn show<R: Runtime>(app: &AppHandle<R>) {
    let Some(w) = memo(app) else { return };
    let state = app.state::<AppState>();
    if lock(&state.visibility).show().is_some() {
        do_show(&w);
    } else {
        let _ = w.set_focus();
    }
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

/// 隠して作った設定ウィンドウを、いつ見せるか（Q-029）。
///
/// 作るたびに世代を進める。見せるのは、その世代で一度だけ（画面の `settings_ready` か、
/// 2 秒の予備のどちらか先のほう）。予備のスレッドは自分の世代のときだけ見せるので、
/// 閉じて開き直した別のウィンドウを早く見せない。まだ見せていない（描画中の）ウィンドウは、
/// 歯車・トレイからもう一度開いても見せない。
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct SettingsReveal {
    generation: u64,
    revealed: bool,
}

impl SettingsReveal {
    /// ウィンドウを作った。新しい世代を返す。
    pub fn created(&mut self) -> u64 {
        self.generation += 1;
        self.revealed = false;
        self.generation
    }

    /// 見せてよいか（よければ見せた印を付ける）。`generation` が `Some` なら、その世代のときだけ。
    pub fn reveal(&mut self, generation: Option<u64>) -> bool {
        if generation.is_some_and(|g| g != self.generation) || self.revealed {
            return false;
        }
        self.revealed = true;
        true
    }

    /// 開き直したとき（ウィンドウがあるとき）に前に出してよいか。描画中なら出さない。
    pub fn can_bring_forward(&self) -> bool {
        self.revealed
    }
}

/// 設定ウィンドウを開く（1 つだけ）。
pub fn open_settings<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let state = app.state::<AppState>();
    if app.get_webview_window(SETTINGS).is_some() {
        // 描画中（まだ見せていない）なら、settings_ready か予備に任せる
        if lock(&state.settings_reveal).can_bring_forward() {
            show_settings(app);
        }
        return Ok(());
    }
    // 隠したまま作り（tauri.conf.json の visible: false）、画面の最初の描画が終わったら
    // settings_ready で見せる（ちらつき対策。Q-029）。画面が知らせてこないときに備え、
    // SETTINGS_SHOW_FALLBACK のあとでまだ見せていなければ見せる。
    build_from_config(app, SETTINGS)?;
    let generation = lock(&state.settings_reveal).created();
    let bg = app.clone();
    thread::spawn(move || {
        thread::sleep(SETTINGS_SHOW_FALLBACK);
        reveal_settings(&bg, Some(generation));
    });
    Ok(())
}

/// 隠して作った設定ウィンドウを見せる（その世代で一度だけ）。`settings_ready` と予備が呼ぶ。
pub fn reveal_settings<R: Runtime>(app: &AppHandle<R>, generation: Option<u64>) {
    let state = app.state::<AppState>();
    if lock(&state.settings_reveal).reveal(generation) {
        show_settings(app);
    }
}

/// 設定ウィンドウを見せて前に出す（あれば）。
pub fn show_settings<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window(SETTINGS) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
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

#[cfg(test)]
mod tests {
    use super::SettingsReveal;

    #[test]
    fn reveals_once_per_generation() {
        let mut r = SettingsReveal::default();
        let g = r.created();
        assert!(!r.can_bring_forward()); // 描画中は開き直しても見せない
        assert!(r.reveal(None)); // settings_ready
        assert!(!r.reveal(Some(g))); // 予備は二重に見せない
        assert!(r.can_bring_forward());
    }

    #[test]
    fn fallback_of_an_old_window_does_not_reveal_a_new_one() {
        let mut r = SettingsReveal::default();
        let old = r.created();
        // 閉じて 2 秒以内に開き直す
        let new = r.created();
        assert!(!r.reveal(Some(old)));
        assert!(!r.can_bring_forward());
        assert!(r.reveal(Some(new))); // 自分の世代の予備は見せる
        assert!(!r.reveal(None)); // あとから届いた settings_ready で前に出し直さない
    }
}

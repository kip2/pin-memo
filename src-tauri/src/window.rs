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

/// 隠したまま作ったウィンドウ（設定・ショートカットキー）の画面から「描き終えた」が届かないときに、
/// それでも見せるまでの待ち（Q-029・Q-030）。
const SHOW_FALLBACK: Duration = Duration::from_secs(2);

/// 設定を変えてから保存するまでの待ち（大きさのドラッグ中・キーの押しっぱなしの間に何度も書かない）。
const SETTINGS_SAVE_DELAY: Duration = Duration::from_millis(500);

/// 全画面の印が立っているのに OS が全画面でないと言うとき、印を下ろすまでに待つ時間。
/// Linux では OS の値がウィンドウマネージャーの知らせのあとで変わるので、落ち着くのを待つ（Q-030）。
const FULLSCREEN_SETTLE: Duration = Duration::from_secs(1);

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

/// 出ていたら隠す（メモの中のキー「メモを隠す」。既定はなし。Q-030・Q-037）。隠したら `true`。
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
    state.persist_settings();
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
///
/// 向きは OS の値（`is_fullscreen()`）ではなく自分の印で決める。Linux では OS の値が
/// ウィンドウマネージャーの知らせのあとで変わるので、速く 2 回押すと読み違えるため（Q-030）。
/// F11 以外で全画面が解けたときは、`Resized` で気づいて印を下ろす（`watch_fullscreen_exit`）。
pub fn toggle_fullscreen<R: Runtime>(app: &AppHandle<R>) -> Option<bool> {
    let w = memo(app)?;
    let state = app.state::<AppState>();
    let prev = state.fullscreen.load(Ordering::SeqCst);
    let next = !prev;
    // 解けたかの確かめが途中なら捨てる（切り替えたので）
    state.fullscreen_gen.fetch_add(1, Ordering::SeqCst);
    // 全画面の間の大きさは覚えない（Resized より先に印を立てる）
    if next {
        state.fullscreen.store(true, Ordering::SeqCst);
    }
    if let Err(e) = w.set_fullscreen(next) {
        eprintln!("pin-memo: 全画面を切り替えられませんでした: {e}");
        state.fullscreen.store(prev, Ordering::SeqCst);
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

/// 隠して作ったウィンドウ（設定・ショートカットキー）を、いつ見せるか（Q-029・Q-030）。
///
/// ウィンドウごとに 1 つ持つ。作るたびに世代を進める。見せるのは、その世代で一度だけ
/// （画面の `settings_ready`・`shortcuts_ready` か、2 秒の予備のどちらか先のほう）。
/// 予備のスレッドは自分の世代のときだけ見せるので、閉じて開き直した別のウィンドウを早く見せない。
/// まだ見せていない（描画中の）ウィンドウは、もう一度開こうとしても見せない。
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct WindowReveal {
    generation: u64,
    revealed: bool,
}

impl WindowReveal {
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

/// 隠して作るウィンドウの「いつ見せるか」（`label` ごと）。
fn reveal_state<'a>(state: &'a AppState, label: &str) -> &'a std::sync::Mutex<WindowReveal> {
    if label == SHORTCUTS {
        &state.shortcuts_reveal
    } else {
        &state.settings_reveal
    }
}

/// 設定ウィンドウ・ショートカットキーのウィンドウを開く（それぞれ 1 つだけ。Q-029・Q-030）。
///
/// 隠したまま作り（tauri.conf.json の `visible: false`）、画面の最初の描画が終わったら
/// `settings_ready`・`shortcuts_ready` で見せる（ちらつき対策）。画面が知らせてこないときに備え、
/// `SHOW_FALLBACK` のあとでまだ見せていなければ見せる（`WindowReveal`）。開く処理は 1 本ずつ通す
/// （開くコマンドは async でスレッドプールで動くので、速く 2 回押すと 2 回作ろうとして失敗するため）。
fn open_hidden<R: Runtime>(app: &AppHandle<R>, label: &'static str) -> tauri::Result<()> {
    let state = app.state::<AppState>();
    let _opening = lock(&state.window_open);
    if app.get_webview_window(label).is_some() {
        // 描画中（まだ見せていない）なら、*_ready か予備に任せる
        if lock(reveal_state(&state, label)).can_bring_forward() {
            show_window(app, label);
        }
        return Ok(());
    }
    let generation = lock(reveal_state(&state, label)).created();
    build_from_config(app, label)?;
    let bg = app.clone();
    thread::spawn(move || {
        thread::sleep(SHOW_FALLBACK);
        reveal(&bg, label, Some(generation));
    });
    Ok(())
}

/// 隠して作ったウィンドウを見せる（その世代で一度だけ）。`*_ready`（`None`）と予備（自分の世代）が呼ぶ。
pub fn reveal<R: Runtime>(app: &AppHandle<R>, label: &str, generation: Option<u64>) {
    let state = app.state::<AppState>();
    let ok = lock(reveal_state(&state, label)).reveal(generation);
    if ok {
        show_window(app, label);
    }
}

/// ショートカットキーのウィンドウを開く（設定画面の「変更…」。Q-030）。
pub fn open_shortcuts<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    open_hidden(app, SHORTCUTS)
}

/// 設定ウィンドウを開く（Q-029）。
pub fn open_settings<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    open_hidden(app, SETTINGS)
}

/// ウィンドウを見せて前に出す（あれば）。
pub fn show_window<R: Runtime>(app: &AppHandle<R>, label: &str) {
    if let Some(w) = app.get_webview_window(label) {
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
            // 全画面の大きさは覚えない（戻したときの大きさを覚えておく。Q-028）
            if app.state::<AppState>().fullscreen.load(Ordering::SeqCst) {
                // F11 以外（OS の操作など）で全画面が解けたかもしれない。落ち着いてから確かめる
                if !window.is_fullscreen().unwrap_or(true) {
                    watch_fullscreen_exit(app);
                }
                return;
            }
            if window.is_fullscreen().unwrap_or(false) {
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

/// 全画面の印が立っているのに OS が全画面でないと言うとき、`FULLSCREEN_SETTLE` のあとも
/// そのままで、その間に切り替えていなければ印を下ろす（F11 以外で全画面が解けた。Q-030）。
/// 下ろしたあとは、大きさを変えれば覚える。
fn watch_fullscreen_exit<R: Runtime>(app: &AppHandle<R>) {
    let gen = app
        .state::<AppState>()
        .fullscreen_gen
        .load(Ordering::SeqCst);
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(FULLSCREEN_SETTLE);
        let state = app.state::<AppState>();
        if state.fullscreen_gen.load(Ordering::SeqCst) != gen
            || !state.fullscreen.load(Ordering::SeqCst)
        {
            return;
        }
        let Some(w) = memo(&app) else { return };
        if !w.is_fullscreen().unwrap_or(true) {
            // 確かめている間に F11 が押されていたら下ろさない
            let _ =
                state
                    .fullscreen
                    .compare_exchange(true, false, Ordering::SeqCst, Ordering::SeqCst);
        }
    });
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
    save_settings_later(app);
}

/// 設定を少し後で書く（間引き）。続けて変わっている間は書かず、最後の変更から
/// `SETTINGS_SAVE_DELAY` たったら 1 度だけ書く。書く前に終了したときは、終了の手順で書く。
/// 書き込み（fsync つき）はメインスレッドではなく、このスレッドで行う。
pub fn save_settings_later<R: Runtime>(app: &AppHandle<R>) {
    let gen = app.state::<AppState>().deferred_save.mark();
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(SETTINGS_SAVE_DELAY);
        let state = app.state::<AppState>();
        if state.deferred_save.is_latest(gen) {
            state.persist_pending_settings();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::WindowReveal;

    #[test]
    fn reveals_once_per_generation() {
        let mut r = WindowReveal::default();
        let g = r.created();
        assert!(!r.can_bring_forward()); // 描画中は開き直しても見せない
        assert!(r.reveal(None)); // settings_ready・shortcuts_ready
        assert!(!r.reveal(Some(g))); // 予備は二重に見せない
        assert!(r.can_bring_forward());
    }

    #[test]
    fn fallback_of_an_old_window_does_not_reveal_a_new_one() {
        let mut r = WindowReveal::default();
        let old = r.created();
        // 閉じて 2 秒以内に開き直す
        let new = r.created();
        assert!(!r.reveal(Some(old)));
        assert!(!r.can_bring_forward());
        assert!(r.reveal(Some(new))); // 自分の世代の予備は見せる
        assert!(!r.reveal(None)); // あとから届いた *_ready で前に出し直さない
    }
}

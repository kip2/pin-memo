//! タスクトレイ（F-011）。左クリックで表示・非表示、右クリックのメニューは
//! 「表示／隠す」「常に最前面」（チェック付き。Q-028）「設定を開く」「終了」。

use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Runtime};

use crate::{quit, window};

/// メニューの「常に最前面」（キーで切り替えたときにチェックを合わせるため持っておく）。
struct AlwaysOnTopItem<R: Runtime>(CheckMenuItem<R>);

pub fn create<R: Runtime>(app: &AppHandle<R>, always_on_top: bool) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "表示／隠す", true, None::<&str>)?;
    let on_top = CheckMenuItem::with_id(
        app,
        "always_on_top",
        "常に最前面",
        true,
        always_on_top,
        None::<&str>,
    )?;
    let settings = MenuItem::with_id(app, "settings", "設定を開く", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let exit = MenuItem::with_id(app, "quit", "終了", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &on_top, &settings, &sep, &exit])?;
    app.manage(AlwaysOnTopItem(on_top));

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("pin-memo")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "toggle" => {
                let _ = window::toggle(app);
            }
            "always_on_top" => {
                // OS がチェックを先に切り替えることがあるので、結果に合わせて付け直す（show_always_on_top）
                window::toggle_always_on_top(app);
            }
            "settings" => {
                if let Err(e) = window::open_settings(app) {
                    eprintln!("pin-memo: 設定を開けませんでした: {e}");
                }
            }
            "quit" => quit::request(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let _ = window::toggle(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/// メニューの「常に最前面」のチェックを今の状態に合わせる。
pub fn show_always_on_top<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if let Some(item) = app.try_state::<AlwaysOnTopItem<R>>() {
        if let Err(e) = item.0.set_checked(on) {
            eprintln!("pin-memo: トレイのチェックを変えられませんでした: {e}");
        }
    }
}

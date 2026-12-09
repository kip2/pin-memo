//! タスクトレイ（F-011）。左クリックで表示・非表示、右クリックのメニューは「表示／隠す」「設定を開く」「終了」。

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Runtime};

use crate::{quit, window};

pub fn create<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "表示／隠す", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "設定を開く", true, None::<&str>)?;
    let exit = MenuItem::with_id(app, "quit", "終了", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &settings, &exit])?;

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("pin-memo")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "toggle" => {
                let _ = window::toggle(app);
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

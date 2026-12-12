//! pin-memo の接続層（詳細設計 2.2）。判断と計算は `pin-memo-core` にあり、ここは Tauri とつなぐだけ。

mod autostart;
#[cfg(any(test, feature = "e2e"))]
mod browser_args;
mod commands;
#[cfg(feature = "e2e")]
mod e2e;
mod perf;
mod quit;
mod saver;
mod shortcut;
mod state;
mod tray;
mod vim;
mod window;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64};
use std::sync::Mutex;

use pin_memo_core::storage::{self, ReadMemoError};
use pin_memo_core::visibility::Visibility;
use tauri::{App, Emitter, Manager, RunEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as _};
use tauri_plugin_global_shortcut::ShortcutState;

use crate::saver::{SaveEvent, Saver};
use crate::shortcut::HotkeyStatus;
use crate::state::AppState;

/// 設定のフォルダとメモの既定の保存先。
fn dirs(app: &App) -> tauri::Result<(PathBuf, PathBuf)> {
    #[cfg(feature = "e2e")]
    if let Some(dir) = std::env::var_os("PIN_MEMO_CONFIG_DIR").filter(|d| !d.is_empty()) {
        let dir = PathBuf::from(dir);
        return Ok((dir.clone(), dir.join("data")));
    }
    Ok((app.path().app_config_dir()?, app.path().app_data_dir()?))
}

fn stamp() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    secs.to_string()
}

/// 起動時のメモ。読めなければ退避して空で始める（上書きで失わないため）。
fn read_initial_memo(dir: &std::path::Path) -> Result<(String, Option<String>), String> {
    match storage::read_memo(dir) {
        Ok(text) => Ok((text, None)),
        Err(e @ (ReadMemoError::NotUtf8 | ReadMemoError::Io(_))) => {
            match storage::quarantine_unreadable_memo(dir, &stamp()) {
                Ok(to) => Ok((
                    String::new(),
                    Some(format!(
                        "メモを読めなかったので {} に退避しました（{e}）",
                        to.display()
                    )),
                )),
                // 退避もできなければ、空で始めると上書きしてしまうので止める
                Err(q) => Err(format!("メモを読めず、退避もできません: {e} / {q}")),
            }
        }
    }
}

fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let (config_dir, default_save_dir) = dirs(app)?;
    perf::init(&config_dir);
    let loaded = storage::load_settings(&config_dir.join("settings.json"));
    if let Some(to) = &loaded.quarantined {
        eprintln!(
            "pin-memo: 設定ファイルが壊れていたので {} に退避しました",
            to.display()
        );
    }
    let settings = loaded.settings;
    let save_dir = settings
        .save_dir
        .as_ref()
        .map_or_else(|| default_save_dir.clone(), PathBuf::from);
    if let Err(e) = storage::cleanup_stale_temp(&save_dir) {
        if e.kind() != std::io::ErrorKind::NotFound {
            eprintln!("pin-memo: 一時ファイルを片付けられませんでした: {e}");
        }
    }
    let (initial, load_notice) = read_initial_memo(&save_dir)?;

    let handle = app.handle().clone();
    let saver = Saver::start(save_dir, initial, move |event| {
        let message = match event {
            SaveEvent::Failed(m) => Some(m),
            SaveEvent::Recovered => None,
        };
        let _ = handle.emit_to(
            window::MEMO,
            "save-error",
            serde_json::json!({ "message": message }),
        );
    });

    app.manage(AppState {
        config_dir,
        default_save_dir,
        settings: Mutex::new(settings.clone()),
        autostart: Default::default(),
        saver,
        visibility: Mutex::new(Visibility::Shown),
        hotkey: Mutex::new(HotkeyStatus {
            hotkey: settings.hotkey.clone(),
            registered: false,
        }),
        load_notice: Mutex::new(load_notice),
        deferred_save: Default::default(),
        settings_write: Mutex::new(()),
        fullscreen: AtomicBool::new(false),
        fullscreen_gen: AtomicU64::new(0),
        settings_reveal: Default::default(),
        shortcuts_reveal: Default::default(),
        window_open: Mutex::new(()),
        vim: Default::default(),
    });

    let handle = app.handle();
    window::build_from_config(handle, window::MEMO)?;
    window::place_at_startup(handle, settings.window_size);
    if let Some(w) = window::memo(handle) {
        w.show()?;
        let _ = w.set_always_on_top(settings.always_on_top);
        let _ = w.set_focus();
    }
    shortcut::register(handle, &settings.hotkey);
    tray::create(handle, settings.always_on_top)?;

    // 自動起動の設定を OS に合わせる。Windows ではレジストリを読み書きするので、
    // 起動の流れを待たせないよう別スレッドで行う（詳細設計 3.4・8.1）。
    // 欲しい値は、鍵を取ったあとに今の設定から読む（起動の直後に設定を変えられても食い違わない）
    let bg = handle.clone();
    std::thread::spawn(move || sync_autostart(&bg));

    perf::record(perf::names::STARTUP_SETUP, perf::since_start());
    Ok(())
}

/// 自動起動の設定を OS に合わせる（起動時と `update_settings` が使う）。
pub(crate) fn sync_autostart<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    let state = app.state::<AppState>();
    let r = state.autostart.sync(&*app.autolaunch(), || {
        crate::state::lock(&state.settings).autostart
    });
    if let Err(e) = r {
        eprintln!("pin-memo: 自動起動を合わせられませんでした: {e}");
    }
}

macro_rules! handlers {
    ($($extra:path),*) => {
        tauri::generate_handler![
            commands::load_memo,
            commands::save_memo,
            commands::get_settings,
            commands::update_settings,
            commands::choose_save_dir,
            commands::open_settings,
            commands::hotkey_status,
            commands::flush_done,
            commands::perf_mark,
            commands::get_always_on_top,
            commands::toggle_always_on_top,
            commands::toggle_fullscreen,
            commands::open_shortcuts,
            commands::shortcuts_ready,
            commands::hide_memo,
            commands::step_setting,
            commands::set_shortcut,
            commands::reset_shortcuts,
            commands::settings_ready,
            commands::vim_config,
            commands::reload_vimrc,
            commands::choose_vimrc,
            commands::reset_vimrc_path,
            $($extra),*
        ]
    };
}

pub fn run() {
    perf::mark_start();
    let builder = tauri::Builder::default()
        // single-instance は最初に登録する（2 つ目の起動は、今のメモを出して終わる）
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            window::show(app);
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        window::on_hotkey(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_dialog::init())
        .setup(setup)
        .on_window_event(window::on_window_event);

    #[cfg(feature = "e2e")]
    let builder = builder.invoke_handler(handlers![
        e2e::e2e_toggle_visibility,
        e2e::e2e_window_state,
        e2e::e2e_disk_state,
        e2e::e2e_set_size,
        e2e::e2e_settings_visible,
        e2e::e2e_close_settings
    ]);
    #[cfg(not(feature = "e2e"))]
    let builder = builder.invoke_handler(handlers![]);

    builder
        .build(tauri::generate_context!())
        .expect("pin-memo の起動に失敗しました")
        .run(|app, event| {
            if let RunEvent::ExitRequested { api, code, .. } = event {
                // 終了の手順（quit.rs）を通っていない終わり方は、保存してから終わる
                let state = app.state::<AppState>();
                if code.is_none() && !state.saver.is_done() {
                    api.prevent_exit();
                    quit::request(app);
                }
            }
        });
}

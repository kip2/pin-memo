//! アプリの状態（`AppState`）と、設定・メモの置き場所。

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};

use pin_memo_core::settings::Settings;
use pin_memo_core::visibility::Visibility;

use crate::autostart::AutostartLock;
use crate::saver::Saver;
use crate::shortcut::HotkeyStatus;

pub struct AppState {
    /// `settings.json` のあるフォルダ（保存先を変えても動かさない）
    pub config_dir: PathBuf,
    /// メモの既定の保存先（アプリのデータフォルダ）
    pub default_save_dir: PathBuf,
    pub settings: Mutex<Settings>,
    /// 自動起動の OS への読み書きを 1 本ずつにする（起動時の反映と `update_settings` の競合を防ぐ）
    pub autostart: AutostartLock,
    pub saver: Saver,
    pub visibility: Mutex<Visibility>,
    pub hotkey: Mutex<HotkeyStatus>,
    /// 起動時に読めなかったメモを退避したときの知らせ（`load_memo` で渡す）
    pub load_notice: Mutex<Option<String>>,
    /// 大きさの保存の間引き（最後の変更だけを保存する）
    pub resize_gen: AtomicU64,
    /// 設定ウィンドウを見せたかどうかと世代（隠して作ったウィンドウを一度だけ見せる。Q-029）
    pub settings_reveal: Mutex<crate::window::SettingsReveal>,
}

pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl AppState {
    pub fn settings_path(&self) -> PathBuf {
        self.config_dir.join("settings.json")
    }

    pub fn next_resize_gen(&self) -> u64 {
        self.resize_gen.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub fn resize_gen(&self) -> u64 {
        self.resize_gen.load(Ordering::SeqCst)
    }

    /// 設定を書く。失敗しても動き続ける（次の変更で書き直す）。
    pub fn persist_settings(&self, settings: &Settings) {
        if let Err(e) = pin_memo_core::storage::save_settings(&self.settings_path(), settings) {
            eprintln!("pin-memo: 設定を保存できませんでした: {e}");
        }
    }
}

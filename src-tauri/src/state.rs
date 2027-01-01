//! アプリの状態（`AppState`）と、設定・メモの置き場所。

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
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
    /// 設定の保存の間引き（大きさ・押しっぱなしのキーの変更は、最後の変更だけを少し後で書く）
    pub deferred_save: DeferredSave,
    /// 設定の書き込みを 1 本ずつにする（古い値で新しい値を上書きしないため）
    pub settings_write: Mutex<()>,
    /// メモが全画面か（自分の印。全画面の間は大きさを覚えない。Q-028・Q-030）
    pub fullscreen: AtomicBool,
    /// 全画面の切り替えの世代（OS の操作で解けたかを確かめるスレッドが、古い確認を捨てるため）
    pub fullscreen_gen: AtomicU64,
    /// 設定ウィンドウをいつ見せるか（世代と、見せたか。Q-029）
    pub settings_reveal: Mutex<crate::window::WindowReveal>,
    /// ショートカットキーのウィンドウをいつ見せるか（世代と、見せたか。Q-030）
    pub shortcuts_reveal: Mutex<crate::window::WindowReveal>,
    /// 設定・ショートカットキーのウィンドウを開く処理を 1 本ずつにする（速い 2 回押しで 2 つ作らない）
    pub window_open: Mutex<()>,
    /// 最後に読んだ vimrc（Vim モード。Q-036）
    pub vim: Mutex<crate::vim::VimCache>,
}

/// 保存の間引き。変えるたびに世代を進め、最後の世代のスレッドだけが書く。
/// 書いていない変更があるかの印も持ち、終了時に必ず書けるようにする。
#[derive(Debug, Default)]
pub struct DeferredSave {
    gen: AtomicU64,
    dirty: AtomicBool,
}

impl DeferredSave {
    /// 変更を記録し、この変更の世代を返す。
    pub fn mark(&self) -> u64 {
        self.dirty.store(true, Ordering::SeqCst);
        self.gen.fetch_add(1, Ordering::SeqCst) + 1
    }

    /// `gen` が最後の変更か（間引きのスレッドが書いてよいか）。
    pub fn is_latest(&self, gen: u64) -> bool {
        self.gen.load(Ordering::SeqCst) == gen
    }

    /// 書いていない変更があれば印を下ろして `true`。
    fn take_dirty(&self) -> bool {
        self.dirty.swap(false, Ordering::SeqCst)
    }

    fn is_dirty(&self) -> bool {
        self.dirty.load(Ordering::SeqCst)
    }
}

pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl AppState {
    pub fn settings_path(&self) -> PathBuf {
        self.config_dir.join("settings.json")
    }

    /// 今の設定を書く。失敗しても動き続ける（次の変更で書き直す）。
    ///
    /// 書く直前に今の値を取るので、書き込みが重なっても古い値が後に残らない。
    /// 間引き中の変更もここで一緒に書く。
    pub fn persist_settings(&self) {
        let _write = lock(&self.settings_write);
        self.deferred_save.take_dirty();
        let settings: Settings = lock(&self.settings).clone();
        if let Err(e) = pin_memo_core::storage::save_settings(&self.settings_path(), &settings) {
            eprintln!("pin-memo: 設定を保存できませんでした: {e}");
        }
    }

    /// 間引きで書いていない変更があれば書く（終了時）。
    pub fn persist_pending_settings(&self) {
        if self.deferred_save.is_dirty() {
            self.persist_settings();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deferred_save_writes_only_the_latest_change() {
        let d = DeferredSave::default();
        assert!(!d.is_dirty());
        let a = d.mark();
        let b = d.mark();
        assert!(!d.is_latest(a));
        assert!(d.is_latest(b));
        assert!(d.take_dirty());
        assert!(!d.take_dirty());
    }
}

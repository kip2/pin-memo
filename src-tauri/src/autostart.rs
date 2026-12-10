//! 自動起動の設定を OS に合わせる（詳細設計 3.4・8.1）。
//!
//! 起動時の反映（別スレッド）と `update_settings` の切り替えが同時に走ると、OS と設定が
//! 食い違うことがある（起動時の値で `enable` したあとに、設定ではオフにされている、など）。
//! そこで OS への読み書きを 1 つの鍵（[`AutostartLock`]）で囲み、欲しい値（設定の `autostart`）は
//! 鍵を取ったあとに読む。Tauri には依存しない（OS への読み書きは [`Launcher`] で渡す）ので、
//! このモジュールだけでテストできる。

use std::sync::Mutex;

/// OS の自動起動の読み書き。
pub trait Launcher {
    fn is_enabled(&self) -> Result<bool, String>;
    fn enable(&self) -> Result<(), String>;
    fn disable(&self) -> Result<(), String>;
}

impl Launcher for tauri_plugin_autostart::AutoLaunchManager {
    fn is_enabled(&self) -> Result<bool, String> {
        tauri_plugin_autostart::AutoLaunchManager::is_enabled(self).map_err(|e| e.to_string())
    }
    fn enable(&self) -> Result<(), String> {
        tauri_plugin_autostart::AutoLaunchManager::enable(self).map_err(|e| e.to_string())
    }
    fn disable(&self) -> Result<(), String> {
        tauri_plugin_autostart::AutoLaunchManager::disable(self).map_err(|e| e.to_string())
    }
}

/// 自動起動の OS への読み書きを 1 本ずつにする鍵（`AppState` に置く）。
#[derive(Default)]
pub struct AutostartLock(Mutex<()>);

impl AutostartLock {
    /// 鍵を取ってから `want`（今の設定）を読み、OS が違えば切り替える。
    ///
    /// OS の状態を読めなかったときは、欲しい値に切り替えてみる。
    pub fn sync(
        &self,
        launcher: &impl Launcher,
        want: impl FnOnce() -> bool,
    ) -> Result<(), String> {
        let _g = self.0.lock().unwrap_or_else(|e| e.into_inner());
        let want = want();
        match launcher.is_enabled() {
            Ok(now) if now == want => Ok(()),
            _ if want => launcher.enable(),
            _ => launcher.disable(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::sync::Arc;
    use std::thread;
    use std::time::Duration;

    /// OS の代わり。`gate` があれば、最初の `is_enabled` で止まって合図を待つ。
    struct FakeOs {
        enabled: Mutex<Result<bool, String>>,
        writes: Mutex<Vec<bool>>,
        gate: Mutex<Option<(mpsc::Sender<()>, mpsc::Receiver<()>)>>,
    }

    impl FakeOs {
        fn new(enabled: Result<bool, String>) -> FakeOs {
            FakeOs {
                enabled: Mutex::new(enabled),
                writes: Mutex::new(Vec::new()),
                gate: Mutex::new(None),
            }
        }
        fn set(&self, v: bool) -> Result<(), String> {
            *self.enabled.lock().unwrap() = Ok(v);
            self.writes.lock().unwrap().push(v);
            Ok(())
        }
        fn state(&self) -> bool {
            self.enabled.lock().unwrap().clone().unwrap()
        }
    }

    impl Launcher for FakeOs {
        fn is_enabled(&self) -> Result<bool, String> {
            let now = self.enabled.lock().unwrap().clone();
            if let Some((entered, go)) = self.gate.lock().unwrap().take() {
                entered.send(()).unwrap();
                go.recv().unwrap();
            }
            now
        }
        fn enable(&self) -> Result<(), String> {
            self.set(true)
        }
        fn disable(&self) -> Result<(), String> {
            self.set(false)
        }
    }

    #[test]
    fn switches_only_when_os_differs() {
        let lock = AutostartLock::default();
        let os = FakeOs::new(Ok(false));
        lock.sync(&os, || false).unwrap();
        assert!(os.writes.lock().unwrap().is_empty());
        lock.sync(&os, || true).unwrap();
        assert!(os.state());
        assert_eq!(*os.writes.lock().unwrap(), vec![true]);
    }

    #[test]
    fn unreadable_os_state_still_applies_wanted_value() {
        let lock = AutostartLock::default();
        let os = FakeOs::new(Err("読めない".into()));
        lock.sync(&os, || false).unwrap();
        assert!(!os.state());
    }

    /// レビューで挙がった並び: 起動時の反映が OS を読んだあと、`enable` の前に、
    /// 設定でオフにされる。鍵があれば、オフの切り替えは起動時の反映が終わるのを待ち、
    /// そのあと今の設定（オフ）で合わせ直すので、OS は設定と同じになる。
    #[test]
    fn startup_sync_and_settings_change_do_not_leave_os_out_of_sync() {
        let lock = Arc::new(AutostartLock::default());
        let os = Arc::new(FakeOs::new(Ok(false)));
        let setting = Arc::new(Mutex::new(true));
        let (entered_tx, entered_rx) = mpsc::channel();
        let (go_tx, go_rx) = mpsc::channel();
        *os.gate.lock().unwrap() = Some((entered_tx, go_rx));

        // 起動時の反映（設定はオン、OS はオフ）
        let startup = {
            let (lock, os, setting) = (lock.clone(), os.clone(), setting.clone());
            thread::spawn(move || lock.sync(&*os, || *setting.lock().unwrap()))
        };
        entered_rx.recv().unwrap();

        // 起動時の反映が OS を読んだところで、設定をオフにする（update_settings）
        *setting.lock().unwrap() = false;
        let update = {
            let (lock, os, setting) = (lock.clone(), os.clone(), setting.clone());
            thread::spawn(move || lock.sync(&*os, || *setting.lock().unwrap()))
        };
        // 鍵がなければ、ここで切り替えが先に走ってしまう
        thread::sleep(Duration::from_millis(50));
        go_tx.send(()).unwrap();

        startup.join().unwrap().unwrap();
        update.join().unwrap().unwrap();
        assert_eq!(os.state(), *setting.lock().unwrap());
        assert!(!os.state());
    }
}

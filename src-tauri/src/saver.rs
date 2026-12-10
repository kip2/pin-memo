//! 書き込みを 1 本ずつ流す（詳細設計 2.2・3.2）。
//!
//! core の `AutoSave` を `Mutex` で持ち、専用のスレッドが `start_write` → `write_memo` →
//! `finish_write` を繰り返す。Tauri には依存しない（知らせは `notify` の関数で外へ出す）ので、
//! このモジュールだけでテストできる。

use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};

use pin_memo_core::autosave::{AutoSave, FinishOutcome, Phase};
use pin_memo_core::storage;

use crate::perf;

/// 書き込みに失敗したあと、次の要求がなくても書き直すまでの時間（詳細設計 6 章）。
pub const RETRY_DELAY: Duration = Duration::from_secs(5);

/// 画面へ出す知らせ（`save-error`）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SaveEvent {
    /// 書き込みに失敗した
    Failed(String),
    /// 失敗のあと書けた
    Recovered,
}

type Notify = Box<dyn Fn(SaveEvent) + Send + Sync>;

struct Inner {
    auto: AutoSave,
    /// 失敗のあと、この時刻までは書き直さない（新しい要求が来たら消す）
    retry_at: Option<Instant>,
    failing: bool,
    shutdown: bool,
}

struct Shared {
    state: Mutex<Inner>,
    cv: Condvar,
    notify: Notify,
    retry_delay: Duration,
}

impl Shared {
    fn lock(&self) -> MutexGuard<'_, Inner> {
        // 書き込みのスレッドが落ちても、中身（メモ）は捨てずに使い続ける
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// 自動保存の書き込み役。
pub struct Saver {
    shared: Arc<Shared>,
    worker: Option<thread::JoinHandle<()>>,
}

impl Saver {
    /// 書き込みのスレッドを始める。`initial` はディスクにある中身。
    pub fn start(
        target: PathBuf,
        initial: String,
        notify: impl Fn(SaveEvent) + Send + Sync + 'static,
    ) -> Saver {
        Saver::with_retry_delay(target, initial, notify, RETRY_DELAY)
    }

    pub fn with_retry_delay(
        target: PathBuf,
        initial: String,
        notify: impl Fn(SaveEvent) + Send + Sync + 'static,
        retry_delay: Duration,
    ) -> Saver {
        let shared = Arc::new(Shared {
            state: Mutex::new(Inner {
                auto: AutoSave::new(target, initial),
                retry_at: None,
                failing: false,
                shutdown: false,
            }),
            cv: Condvar::new(),
            notify: Box::new(notify),
            retry_delay,
        });
        let worker = {
            let shared = Arc::clone(&shared);
            thread::Builder::new()
                .name("pin-memo-saver".into())
                .spawn(move || worker_loop(&shared))
                .expect("保存のスレッドを始められません")
        };
        Saver {
            shared,
            worker: Some(worker),
        }
    }

    /// 保存の要求（`save_memo`）。失敗の待ち時間は消して、すぐ書く。
    ///
    /// IPC で受け取った `String` から `Arc<str>` への変換（本文の複製 1 回）は、ロックを取る前に
    /// 済ませる。ロックの中で行うと、大きなメモの間、保存のスレッドや `load_memo` を待たせる（詳細設計 8.1）。
    pub fn submit(&self, text: String) -> bool {
        let text: Arc<str> = text.into();
        let mut g = self.shared.lock();
        let accepted = g.auto.submit(text);
        g.retry_at = None;
        drop(g);
        self.shared.cv.notify_all();
        accepted
    }

    /// 保存先を変える（`choose_save_dir`）。新しい場所に最新の中身を書く。
    pub fn change_dir(&self, dir: PathBuf) -> bool {
        let mut g = self.shared.lock();
        let changed = g.auto.change_dir(dir);
        g.retry_at = None;
        drop(g);
        self.shared.cv.notify_all();
        changed
    }

    /// 受け取った最新の中身（画面を読み直したときに渡す）。複製せずに共有する。
    pub fn latest(&self) -> Arc<str> {
        self.shared.lock().auto.latest_shared()
    }

    pub fn target(&self) -> PathBuf {
        self.shared.lock().auto.target().to_path_buf()
    }

    pub fn phase(&self) -> Phase {
        self.shared.lock().auto.phase()
    }

    pub fn is_done(&self) -> bool {
        self.phase() == Phase::Done
    }

    /// 書くものも書き込み中もないか（テストと E2E のコマンドが使う）。
    #[cfg_attr(not(any(test, feature = "e2e")), allow(dead_code))]
    pub fn is_idle(&self) -> bool {
        self.shared.lock().auto.is_idle()
    }

    /// 終了を求める。すでに終了の途中なら `false`。
    pub fn request_quit(&self) -> bool {
        let ok = self.shared.lock().auto.request_quit();
        self.shared.cv.notify_all();
        ok
    }

    /// 画面が保存を送り終えた（`flush_done`）、または待ちきれずに先へ進む。
    pub fn flush_received(&self) -> bool {
        let ok = self.shared.lock().auto.flush_received();
        self.shared.cv.notify_all();
        ok
    }

    /// 画面の Flush を最大 `timeout` 待つ。来なければ先へ進む。画面が応えたら `true`。
    pub fn wait_flush(&self, timeout: Duration) -> bool {
        let deadline = Instant::now() + timeout;
        let mut g = self.shared.lock();
        while g.auto.phase() == (Phase::Quitting { flushed: false }) {
            let now = Instant::now();
            if now >= deadline {
                g.auto.flush_received();
                return false;
            }
            g = self
                .shared
                .cv
                .wait_timeout(g, deadline - now)
                .unwrap_or_else(|e| e.into_inner())
                .0;
        }
        true
    }

    /// 書き終えるのを最大 `timeout` 待ち、終わった印を付ける。書き終えたら `true`。
    ///
    /// 書き込みが失敗し続けると終わらないので上限を設ける（詳細設計 3.2）。上限を過ぎたら
    /// 書けていない中身があっても `false` を返す（呼び出し側はそれでも終了する）。
    pub fn finish_quit(&self, timeout: Duration) -> bool {
        let deadline = Instant::now() + timeout;
        let mut g = self.shared.lock();
        loop {
            if g.auto.mark_done() || g.auto.phase() == Phase::Done {
                return true;
            }
            // 失敗の待ち時間を飛ばして、すぐ書き直させる
            g.retry_at = None;
            self.shared.cv.notify_all();
            let now = Instant::now();
            if now >= deadline {
                return false;
            }
            g = self
                .shared
                .cv
                .wait_timeout(g, (deadline - now).min(Duration::from_millis(50)))
                .unwrap_or_else(|e| e.into_inner())
                .0;
        }
    }
}

impl Drop for Saver {
    fn drop(&mut self) {
        self.shared.lock().shutdown = true;
        self.shared.cv.notify_all();
        if let Some(w) = self.worker.take() {
            let _ = w.join();
        }
    }
}

fn write(dir: &Path, content: &str) -> Result<(), String> {
    storage::write_memo(dir, content).map_err(|e| e.to_string())
}

fn worker_loop(shared: &Shared) {
    loop {
        let job = {
            let mut g = shared.lock();
            loop {
                if g.shutdown {
                    return;
                }
                let waiting_retry = g.retry_at.filter(|t| *t > Instant::now());
                if waiting_retry.is_none() {
                    if let Some(job) = g.auto.start_write() {
                        break job;
                    }
                }
                g = match waiting_retry {
                    Some(t) => {
                        let d = t.saturating_duration_since(Instant::now());
                        shared
                            .cv
                            .wait_timeout(g, d)
                            .unwrap_or_else(|e| e.into_inner())
                            .0
                    }
                    None => shared.cv.wait(g).unwrap_or_else(|e| e.into_inner()),
                };
            }
        };

        let began = Instant::now();
        let result = write(&job.dir, &job.content);
        perf::record(perf::names::SAVE_WRITE, began.elapsed());

        let event = {
            let mut g = shared.lock();
            match g.auto.finish_write(job.id, result) {
                FinishOutcome::Saved => {
                    let was_failing = std::mem::replace(&mut g.failing, false);
                    g.retry_at = None;
                    was_failing.then_some(SaveEvent::Recovered)
                }
                FinishOutcome::Failed { message } => {
                    eprintln!("pin-memo: メモを保存できませんでした: {message}");
                    g.failing = true;
                    g.retry_at = Some(Instant::now() + shared.retry_delay);
                    Some(SaveEvent::Failed(message))
                }
                FinishOutcome::Stale => None,
            }
        };
        shared.cv.notify_all();
        if let Some(e) = event {
            (shared.notify)(e);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::mpsc;

    fn wait_until(mut f: impl FnMut() -> bool) {
        let deadline = Instant::now() + Duration::from_secs(5);
        while !f() {
            assert!(Instant::now() < deadline, "時間切れ");
            thread::sleep(Duration::from_millis(5));
        }
    }

    #[test]
    fn submit_writes_latest() {
        let dir = tempfile::tempdir().unwrap();
        let s = Saver::start(dir.path().to_path_buf(), String::new(), |_| {});
        s.submit("a".into());
        s.submit("ab".into());
        wait_until(|| s.is_idle());
        assert_eq!(storage::read_memo(dir.path()).unwrap(), "ab");
    }

    #[test]
    fn change_dir_writes_latest_to_new_place() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        let s = Saver::start(a.path().to_path_buf(), "前".into(), |_| {});
        assert!(s.change_dir(b.path().to_path_buf()));
        wait_until(|| s.is_idle());
        assert_eq!(storage::read_memo(b.path()).unwrap(), "前");
        assert_eq!(s.target(), b.path());
    }

    #[test]
    fn quit_flushes_then_done() {
        let dir = tempfile::tempdir().unwrap();
        let s = Saver::start(dir.path().to_path_buf(), String::new(), |_| {});
        assert!(s.request_quit());
        assert!(!s.request_quit());
        // 画面が Flush で最後の中身を送り、flush_done を返す
        s.submit("最後".into());
        assert!(s.flush_received());
        assert!(s.wait_flush(Duration::from_millis(10)));
        assert!(s.finish_quit(Duration::from_secs(5)));
        assert!(s.is_done());
        assert_eq!(storage::read_memo(dir.path()).unwrap(), "最後");
        // 終わったあとの要求は受け付けない
        assert!(!s.submit("遅い".into()));
    }

    #[test]
    fn quit_without_frontend_times_out_and_saves_latest() {
        let dir = tempfile::tempdir().unwrap();
        let s = Saver::start(dir.path().to_path_buf(), String::new(), |_| {});
        s.submit("受け取り済み".into());
        s.request_quit();
        assert!(!s.wait_flush(Duration::from_millis(20)));
        assert!(s.finish_quit(Duration::from_secs(5)));
        assert_eq!(storage::read_memo(dir.path()).unwrap(), "受け取り済み");
    }

    #[test]
    fn failure_is_reported_retried_and_recovered() {
        let dir = tempfile::tempdir().unwrap();
        // 保存先がファイルなので、フォルダを作れず書き込みに失敗する
        let blocker = dir.path().join("blocker");
        fs::write(&blocker, "x").unwrap();
        let (tx, rx) = mpsc::channel();
        let tx = Mutex::new(tx);
        let s = Saver::with_retry_delay(
            blocker.clone(),
            String::new(),
            move |e| tx.lock().unwrap().send(e).unwrap(),
            Duration::from_millis(20),
        );
        s.submit("消さない".into());
        let first = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(matches!(first, SaveEvent::Failed(_)));
        // 書けるようにすると、次の再試行で書けて「直った」が届く
        fs::remove_file(&blocker).unwrap();
        loop {
            match rx.recv_timeout(Duration::from_secs(5)).unwrap() {
                SaveEvent::Recovered => break,
                SaveEvent::Failed(_) => {}
            }
        }
        assert_eq!(storage::read_memo(&blocker).unwrap(), "消さない");
    }

    #[test]
    fn finish_quit_gives_up_when_writes_keep_failing() {
        let dir = tempfile::tempdir().unwrap();
        let blocker = dir.path().join("blocker");
        fs::write(&blocker, "x").unwrap();
        let s = Saver::with_retry_delay(blocker, String::new(), |_| {}, Duration::from_millis(5));
        s.submit("書けない".into());
        s.request_quit();
        s.flush_received();
        assert!(!s.finish_quit(Duration::from_millis(100)));
        assert!(!s.is_done());
    }
}

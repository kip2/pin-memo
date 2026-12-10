//! 自動保存の状態の移り変わり（F-005、F-006）。
//!
//! `spec/AutoSave.tla` と同じ動作を、同じ名前で持つ（詳細設計 3.2 の対応表）。
//!
//! | TLA+ | ここ |
//! |---|---|
//! | `TimerFire`・`Hide` の `Submit` | [`AutoSave::submit`] |
//! | `StartWrite` | [`AutoSave::start_write`] |
//! | `FinishWrite` | [`AutoSave::finish_write`] |
//! | `ChangeDir(p)` | [`AutoSave::change_dir`] |
//! | `RequestQuit` | [`AutoSave::request_quit`] |
//! | `Flush` | [`AutoSave::submit`] ＋ [`AutoSave::flush_received`] |
//! | `QuitDone` | [`AutoSave::can_quit`] ＋ [`AutoSave::mark_done`] |
//!
//! 書き込みそのもの（ディスクに触ること）はしない。接続層が [`WriteJob`] を受け取って書き、
//! 結果を [`AutoSave::finish_write`] で返す。
//!
//! 本文は `Arc<str>` で持ち、`pending`・`latest`・`writing` で同じ本文を共有する。
//! core の中では本文を複製しない（詳細設計 8.1）。接続層が IPC で受け取った `String` を
//! `Arc<str>` にするときの 1 回は残る（`Saver::submit` が、ロックを取る前に行う）。

use std::path::{Path, PathBuf};
use std::sync::Arc;

/// 書き込みの仕事。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WriteJob {
    /// 書き込みごとの番号（古い結果の取り違えを防ぐ）
    pub id: u64,
    /// 書く中身（`latest` と共有する）
    pub content: Arc<str>,
    /// 書く先のフォルダ
    pub dir: PathBuf,
}

/// 終了の進み具合。TLA+ の `phase` との対応は詳細設計 3.2。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    /// 動いている（`"running"`）
    Running,
    /// 終了を求めた。`flushed` が偽なら画面の保存を待っている（`"flushing"`）、
    /// 真なら残りを書き終えるのを待っている（`"quitting"`）
    Quitting { flushed: bool },
    /// 終わった（`"done"`）
    Done,
}

/// 書き込みの結果を受け取ったあとの状態。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FinishOutcome {
    /// 書けた
    Saved,
    /// 失敗した。中身は捨てずに次に書き直す
    Failed { message: String },
    /// 今の書き込みの結果ではない（無視した）
    Stale,
}

/// 自動保存の状態。
#[derive(Debug, Clone)]
pub struct AutoSave {
    pending: Option<Arc<str>>,
    writing: Option<WriteJob>,
    latest: Arc<str>,
    target: PathBuf,
    phase: Phase,
    next_id: u64,
    last_error: Option<String>,
}

impl AutoSave {
    /// 起動時の状態。`initial` は読み込んだメモ（ディスクにある中身）。
    pub fn new(target: impl Into<PathBuf>, initial: impl Into<Arc<str>>) -> AutoSave {
        AutoSave {
            pending: None,
            writing: None,
            latest: initial.into(),
            target: target.into(),
            phase: Phase::Running,
            next_id: 1,
            last_error: None,
        }
    }

    /// 保存の要求を受け取る（前の要求は置き換える）。終わったあとは受け付けず `false`。
    ///
    /// 仕様では `Flush` のあとに画面は送らない。実装では、接続層が待ちきれずに先へ進んだあと
    /// 遅れて届いた要求も、終わる前なら受け付ける（より新しい中身なので、受け付けて困ることはない）。
    pub fn submit(&mut self, content: impl Into<Arc<str>>) -> bool {
        if self.phase == Phase::Done {
            return false;
        }
        let content = content.into();
        self.latest = Arc::clone(&content);
        self.pending = Some(content);
        true
    }

    /// 書き込みを 1 本だけ始める。書き込み中、または書くものがなければ `None`。
    pub fn start_write(&mut self) -> Option<WriteJob> {
        if self.writing.is_some() {
            return None;
        }
        let content = self.pending.take()?;
        let job = WriteJob {
            id: self.next_id,
            content,
            dir: self.target.clone(),
        };
        self.next_id += 1;
        self.writing = Some(job.clone());
        Some(job)
    }

    /// 書き込みの結果を受け取る。
    ///
    /// 失敗したときは、新しい要求がなければその中身を要求に戻す（捨てない）。
    /// 古い保存先への書き込みが失敗したときは、新しい保存先へは `change_dir` で積んだ要求が書くので戻さない。
    pub fn finish_write(&mut self, id: u64, result: Result<(), String>) -> FinishOutcome {
        let Some(job) = self.writing.take_if(|job| job.id == id) else {
            return FinishOutcome::Stale;
        };
        match result {
            Ok(()) => {
                self.last_error = None;
                FinishOutcome::Saved
            }
            Err(message) => {
                if self.pending.is_none() && job.dir == self.target {
                    self.pending = Some(job.content);
                }
                self.last_error = Some(message.clone());
                FinishOutcome::Failed { message }
            }
        }
    }

    /// 保存先を変える。新しい場所に最新の中身を書く要求を積む。
    /// 書き込み中の仕事は古い保存先にそのまま書き終える。動いている間だけ受け付ける。
    pub fn change_dir(&mut self, dir: impl Into<PathBuf>) -> bool {
        let dir = dir.into();
        if self.phase != Phase::Running || dir == self.target {
            return false;
        }
        self.target = dir;
        if self.pending.is_none() {
            self.pending = Some(Arc::clone(&self.latest));
        }
        true
    }

    /// 終了を求める（このあと接続層は画面に `flush-request` を出す）。
    pub fn request_quit(&mut self) -> bool {
        if self.phase != Phase::Running {
            return false;
        }
        self.phase = Phase::Quitting { flushed: false };
        true
    }

    /// 画面が保存を送り終えた（`flush_done`）、または待ちきれずに先へ進む。
    pub fn flush_received(&mut self) -> bool {
        if self.phase != (Phase::Quitting { flushed: false }) {
            return false;
        }
        self.phase = Phase::Quitting { flushed: true };
        true
    }

    /// 終わってよいか（画面の保存を受け取り、書くものも書き込み中もない）。
    pub fn can_quit(&self) -> bool {
        self.phase == (Phase::Quitting { flushed: true }) && self.is_idle()
    }

    /// 終わった印を付ける。`can_quit` が偽なら何もしない。
    pub fn mark_done(&mut self) -> bool {
        if !self.can_quit() {
            return false;
        }
        self.phase = Phase::Done;
        true
    }

    /// 書くものも書き込み中もないか。
    pub fn is_idle(&self) -> bool {
        self.pending.is_none() && self.writing.is_none()
    }

    pub fn pending(&self) -> Option<&str> {
        self.pending.as_deref()
    }

    pub fn writing(&self) -> Option<&WriteJob> {
        self.writing.as_ref()
    }

    pub fn latest(&self) -> &str {
        &self.latest
    }

    /// 受け取った最新の中身を、複製せずに共有して渡す。
    pub fn latest_shared(&self) -> Arc<str> {
        Arc::clone(&self.latest)
    }

    pub fn target(&self) -> &Path {
        &self.target
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    /// 最後の書き込みの失敗（次に書けたら消える）。
    pub fn last_error(&self) -> Option<&str> {
        self.last_error.as_deref()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn saver() -> AutoSave {
        AutoSave::new("/a", "")
    }

    #[test]
    fn new_is_idle_and_running() {
        let s = AutoSave::new("/a", "hello");
        assert!(s.is_idle());
        assert_eq!(s.latest(), "hello");
        assert_eq!(s.phase(), Phase::Running);
        assert_eq!(s.target(), Path::new("/a"));
        assert!(!s.can_quit());
    }

    #[test]
    fn latest_submit_wins_before_write() {
        let mut s = saver();
        s.submit("a");
        s.submit("ab");
        let job = s.start_write().unwrap();
        assert_eq!(&*job.content, "ab");
        assert_eq!(job.dir, Path::new("/a"));
        assert!(s.pending().is_none());
    }

    #[test]
    fn only_one_write_at_a_time() {
        let mut s = saver();
        s.submit("a");
        let first = s.start_write().unwrap();
        s.submit("b");
        assert!(s.start_write().is_none(), "書き込み中は 2 本目を始めない");
        assert_eq!(s.finish_write(first.id, Ok(())), FinishOutcome::Saved);
        let second = s.start_write().unwrap();
        assert_eq!(&*second.content, "b");
        assert_ne!(first.id, second.id);
    }

    #[test]
    fn nothing_to_write() {
        let mut s = saver();
        assert!(s.start_write().is_none());
    }

    #[test]
    fn stale_finish_is_ignored() {
        let mut s = saver();
        s.submit("a");
        let job = s.start_write().unwrap();
        assert_eq!(s.finish_write(job.id + 1, Ok(())), FinishOutcome::Stale);
        assert!(s.writing().is_some());
        assert_eq!(s.finish_write(job.id, Ok(())), FinishOutcome::Saved);
        assert_eq!(s.finish_write(job.id, Ok(())), FinishOutcome::Stale);
    }

    #[test]
    fn failure_keeps_content_for_retry() {
        let mut s = saver();
        s.submit("a");
        let job = s.start_write().unwrap();
        let out = s.finish_write(job.id, Err("読み取り専用".into()));
        assert_eq!(
            out,
            FinishOutcome::Failed {
                message: "読み取り専用".into()
            }
        );
        assert_eq!(s.pending(), Some("a"));
        assert_eq!(s.last_error(), Some("読み取り専用"));
        let retry = s.start_write().unwrap();
        assert_eq!(&*retry.content, "a");
        s.finish_write(retry.id, Ok(()));
        assert_eq!(s.last_error(), None);
    }

    #[test]
    fn failure_does_not_override_newer_request() {
        let mut s = saver();
        s.submit("a");
        let job = s.start_write().unwrap();
        s.submit("ab");
        s.finish_write(job.id, Err("x".into()));
        assert_eq!(s.pending(), Some("ab"));
    }

    #[test]
    fn change_dir_queues_latest() {
        let mut s = AutoSave::new("/a", "start");
        assert!(s.change_dir("/b"));
        let job = s.start_write().unwrap();
        assert_eq!(job.dir, Path::new("/b"));
        assert_eq!(&*job.content, "start");
    }

    #[test]
    fn change_dir_to_same_place_does_nothing() {
        let mut s = saver();
        assert!(!s.change_dir("/a"));
        assert!(s.is_idle());
    }

    #[test]
    fn change_dir_while_writing_finishes_old_then_writes_new() {
        let mut s = saver();
        s.submit("x");
        let old = s.start_write().unwrap();
        assert!(s.change_dir("/b"));
        assert_eq!(s.finish_write(old.id, Ok(())), FinishOutcome::Saved);
        let new = s.start_write().unwrap();
        assert_eq!((new.dir.as_path(), &*new.content), (Path::new("/b"), "x"));
    }

    #[test]
    fn failed_write_to_old_dir_is_not_requeued() {
        let mut s = saver();
        s.submit("x");
        let old = s.start_write().unwrap();
        s.change_dir("/b");
        let new = s.start_write();
        assert!(new.is_none(), "書き込み中");
        s.finish_write(old.id, Err("old gone".into()));
        let new = s.start_write().unwrap();
        assert_eq!(new.dir, Path::new("/b"));
        s.finish_write(new.id, Ok(()));
        assert!(s.is_idle());
    }

    #[test]
    fn quit_sequence() {
        let mut s = saver();
        assert!(!s.flush_received(), "終了を求める前は無視");
        assert!(s.request_quit());
        assert!(!s.request_quit());
        assert!(!s.change_dir("/b"), "終了中は保存先を変えない");
        assert!(!s.can_quit(), "画面の保存を待つ");
        assert!(s.submit("final"));
        assert!(s.flush_received());
        assert!(!s.flush_received());
        assert!(!s.can_quit(), "書くものが残っている");
        assert!(!s.mark_done());
        let job = s.start_write().unwrap();
        assert!(!s.can_quit(), "書き込み中");
        s.finish_write(job.id, Ok(()));
        assert!(s.can_quit());
        assert!(s.mark_done());
        assert_eq!(s.phase(), Phase::Done);
        assert!(!s.submit("late"), "終わったあとは受け付けない");
        assert_eq!(s.latest(), "final");
    }

    #[test]
    fn content_is_shared_not_copied() {
        let mut s = saver();
        s.submit(String::from("本文"));
        let job = s.start_write().unwrap();
        // latest・writing・仕事の 3 つが同じ本文を指す（複製していない）
        assert!(Arc::ptr_eq(&job.content, &s.latest_shared()));
        assert!(Arc::ptr_eq(&job.content, &s.writing().unwrap().content));
        s.finish_write(job.id, Err("x".into()));
        // 失敗して要求に戻しても、同じ本文のまま
        assert_eq!(s.pending().unwrap().as_ptr(), job.content.as_ptr());
    }

    #[test]
    fn late_submit_after_flush_is_still_saved() {
        let mut s = saver();
        s.request_quit();
        s.flush_received();
        assert!(s.submit("late"));
        assert!(!s.can_quit());
        let job = s.start_write().unwrap();
        s.finish_write(job.id, Ok(()));
        assert!(s.mark_done());
    }
}

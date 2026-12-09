//! 時間の記録（詳細設計 8.2）。
//!
//! 環境変数 `PIN_MEMO_PERF=1` で起動したときだけ、設定のフォルダの `perf.log` に 1 行ずつ書く。
//! オフのとき（ふだん）は、どの関数も有効かを見るだけで何もしない。Tauri には依存しない。
//!
//! 1 行の形: `<UNIX 時刻（ミリ秒）>\t<名前>\t<ミリ秒>`

use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// 計測を有効にする環境変数。
pub const ENV: &str = "PIN_MEMO_PERF";
/// 記録のファイル名（設定のフォルダに置く）。
pub const LOG_FILE: &str = "perf.log";

/// 記録する名前（詳細設計 8.2 の表と同じ）。
pub mod names {
    /// 起動（`run` の始まり）から、setup が終わるまで
    pub const STARTUP_SETUP: &str = "startup.setup_ms";
    /// 起動から、画面が入力を受け付けるまで（`perf_mark("ready")`）
    pub const STARTUP_READY: &str = "startup.ready_ms";
    /// ホットキーを受けてから、出す処理（表示・最前面・フォーカス）が終わるまで
    pub const HOTKEY_SHOW: &str = "hotkey.show_ms";
    /// ホットキーを受けてから、隠す処理が終わるまで
    pub const HOTKEY_HIDE: &str = "hotkey.hide_ms";
    /// ホットキーを受けてから、出した画面が描かれるまで（`perf_mark("shown")`）
    pub const HOTKEY_PAINTED: &str = "hotkey.painted_ms";
    /// メモ 1 回の書き込み（一時ファイルに書いて置き換えるまで）
    pub const SAVE_WRITE: &str = "save.write_ms";
}

struct Recorder {
    file: Mutex<File>,
    /// 最後にホットキーを受けた時刻（`painted` の起点）
    hotkey_at: Mutex<Option<Instant>>,
}

static START: OnceLock<Instant> = OnceLock::new();
static RECORDER: OnceLock<Option<Recorder>> = OnceLock::new();

/// 起動の時刻を覚える（`run` の最初に呼ぶ）。
pub fn mark_start() {
    START.get_or_init(Instant::now);
}

/// 起動から今までの時間。
pub fn since_start() -> Duration {
    START.get_or_init(Instant::now).elapsed()
}

/// 環境変数の値が「有効」か。`1`・`true`・`on`（大文字小文字を問わない）を有効とみなす。
pub fn is_enabled_value(v: &str) -> bool {
    matches!(v.trim().to_ascii_lowercase().as_str(), "1" | "true" | "on")
}

/// 環境変数を見て、有効なら `dir/perf.log` を開く（1 度だけ。2 回目からは何もしない）。
pub fn init(dir: &Path) {
    RECORDER.get_or_init(|| {
        let on = std::env::var(ENV).is_ok_and(|v| is_enabled_value(&v));
        if !on {
            return None;
        }
        let _ = std::fs::create_dir_all(dir);
        match OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join(LOG_FILE))
        {
            Ok(file) => Some(Recorder {
                file: Mutex::new(file),
                hotkey_at: Mutex::new(None),
            }),
            Err(e) => {
                eprintln!("pin-memo: {LOG_FILE} を開けないので計測しません: {e}");
                None
            }
        }
    });
}

fn recorder() -> Option<&'static Recorder> {
    RECORDER.get().and_then(Option::as_ref)
}

/// 計測が有効か。
pub fn enabled() -> bool {
    recorder().is_some()
}

/// 1 行の形を作る。
pub fn format_line(unix_ms: u128, name: &str, d: Duration) -> String {
    format!("{unix_ms}\t{name}\t{:.3}\n", d.as_secs_f64() * 1000.0)
}

/// 時間を 1 行書く。無効なら何もしない。
pub fn record(name: &str, d: Duration) {
    let Some(r) = recorder() else { return };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|t| t.as_millis())
        .unwrap_or(0);
    let line = format_line(now, name, d);
    let mut f = r.file.lock().unwrap_or_else(|e| e.into_inner());
    let _ = f.write_all(line.as_bytes());
}

/// ホットキーを受けた時刻を覚える。
pub fn hotkey_pressed(at: Instant) {
    if let Some(r) = recorder() {
        *r.hotkey_at.lock().unwrap_or_else(|e| e.into_inner()) = Some(at);
    }
}

/// 覚えたホットキーの時刻から今までの時間（1 度だけ取り出せる）。
pub fn take_since_hotkey() -> Option<Duration> {
    let r = recorder()?;
    let at = r
        .hotkey_at
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()?;
    Some(at.elapsed())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enabled_values() {
        for v in ["1", "true", "TRUE", " on "] {
            assert!(is_enabled_value(v), "{v}");
        }
        for v in ["", "0", "false", "off", "yes"] {
            assert!(!is_enabled_value(v), "{v}");
        }
    }

    #[test]
    fn line_format() {
        let line = format_line(
            1_700_000_000_123,
            names::HOTKEY_SHOW,
            Duration::from_micros(4_250),
        );
        assert_eq!(line, "1700000000123\thotkey.show_ms\t4.250\n");
    }

    #[test]
    fn disabled_recorder_does_nothing() {
        // このテストのプロセスでは init していないので、どれも何もしない
        if RECORDER.get().is_none() {
            assert!(!enabled());
            record(names::SAVE_WRITE, Duration::from_millis(1));
            hotkey_pressed(Instant::now());
            assert_eq!(take_since_hotkey(), None);
        }
    }
}

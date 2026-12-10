//! メモと設定の読み書き。書き込みは原子的に行い、途中で落ちてもファイルを壊さない（F-005、非機能要件の可用性）。
//!
//! 詳細設計 4.1・6 章。

use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::settings::{LoadWarning, Settings};

/// メモのファイル名。
pub const MEMO_FILE: &str = "memo.txt";
/// 設定のファイル名。
pub const SETTINGS_FILE: &str = "settings.json";

/// 保存先のフォルダの中のメモのパス。
pub fn memo_path(dir: &Path) -> PathBuf {
    dir.join(MEMO_FILE)
}

fn temp_prefix(file_name: &str) -> String {
    format!(".{file_name}.tmp-")
}

fn unique_suffix() -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{}-{nanos:x}-{n}", std::process::id())
}

/// 原子的に書く。同じフォルダの一時ファイルに書いて `sync_all` し、`rename` で置き換える。
///
/// 失敗したら一時ファイルを消し、元のファイルはそのまま残る。
pub fn write_atomic(path: &Path, data: &[u8]) -> io::Result<()> {
    let dir = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "ファイル名がありません"))?;
    let tmp = dir.join(format!("{}{}", temp_prefix(name), unique_suffix()));
    let result = (|| {
        let mut f = OpenOptions::new().write(true).create_new(true).open(&tmp)?;
        f.write_all(data)?;
        f.sync_all()?;
        drop(f);
        // Windows でも std::fs::rename は既にあるファイルを置き換える（MOVEFILE_REPLACE_EXISTING）
        fs::rename(&tmp, path)?;
        sync_dir(dir);
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

#[cfg(unix)]
fn sync_dir(dir: &Path) {
    // 置き換えをディスクに残す。失敗しても中身は壊れないので無視する
    if let Ok(d) = fs::File::open(dir) {
        let _ = d.sync_all();
    }
}

#[cfg(not(unix))]
fn sync_dir(_dir: &Path) {}

/// メモを読めなかった理由。
#[derive(Debug)]
pub enum ReadMemoError {
    /// UTF-8 として読めない（空で始めると上書きしてしまうので、退避が要る）
    NotUtf8,
    /// そのほかの読み込みの失敗
    Io(io::Error),
}

impl std::fmt::Display for ReadMemoError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ReadMemoError::NotUtf8 => write!(f, "メモのファイルが UTF-8 ではありません"),
            ReadMemoError::Io(e) => write!(f, "メモを読めませんでした: {e}"),
        }
    }
}

impl std::error::Error for ReadMemoError {}

/// メモを読む。ファイルがなければ空。
pub fn read_memo(dir: &Path) -> Result<String, ReadMemoError> {
    match fs::read(memo_path(dir)) {
        Ok(bytes) => String::from_utf8(bytes).map_err(|_| ReadMemoError::NotUtf8),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(String::new()),
        Err(e) => Err(ReadMemoError::Io(e)),
    }
}

/// メモを書く（フォルダがなければ作る）。
pub fn write_memo(dir: &Path, text: &str) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    write_atomic(&memo_path(dir), text.as_bytes())
}

/// 読めないメモを `memo.txt.unreadable-<stamp>` に退避する。退避先を返す。
pub fn quarantine_unreadable_memo(dir: &Path, stamp: &str) -> io::Result<PathBuf> {
    let to = dir.join(format!("{MEMO_FILE}.unreadable-{stamp}"));
    fs::rename(memo_path(dir), &to)?;
    Ok(to)
}

/// 前に落ちたときに残った一時ファイル（`.memo.txt.tmp-*`）を消す。消した数を返す。
pub fn cleanup_stale_temp(dir: &Path) -> io::Result<usize> {
    let prefix = temp_prefix(MEMO_FILE);
    let mut removed = 0;
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(0),
        Err(e) => return Err(e),
    };
    for entry in entries {
        let entry = entry?;
        let is_temp = entry
            .file_name()
            .to_str()
            .is_some_and(|n| n.starts_with(&prefix));
        if is_temp && entry.file_type()?.is_file() {
            fs::remove_file(entry.path())?;
            removed += 1;
        }
    }
    Ok(removed)
}

/// 設定の読み込みの結果。
#[derive(Debug)]
pub struct LoadedSettings {
    pub settings: Settings,
    pub warnings: Vec<LoadWarning>,
    /// 壊れていたファイルを退避した先
    pub quarantined: Option<PathBuf>,
}

/// 設定を読む。なければ既定値。JSON として壊れていれば `settings.json.broken` に退避して既定値。
pub fn load_settings(path: &Path) -> LoadedSettings {
    let text = match fs::read(path) {
        Ok(bytes) => String::from_utf8_lossy(&bytes).into_owned(),
        Err(_) => {
            return LoadedSettings {
                settings: Settings::default(),
                warnings: Vec::new(),
                quarantined: None,
            }
        }
    };
    let (settings, warnings) = Settings::from_json_lenient(&text);
    let quarantined = if warnings.contains(&LoadWarning::NotAnObject) {
        let mut to = path.as_os_str().to_owned();
        to.push(".broken");
        let to = PathBuf::from(to);
        fs::rename(path, &to).ok().map(|_| to)
    } else {
        None
    };
    LoadedSettings {
        settings,
        warnings,
        quarantined,
    }
}

/// 設定を書く（フォルダがなければ作る）。
pub fn save_settings(path: &Path, settings: &Settings) -> io::Result<()> {
    if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
        fs::create_dir_all(parent)?;
    }
    write_atomic(path, settings.to_json().as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn temp_names_are_unique() {
        let a = unique_suffix();
        let b = unique_suffix();
        assert_ne!(a, b);
    }

    #[test]
    fn memo_path_joins_file_name() {
        assert_eq!(memo_path(Path::new("x")), Path::new("x").join("memo.txt"));
    }

    #[test]
    fn write_atomic_without_file_name_is_an_error() {
        let err = write_atomic(Path::new("/"), b"x").unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::InvalidInput);
    }

    #[test]
    fn error_display() {
        assert!(!ReadMemoError::NotUtf8.to_string().is_empty());
        let io = ReadMemoError::Io(io::Error::other("x"));
        assert!(io.to_string().contains('x'));
    }
}

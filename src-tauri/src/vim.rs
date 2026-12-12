//! Vim モード（実験。F-020〜F-023。詳細設計 9.3・9.8。Q-036）の接続層。
//!
//! vimrc のファイルを読み、core（`vimrc::parse`・`vim_keys::conflicts`）の結果を画面に渡す。
//! ファイルは見張らない。読むのは、Vim モードを入れたとき・起動して画面が求めたとき・
//! ファイルを選び直したとき・「読み直す」を押したときだけ（常駐の仕事を増やさない）。

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use pin_memo_core::settings::Settings;
use pin_memo_core::vim_keys::{self, Conflict};
use pin_memo_core::vimrc::{self, VimrcResult};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};

use crate::state::{lock, AppState};

/// 既定の vimrc のファイル名（設定フォルダの中）。
pub const DEFAULT_FILE: &str = "vimrc";

/// 最後に読んだ vimrc（読んだファイルと結果）。
#[derive(Debug, Default)]
pub struct VimCache {
    loaded: Option<Loaded>,
}

#[derive(Debug, Clone)]
struct Loaded {
    path: PathBuf,
    result: Option<VimrcResult>,
    error: Option<String>,
}

/// 画面に渡す Vim モードの状態（コマンド `vim_config` と知らせ `vim-config-changed`）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VimConfig {
    /// Vim モードを入れているか
    pub enabled: bool,
    /// 読む vimrc のパス
    pub path: String,
    /// 既定の場所（設定フォルダの vimrc）か
    pub default_path: bool,
    /// 読んだ結果。切っているとき・ファイルが無い・読めないときは `None`
    pub result: Option<VimrcResult>,
    /// 読めなかった理由（ファイルが無いときは `None`。知らせを出さない）
    pub error: Option<String>,
    /// メモのキーと Vim のキーのぶつかり（切っているときは空）
    pub conflicts: Vec<Conflict>,
}

/// 設定から vimrc のパスを決める。
pub fn vimrc_path(state: &AppState, settings: &Settings) -> PathBuf {
    settings
        .vimrc_path
        .as_ref()
        .map_or_else(|| state.config_dir.join(DEFAULT_FILE), PathBuf::from)
}

/// vimrc を読む。無ければ結果も知らせもなし。大きすぎる・読めなければ理由を返す。
pub fn read_vimrc(path: &Path) -> (Option<VimrcResult>, Option<String>) {
    match std::fs::metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return (None, None),
        Err(e) => return (None, Some(format!("vimrc を読めませんでした: {e}"))),
        Ok(m) if !m.is_file() => return (None, Some("vimrc がファイルではありません".into())),
        Ok(m) if m.len() > vimrc::MAX_BYTES as u64 => {
            return (
                None,
                Some(format!(
                    "vimrc が大きすぎます（{} KB まで）",
                    vimrc::MAX_BYTES / 1024
                )),
            )
        }
        Ok(_) => {}
    }
    match std::fs::read(path) {
        Ok(bytes) => (Some(vimrc::parse(&String::from_utf8_lossy(&bytes))), None),
        Err(e) => (None, Some(format!("vimrc を読めませんでした: {e}"))),
    }
}

/// 今の Vim モードの状態。`reread` なら vimrc を読み直す（切っているときは読まない）。
pub fn config(state: &AppState, reread: bool) -> VimConfig {
    let settings = lock(&state.settings).clone();
    let path = vimrc_path(state, &settings);
    let default_path = settings.vimrc_path.is_none();
    let path_text = path.to_string_lossy().into_owned();
    if !settings.vim_mode {
        return VimConfig {
            enabled: false,
            path: path_text,
            default_path,
            result: None,
            error: None,
            conflicts: Vec::new(),
        };
    }
    let loaded = {
        let mut cache = lock(&state.vim);
        let fresh = cache.loaded.as_ref().is_some_and(|l| l.path == path);
        if reread || !fresh {
            let (result, error) = read_vimrc(&path);
            cache.loaded = Some(Loaded {
                path: path.clone(),
                result,
                error,
            });
        }
        cache.loaded.clone().unwrap_or(Loaded {
            path,
            result: None,
            error: None,
        })
    };
    let conflicts = vim_keys::conflicts(&settings.shortcuts, loaded.result.as_ref());
    VimConfig {
        enabled: true,
        path: path_text,
        default_path,
        result: loaded.result,
        error: loaded.error,
        conflicts,
    }
}

/// 知らせの世代。別のスレッドで作った古い状態を、新しい状態のあとに知らせないため。
/// 比べることと知らせることを、この鍵の中で続けて行う
static NOTIFY_GEN: Mutex<u64> = Mutex::new(0);

/// 状態を作り直して `vim-config-changed` で知らせる。作り直している間に新しい知らせが
/// 始まっていれば、古い状態は知らせない（入れた・切ったを続けて行ったときに順が入れ替わらない）。
/// 作った状態を返す。
pub fn notify<R: Runtime>(app: &AppHandle<R>, reread: bool) -> VimConfig {
    let gen = {
        let mut g = lock(&NOTIFY_GEN);
        *g += 1;
        *g
    };
    let state = app.state::<AppState>();
    let cfg = config(&state, reread);
    let g = lock(&NOTIFY_GEN);
    if *g == gen {
        let _ = app.emit("vim-config-changed", &cfg);
    }
    drop(g);
    cfg
}

/// `notify` を別のスレッドで行う（同期のコマンドから呼ぶとき。ファイルの読み込みでメインスレッドを止めない）。
pub fn notify_later<R: Runtime>(app: &AppHandle<R>, reread: bool) {
    let app = app.clone();
    std::thread::spawn(move || {
        notify(&app, reread);
    });
}

/// vimrc のパスを変える（`None` は既定の場所）。保存し、設定と Vim の状態を知らせる。
pub fn set_path<R: Runtime>(
    app: &AppHandle<R>,
    path: Option<PathBuf>,
) -> Result<VimConfig, String> {
    let state = app.state::<AppState>();
    let default = state.config_dir.join(DEFAULT_FILE);
    let next_path = match path {
        Some(p) if p != default => {
            let text = p
                .to_str()
                .filter(|s| pin_memo_core::settings::is_valid_file_path(s))
                .ok_or_else(|| "このファイルは vimrc に使えません".to_string())?;
            Some(text.to_string())
        }
        _ => None,
    };
    let next = {
        let mut s = lock(&state.settings);
        s.vimrc_path = next_path;
        s.clone()
    };
    state.persist_settings();
    let _ = app.emit("settings-changed", &next);
    Ok(notify(app, true))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_file_gives_nothing_and_no_notice() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(read_vimrc(&dir.path().join("vimrc")), (None, None));
    }

    #[test]
    fn file_is_parsed() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("vimrc");
        std::fs::write(&p, "nnoremap j gj\nPlug 'x'\n").unwrap();
        let (r, e) = read_vimrc(&p);
        let r = r.unwrap();
        assert_eq!(e, None);
        assert_eq!(r.mappings.len(), 1);
        assert_eq!(r.skipped.len(), 1);
    }

    #[test]
    fn too_large_or_folder_is_an_error() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("vimrc");
        std::fs::write(&p, "\"".repeat(vimrc::MAX_BYTES + 1)).unwrap();
        let (r, e) = read_vimrc(&p);
        assert!(r.is_none());
        assert!(e.unwrap().contains("大きすぎます"));
        let (r, e) = read_vimrc(dir.path());
        assert!(r.is_none());
        assert!(e.is_some());
    }

    #[test]
    fn invalid_utf8_is_read_with_replacement() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("vimrc");
        std::fs::write(&p, b"nnoremap a b\n\xff\xfe\n").unwrap();
        let (r, e) = read_vimrc(&p);
        assert_eq!(e, None);
        let r = r.unwrap();
        assert_eq!(r.mappings.len(), 1);
        assert_eq!(r.skipped.len(), 1);
    }
}

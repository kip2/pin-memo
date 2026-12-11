//! 結合テスト: core ＋ 実ファイル（基本設計 7.1）。一時フォルダで読み書きする。

use std::fs;
use std::path::Path;

use pin_memo_core::settings::{LoadWarning, Settings, WindowSize};
use pin_memo_core::storage::{
    cleanup_stale_temp, load_settings, memo_path, quarantine_unreadable_memo, read_memo,
    save_settings, write_atomic, write_memo, ReadMemoError, SETTINGS_FILE,
};
use tempfile::tempdir;

#[test]
fn memo_roundtrip_and_missing_file_is_empty() {
    let dir = tempdir().unwrap();
    assert_eq!(read_memo(dir.path()).unwrap(), "");
    write_memo(dir.path(), "一行目\r\n二行目\n🍣").unwrap();
    assert_eq!(read_memo(dir.path()).unwrap(), "一行目\r\n二行目\n🍣");
}

#[test]
fn write_memo_creates_missing_folders() {
    let dir = tempdir().unwrap();
    let nested = dir.path().join("a").join("b");
    write_memo(&nested, "x").unwrap();
    assert_eq!(read_memo(&nested).unwrap(), "x");
}

#[test]
fn overwrite_replaces_whole_content_and_leaves_no_temp() {
    let dir = tempdir().unwrap();
    write_memo(dir.path(), &"long ".repeat(1000)).unwrap();
    write_memo(dir.path(), "short").unwrap();
    assert_eq!(read_memo(dir.path()).unwrap(), "short");
    let names: Vec<_> = fs::read_dir(dir.path())
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    assert_eq!(names, ["memo.txt"]);
}

#[test]
fn stale_temp_files_from_a_crash_are_cleaned_and_do_not_affect_memo() {
    let dir = tempdir().unwrap();
    write_memo(dir.path(), "safe").unwrap();
    // 書き込みの途中で落ちた状態を作る
    fs::write(dir.path().join(".memo.txt.tmp-123-abc-0"), "half writ").unwrap();
    fs::write(dir.path().join(".memo.txt.tmp-999"), "").unwrap();
    fs::write(dir.path().join("other.txt"), "keep").unwrap();
    assert_eq!(read_memo(dir.path()).unwrap(), "safe");
    assert_eq!(cleanup_stale_temp(dir.path()).unwrap(), 2);
    assert!(dir.path().join("other.txt").exists());
    assert_eq!(read_memo(dir.path()).unwrap(), "safe");
    assert_eq!(cleanup_stale_temp(&dir.path().join("missing")).unwrap(), 0);
}

#[test]
fn non_utf8_memo_is_reported_and_can_be_quarantined() {
    let dir = tempdir().unwrap();
    fs::write(memo_path(dir.path()), [0xff, 0xfe, 0x00, 0x41]).unwrap();
    assert!(matches!(read_memo(dir.path()), Err(ReadMemoError::NotUtf8)));
    let moved = quarantine_unreadable_memo(dir.path(), "20261210T000000").unwrap();
    assert!(moved.ends_with("memo.txt.unreadable-20261210T000000"));
    assert_eq!(fs::read(&moved).unwrap(), [0xff, 0xfe, 0x00, 0x41]);
    assert_eq!(read_memo(dir.path()).unwrap(), "");
}

#[test]
fn reading_a_directory_as_memo_is_an_io_error() {
    let dir = tempdir().unwrap();
    fs::create_dir(memo_path(dir.path())).unwrap();
    assert!(matches!(read_memo(dir.path()), Err(ReadMemoError::Io(_))));
}

#[cfg(unix)]
#[test]
fn read_only_folder_fails_without_damaging_existing_memo() {
    use std::os::unix::fs::PermissionsExt;
    let dir = tempdir().unwrap();
    write_memo(dir.path(), "before").unwrap();
    fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o555)).unwrap();
    // root で動かしていると書けてしまうので、そのときは確かめられない
    let probe = dir.path().join("probe");
    if fs::write(&probe, "x").is_ok() {
        fs::remove_file(probe).unwrap();
        fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o755)).unwrap();
        return;
    }
    let err = write_memo(dir.path(), "after");
    fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o755)).unwrap();
    assert!(err.is_err());
    assert_eq!(read_memo(dir.path()).unwrap(), "before");
}

#[test]
fn write_atomic_into_missing_folder_fails_cleanly() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("missing").join("f.txt");
    assert!(write_atomic(&path, b"x").is_err());
    assert!(!dir.path().join("missing").exists());
}

#[test]
fn settings_missing_file_gives_defaults() {
    let dir = tempdir().unwrap();
    let loaded = load_settings(&dir.path().join(SETTINGS_FILE));
    assert_eq!(loaded.settings, Settings::default());
    assert!(loaded.warnings.is_empty());
    assert!(loaded.quarantined.is_none());
}

#[test]
fn settings_roundtrip_through_file() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("conf").join(SETTINGS_FILE);
    let s = Settings {
        theme: "osaka-jade".into(),
        font_size: 20,
        opacity: 55,
        autostart: true,
        always_on_top: false,
        window_size: WindowSize {
            width: 500,
            height: 400,
        },
        save_dir: Some(dir.path().join("memo").to_string_lossy().into_owned()),
        ..Settings::default()
    };
    save_settings(&path, &s).unwrap();
    let loaded = load_settings(&path);
    assert_eq!(loaded.settings, s);
    assert!(loaded.warnings.is_empty(), "{:?}", loaded.warnings);
}

#[test]
fn broken_settings_file_is_quarantined_and_defaults_are_used() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(SETTINGS_FILE);
    fs::write(&path, "{ this is not json").unwrap();
    let loaded = load_settings(&path);
    assert_eq!(loaded.settings, Settings::default());
    assert_eq!(loaded.warnings, vec![LoadWarning::NotAnObject]);
    let moved = loaded.quarantined.expect("退避した");
    assert!(moved.ends_with("settings.json.broken"));
    assert_eq!(fs::read_to_string(moved).unwrap(), "{ this is not json");
    assert!(!path.exists());
}

#[test]
fn partly_bad_settings_are_kept_in_place() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(SETTINGS_FILE);
    fs::write(&path, r#"{"version":1,"theme":"nord","opacity":5}"#).unwrap();
    let loaded = load_settings(&path);
    assert_eq!(loaded.settings.theme, "nord");
    assert_eq!(loaded.settings.opacity, 100);
    assert!(loaded.quarantined.is_none());
    assert!(path.exists());
}

#[test]
fn settings_with_invalid_utf8_still_load() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(SETTINGS_FILE);
    let mut bytes = br#"{"version":1,"theme":"gruvbox","fontFamily":"a"#.to_vec();
    bytes.push(0xff);
    bytes.extend_from_slice(br#"b"}"#);
    fs::write(&path, bytes).unwrap();
    let loaded = load_settings(&path);
    assert_eq!(loaded.settings.theme, "gruvbox");
    assert!(Path::new(&path).exists());
}

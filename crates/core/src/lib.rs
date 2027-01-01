//! pin-memo の判断と計算。Tauri にも OS にも依存しない。
//!
//! 接続層（`src-tauri`）はここの結果を Tauri の API につなぐだけにする。
//! 設計は `docs/02_design/detailed_design.md` の 2.1・3.2・4 章。

pub mod autosave;
pub mod hotkey;
pub mod placement;
pub mod settings;
pub mod shortcuts;
pub mod storage;
pub mod theme;
pub mod vim_keys;
pub mod vimrc;
pub mod visibility;

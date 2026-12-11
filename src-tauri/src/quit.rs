//! 終了（詳細設計 3.2）: request_quit → flush-request(quit) → flush_done（2 秒で打ち切り）→
//! 書き終える（上限 10 秒）→ 間引き中の設定を書く → 終わった印 → app.exit(0)。

use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, Runtime};

use crate::state::AppState;
use crate::window::{FlushRequest, MEMO};

/// 画面の Flush を待つ上限。
pub const FLUSH_TIMEOUT: Duration = Duration::from_secs(2);
/// 書き終えるのを待つ上限（書き込みが失敗し続けても終われるように）。
pub const WRITE_TIMEOUT: Duration = Duration::from_secs(10);

/// 終了を求める。すでに終了の途中なら何もしない。
pub fn request<R: Runtime>(app: &AppHandle<R>) {
    let state = app.state::<AppState>();
    if !state.saver.request_quit() {
        return;
    }
    let _ = app.emit_to(MEMO, "flush-request", FlushRequest { reason: "quit" });
    let app = app.clone();
    thread::spawn(move || {
        let state = app.state::<AppState>();
        if !state.saver.wait_flush(FLUSH_TIMEOUT) {
            eprintln!("pin-memo: 画面が応えないので、受け取っている最新の中身を書いて終わります");
        }
        if !state.saver.finish_quit(WRITE_TIMEOUT) {
            eprintln!("pin-memo: メモを書き終えられないまま終わります（保存先を確かめてください）");
        }
        // 間引きでまだ書いていない設定（大きさ・文字の大きさなど）を書く
        state.persist_pending_settings();
        app.exit(0);
    });
}

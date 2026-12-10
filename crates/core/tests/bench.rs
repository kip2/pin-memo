//! 簡単な計測（詳細設計 8.4）。ふだんのテストでは流さない（`#[ignore]`）。
//!
//! ```bash
//! cargo test --release -p pin-memo-core --test bench -- --ignored --nocapture
//! ```
//!
//! criterion は使わない（依存を増やさないため。Q-014）。何回か流して中央値を出すだけ。

use std::sync::Arc;
use std::time::{Duration, Instant};

use pin_memo_core::autosave::AutoSave;
use pin_memo_core::storage::{read_memo, write_memo};

const SIZES: [(&str, usize); 3] = [("1KB", 1 << 10), ("100KB", 100 << 10), ("1MB", 1 << 20)];

fn memo_of(len: usize) -> String {
    // 日本語と英数字を混ぜた本文（UTF-8 で 3 バイトの文字を含む）
    let unit = "メモ memo 123\n";
    let mut s = unit.repeat(len / unit.len() + 1);
    let mut end = len;
    while !s.is_char_boundary(end) {
        end -= 1;
    }
    s.truncate(end);
    s
}

fn median(mut v: Vec<Duration>) -> Duration {
    v.sort();
    v[v.len() / 2]
}

fn ms(d: Duration) -> f64 {
    d.as_secs_f64() * 1000.0
}

#[test]
#[ignore = "計測用。--ignored で流す"]
fn bench_write_memo() {
    let dir = tempfile::tempdir().unwrap();
    for (label, len) in SIZES {
        let text = memo_of(len);
        let runs: Vec<_> = (0..15)
            .map(|_| {
                let t = Instant::now();
                write_memo(dir.path(), &text).unwrap();
                t.elapsed()
            })
            .collect();
        assert_eq!(read_memo(dir.path()).unwrap(), text);
        println!("write_memo {label:>6}: 中央値 {:.3} ms", ms(median(runs)));
    }
}

#[test]
#[ignore = "計測用。--ignored で流す"]
fn bench_autosave_cycle() {
    for (label, len) in SIZES {
        let owned = memo_of(len);
        let mut s = AutoSave::new("/memo", "");
        // 今の `save_memo` の道筋: IPC で受け取った `String` を `Arc<str>` にし（複製 1 回）、
        // core の中では複製しない。受け取った `String` を用意するところは計らない
        let mut last: Option<Arc<str>> = None;
        let runs: Vec<_> = (0..1000)
            .map(|_| {
                let received = owned.clone();
                let t = Instant::now();
                let text: Arc<str> = received.into();
                s.submit(Arc::clone(&text));
                let job = s.start_write().unwrap();
                s.finish_write(job.id, Ok(()));
                let d = t.elapsed();
                last = Some(text);
                d
            })
            .collect();
        // core の中では本文を共有し、複製していない
        assert!(Arc::ptr_eq(&s.latest_shared(), last.as_ref().unwrap()));
        // 共有する前（〜2026-12-10）は、受け取った `String` を 1 回の保存で 2 回複製していた
        let copies: Vec<_> = (0..1000)
            .map(|_| {
                let received = owned.clone();
                let t = Instant::now();
                let a = received.clone();
                let b = a.clone();
                std::hint::black_box((&received, &a, &b));
                t.elapsed()
            })
            .collect();
        println!(
            "save_memo の道筋（複製 1 回）{label:>6}: 中央値 {:.2} µs（共有する前の複製 2 回: {:.2} µs）",
            us(median(runs)),
            us(median(copies))
        );
    }
}

fn us(d: Duration) -> f64 {
    d.as_secs_f64() * 1_000_000.0
}

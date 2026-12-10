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
        let text: Arc<str> = memo_of(len).into();
        let mut s = AutoSave::new("/memo", "");
        let runs: Vec<_> = (0..1000)
            .map(|_| {
                let t = Instant::now();
                s.submit(Arc::clone(&text));
                let job = s.start_write().unwrap();
                s.finish_write(job.id, Ok(()));
                t.elapsed()
            })
            .collect();
        // 本文は共有され、複製されていない
        assert!(Arc::ptr_eq(&s.latest_shared(), &text));
        // 共有する前（〜2026-12-10）は、1 回の保存で本文を 2 回複製していた。その分の時間を比べる
        let owned = memo_of(len);
        let copies: Vec<_> = (0..1000)
            .map(|_| {
                let t = Instant::now();
                let a = owned.clone();
                let b = a.clone();
                std::hint::black_box((a, b));
                t.elapsed()
            })
            .collect();
        println!(
            "submit→start_write→finish_write {label:>6}: 中央値 {:.2} µs（共有する前の複製 2 回の分: {:.2} µs）",
            us(median(runs)),
            us(median(copies))
        );
    }
}

fn us(d: Duration) -> f64 {
    d.as_secs_f64() * 1_000_000.0
}

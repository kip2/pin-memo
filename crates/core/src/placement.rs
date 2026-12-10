//! 起動時の位置と大きさ（F-007、F-008）。
//!
//! マウスカーソルのある画面の作業領域（タスクバーを除いた部分）の中央に、収まる大きさで置く。
//! 計算は物理ピクセルで行う。画面ごとの拡大率で、論理ピクセルの大きさを物理ピクセルに直す。

use crate::settings::WindowSize;

/// 長方形（物理ピクセル）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

impl Rect {
    fn right(self) -> i64 {
        i64::from(self.x) + i64::from(self.width)
    }

    fn bottom(self) -> i64 {
        i64::from(self.y) + i64::from(self.height)
    }

    /// 点を含むか（右端・下端は含まない）。
    pub fn contains(self, (px, py): (i32, i32)) -> bool {
        let (px, py) = (i64::from(px), i64::from(py));
        i64::from(self.x) <= px
            && px < self.right()
            && i64::from(self.y) <= py
            && py < self.bottom()
    }

    /// 別の長方形をすっかり含むか。
    pub fn contains_rect(self, other: Rect) -> bool {
        i64::from(self.x) <= i64::from(other.x)
            && i64::from(self.y) <= i64::from(other.y)
            && other.right() <= self.right()
            && other.bottom() <= self.bottom()
    }

    /// 点からの距離の 2 乗（中にあれば 0）。
    fn distance_sq(self, (px, py): (i32, i32)) -> i128 {
        let clamp = |v: i64, lo: i64, hi: i64| v.max(lo).min(hi);
        let (px, py) = (i64::from(px), i64::from(py));
        let cx = clamp(
            px,
            i64::from(self.x),
            (self.right() - 1).max(i64::from(self.x)),
        );
        let cy = clamp(
            py,
            i64::from(self.y),
            (self.bottom() - 1).max(i64::from(self.y)),
        );
        let (dx, dy) = (i128::from(px - cx), i128::from(py - cy));
        dx * dx + dy * dy
    }
}

/// 画面。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Monitor {
    /// 作業領域（物理ピクセル）
    pub work_area: Rect,
    /// 拡大率（100% = 1.0）
    pub scale: f64,
}

/// 置く場所。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Placement {
    /// 選んだ画面の番号
    pub monitor: usize,
    /// 物理ピクセルでの位置と大きさ
    pub rect: Rect,
}

/// マウスカーソルのある画面を選ぶ。どれにも入っていなければ一番近い画面。画面がなければ `None`。
pub fn pick_monitor(monitors: &[Monitor], cursor: (i32, i32)) -> Option<usize> {
    monitors
        .iter()
        .position(|m| m.work_area.contains(cursor))
        .or_else(|| {
            monitors
                .iter()
                .enumerate()
                .min_by_key(|(_, m)| m.work_area.distance_sq(cursor))
                .map(|(i, _)| i)
        })
}

fn sane_scale(scale: f64) -> f64 {
    if scale.is_finite() && scale > 0.0 {
        scale.clamp(0.25, 8.0)
    } else {
        1.0
    }
}

fn to_physical(logical: u32, scale: f64) -> u32 {
    let v = (f64::from(logical) * scale).round();
    if v >= f64::from(u32::MAX) {
        u32::MAX
    } else {
        v as u32
    }
}

/// 1 辺の長さを決める。最小値以上・画面以下（画面が最小値より小さければ画面に合わせる）。
fn fit(want: u32, min: u32, available: u32) -> u32 {
    want.max(min).min(available)
}

/// 起動時の位置と大きさを決める。
///
/// - 大きさ: 覚えている大きさ（論理）を画面の拡大率で物理に直し、最小値以上・作業領域以下に収める
/// - 位置: 作業領域の中央（割り切れないときは左上寄り）
pub fn place_window(
    monitors: &[Monitor],
    cursor: (i32, i32),
    size: WindowSize,
    min: WindowSize,
) -> Option<Placement> {
    let index = pick_monitor(monitors, cursor)?;
    let m = monitors[index];
    let scale = sane_scale(m.scale);
    let area = m.work_area;
    let width = fit(
        to_physical(size.width, scale),
        to_physical(min.width, scale),
        area.width,
    );
    let height = fit(
        to_physical(size.height, scale),
        to_physical(min.height, scale),
        area.height,
    );
    let x = i64::from(area.x) + i64::from((area.width - width) / 2);
    let y = i64::from(area.y) + i64::from((area.height - height) / 2);
    Some(Placement {
        monitor: index,
        rect: Rect {
            // 作業領域の中に入るので i32 に収まる
            x: x as i32,
            y: y as i32,
            width,
            height,
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mon(x: i32, y: i32, w: u32, h: u32, scale: f64) -> Monitor {
        Monitor {
            work_area: Rect {
                x,
                y,
                width: w,
                height: h,
            },
            scale,
        }
    }

    #[test]
    fn centers_on_single_monitor() {
        let p = place_window(
            &[mon(0, 0, 1920, 1040, 1.0)],
            (10, 10),
            WindowSize::DEFAULT,
            WindowSize::MIN,
        )
        .unwrap();
        assert_eq!(
            p.rect,
            Rect {
                x: 800,
                y: 400,
                width: 320,
                height: 240
            }
        );
    }

    #[test]
    fn picks_monitor_under_cursor_including_negative_coordinates() {
        let monitors = [
            mon(0, 0, 1920, 1080, 1.0),
            mon(-2560, -200, 2560, 1400, 1.5),
        ];
        let p = place_window(&monitors, (-100, 0), WindowSize::DEFAULT, WindowSize::MIN).unwrap();
        assert_eq!(p.monitor, 1);
        assert_eq!(p.rect.width, 480);
        assert_eq!(p.rect.height, 360);
        assert_eq!(p.rect.x, -2560 + (2560 - 480) / 2);
        assert_eq!(p.rect.y, -200 + (1400 - 360) / 2);
    }

    #[test]
    fn cursor_outside_all_monitors_uses_nearest() {
        let monitors = [mon(0, 0, 100, 100, 1.0), mon(1000, 0, 100, 100, 1.0)];
        assert_eq!(pick_monitor(&monitors, (950, 50)), Some(1));
        assert_eq!(pick_monitor(&monitors, (150, 50)), Some(0));
        assert_eq!(pick_monitor(&[], (0, 0)), None);
        assert!(place_window(&[], (0, 0), WindowSize::DEFAULT, WindowSize::MIN).is_none());
    }

    #[test]
    fn shrinks_to_fit_small_screen() {
        let p = place_window(
            &[mon(0, 0, 800, 600, 1.0)],
            (0, 0),
            WindowSize {
                width: 4000,
                height: 4000,
            },
            WindowSize::MIN,
        )
        .unwrap();
        assert_eq!(
            p.rect,
            Rect {
                x: 0,
                y: 0,
                width: 800,
                height: 600
            }
        );
    }

    #[test]
    fn grows_to_minimum_and_screen_smaller_than_minimum_wins() {
        let small = WindowSize {
            width: 1,
            height: 1,
        };
        let p = place_window(&[mon(0, 0, 800, 600, 2.0)], (0, 0), small, WindowSize::MIN).unwrap();
        assert_eq!((p.rect.width, p.rect.height), (400, 240));
        let tiny =
            place_window(&[mon(0, 0, 150, 100, 1.0)], (0, 0), small, WindowSize::MIN).unwrap();
        assert_eq!((tiny.rect.width, tiny.rect.height), (150, 100));
    }

    #[test]
    fn bad_scale_is_treated_as_one() {
        for s in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            let p = place_window(
                &[mon(0, 0, 1000, 1000, s)],
                (0, 0),
                WindowSize::DEFAULT,
                WindowSize::MIN,
            )
            .unwrap();
            assert_eq!((p.rect.width, p.rect.height), (320, 240), "{s}");
        }
    }

    #[test]
    fn rect_helpers() {
        let r = Rect {
            x: -10,
            y: -10,
            width: 20,
            height: 20,
        };
        assert!(r.contains((-10, -10)));
        assert!(!r.contains((10, 10)));
        assert!(r.contains_rect(r));
        assert_eq!(r.distance_sq((0, 0)), 0);
        assert_eq!(r.distance_sq((12, -10)), 9);
    }
}

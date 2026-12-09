//! メモの表示・非表示の状態（F-009、F-011）。

/// メモウィンドウが見えているか。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Visibility {
    /// 見えている（起動直後もこの状態にする）
    #[default]
    Shown,
    /// 隠れている
    Hidden,
}

/// 切り替えたときに接続層が行うこと。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VisibilityAction {
    /// ウィンドウを出し、最前面を付け直し、本文にフォーカスを当てる
    Show,
    /// 画面に待たずに保存してもらってから、ウィンドウを隠す
    Hide,
}

impl Visibility {
    /// 表示・非表示を切り替え、行うことを返す。
    pub fn toggle(&mut self) -> VisibilityAction {
        match self {
            Visibility::Shown => {
                *self = Visibility::Hidden;
                VisibilityAction::Hide
            }
            Visibility::Hidden => {
                *self = Visibility::Shown;
                VisibilityAction::Show
            }
        }
    }

    /// 必ず表示する（2 つ目の起動、トレイの「表示」など）。すでに見えていれば `None`。
    pub fn show(&mut self) -> Option<VisibilityAction> {
        match self {
            Visibility::Shown => None,
            Visibility::Hidden => {
                *self = Visibility::Shown;
                Some(VisibilityAction::Show)
            }
        }
    }

    /// 見えているか。
    pub fn is_shown(self) -> bool {
        self == Visibility::Shown
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn starts_shown() {
        assert!(Visibility::default().is_shown());
    }

    #[test]
    fn toggle_alternates() {
        let mut v = Visibility::Shown;
        assert_eq!(v.toggle(), VisibilityAction::Hide);
        assert_eq!(v, Visibility::Hidden);
        assert_eq!(v.toggle(), VisibilityAction::Show);
        assert_eq!(v, Visibility::Shown);
    }

    #[test]
    fn show_is_idempotent() {
        let mut v = Visibility::Hidden;
        assert_eq!(v.show(), Some(VisibilityAction::Show));
        assert_eq!(v.show(), None);
        assert!(v.is_shown());
    }
}

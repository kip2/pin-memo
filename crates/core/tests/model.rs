//! モデルベーステスト（基本設計 7.3、詳細設計 3.2 の対応表）。
//!
//! 操作の並び（入力・時間経過・表示の切り替え・書き込みの開始と終了・保存先の変更・設定の変更・
//! 終了と再起動）をランダムに作り、本物（core ＋ 実ファイル）と単純な模型の両方に流して比べる。
//! 操作の名前は TLA+ の動作に合わせている（`Tick` = `TimerFire`、`Toggle` の隠す側 = `Hide`）。

use std::collections::HashSet;
use std::path::PathBuf;

use pin_memo_core::autosave::{AutoSave, WriteJob};
use pin_memo_core::settings::{Settings, FONT_SIZE_RANGE};
use pin_memo_core::storage::{load_settings, read_memo, save_settings, write_memo, SETTINGS_FILE};
use pin_memo_core::visibility::{Visibility, VisibilityAction};
use proptest::prelude::*;
use proptest_state_machine::{prop_state_machine, ReferenceStateMachine, StateMachineTest};
use tempfile::TempDir;

const DIRS: usize = 3;

#[derive(Debug, Clone)]
enum Op {
    /// 画面で入力する（`Type`）
    Type(String),
    /// デバウンスの時間切れ（`TimerFire`）
    Tick,
    /// ホットキー・トレイで表示・非表示を切り替える（隠すときは `Hide`）
    Toggle,
    /// 書き込みを始める（`StartWrite`）
    StartWrite,
    /// 書き込みが終わる（`FinishWrite`）。`fail` なら書けなかった
    FinishWrite { fail: bool },
    /// 保存先を変える（`ChangeDir`）
    ChangeDir(usize),
    /// 設定を変える（文字の大きさ）
    SetFontSize(u32),
    /// 終了して起動し直す（`RequestQuit` → `Flush` → 書き終える → `QuitDone` → 起動）
    QuitRestart,
}

/// 模型: 利用者から見えるものだけを持つ。
#[derive(Debug, Clone)]
struct Model {
    editor: String,
    visible: bool,
    font_size: u32,
    dir: usize,
}

struct ModelMachine;

impl ReferenceStateMachine for ModelMachine {
    type State = Model;
    type Transition = Op;

    fn init_state() -> BoxedStrategy<Model> {
        Just(Model {
            editor: String::new(),
            visible: true,
            font_size: Settings::default().font_size,
            dir: 0,
        })
        .boxed()
    }

    fn transitions(_: &Model) -> BoxedStrategy<Op> {
        prop_oneof![
            4 => "[ab\n]{0,3}".prop_map(Op::Type),
            3 => Just(Op::Tick),
            2 => Just(Op::Toggle),
            3 => Just(Op::StartWrite),
            3 => any::<bool>().prop_map(|f| Op::FinishWrite { fail: f }),
            1 => (0..DIRS).prop_map(Op::ChangeDir),
            1 => FONT_SIZE_RANGE.prop_map(Op::SetFontSize),
            1 => Just(Op::QuitRestart),
        ]
        .boxed()
    }

    fn apply(mut m: Model, op: &Op) -> Model {
        match op {
            Op::Type(s) => m.editor.clone_from(s),
            Op::Toggle => m.visible = !m.visible,
            Op::ChangeDir(i) => m.dir = *i,
            Op::SetFontSize(n) => m.font_size = *n,
            Op::QuitRestart => m.visible = true,
            Op::Tick | Op::StartWrite | Op::FinishWrite { .. } => {}
        }
        m
    }
}

/// 本物: core の AutoSave・Visibility と、一時フォルダの実ファイル。画面のデバウンスは最小限に真似る。
struct Real {
    _tmp: TempDir,
    dirs: Vec<PathBuf>,
    settings_path: PathBuf,
    settings: Settings,
    saver: AutoSave,
    visibility: Visibility,
    editor: String,
    timer_armed: bool,
    in_flight: Option<WriteJob>,
    /// これまでに画面にあった中身（TLA+ の `typed`）
    typed: HashSet<String>,
}

impl Real {
    fn new() -> Real {
        let tmp = tempfile::tempdir().unwrap();
        let dirs: Vec<_> = (0..DIRS)
            .map(|i| tmp.path().join(format!("d{i}")))
            .collect();
        let settings_path = tmp.path().join("config").join(SETTINGS_FILE);
        let mut real = Real {
            dirs,
            settings_path,
            settings: Settings::default(),
            saver: AutoSave::new(PathBuf::new(), ""),
            visibility: Visibility::Shown,
            editor: String::new(),
            timer_armed: false,
            in_flight: None,
            typed: HashSet::from([String::new()]),
            _tmp: tmp,
        };
        real.start_app();
        real
    }

    fn current_dir(&self) -> PathBuf {
        self.settings
            .save_dir
            .as_ref()
            .map_or_else(|| self.dirs[0].clone(), PathBuf::from)
    }

    /// 起動（設定を読み、メモを読み、表示する）
    fn start_app(&mut self) {
        self.settings = load_settings(&self.settings_path).settings;
        let dir = self.current_dir();
        let text = read_memo(&dir).unwrap();
        self.saver = AutoSave::new(dir, text.clone());
        self.editor = text;
        self.timer_armed = false;
        self.in_flight = None;
        self.visibility = Visibility::Shown;
    }

    fn submit_editor(&mut self) {
        self.saver.submit(self.editor.clone());
        self.timer_armed = false;
    }

    fn start_write(&mut self) {
        if let Some(job) = self.saver.start_write() {
            assert!(self.in_flight.is_none(), "AtMostOneWrite");
            self.in_flight = Some(job);
        }
    }

    fn finish_write(&mut self, fail: bool) {
        if let Some(job) = self.in_flight.take() {
            let result = if fail {
                Err("わざと失敗".to_string())
            } else {
                write_memo(&job.dir, &job.content).map_err(|e| e.to_string())
            };
            self.saver.finish_write(job.id, result);
        }
    }

    fn quit_and_restart(&mut self) {
        assert!(self.saver.request_quit());
        // 画面の flush と flush_done
        self.submit_editor();
        assert!(self.saver.flush_received());
        // 書き終えるまで流す
        let mut guard = 0;
        while !self.saver.can_quit() {
            if self.in_flight.is_some() {
                self.finish_write(false);
            } else {
                self.start_write();
            }
            guard += 1;
            assert!(guard < 100, "終了が終わらない（QuitEventuallyDone）");
        }
        assert!(self.saver.mark_done());
        // QuitSavesLatest
        assert_eq!(read_memo(self.saver.target()).unwrap(), self.editor);
        self.start_app();
    }
}

struct AutoSaveTest;

impl StateMachineTest for AutoSaveTest {
    type SystemUnderTest = Real;
    type Reference = ModelMachine;

    fn init_test(_: &Model) -> Real {
        Real::new()
    }

    fn apply(mut real: Real, model: &Model, op: Op) -> Real {
        match op {
            Op::Type(s) => {
                real.typed.insert(s.clone());
                real.editor = s;
                real.timer_armed = true;
            }
            Op::Tick => {
                if real.timer_armed {
                    real.submit_editor();
                }
            }
            Op::Toggle => {
                if real.visibility.toggle() == VisibilityAction::Hide && real.timer_armed {
                    real.submit_editor();
                }
            }
            Op::StartWrite => real.start_write(),
            Op::FinishWrite { fail } => real.finish_write(fail),
            Op::ChangeDir(i) => {
                let dir = real.dirs[i].clone();
                if real.saver.change_dir(dir.clone()) {
                    real.settings.save_dir = Some(dir.to_string_lossy().into_owned());
                    save_settings(&real.settings_path, &real.settings).unwrap();
                }
            }
            Op::SetFontSize(n) => {
                real.settings.font_size = n;
                save_settings(&real.settings_path, &real.settings).unwrap();
            }
            Op::QuitRestart => {
                real.quit_and_restart();
                // 再起動後の本文は、最後に入力したもの（取りこぼしがない）
                assert_eq!(real.editor, model.editor);
                // 設定の変更が残っている
                assert_eq!(real.settings.font_size, model.font_size);
                assert_eq!(real.current_dir(), real.dirs[model.dir]);
            }
        }
        real
    }

    fn check_invariants(real: &Real, model: &Model) {
        // AtMostOneWrite
        assert_eq!(real.saver.writing().cloned(), real.in_flight);
        // DiskHoldsTypedContent
        for d in &real.dirs {
            let on_disk = read_memo(d).unwrap();
            assert!(
                real.typed.contains(&on_disk),
                "{d:?} に入力していない中身 {on_disk:?}"
            );
        }
        // IdleMeansSaved（保存先を変えたあとは、新しい場所に最新の中身がある）
        if real.saver.is_idle() {
            assert_eq!(read_memo(real.saver.target()).unwrap(), real.saver.latest());
        }
        // 表示・非表示が模型と一致する
        assert_eq!(real.visibility.is_shown(), model.visible);
        // 本文は模型と一致する
        assert_eq!(real.editor, model.editor);
        // 設定はすぐファイルに残っている
        let on_disk = load_settings(&real.settings_path).settings;
        assert_eq!(on_disk.font_size, model.font_size);
    }
}

prop_state_machine! {
    #![proptest_config(ProptestConfig { cases: 200, ..ProptestConfig::default() })]
    #[test]
    fn autosave_matches_model(sequential 1..40 => AutoSaveTest);
}

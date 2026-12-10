----------------------------- MODULE AutoSave -----------------------------
(***************************************************************************)
(* pin-memo の自動保存の仕組み。                                           *)
(*                                                                         *)
(* 入力・デバウンスのタイマー・書き込み中・隠す・保存先の変更・終了が、    *)
(* 順番の決まらないまま重なる。TLC でありうるすべての並びを調べる。        *)
(*                                                                         *)
(* 中身は「版番号」で表す。0 は空（起動時の中身）、入力のたびに 1 増える。 *)
(* 前にあった中身に戻す入力（Revert。打って消すなど）もある。画面は、    *)
(* 本文が前に送った中身（sent）と同じなら送らない。                        *)
(* 動作の名前は docs/02_design/detailed_design.md 3.2 の対応表と同じ。     *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS
    MaxEdits,   \* 入力の回数の上限（状態を有限にするため）
    Paths,      \* 保存先の候補
    InitPath,   \* 起動時の保存先
    None        \* 「なし」を表す値

ASSUME MaxEdits \in Nat /\ InitPath \in Paths /\ None \notin Nat

Versions == 0..MaxEdits
Phases   == {"running", "flushing", "quitting", "done"}
Jobs     == [content : Versions, path : Paths]

VARIABLES
    editor,          \* 画面の今の中身（版番号）
    typed,           \* これまでに画面にあった中身の集合
    timerArmed,      \* デバウンスのタイマーが動いているか（まだ送っていない入力がある）
    pending,         \* core: まだ書いていない最新の要求（None か版番号）
    writing,         \* core: 書き込み中の仕事（None か [content, path]）
    disk,            \* 保存先ごとのディスクの中身
    target,          \* core: 今の保存先
    latest,          \* core: 受け取った最新の中身
    phase,           \* core: 終了の進み具合
    frontendFrozen,  \* 終了のときに画面が応答しないか
    sent             \* 画面: 前に送った中身（同じなら送らない）

vars == <<editor, typed, timerArmed, pending, writing, disk, target, latest,
          phase, frontendFrozen, sent>>

TypeOK ==
    /\ editor \in Versions
    /\ typed \subseteq Versions
    /\ timerArmed \in BOOLEAN
    /\ pending \in Versions \cup {None}
    /\ writing \in Jobs \cup {None}
    /\ disk \in [Paths -> Versions]
    /\ target \in Paths
    /\ latest \in Versions
    /\ phase \in Phases
    /\ frontendFrozen \in BOOLEAN
    /\ sent \in Versions

Init ==
    /\ editor = 0
    /\ typed = {0}
    /\ timerArmed = FALSE
    /\ pending = None
    /\ writing = None
    /\ disk = [p \in Paths |-> 0]
    /\ target = InitPath
    /\ latest = 0
    /\ phase = "running"
    /\ frontendFrozen = FALSE
    /\ sent = 0

\* 画面の save_memo → core の submit: 要求を受け取る（前の要求は置き換える）
Submit(v) ==
    /\ pending' = v
    /\ latest' = v
    /\ sent' = v

\* 画面の送信: 前に送った中身と同じなら送らない（タイマーを止めるだけ）
SendIfChanged ==
    IF editor = sent
      THEN UNCHANGED <<pending, latest, sent>>
      ELSE Submit(editor)

\* 画面が動いていて、入力を受け付ける間
UiAlive == phase \in {"running", "flushing"} /\ ~frontendFrozen

-----------------------------------------------------------------------------
(* 動作（対応表の名前） *)

\* 画面で入力する。デバウンスのタイマーを掛け直す。
Type ==
    /\ UiAlive
    /\ editor < MaxEdits
    /\ editor' = editor + 1
    /\ typed' = typed \cup {editor + 1}
    /\ timerArmed' = TRUE
    /\ UNCHANGED <<pending, writing, disk, target, latest, phase, frontendFrozen,
                   sent>>

\* 画面で、前にあった中身に戻す入力をする（打って消すなど。前に送った中身に戻ることもある）
Revert ==
    /\ UiAlive
    /\ editor' \in typed \ {editor}
    /\ timerArmed' = TRUE
    /\ UNCHANGED <<typed, pending, writing, disk, target, latest, phase,
                   frontendFrozen, sent>>

\* デバウンスの時間切れ → save_memo → submit（同じ中身なら送らない）
TimerFire ==
    /\ UiAlive
    /\ timerArmed
    /\ timerArmed' = FALSE
    /\ SendIfChanged
    /\ UNCHANGED <<editor, typed, writing, disk, target, phase, frontendFrozen>>

\* 隠すとき、まだ送っていない入力をすぐ送る（autosaver.flush → submit。同じ中身なら送らない）
Hide ==
    /\ phase = "running"
    /\ timerArmed
    /\ timerArmed' = FALSE
    /\ SendIfChanged
    /\ UNCHANGED <<editor, typed, writing, disk, target, phase, frontendFrozen>>

\* core の start_write: 書き込みを 1 本だけ始める
StartWrite ==
    /\ writing = None
    /\ pending # None
    /\ writing' = [content |-> pending, path |-> target]
    /\ pending' = None
    /\ UNCHANGED <<editor, typed, timerArmed, disk, target, latest, phase,
                   frontendFrozen, sent>>

\* core の finish_write(Ok): 書き込みが終わる（アトミックに置き換わる）
FinishWrite ==
    /\ writing # None
    /\ disk' = [disk EXCEPT ![writing.path] = writing.content]
    /\ writing' = None
    /\ UNCHANGED <<editor, typed, timerArmed, pending, target, latest, phase,
                   frontendFrozen, sent>>

\* core の change_dir: 保存先を変え、新しい場所に最新の中身を書く要求を積む。
\* 書き込み中の仕事は古い保存先にそのまま書き終える。
ChangeDir(p) ==
    /\ phase = "running"
    /\ p # target
    /\ target' = p
    /\ pending' = IF pending = None THEN latest ELSE pending
    /\ UNCHANGED <<editor, typed, timerArmed, writing, disk, latest, phase,
                   frontendFrozen, sent>>

\* core の request_quit: 画面に flush-request を送る。
\* このとき画面が応答しない（固まっている）こともある。
RequestQuit ==
    /\ phase = "running"
    /\ phase' = "flushing"
    /\ frontendFrozen' \in BOOLEAN
    /\ UNCHANGED <<editor, typed, timerArmed, pending, writing, disk, target,
                   latest, sent>>

\* 画面の flush ＋ flush_done（core の submit ＋ flush_received）。
\* 画面が固まっているときは、接続層が 2 秒待ってから同じく先へ進む
\* （新しい中身は届かない。受け取っている latest を書いて終わる）。
\* flush のあと、画面は入力を受け付けない。終了の flush は同じ中身でも送る。
Flush ==
    /\ phase = "flushing"
    /\ phase' = "quitting"
    /\ IF frontendFrozen
         THEN UNCHANGED <<timerArmed, pending, latest, sent>>
         ELSE /\ timerArmed' = FALSE
              /\ Submit(editor)
    /\ UNCHANGED <<editor, typed, writing, disk, target, frontendFrozen>>

\* core の can_quit が真 → 終了
QuitDone ==
    /\ phase = "quitting"
    /\ pending = None
    /\ writing = None
    /\ phase' = "done"
    /\ UNCHANGED <<editor, typed, timerArmed, pending, writing, disk, target,
                   latest, frontendFrozen, sent>>

\* 終了したあとは何も起きない（デッドロックとして扱わないための足踏み）
Terminated ==
    /\ phase = "done"
    /\ UNCHANGED vars

Next ==
    \/ Type
    \/ Revert
    \/ TimerFire
    \/ Hide
    \/ StartWrite
    \/ FinishWrite
    \/ \E p \in Paths : ChangeDir(p)
    \/ RequestQuit
    \/ Flush
    \/ QuitDone
    \/ Terminated

\* 終了の進行に関わる動作に弱公平性を付ける
Spec ==
    /\ Init /\ [][Next]_vars
    /\ WF_vars(StartWrite)
    /\ WF_vars(FinishWrite)
    /\ WF_vars(Flush)
    /\ WF_vars(QuitDone)

-----------------------------------------------------------------------------
(* 不変条件 *)

\* 書き込み中の仕事は 1 つまで（同じファイルへの書き込みが同時に 2 つ走らない）
AtMostOneWrite ==
    Cardinality(IF writing = None THEN {} ELSE {writing}) <= 1

\* どの保存先のディスクの中身も、いつか入力された中身（または空 = 0）
DiskHoldsTypedContent ==
    \A p \in Paths : disk[p] \in typed

\* 終了が終わったら、今の保存先のディスクの中身は受け取った最新の中身で、
\* 画面が応答していたならそれは最後に入力した中身と同じ
QuitSavesLatest ==
    phase = "done" =>
        /\ disk[target] = latest
        /\ ~frontendFrozen => disk[target] = editor

\* 要求も書き込み中もないとき、今の保存先には受け取った最新の中身がある
IdleMeansSaved ==
    (pending = None /\ writing = None) => disk[target] = latest

\* 画面が前に送った中身は、core が受け取った最新の中身と同じ
\* （同じ中身を送らなくても、core はその中身を持っている）
SentIsLatest ==
    sent = latest

\* 送っていない入力がなければ、core は画面の今の中身を受け取っている
\* （同じ中身を送らない判定が、送るべき中身を落としていない）
NoUnsentInput ==
    ~timerArmed => latest = editor

(* 活性 *)

\* 終了を求めたら、いつか終わる
QuitEventuallyDone ==
    (phase # "running") ~> (phase = "done")

=============================================================================

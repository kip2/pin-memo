// Vim モードの本文（実験。F-020〜F-022。Q-036、詳細設計 9.2〜9.5・9.9）。CodeMirror 6 と
// @replit/codemirror-vim を使う。main.ts が Vim モードを入れたときに初めて import() で読む
// （切っているときは読み込まない。メモの画面の最初の JS に入れない）。
//
// - 挿入以外のモードでは本文を contenteditable にしない（打った文字・IME・貼り付け・ドロップが
//   入らない。IME も働かないので、日本語入力を入れたままでも Vim のキーが効く）。
//   それでも届いた変更は inputGuard（src/lib/vimInputGuard.ts）が捨てる。
// - vimrc の割り当て（core が読んだ結果）は Vim の API（Vim.map など）に流すだけ。
// - 色・文字の大きさ・フォントは今の CSS 変数（--fg など）を参照する（今の applyStyle のまま効く）。
import { history } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { Compartment, EditorSelection, EditorState, Prec, Transaction } from '@codemirror/state';
import { drawSelection, EditorView, keymap } from '@codemirror/view';
import { getCM, Vim, vim } from '@replit/codemirror-vim';
import type { BodyEditor } from '../lib/bodyEditor';
import { editorSettings, type VimConfig, vimCalls, vimModeLabel } from '../lib/vimConfig';
import { inputGuard, pinMemoChange } from '../lib/vimInputGuard';

export interface VimEditorOptions {
  parent: HTMLElement;
  text: string;
  cursor: number;
  /** 利用者が本文を変えた（読み込み・入れ物の切り替えでは呼ばない） */
  onInput(): void;
  /** Vim のモードが変わった（NORMAL・INSERT など） */
  onMode(label: string): void;
  /** :w（今すぐ保存） */
  onWrite(): void;
  /** :q（メモを隠す） */
  onQuit(): void;
  /** :wq・:x（保存してから隠す） */
  onWriteQuit(): void;
}

export interface VimEditor extends BodyEditor {
  /** vimrc の割り当てと set の項目を当てる（前の vimrc の割り当ては外す） */
  applyConfig(cfg: VimConfig): void;
}

// ---- ex コマンド（Vim の API は 1 つなので、今の入れ物に回す） ----
let current: VimEditorOptions | null = null;
Vim.defineEx('write', 'w', () => current?.onWrite());
Vim.defineEx('quit', 'q', () => current?.onQuit());
Vim.defineEx('wq', 'wq', () => current?.onWriteQuit());
Vim.defineEx('xit', 'x', () => current?.onWriteQuit());

// ---- vimrc の割り当て（Vim の API は 1 つなので、当てたものをここで覚える） ----
/** vimrc から足した割り当て（足した順）。当て直すときと mapclear のときに、これだけを外す */
let applied: { lhs: string; ctx: string | undefined }[] = [];
/** textwidth の既定（@replit/codemirror-vim の既定の値） */
const DEFAULT_TEXTWIDTH = 80;

/**
 * vimrc の mapclear（モードを指定したもの）: そのモードに足した割り当てだけを外す。
 * Vim.mapclear(ctx) は使わない（モードなしの割り当てを挿入モードにまで写してしまうため）。
 * Vim.unmap は先頭（あとから足したもの）から探すので、新しい順に外す。
 */
function clearContext(ctx: string) {
  const keep: typeof applied = [];
  for (const a of [...applied].reverse()) {
    if (a.ctx === ctx) Vim.unmap(a.lhs, ctx);
    else keep.unshift(a);
  }
  applied = keep;
}

/** 足した割り当てを全部外す。Vim の既定のキーは外さない（unmap しない）ので、Vim.mapclear で正しく外れる */
function clearAll() {
  Vim.mapclear();
  applied = [];
}

// 使っている間に打った :mapclear 系も、覚えている割り当てと合わせて外す
Vim.defineEx('mapclear', 'mapc', () => clearAll());
for (const [name, prefix, ctx] of [
  ['nmapclear', 'nmapc', 'normal'],
  ['vmapclear', 'vmapc', 'visual'],
  ['imapclear', 'imapc', 'insert'],
  ['omapclear', 'omapc', 'operatorPending'],
] as const) {
  Vim.defineEx(name, prefix, () => clearContext(ctx));
}

// 使っている間に打った :unmap も、足した割り当てだけを外す（既定のキーを外すと
// @replit/codemirror-vim の表が崩れ、mapclear が既定のキーまで消すため）
Vim.defineEx('unmap', 'unm', (_cm: unknown, params: { args?: string[] }) => {
  const lhs = params.args?.[0];
  if (lhs === undefined) return;
  const i = applied.map((a) => a.lhs === lhs && a.ctx === undefined).lastIndexOf(true);
  // vimrc の割り当てのほか（使っている間に :map で足したもの・既定のキー）は外さない
  if (i < 0)
    throw new Error(`No such mapping: ${lhs}（:unmap で外せるのは vimrc の割り当てだけです）`);
  Vim.unmap(lhs, undefined as unknown as string);
  applied.splice(i, 1);
});

// ---- OS のクリップボード（set clipboard=unnamed / unnamedplus のときだけ。Q-036 の決定 6） ----
interface RegisterLike {
  linewise: boolean;
  blockwise: boolean;
  setText(text?: string, linewise?: boolean, blockwise?: boolean): void;
  pushText(text: string, linewise?: boolean): void;
  clear(): void;
  toString(): string;
}
interface RegisterControllerLike {
  unnamedRegister: RegisterLike;
  pushText(
    name: string | undefined,
    operator: string,
    text: string,
    linewise?: boolean,
    blockwise?: boolean,
  ): void;
  getRegister(name?: string): RegisterLike;
}

const clip = {
  on: false,
  /** 貼り付けに使う文字（OS のクリップボードから読んだもの、または最後にヤンクしたもの） */
  text: '',
  /** 最後にヤンクして OS に書いた文字（同じなら、行ごとのヤンクだったかを覚えておく） */
  written: '',
  linewise: false,
  blockwise: false,
  patched: false,
  /** 書いた回数（読み取りの途中でヤンクしたら、読み取りの結果を捨てる） */
  writes: 0,
};

/** Windows は OS のクリップボードの改行を CRLF にするので、比べる・貼る前に LF にそろえる */
const lf = (t: string) => t.replace(/\r\n/g, '\n');

function writeClipboard(text: string, linewise: boolean, blockwise: boolean) {
  clip.writes++;
  clip.text = lf(text);
  clip.written = lf(text);
  clip.linewise = linewise;
  clip.blockwise = blockwise;
  void navigator.clipboard?.writeText(text).catch(() => undefined);
}

/** OS のクリップボードを読んでおく（貼り付けは同期で行われるので、先に読む。フォーカスのたびに） */
function refreshClipboard() {
  if (!clip.on) return;
  const writes = clip.writes;
  void navigator.clipboard
    ?.readText()
    .then((t) => {
      // 読んでいる間にヤンクしていれば、読んだのは古い中身なので捨てる
      if (clip.writes !== writes) return;
      const n = lf(t);
      if (n !== clip.written) clip.text = n;
    })
    .catch(() => undefined);
}

/** 名前のないレジスタ（"）を OS のクリップボードにつなぐ。1 度だけ差し込み、clip.on で切り替える */
function patchRegisters() {
  if (clip.patched) return;
  clip.patched = true;
  const rc = Vim.getVimGlobalState_().registerController as unknown as RegisterControllerLike;
  const origPush = rc.pushText.bind(rc);
  const origGet = rc.getRegister.bind(rc);
  const unnamed = rc.unnamedRegister;
  const origUnnamedSet = unnamed.setText.bind(unnamed);
  /** 名前つきのレジスタ（"a など）へのヤンクの間は、OS のクリップボードに書かない */
  let named = false;
  const clipRegister: RegisterLike = {
    get linewise() {
      return clip.text === clip.written && clip.linewise;
    },
    get blockwise() {
      return clip.text === clip.written && clip.blockwise;
    },
    setText(text = '', linewise = false, blockwise = false) {
      writeClipboard(text, linewise, blockwise);
    },
    pushText(text, linewise = false) {
      writeClipboard(clip.text + (linewise ? '\n' : '') + text, linewise, false);
    },
    clear() {
      writeClipboard('', false, false);
    },
    toString: () => clip.text,
  };
  rc.getRegister = (name) => (clip.on && (!name || name === '"') ? clipRegister : origGet(name));
  // 名前のないレジスタに入る文字は、ヤンク・削除（pushText）もビジュアルモードの p で置き換えた文字も、
  // 最後は unnamedRegister.setText を通る。ここで OS のクリップボードにも書く
  unnamed.setText = (text = '', linewise = false, blockwise = false) => {
    origUnnamedSet(text, linewise, blockwise);
    if (clip.on && !named) writeClipboard(text, linewise, blockwise);
  };
  rc.pushText = (name, operator, text, linewise, blockwise) => {
    named = !!name && name !== '"';
    try {
      origPush(name, operator, text, linewise, blockwise);
    } finally {
      named = false;
    }
  };
  window.addEventListener('focus', refreshClipboard);
  // 本文の中のコピー・切り取り（挿入モードの Ctrl+C など）でも、OS のクリップボードを読み直す
  document.addEventListener('copy', () => setTimeout(refreshClipboard, 0));
  document.addEventListener('cut', () => setTimeout(refreshClipboard, 0));
}

function setClipboard(on: boolean) {
  clip.on = on;
  if (on) {
    patchRegisters();
    refreshClipboard();
  }
}

// ---- 見た目（今の CSS 変数を参照する。詳細設計 9.9） ----
const theme = Prec.highest(
  EditorView.theme({
    '&': {
      height: '100%',
      backgroundColor: 'transparent',
      color: 'var(--fg)',
      fontFamily: 'var(--font-family)',
      fontSize: 'var(--font-size)',
    },
    // 入力欄のフォーカスの枠は出さない（F-001。Q-023）
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': {
      fontFamily: 'inherit',
      lineHeight: '1.6',
      scrollbarWidth: 'thin',
      scrollbarColor: 'color-mix(in srgb, var(--fg) 30%, transparent) transparent',
    },
    '.cm-content': { padding: '10px 12px', caretColor: 'var(--accent)' },
    '.cm-line': { padding: '0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)' },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
      backgroundColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
    },
    // ノーマルモードのブロックのカーソル: 強調色の上に背景の色で文字を書く
    '.cm-vimCursorLayer .cm-fat-cursor': {
      background: 'var(--accent)',
      color: 'var(--bg)',
    },
    '&:not(.cm-focused) .cm-vimCursorLayer .cm-fat-cursor': {
      background: 'none',
      outline: 'solid 1px var(--accent)',
      color: 'transparent !important',
    },
    '.cm-panels': { backgroundColor: 'var(--bar)', color: 'var(--bar-fg)' },
    '.cm-panels-bottom': {
      borderTop: '1px solid color-mix(in srgb, var(--bar-fg) 10%, transparent)',
    },
    '.cm-vim-panel input': { color: 'inherit', fontFamily: 'inherit' },
    '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--accent) 30%, transparent)' },
  }),
);

const clamp = (n: number, max: number) => Math.max(0, Math.min(Number.isFinite(n) ? n : 0, max));

/**
 * ノーマルモードのカーソルの位置。Vim と同じく、行の末尾（最後の文字の後ろ）には置かず、
 * 最後の文字の上にする（textarea から引き継いだカーソルが行末にあることが多いため）
 */
export function normalCursor(text: string, pos: number): number {
  const p = clamp(pos, text.length);
  const atLineEnd = p === text.length || text[p] === '\n';
  const lineEmpty = p === 0 || text[p - 1] === '\n';
  if (!atLineEnd || lineEmpty) return p;
  // 最後の文字が絵文字など（UTF-16 で 2 つ）なら、その頭に置く
  const low = text.charCodeAt(p - 1);
  const high = p >= 2 ? text.charCodeAt(p - 2) : 0;
  const pair = low >= 0xdc00 && low <= 0xdfff && high >= 0xd800 && high <= 0xdbff;
  return pair ? p - 2 : p - 1;
}

export function createVimEditor(opts: VimEditorOptions): VimEditor {
  const editable = new Compartment();
  const readOnlyComp = new Compartment();
  const settingsComp = new Compartment();
  let insert = false;
  let readOnly = false;
  let composing = false;
  let editableNow = false;
  /** 挿入モードの Tab で入れる文字（set の expandtab・shiftwidth・tabstop から。無ければタブ） */
  let tabText = '\t';

  const view = new EditorView({
    parent: opts.parent,
    state: EditorState.create({
      doc: opts.text,
      selection: EditorSelection.cursor(normalCursor(opts.text, opts.cursor)),
      extensions: [
        // vim() はほかのキーの割り当てより先に置く（@replit/codemirror-vim の使い方）
        vim(),
        history(),
        drawSelection(),
        EditorView.lineWrapping,
        theme,
        // ノーマルモードで始まる。挿入モードのときだけ contenteditable にする
        editable.of(EditorView.editable.of(false)),
        // contenteditable でなくてもフォーカスを持ち、キーを受けられるようにする
        EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': 'メモ' }),
        readOnlyComp.of(EditorState.readOnly.of(false)),
        // 挿入モードの Tab は字下げの文字を入れる（入れないとフォーカスが本文の外へ出る）
        Prec.high(
          keymap.of([
            {
              key: 'Tab',
              run(v) {
                if (!insert || readOnly) return false;
                v.dispatch(v.state.replaceSelection(tabText), {
                  userEvent: 'input.type',
                  scrollIntoView: true,
                });
                return true;
              },
            },
          ]),
        ),
        settingsComp.of([]),
        inputGuard({ insertMode: () => insert, composing: () => composing }),
        EditorView.domEventHandlers({
          compositionstart() {
            composing = true;
          },
          compositionend() {
            queueMicrotask(() => {
              composing = false;
            });
          },
        }),
        EditorView.updateListener.of((u) => {
          if (!u.docChanged) return;
          if (u.transactions.some((t) => t.annotation(pinMemoChange) === 'load')) return;
          opts.onInput();
        }),
      ],
    }),
  });

  // 挿入モード（置き換えを含む）で、編集できるときだけ contenteditable にする。
  // モードの知らせは CodeMirror の更新の途中に来ることがあるので、終わってから切り替える
  const syncEditable = () => {
    const next = insert && !readOnly;
    if (next === editableNow) return;
    editableNow = next;
    view.dispatch({ effects: editable.reconfigure(EditorView.editable.of(next)) });
  };
  const cm = getCM(view);
  cm?.on('vim-mode-change', (e: { mode: string; subMode?: string }) => {
    insert = e.mode === 'insert' || e.mode === 'replace';
    opts.onMode(vimModeLabel(e.mode, e.subMode));
    queueMicrotask(syncEditable);
  });
  opts.onMode(vimModeLabel('normal'));
  current = opts;

  const editor: VimEditor = {
    getText: () => view.state.doc.toString(),
    setText(text) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: EditorSelection.cursor(clamp(view.state.selection.main.head, text.length)),
        annotations: [pinMemoChange.of('load'), Transaction.addToHistory.of(false)],
      });
    },
    insertText(text) {
      view.dispatch(view.state.replaceSelection(text), {
        annotations: [pinMemoChange.of('insert'), Transaction.userEvent.of('input')],
        scrollIntoView: true,
      });
      view.focus();
    },
    setReadOnly(r) {
      readOnly = r;
      view.dispatch({ effects: readOnlyComp.reconfigure(EditorState.readOnly.of(r)) });
      syncEditable();
    },
    focus: () => view.focus(),
    hasFocus: () => view.hasFocus,
    cursor: () => view.state.selection.main.head,
    setCursor(pos) {
      view.dispatch({ selection: EditorSelection.cursor(clamp(pos, view.state.doc.length)) });
    },
    destroy() {
      if (current === opts) current = null;
      // Vim モードを切ったら、OS のクリップボードを読みに行かない
      setClipboard(false);
      view.destroy();
    },
    applyConfig(cfg) {
      // 前の vimrc の割り当てを外してから、書いた順に流す（読めない割り当ては飛ばす）。
      // unmap は vimrc で足したものだけ（core が既定のキーの unmap を飛ばす）
      clearAll();
      for (const c of vimCalls(cfg.result)) {
        try {
          // モードが無いもの（undefined）は map と同じく、ノーマル・ビジュアル・オペレーター待ち
          const ctx = c.ctx as string;
          if (c.fn === 'map' || c.fn === 'noremap') {
            if (c.fn === 'map') Vim.map(c.lhs, c.rhs, ctx);
            else Vim.noremap(c.lhs, c.rhs, ctx);
            applied.push({ lhs: c.lhs, ctx: c.ctx });
          } else if (c.fn === 'unmap') {
            const i = applied.map((a) => a.lhs === c.lhs && a.ctx === c.ctx).lastIndexOf(true);
            if (i >= 0) {
              Vim.unmap(c.lhs, ctx);
              applied.splice(i, 1);
            }
          } else if (c.ctx === undefined) {
            clearAll();
          } else {
            clearContext(c.ctx);
          }
        } catch {
          // Vim が受け付けない割り当て（core で読めても、Vim の側で弾かれるもの）は飛ばす
        }
      }
      const es = editorSettings(cfg.result);
      tabText = es.indentUnit ?? '\t';
      view.dispatch({
        effects: settingsComp.reconfigure([
          es.tabSize === null ? [] : EditorState.tabSize.of(es.tabSize),
          es.indentUnit === null ? [] : indentUnit.of(es.indentUnit),
        ]),
      });
      // 書かれていなければ既定に戻す（前の vimrc の値を残さない）
      // textwidth はこの本文ごとの値（cm に当てる）。0・1 は @replit/codemirror-vim が受け付けないので既定にする
      const tw = es.textwidth !== null && es.textwidth >= 2 ? es.textwidth : DEFAULT_TEXTWIDTH;
      if (cm) Vim.setOption('textwidth', tw, cm as never);
      setClipboard(es.clipboard);
    },
  };
  return editor;
}

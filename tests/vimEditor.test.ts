// Vim モードの本文（src/memo/vimEditor.ts。Q-036）を jsdom の上で動かす。
// 本物の CodeMirror と @replit/codemirror-vim に、Vim.handleKey でキーを送る。
// 描き方（カーソル・IME の窓）は E2E とスクリーンショット、実機の確認で見る。
import { Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { getCM, Vim } from '@replit/codemirror-vim';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VimConfig, VimrcResult } from '../src/lib/vimConfig';
import {
  createVimEditor,
  normalCursor,
  type VimEditor,
  type VimEditorOptions,
} from '../src/memo/vimEditor';

// jsdom の Range には大きさを測る関数が無い（ビジュアル矩形などで CodeMirror が測る）。空の値で足す
const rangeProto = Range.prototype as unknown as Record<string, unknown>;
rangeProto.getClientRects ??= () => [];
rangeProto.getBoundingClientRect ??= () => new DOMRect();

interface Harness {
  editor: VimEditor;
  view: EditorView;
  modes: string[];
  inputs: number;
  calls: string[];
  keys(...ks: string[]): void;
  flush(): Promise<void>;
}

const editors: VimEditor[] = [];

afterEach(() => {
  for (const e of editors.splice(0)) {
    // vimrc の割り当ては Vim 全体のものなので、次の場面に残さない
    e.applyConfig(cfg({}));
    e.destroy();
  }
  document.body.replaceChildren();
});

function harness(text = 'abc\ndef', cursor = 0): Harness {
  const parent = document.createElement('div');
  document.body.append(parent);
  const h = { modes: [] as string[], inputs: 0, calls: [] as string[] } as Harness;
  const opts: VimEditorOptions = {
    parent,
    text,
    cursor,
    onInput: () => {
      h.inputs++;
    },
    onMode: (l) => void h.modes.push(l),
    onWrite: () => void h.calls.push('write'),
    onQuit: () => void h.calls.push('quit'),
    onWriteQuit: () => void h.calls.push('writeQuit'),
  };
  h.editor = createVimEditor(opts);
  editors.push(h.editor);
  const content = parent.querySelector('.cm-content') as HTMLElement;
  h.view = EditorView.findFromDOM(content) as EditorView;
  const cm = getCM(h.view);
  h.keys = (...ks) => {
    for (const k of ks) Vim.handleKey(cm as never, k, 'user');
  };
  h.flush = () => new Promise((r) => setTimeout(r, 0));
  return h;
}

/** 利用者が打った文字のような変更（ブラウザの入力から来たもの） */
function typed(view: EditorView, text: string, userEvent = 'input.type') {
  const { head } = view.state.selection.main;
  view.dispatch({
    changes: { from: head, insert: text },
    annotations: Transaction.userEvent.of(userEvent),
  });
}

const cfg = (r: Partial<VimrcResult>): VimConfig => ({
  enabled: true,
  path: '/vimrc',
  defaultPath: true,
  result: { leader: '\\', mappings: [], options: [], skipped: [], ...r },
  error: null,
  conflicts: [],
});

describe('Vim モードの本文', () => {
  it('ノーマルモードで始まり、本文とカーソルを引き継ぐ', () => {
    const h = harness('hello', 2);
    expect(h.editor.getText()).toBe('hello');
    expect(h.editor.cursor()).toBe(2);
    expect(h.modes).toEqual(['NORMAL']);
    // ノーマルモードでは contenteditable にしない（IME の文字も入らない）
    expect(h.view.contentDOM.getAttribute('contenteditable')).toBe('false');
    expect(h.view.contentDOM.getAttribute('tabindex')).toBe('0');
  });

  it('ノーマルモードでは、打った文字・IME の文字・貼り付けを捨てる（F-022）', () => {
    const h = harness('abc');
    typed(h.view, 'x');
    typed(h.view, 'にほんご', 'input.type.compose');
    h.view.contentDOM.dispatchEvent(new CompositionEvent('compositionstart'));
    typed(h.view, 'にほんご', 'input.type.compose');
    typed(h.view, 'pasted', 'input.paste');
    typed(h.view, 'dropped', 'input.drop');
    // 変換中でない input.type.compose は Vim のコマンドの変更なので通る（ここでは 1 回目）
    expect(h.editor.getText()).toBe('にほんごabc');
    expect(h.inputs).toBe(1);
  });

  it('i で挿入モードに入ると contenteditable になり、打った文字が入る。Esc で戻る', async () => {
    const h = harness('abc');
    h.keys('i');
    expect(h.modes.at(-1)).toBe('INSERT');
    await h.flush();
    expect(h.view.contentDOM.getAttribute('contenteditable')).toBe('true');
    typed(h.view, 'X');
    expect(h.editor.getText()).toBe('Xabc');
    h.keys('<Esc>');
    expect(h.modes.at(-1)).toBe('NORMAL');
    await h.flush();
    expect(h.view.contentDOM.getAttribute('contenteditable')).toBe('false');
    typed(h.view, 'Y');
    expect(h.editor.getText()).toBe('Xabc');
  });

  it('Vim のコマンドで本文を変えられ、保存の要求が出る（x・dd・p・u）', () => {
    const h = harness('abc\ndef');
    h.keys('x');
    expect(h.editor.getText()).toBe('bc\ndef');
    h.keys('d', 'd');
    expect(h.editor.getText()).toBe('def');
    h.keys('p');
    expect(h.editor.getText()).toBe('def\nbc');
    h.keys('u');
    expect(h.editor.getText()).toBe('def');
    expect(h.inputs).toBeGreaterThanOrEqual(4);
  });

  it('ビジュアルモードの札と、V で行ごと', () => {
    const h = harness('abc');
    h.keys('v');
    expect(h.modes.at(-1)).toBe('VISUAL');
    h.keys('<Esc>', 'V');
    expect(h.modes.at(-1)).toBe('V-LINE');
    h.keys('<Esc>');
    expect(h.modes.at(-1)).toBe('NORMAL');
  });

  it('読み込み（setText）は保存の要求を出さず、元に戻すの履歴にも入らない', () => {
    const h = harness('abc');
    h.editor.setText('xyz');
    expect(h.editor.getText()).toBe('xyz');
    expect(h.inputs).toBe(0);
    h.keys('u');
    expect(h.editor.getText()).toBe('xyz');
  });

  it('日付などの文字は、ノーマルモードでもカーソルの位置に入り、保存の要求が出る', () => {
    const h = harness('abc', 1);
    h.editor.insertText('2026-12-12');
    expect(h.editor.getText()).toBe('a2026-12-12bc');
    expect(h.inputs).toBe(1);
  });

  it('編集できないとき（読み込めなかった・終了のあと）は、挿入モードでも contenteditable にしない', async () => {
    const h = harness('abc');
    h.editor.setReadOnly(true);
    h.keys('i');
    await h.flush();
    expect(h.view.contentDOM.getAttribute('contenteditable')).toBe('false');
    h.keys('<Esc>', 'x');
    expect(h.editor.getText()).toBe('abc');
    h.editor.setReadOnly(false);
    h.keys('x');
    expect(h.editor.getText()).toBe('bc');
  });

  it('vimrc の割り当てを当て、読み直すと前の割り当ては外れる（F-021）', () => {
    const h = harness('abc\ndef');
    h.editor.applyConfig(
      cfg({
        mappings: [
          { line: 1, kind: 'map', context: 'normal', lhs: 'Q', rhs: 'dd', noremap: true },
          { line: 2, kind: 'map', context: 'insert', lhs: 'jk', rhs: '<Esc>', noremap: true },
        ],
      }),
    );
    h.keys('Q');
    expect(h.editor.getText()).toBe('def');
    h.keys('i', 'j', 'k');
    expect(h.modes.at(-1)).toBe('NORMAL');
    h.editor.applyConfig(cfg({}));
    h.keys('Q');
    expect(h.editor.getText()).toBe('def');
  });

  it('壊れた割り当ては飛ばし、残りは当てる', () => {
    const h = harness('abc');
    const spy = vi.spyOn(Vim, 'noremap').mockImplementationOnce(() => {
      throw new Error('だめ');
    });
    h.editor.applyConfig(
      cfg({
        mappings: [
          { line: 1, kind: 'map', context: 'normal', lhs: 'Q', rhs: 'x', noremap: true },
          { line: 2, kind: 'map', context: 'normal', lhs: 'Z', rhs: 'x', noremap: false },
        ],
      }),
    );
    spy.mockRestore();
    h.keys('Z');
    expect(h.editor.getText()).toBe('bc');
  });

  it('set の tabstop・shiftwidth・expandtab が字下げに効く', () => {
    const h = harness('abc');
    h.editor.applyConfig(
      cfg({
        options: [
          { line: 1, name: 'shiftwidth', value: 4 },
          { line: 1, name: 'expandtab', value: true },
        ],
      }),
    );
    h.keys('>', '>');
    expect(h.editor.getText()).toBe('    abc');
  });

  it(':w・:q・:wq を pin-memo の保存・隠すにつなぐ', () => {
    const h = harness('abc');
    for (const cmd of ['write', 'quit', 'wq', 'xit']) Vim.handleEx(getCM(h.view) as never, cmd);
    expect(h.calls).toEqual(['write', 'quit', 'writeQuit', 'writeQuit']);
  });

  it('clipboard=unnamed のときだけ、ヤンクを OS のクリップボードに書く（Q-036 の決定 6）', async () => {
    const written: string[] = [];
    const clipboard = {
      writeText: vi.fn(async (t: string) => void written.push(t)),
      readText: vi.fn(async () => 'from-os'),
    };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
    try {
      const h = harness('abc\ndef');
      h.keys('y', 'y');
      expect(written).toEqual([]);
      h.editor.applyConfig(cfg({ options: [{ line: 1, name: 'clipboard', value: 'unnamed' }] }));
      await h.flush();
      // OS のクリップボードの中身で貼り付ける
      h.keys('G', 'p');
      expect(h.editor.getText()).toBe('abc\ndfrom-osef');
      h.keys('y', 'y');
      expect(written.at(-1)).toBe('dfrom-osef\n');
      // 行ごとにヤンクしたものは行ごとに貼る
      h.keys('P');
      expect(h.editor.getText()).toBe('abc\ndfrom-osef\ndfrom-osef');
      // 切るとつながない
      h.editor.applyConfig(cfg({}));
      h.keys('y', 'y');
      expect(written).toHaveLength(1);
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('引き継いだカーソルが行末なら、最後の文字の上に置く（Vim のノーマルモードと同じ）', () => {
    expect(normalCursor('abc', 3)).toBe(2);
    expect(normalCursor('abc\ndef', 3)).toBe(2);
    expect(normalCursor('abc\n\ndef', 4)).toBe(4);
    expect(normalCursor('abc', 1)).toBe(1);
    expect(normalCursor('', 0)).toBe(0);
    expect(normalCursor('abc', 99)).toBe(2);
    // 絵文字（UTF-16 で 2 つ）の途中には置かない
    expect(normalCursor('todo 😀', 7)).toBe(5);
    expect(normalCursor('😀\nx', 2)).toBe(0);
    const h = harness('abc', 3);
    h.keys('x');
    expect(h.editor.getText()).toBe('ab');
  });

  it('既定のキーを unmap したあとに当て直しても、ほかの既定のキーは消えない', () => {
    const h = harness('abc def\nxyz');
    const unmapA = cfg({
      mappings: [{ line: 1, kind: 'unmap', context: null, lhs: '<C-a>', rhs: '', noremap: false }],
    });
    h.editor.applyConfig(unmapA);
    h.editor.applyConfig(unmapA);
    h.editor.applyConfig(cfg({}));
    // vimrc の mapclear も、vimrc で足した割り当てだけを外す
    h.editor.applyConfig(
      cfg({
        mappings: [
          { line: 1, kind: 'map', context: 'normal', lhs: 'Q', rhs: 'x', noremap: true },
          { line: 2, kind: 'mapclear', context: null, lhs: '', rhs: '', noremap: false },
        ],
      }),
    );
    h.keys('w', 'x');
    expect(h.editor.getText()).toBe('abc ef\nxyz');
    h.keys('d', 'd');
    expect(h.editor.getText()).toBe('xyz');
    h.keys('Q');
    expect(h.editor.getText()).toBe('xyz');
  });

  it('textwidth は vimrc から消して読み直すと既定に戻る', () => {
    const h = harness('abc');
    h.editor.applyConfig(cfg({ options: [{ line: 1, name: 'textwidth', value: 40 }] }));
    expect(Vim.getOption('textwidth', getCM(h.view) as never)).toBe(40);
    h.editor.applyConfig(cfg({}));
    expect(Vim.getOption('textwidth', getCM(h.view) as never)).toBe(80);
  });

  it('vimrc の unmap は足した割り当てだけを外し、モードつきの mapclear はそのモードだけを外す', () => {
    const h = harness('abcdef');
    const m = (
      line: number,
      kind: 'map' | 'unmap' | 'mapclear',
      context: 'normal' | 'visual' | 'insert' | null,
      lhs = '',
      rhs = '',
    ) => ({ line, kind, context, lhs, rhs, noremap: true });
    h.editor.applyConfig(
      cfg({
        mappings: [
          m(1, 'map', 'normal', 'Q', 'x'),
          m(2, 'map', 'normal', 'Z', 'x'),
          m(3, 'unmap', 'normal', 'Q'),
          m(4, 'map', 'insert', 'jk', '<Esc>'),
          m(5, 'mapclear', 'insert'),
        ],
      }),
    );
    h.keys('Q');
    expect(h.editor.getText()).toBe('abcdef');
    h.keys('Z');
    expect(h.editor.getText()).toBe('bcdef');
    h.keys('i', 'j', 'k');
    expect(h.modes.at(-1)).toBe('INSERT');
  });

  it('使っている間に打った :unmap も、足した割り当てだけを外す（既定のキーは残る）', () => {
    const h = harness('abc def');
    h.editor.applyConfig(
      cfg({
        mappings: [{ line: 1, kind: 'map', context: null, lhs: 'Q', rhs: 'x', noremap: true }],
      }),
    );
    Vim.handleEx(getCM(h.view) as never, 'unmap Q');
    // 既定のキーは外さず、「No such mapping」で知らせる（組み込みの :unmap と同じく例外）
    expect(() => Vim.handleEx(getCM(h.view) as never, 'unmap w')).toThrow(/No such mapping/);
    h.keys('Q');
    expect(h.editor.getText()).toBe('abc def');
    h.keys('w', 'x');
    expect(h.editor.getText()).toBe('abc ef');
  });

  it('textwidth の 0・1 は既定にする', () => {
    const h = harness('abc');
    h.editor.applyConfig(cfg({ options: [{ line: 1, name: 'textwidth', value: 0 }] }));
    expect(Vim.getOption('textwidth', getCM(h.view) as never)).toBe(80);
  });

  it('クリップボードの CRLF（Windows）を LF にそろえ、行ごとのヤンクは行ごとに貼る', async () => {
    let os = '';
    const clipboard = {
      writeText: vi.fn(async (t: string) => {
        os = t.replace(/\n/g, '\r\n');
      }),
      readText: vi.fn(async () => os),
    };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
    try {
      const h = harness('abc\ndef');
      h.editor.applyConfig(cfg({ options: [{ line: 1, name: 'clipboard', value: 'unnamed' }] }));
      await h.flush();
      h.keys('y', 'y');
      await h.flush();
      window.dispatchEvent(new Event('focus'));
      await h.flush();
      h.keys('p');
      expect(h.editor.getText()).toBe('abc\nabc\ndef');
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('使っている間に打った :mapclear のあとの :unmap は、既定のキーを外さない', () => {
    const h = harness('abc def');
    h.editor.applyConfig(
      cfg({
        mappings: [{ line: 1, kind: 'map', context: null, lhs: 'w', rhs: 'b', noremap: true }],
      }),
    );
    Vim.handleEx(getCM(h.view) as never, 'mapclear');
    expect(() => Vim.handleEx(getCM(h.view) as never, 'unmap w')).toThrow(/No such mapping/);
    h.editor.applyConfig(cfg({}));
    h.keys('w', 'x');
    expect(h.editor.getText()).toBe('abc ef');
  });

  it('clipboard=unnamed: 矩形のヤンクは矩形で覚え、名前つきのレジスタは書かず、本文の中のコピーのあとは OS の中身を読み直す', async () => {
    let os = '';
    const clipboard = {
      writeText: vi.fn(async (t: string) => {
        os = t;
      }),
      readText: vi.fn(async () => os),
    };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
    try {
      const h = harness('ab\ncd\nef');
      h.editor.applyConfig(cfg({ options: [{ line: 1, name: 'clipboard', value: 'unnamed' }] }));
      await h.flush();
      // 矩形のヤンク（ビジュアル矩形の y と同じ呼び出し）は、矩形のまま覚える
      const rc = Vim.getVimGlobalState_().registerController as unknown as {
        pushText(n: string | undefined, op: string, t: string, l: boolean, b: boolean): void;
        getRegister(n?: string): { blockwise: boolean; linewise: boolean; toString(): string };
      };
      rc.pushText(undefined, 'yank', 'a\nc', false, true);
      expect(os).toBe('a\nc');
      expect(rc.getRegister().blockwise).toBe(true);
      // 名前つきのレジスタ（"a）へのヤンクは OS に書かない
      rc.pushText('a', 'yank', 'named', false, false);
      expect(os).toBe('a\nc');
      // ほかの所でコピーされた（OS の中身が変わった）
      os = 'XYZ';
      document.dispatchEvent(new Event('copy'));
      await h.flush();
      await h.flush();
      h.keys('g', 'g', '0', 'P');
      expect(h.editor.getText()).toBe('XYZab\ncd\nef');
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('挿入モードの Tab は字下げの文字を入れる（ノーマルモードでは何もしない）', async () => {
    const h = harness('abc');
    const tab = () =>
      h.view.contentDOM.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }),
      );
    tab();
    expect(h.editor.getText()).toBe('abc');
    h.keys('I');
    await h.flush();
    tab();
    expect(h.editor.getText()).toBe('\tabc');
    h.keys('<Esc>');
    h.editor.applyConfig(
      cfg({
        options: [
          { line: 1, name: 'shiftwidth', value: 4 },
          { line: 1, name: 'expandtab', value: true },
        ],
      }),
    );
    h.keys('I');
    await h.flush();
    tab();
    expect(h.editor.getText()).toBe('\t    abc');
  });

  it('clipboard=unnamed: OS の中身を読んでいる間にヤンクしたら、読んだ古い中身は捨てる', async () => {
    let release: (t: string) => void = () => {};
    const clipboard = {
      writeText: vi.fn(async () => undefined),
      readText: vi.fn(() => new Promise<string>((r) => (release = r))),
    };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
    try {
      const h = harness('abc\ndef');
      h.editor.applyConfig(cfg({ options: [{ line: 1, name: 'clipboard', value: 'unnamed' }] }));
      h.keys('y', 'y');
      release('old');
      await h.flush();
      h.keys('G', 'p');
      expect(h.editor.getText()).toBe('abc\ndef\nabc');
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});

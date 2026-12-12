// 本文の入れ物の textarea 版（Q-036）。Vim モードを切っているときは今と同じ動き。
import { describe, expect, it } from 'vitest';
import { textareaEditor } from '../src/lib/bodyEditor';

function make(value = 'abc') {
  const ta = document.createElement('textarea');
  ta.value = value;
  document.body.append(ta);
  const commands: string[] = [];
  const doc = Object.assign(Object.create(document), {
    execCommand(cmd: string, _ui: boolean, v: string) {
      commands.push(`${cmd}:${v}`);
      return false;
    },
  }) as Document;
  Object.defineProperty(doc, 'activeElement', { get: () => document.activeElement });
  return { ta, ed: textareaEditor(ta, doc), commands };
}

describe('textarea の入れ物', () => {
  it('本文の読み書き・読むだけ・フォーカス', () => {
    const { ta, ed } = make();
    expect(ed.getText()).toBe('abc');
    ed.setText('xyz');
    expect(ta.value).toBe('xyz');
    ed.setReadOnly(true);
    expect(ta.readOnly).toBe(true);
    ed.focus();
    expect(ed.hasFocus()).toBe(true);
    ta.blur();
    expect(ed.hasFocus()).toBe(false);
  });

  it('カーソルの位置を読み書きし、範囲の外は端に寄せる', () => {
    const { ed } = make('hello');
    ed.setCursor(3);
    expect(ed.cursor()).toBe(3);
    ed.setCursor(99);
    expect(ed.cursor()).toBe(5);
    ed.setCursor(-1);
    expect(ed.cursor()).toBe(0);
  });

  it('文字はカーソルの位置に入れる（insertText が使えなければ setRangeText）', () => {
    const { ta, ed, commands } = make('ac');
    ed.setCursor(1);
    ed.insertText('b');
    expect(commands).toEqual(['insertText:b']);
    expect(ta.value).toBe('abc');
  });

  it('片付けると隠すだけで、消さない（切ったときに戻すため）', () => {
    const { ta, ed } = make();
    ed.destroy();
    expect(ta.hidden).toBe(true);
    expect(ta.isConnected).toBe(true);
  });
});

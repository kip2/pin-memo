import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { hotkeyFromEvent, type KeyLike, mainKeyFromCode } from '../src/lib/hotkeyCapture';
import {
  CAPTURE_HINT,
  CAPTURE_PROMPT,
  captureStep,
  UNSUPPORTED_KEY,
} from '../src/lib/shortcutCapture';
import { insertAtCursor } from '../src/lib/textInsert';
import { startHiddenWindow } from '../src/lib/windowStartup';

const key = (code: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe('ショートカットキーのウィンドウの入力モード（Q-030）', () => {
  it('案内の文', () => {
    expect(CAPTURE_PROMPT).toBe('キーを押してください');
    expect(CAPTURE_HINT).toContain('Esc でやめる');
  });

  it('Esc でやめ、Tab はブラウザに任せる', () => {
    expect(captureStep(key('Escape'), 'windows')).toEqual({ kind: 'cancel' });
    expect(captureStep(key('Tab'), 'windows')).toEqual({ kind: 'pass' });
    expect(captureStep(key('Tab', { shiftKey: true }), 'windows')).toEqual({ kind: 'pass' });
  });

  it('修飾キーだけのあいだは、押している修飾キーを見せて待つ', () => {
    expect(captureStep(key('ControlLeft', { ctrlKey: true }), 'windows')).toEqual({
      kind: 'pending',
      label: 'Ctrl+…',
    });
    expect(captureStep(key('AltRight', { ctrlKey: true, altKey: true }), 'windows')).toEqual({
      kind: 'pending',
      label: 'Ctrl+Alt+…',
    });
    expect(captureStep(key('MetaLeft', { metaKey: true }), 'windows')).toEqual({
      kind: 'pending',
      label: 'Win+…',
    });
    // 修飾キーを離した直後（どれも押していない）
    expect(captureStep(key('ShiftLeft'), 'windows')).toEqual({
      kind: 'pending',
      label: CAPTURE_PROMPT,
    });
  });

  it('使えないキーは知らせて待つ', () => {
    expect(captureStep(key('Home', { ctrlKey: true }), 'windows')).toEqual({
      kind: 'pending',
      label: UNSUPPORTED_KEY,
    });
  });

  it('主キーを押したら、その組み合わせで決める（Ctrl+Esc なども）', () => {
    expect(captureStep(key('KeyP', { ctrlKey: true, altKey: true }), 'windows')).toEqual({
      kind: 'done',
      keys: 'Ctrl+Alt+P',
    });
    expect(captureStep(key('Escape', { ctrlKey: true }), 'windows')).toEqual({
      kind: 'done',
      keys: 'Ctrl+Esc',
    });
    expect(captureStep(key('Equal', { ctrlKey: true }), 'windows')).toEqual({
      kind: 'done',
      keys: 'Ctrl+=',
    });
    expect(captureStep(key('F2'), 'windows')).toEqual({ kind: 'done', keys: 'F2' });
  });

  it('性質: 決まるのは主キーがあるときだけで、その文字列は hotkeyFromEvent と同じ', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constantFrom('KeyA', 'Digit5', 'F5', 'Escape', 'Tab', 'ShiftLeft', 'Equal', 'ArrowUp'),
          fc.string({ maxLength: 10 }),
        ),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (c, ct, al, sh, me) => {
          const ev = key(c, { ctrlKey: ct, altKey: al, shiftKey: sh, metaKey: me });
          const s = captureStep(ev, 'linux');
          if (s.kind === 'done') {
            expect(mainKeyFromCode(c)).not.toBeNull();
            expect(s.keys).toBe(hotkeyFromEvent(ev));
          }
          if (s.kind === 'pending') expect(s.label.length).toBeGreaterThan(0);
        },
      ),
    );
  });
});

describe('本文に文字を入れる（Q-030）', () => {
  it('insertText が使えればそれで入れる（元に戻せる）', () => {
    const ta = document.createElement('textarea');
    const doc = { execCommand: () => true };
    expect(insertAtCursor(ta, '2026-12-11', doc)).toBe('command');
  });

  it('使えなければ、選んでいる範囲を置き換えて input を出す', () => {
    const ta = document.createElement('textarea');
    ta.value = 'abcdef';
    ta.setSelectionRange(2, 4);
    let inputs = 0;
    ta.addEventListener('input', () => inputs++);
    expect(insertAtCursor(ta, 'XY', { execCommand: () => false })).toBe('range');
    expect(ta.value).toBe('abXYef');
    expect(ta.selectionStart).toBe(4);
    expect(inputs).toBe(1);
    // execCommand が無い・投げる
    expect(insertAtCursor(ta, '!', {})).toBe('range');
    expect(
      insertAtCursor(ta, '?', {
        execCommand: () => {
          throw new Error('no');
        },
      }),
    ).toBe('range');
    expect(ta.value).toBe('abXY!?ef');
  });
});

describe('隠して作ったウィンドウを描画のあとで見せる（Q-030）', () => {
  const frame = (fn: () => void) => setTimeout(fn, 0);

  it('読み込み → 描画 → reveal → ready の順', async () => {
    const order: string[] = [];
    await startHiddenWindow({
      load: async () => void order.push('load'),
      reveal: () => void order.push('reveal'),
      ready: async () => void order.push('ready'),
      onError: () => void order.push('error'),
      requestFrame: frame,
    });
    expect(order).toEqual(['load', 'reveal', 'ready']);
  });

  it('読み込みに失敗しても、知らせてから見せる。ready の失敗では落ちない', async () => {
    const order: string[] = [];
    await startHiddenWindow({
      load: () => Promise.reject(new Error('x')),
      reveal: () => void order.push('reveal'),
      ready: () => Promise.reject(new Error('y')),
      onError: (e) => void order.push(`error:${String(e)}`),
      requestFrame: frame,
    });
    expect(order).toEqual(['error:Error: x', 'reveal']);
  });

  it('requestFrame を渡さなくても動く', async () => {
    let ready = false;
    await startHiddenWindow({
      load: async () => {},
      reveal: () => {},
      ready: async () => {
        ready = true;
      },
      onError: () => {},
    });
    expect(ready).toBe(true);
  });
});

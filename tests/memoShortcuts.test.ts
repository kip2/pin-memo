import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { hotkeyFromEvent, type KeyLike } from '../src/lib/hotkeyCapture';
import { hotkeyLabel } from '../src/lib/hotkeyLabel';
import { MEMO_SHORTCUTS, memoShortcutFromEvent } from '../src/lib/memoShortcuts';
import { DEFAULT_HOTKEY } from '../src/lib/settings';

const key = (code: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe('メモの中だけで効くキー（Q-028）', () => {
  it('Ctrl+Alt+T で常に最前面、F11 で全画面', () => {
    expect(memoShortcutFromEvent(key('KeyT', { ctrlKey: true, altKey: true }))).toBe('alwaysOnTop');
    expect(memoShortcutFromEvent(key('F11'))).toBe('fullscreen');
  });

  it('修飾キーが違えば反応しない（文字の入力・ほかの操作を邪魔しない）', () => {
    for (const k of [
      key('KeyT'),
      key('KeyT', { ctrlKey: true }),
      key('KeyT', { altKey: true }),
      key('KeyT', { ctrlKey: true, altKey: true, shiftKey: true }),
      key('KeyT', { ctrlKey: true, altKey: true, metaKey: true }),
      key('F11', { shiftKey: true }),
      key('F11', { ctrlKey: true }),
      key('F12'),
      key('KeyA', { ctrlKey: true }),
    ]) {
      expect(memoShortcutFromEvent(k)).toBeNull();
    }
  });

  it('一覧のキーの文字列は、そのキーを押したときの文字列と同じ（表示と判定が食い違わない）', () => {
    const events: Record<string, KeyLike> = {
      alwaysOnTop: key('KeyT', { ctrlKey: true, altKey: true }),
      fullscreen: key('F11'),
    };
    for (const d of MEMO_SHORTCUTS) {
      const ev = events[d.action] as KeyLike;
      expect(hotkeyFromEvent(ev)).toBe(d.keys);
      expect(memoShortcutFromEvent(ev)).toBe(d.action);
    }
    expect(hotkeyLabel('Ctrl+Alt+T', 'windows')).toBe('Ctrl+Alt+T');
    expect(hotkeyLabel('Ctrl+Alt+T', 'mac')).toBe('⌃⌥T');
  });

  it('既定の表示・非表示のキーとは重ならない', () => {
    expect(MEMO_SHORTCUTS.map((d) => d.keys)).not.toContain(DEFAULT_HOTKEY);
  });

  it('どんなキーでも、反応するのは一覧のキーをちょうど押したときだけ（プロパティ）', () => {
    const code = fc.oneof(
      fc.constantFrom('KeyT', 'F11', 'KeyE', 'F12', 'Space', 'Digit1'),
      fc.string({ maxLength: 8 }),
    );
    fc.assert(
      fc.property(
        code,
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (c, ct, al, sh, me) => {
          const ev = key(c, { ctrlKey: ct, altKey: al, shiftKey: sh, metaKey: me });
          const got = memoShortcutFromEvent(ev);
          const pressed = hotkeyFromEvent(ev);
          const def = MEMO_SHORTCUTS.find((d) => d.keys === pressed);
          expect(got).toBe(def?.action ?? null);
        },
      ),
    );
  });
});

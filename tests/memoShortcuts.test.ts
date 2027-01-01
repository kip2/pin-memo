import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { hotkeyFromEvent, type KeyLike } from '../src/lib/hotkeyCapture';
import { hotkeyLabel } from '../src/lib/hotkeyLabel';
import {
  DEFAULT_SHORTCUTS,
  dateStamp,
  isRepeatable,
  MEMO_SHORTCUTS,
  type MemoShortcut,
  memoShortcutFromEvent,
  memoShortcutLabel,
  parseKeys,
  type ShortcutMap,
  timeStamp,
  VISIBILITY_ID,
} from '../src/lib/memoShortcuts';
import { DEFAULT_HOTKEY } from '../src/lib/settings';

const key = (code: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});
const hit = (ev: KeyLike, map: ShortcutMap = DEFAULT_SHORTCUTS) => memoShortcutFromEvent(ev, map);

describe('メモの中だけで効くキー（Q-028・Q-030）', () => {
  it('既定のキー（英語配列での押し方）', () => {
    const cases: [KeyLike, MemoShortcut][] = [
      [key('KeyT', { ctrlKey: true, altKey: true }), 'alwaysOnTop'],
      [key('F11'), 'fullscreen'],
      [key('Equal', { ctrlKey: true, key: '=' }), 'fontLarger'],
      [key('Minus', { ctrlKey: true, key: '-' }), 'fontSmaller'],
      [key('Digit0', { ctrlKey: true, key: '0' }), 'fontReset'],
      [key('ArrowUp', { ctrlKey: true, altKey: true }), 'opacityUp'],
      [key('ArrowDown', { ctrlKey: true, altKey: true }), 'opacityDown'],
      [key('KeyL', { ctrlKey: true, shiftKey: true }), 'toggleScheme'],
      [key('Semicolon', { ctrlKey: true, key: ';' }), 'insertDate'],
      [key('Semicolon', { ctrlKey: true, shiftKey: true, key: ':' }), 'insertTime'],
      [key('Comma', { ctrlKey: true, key: ',' }), 'openSettings'],
    ];
    for (const [ev, action] of cases) expect(hit(ev)).toBe(action);
  });

  it('メモを隠すの既定のキーはなし。Esc では何も起きないが、保存された Esc は効く（Q-037）', () => {
    expect(DEFAULT_SHORTCUTS.hideMemo).toBe('');
    expect(hit(key('Escape', { key: 'Escape' }))).toBeNull();
    const saved: ShortcutMap = { ...DEFAULT_SHORTCUTS, hideMemo: 'Esc' };
    expect(hit(key('Escape', { key: 'Escape' }), saved)).toBe('hideMemo');
    expect(hit(key('Escape', { shiftKey: true }), saved)).toBeNull();
  });

  it('日本語配列: 刻印の「=」（Shift+-）・「^」の位置でも文字を大きく、Ctrl+Shift+; は時刻', () => {
    // 日本語配列の「-」のキーは code Minus。Shift で「=」が出る
    expect(hit(key('Minus', { ctrlKey: true, shiftKey: true, key: '=' }))).toBe('fontLarger');
    // 「^」のキーは英語配列の「=」と同じ位置（code Equal）
    expect(hit(key('Equal', { ctrlKey: true, key: '^' }))).toBe('fontLarger');
    expect(hit(key('Minus', { ctrlKey: true, key: '-' }))).toBe('fontSmaller');
    // 「;」のキーは code Semicolon。Shift で「+」が出るが、物理キーで合わせるので時刻
    expect(hit(key('Semicolon', { ctrlKey: true, key: ';' }))).toBe('insertDate');
    expect(hit(key('Semicolon', { ctrlKey: true, shiftKey: true, key: '+' }))).toBe('insertTime');
    expect(hit(key('Comma', { ctrlKey: true, key: ',' }))).toBe('openSettings');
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
      key('Equal', { key: '=' }),
      key('Equal', { ctrlKey: true, altKey: true, key: '=' }),
      key('Escape', { shiftKey: true }),
      key('ArrowUp', { ctrlKey: true }),
      key('Semicolon', { key: ';' }),
    ]) {
      expect(hit(k)).toBeNull();
    }
  });

  it('変えたキーで効き、「なし」の操作は効かない', () => {
    const map: ShortcutMap = { ...DEFAULT_SHORTCUTS, fontLarger: 'Ctrl+Alt+P', hideMemo: '' };
    expect(hit(key('KeyP', { ctrlKey: true, altKey: true }), map)).toBe('fontLarger');
    expect(hit(key('Equal', { ctrlKey: true, key: '=' }), map)).toBeNull();
    expect(hit(key('Escape'), map)).toBeNull();
  });

  it('一覧の既定のキーは、そのキーを押したときの文字列と同じ（表示と判定が食い違わない）', () => {
    // 既定が「なし」の操作（hideMemo。Q-037）は除く
    const events: Partial<Record<MemoShortcut, KeyLike>> = {
      alwaysOnTop: key('KeyT', { ctrlKey: true, altKey: true }),
      fullscreen: key('F11'),
      fontLarger: key('Equal', { ctrlKey: true }),
      fontSmaller: key('Minus', { ctrlKey: true }),
      fontReset: key('Digit0', { ctrlKey: true }),
      opacityUp: key('ArrowUp', { ctrlKey: true, altKey: true }),
      opacityDown: key('ArrowDown', { ctrlKey: true, altKey: true }),
      toggleScheme: key('KeyL', { ctrlKey: true, shiftKey: true }),
      insertDate: key('Semicolon', { ctrlKey: true }),
      insertTime: key('Semicolon', { ctrlKey: true, shiftKey: true }),
      openSettings: key('Comma', { ctrlKey: true }),
    };
    for (const d of MEMO_SHORTCUTS) {
      const ev = events[d.action];
      if (d.defaultKeys === '') {
        expect(ev).toBeUndefined();
        continue;
      }
      if (ev === undefined) throw new Error(`押し方がない: ${d.action}`);
      expect(hotkeyFromEvent(ev)).toBe(d.defaultKeys);
      expect(hit(ev)).toBe(d.action);
    }
    expect(hotkeyLabel('Ctrl+Alt+T', 'windows')).toBe('Ctrl+Alt+T');
    expect(hotkeyLabel('Ctrl+Alt+T', 'mac')).toBe('⌃⌥T');
    expect(hotkeyLabel('Ctrl+Alt+Up', 'windows')).toBe('Ctrl+Alt+↑');
    expect(hotkeyLabel('Esc', 'windows')).toBe('Esc');
    expect(hotkeyLabel('Ctrl+=', 'windows')).toBe('Ctrl+=');
  });

  it('既定のキーはどれも違い、表示・非表示のキーとも重ならない', () => {
    const keys = MEMO_SHORTCUTS.map((d) => d.defaultKeys).filter((k) => k !== '');
    expect(keys).toHaveLength(MEMO_SHORTCUTS.length - 1);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain(DEFAULT_HOTKEY);
  });

  it('名前・繰り返し', () => {
    expect(memoShortcutLabel('fontLarger')).toBe('文字を大きく');
    expect(memoShortcutLabel(VISIBILITY_ID)).toBe('メモの表示・非表示');
    expect(memoShortcutLabel('nope')).toBeNull();
    expect(isRepeatable('fontLarger')).toBe(true);
    expect(isRepeatable('opacityDown')).toBe(true);
    expect(isRepeatable('insertDate')).toBe(false);
    expect(isRepeatable('hideMemo')).toBe(false);
  });

  it('キーの文字列の分解', () => {
    expect(parseKeys('Ctrl+Shift+;')).toEqual({
      ctrl: true,
      alt: false,
      shift: true,
      meta: false,
      key: ';',
    });
    expect(parseKeys('Esc')?.key).toBe('Esc');
    for (const bad of ['', 'Ctrl+', 'Ctrl', 'Hyper+A', 'Ctrl++']) expect(parseKeys(bad)).toBeNull();
  });

  it('どんなキーでも、物理キーで反応するのは表のキーをちょうど押したときだけ（プロパティ）', () => {
    const code = fc.oneof(
      fc.constantFrom(
        'KeyT',
        'F11',
        'KeyE',
        'F12',
        'Space',
        'Digit0',
        'Equal',
        'Minus',
        'Semicolon',
        'Comma',
        'Escape',
        'ArrowUp',
        'ArrowDown',
        'KeyL',
      ),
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
          // key を渡さない（物理キーだけで判定する場合）
          const ev = key(c, { ctrlKey: ct, altKey: al, shiftKey: sh, metaKey: me });
          const got = hit(ev);
          const pressed = hotkeyFromEvent(ev);
          const def = MEMO_SHORTCUTS.find((d) => d.defaultKeys === pressed);
          expect(got).toBe(def?.action ?? null);
        },
      ),
    );
  });

  it('日付と時刻の形（プロパティ）', () => {
    fc.assert(
      fc.property(fc.date({ min: new Date(1000, 0, 1), max: new Date(9999, 11, 31) }), (d) => {
        fc.pre(!Number.isNaN(d.getTime()));
        const ds = dateStamp(d);
        const ts = timeStamp(d);
        expect(ds).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(ts).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
        const [y, m, day] = ds.split('-').map(Number);
        expect([y, m, day]).toEqual([d.getFullYear(), d.getMonth() + 1, d.getDate()]);
      }),
    );
    expect(dateStamp(new Date(2026, 11, 11, 14, 5))).toBe('2026-12-11');
    expect(timeStamp(new Date(2026, 11, 11, 14, 5))).toBe('14:05');
  });
});

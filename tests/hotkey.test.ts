import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { hotkeyFromEvent, mainKeyFromCode } from '../src/lib/hotkeyCapture';
import { detectPlatform, hotkeyLabel, type Platform, UNSET_LABEL } from '../src/lib/hotkeyLabel';

const platform = fc.constantFrom<Platform>('windows', 'mac', 'linux');

describe('hotkeyLabel（F-010）', () => {
  it('Windows では Super を Win と出す', () => {
    expect(hotkeyLabel('Super+Shift+E', 'windows')).toBe('Win+Shift+E');
    expect(hotkeyLabel('Super+Shift+E', 'linux')).toBe('Super+Shift+E');
    expect(hotkeyLabel('Super+Shift+E', 'mac')).toBe('⌘⇧E');
    expect(hotkeyLabel('ctrl+alt+f5', 'windows')).toBe('Ctrl+Alt+F5');
    expect(hotkeyLabel('Super+Ctrl+Alt+Shift+A', 'mac')).toBe('⌘⌃⌥⇧A');
    expect(hotkeyLabel('Super+Ctrl+Alt+Shift+A', 'linux')).toBe('Super+Ctrl+Alt+Shift+A');
  });

  it('空のキーは「未設定」と出す', () => {
    expect(hotkeyLabel('', 'windows')).toBe(UNSET_LABEL);
    expect(hotkeyLabel(' + ', 'linux')).toBe(UNSET_LABEL);
  });

  it('性質: どんな文字列でも空にならず、同じ入力なら同じ表示（決定的）', () => {
    fc.assert(
      fc.property(fc.string(), platform, (s, p) => {
        const l = hotkeyLabel(s, p);
        expect(l.length).toBeGreaterThan(0);
        expect(hotkeyLabel(s, p)).toBe(l);
      }),
    );
  });

  it('OS の見分け', () => {
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows');
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)')).toBe('mac');
    expect(detectPlatform('Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux');
  });
});

describe('hotkeyCapture（設定画面のキー入力）', () => {
  const none = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };

  it('主キーの名前', () => {
    expect(mainKeyFromCode('KeyE')).toBe('E');
    expect(mainKeyFromCode('Digit0')).toBe('0');
    expect(mainKeyFromCode('F1')).toBe('F1');
    expect(mainKeyFromCode('F24')).toBe('F24');
    expect(mainKeyFromCode('F25')).toBeNull();
    expect(mainKeyFromCode('F0')).toBeNull();
    expect(mainKeyFromCode('Space')).toBe('Space');
    expect(mainKeyFromCode('ShiftLeft')).toBeNull();
    expect(mainKeyFromCode('Enter')).toBeNull();
    // 前後に余計な文字があるものは主キーではない
    for (const bad of ['XKeyA', 'KeyAB', 'NumpadDigit1', 'Digit10', 'XF1', 'F1X', 'F1x']) {
      expect(mainKeyFromCode(bad)).toBeNull();
    }
    expect(mainKeyFromCode('F10')).toBe('F10');
    expect(mainKeyFromCode('F19')).toBe('F19');
  });

  it('修飾キーは Super・Ctrl・Alt・Shift の順', () => {
    expect(
      hotkeyFromEvent({ code: 'KeyE', ctrlKey: true, altKey: true, shiftKey: true, metaKey: true }),
    ).toBe('Super+Ctrl+Alt+Shift+E');
    expect(hotkeyFromEvent({ ...none, code: 'KeyE', metaKey: true, shiftKey: true })).toBe(
      'Super+Shift+E',
    );
    expect(hotkeyFromEvent({ ...none, code: 'F5' })).toBe('F5');
  });

  it('修飾キーだけのときは null', () => {
    expect(hotkeyFromEvent({ ...none, code: 'MetaLeft', metaKey: true })).toBeNull();
  });

  it('性質: 結果は「修飾キー＋主キー」の形で、hotkeyLabel にしても空でない', () => {
    const code = fc.oneof(
      fc.constantFrom('KeyA', 'KeyZ', 'Digit5', 'F12', 'Space', 'Tab', 'ControlLeft'),
      fc.string({ maxLength: 6 }),
    );
    fc.assert(
      fc.property(code, fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), (c, a, b, d, e) => {
        const r = hotkeyFromEvent({ code: c, ctrlKey: a, altKey: b, shiftKey: d, metaKey: e });
        if (r === null) {
          expect(mainKeyFromCode(c)).toBeNull();
          return;
        }
        expect(r).toMatch(/^(Super\+)?(Ctrl\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F[0-9]{1,2}|Space)$/);
        expect(hotkeyLabel(r, 'windows').length).toBeGreaterThan(0);
      }),
    );
  });
});

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, fontStack, type Settings } from '../src/lib/settings';
import { type FormValues, parseForm, toFormValues } from '../src/lib/settingsForm';
import { THEMES } from '../src/lib/themes';

const base: Settings = {
  ...DEFAULT_SETTINGS,
  saveDir: '/memo',
  windowSize: { width: 500, height: 300 },
};
const ok = toFormValues(base);

function errorsOf(v: Partial<FormValues>) {
  const r = parseForm({ ...ok, ...v }, base);
  return 'errors' in r ? r.errors : {};
}

describe('settingsForm（F-013）', () => {
  it('今の設定をフォームにして戻すと、同じ設定になる', () => {
    expect(parseForm(ok, base)).toEqual({ ok: base });
  });

  it('保存先と大きさはフォームで変えない', () => {
    const r = parseForm({ ...ok, fontSize: '20' }, base);
    expect(r).toEqual({ ok: { ...base, fontSize: 20 } });
  });

  it('文字の大きさは 10〜32 の整数', () => {
    expect(errorsOf({ fontSize: '10' })).toEqual({});
    expect(errorsOf({ fontSize: ' 32 ' })).toEqual({});
    for (const bad of ['9', '33', '12.5', '', 'abc', '1e1']) {
      expect(errorsOf({ fontSize: bad }).fontSize).toBeDefined();
    }
  });

  it('透明度は 30〜100 の整数', () => {
    expect(errorsOf({ opacity: '30' })).toEqual({});
    expect(errorsOf({ opacity: '29' }).opacity).toBeDefined();
    expect(errorsOf({ opacity: '101' }).opacity).toBeDefined();
  });

  it('フォントは空なら system、64 文字まで、記号と制御文字は弾く', () => {
    expect(parseForm({ ...ok, fontFamily: '  ' }, base)).toEqual({
      ok: { ...base, fontFamily: 'system' },
    });
    expect(errorsOf({ fontFamily: 'あ'.repeat(64) })).toEqual({});
    expect(errorsOf({ fontFamily: 'あ'.repeat(65) }).fontFamily).toBeDefined();
    for (const bad of [';', '{', '}', '<', '>', '"', '\\', '\n', '\u0085']) {
      expect(errorsOf({ fontFamily: `a${bad}b` }).fontFamily).toBeDefined();
    }
  });

  it('知らないテーマ・表示モード、空のキーは弾く', () => {
    expect(errorsOf({ theme: 'solarized' }).theme).toBeDefined();
    expect(errorsOf({ appearance: 'auto' }).appearance).toBeDefined();
    expect(errorsOf({ hotkey: '  ' }).hotkey).toBeDefined();
  });

  it('性質: 正しい値の組はいつも通り、結果の項目は入力どおり', () => {
    const values = fc.record({
      theme: fc.constantFrom(...THEMES.map((t) => t.id)),
      appearance: fc.constantFrom('system', 'light', 'dark'),
      hotkey: fc.constantFrom('Super+Shift+E', 'Ctrl+Alt+M'),
      fontSize: fc.integer({ min: 10, max: 32 }).map(String),
      fontFamily: fc.constantFrom('system', 'Noto Sans JP', 'Meiryo'),
      opacity: fc.integer({ min: 30, max: 100 }).map(String),
      autostart: fc.boolean(),
    });
    fc.assert(
      fc.property(values, (v) => {
        const r = parseForm(v, base);
        expect('ok' in r).toBe(true);
        if ('ok' in r) {
          expect(r.ok.fontSize).toBe(Number(v.fontSize));
          expect(r.ok.opacity).toBe(Number(v.opacity));
          expect(r.ok.theme).toBe(v.theme);
          expect(r.ok.autostart).toBe(v.autostart);
          expect(r.ok.saveDir).toBe(base.saveDir);
        }
      }),
    );
  });

  it('性質: 範囲の外の数はいつも弾く', () => {
    const outside = fc.oneof(fc.integer({ max: 9 }), fc.integer({ min: 33 }));
    fc.assert(
      fc.property(outside, (n) => {
        expect(errorsOf({ fontSize: String(n) }).fontSize).toBeDefined();
      }),
    );
  });
});

describe('fontStack', () => {
  it('system は OS の標準フォント、ほかは先頭に置いて引用符を取り除く', () => {
    expect(fontStack('system')).toMatch(/^system-ui/);
    expect(fontStack("Bad'Name")).toMatch(/^'BadName', system-ui/);
  });
});

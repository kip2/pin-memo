import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, fontStack, type Settings } from '../src/lib/settings';
import { type FormValues, parseForm, renderTextField, toFormValues } from '../src/lib/settingsForm';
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

  it('フォント名とキーの前後の空白は取り除く', () => {
    expect(parseForm({ ...ok, fontFamily: ' Meiryo ', hotkey: ' Ctrl+Alt+M ' }, base)).toEqual({
      ok: { ...base, fontFamily: 'Meiryo', hotkey: 'Ctrl+Alt+M' },
    });
  });

  it('誤りの知らせには範囲が入る', () => {
    expect(errorsOf({ fontSize: '1' }).fontSize).toContain('10〜32');
    expect(errorsOf({ opacity: '1' }).opacity).toContain('30〜100');
    expect(errorsOf({ fontFamily: ';' }).fontFamily).toContain('64');
  });

  it('既定値は詳細設計 4.2 のとおり（core と同じ）', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      version: 1,
      theme: 'mono',
      appearance: 'system',
      hotkey: 'Super+Shift+E',
      saveDir: null,
      fontSize: 14,
      fontFamily: 'system',
      fontColor: 'theme',
      opacity: 100,
      autostart: false,
      alwaysOnTop: true,
      windowSize: { width: 320, height: 240 },
      // Vim モード（Q-036）は既定で切る。vimrc は設定フォルダの既定の場所
      vimMode: false,
      vimrcPath: null,
      // core の shortcuts::Action::default_keys と同じ（Q-030）
      shortcuts: {
        alwaysOnTop: 'Ctrl+Alt+T',
        fullscreen: 'F11',
        fontLarger: 'Ctrl+=',
        fontSmaller: 'Ctrl+-',
        fontReset: 'Ctrl+0',
        opacityUp: 'Ctrl+Alt+Up',
        opacityDown: 'Ctrl+Alt+Down',
        toggleScheme: 'Ctrl+Shift+L',
        insertDate: 'Ctrl+;',
        insertTime: 'Ctrl+Shift+;',
        openSettings: 'Ctrl+,',
        hideMemo: 'Esc',
      },
    });
  });

  it('キー（表示・非表示とメモの中）はフォームで変えず、今の設定のまま（Q-030）', () => {
    const shortcuts = { ...base.shortcuts, fontLarger: 'Ctrl+Alt+P' };
    const r = parseForm(ok, { ...base, shortcuts });
    expect('ok' in r && r.ok.shortcuts).toEqual(shortcuts);
  });

  it('常に最前面はフォームで変えず、今の設定のまま（Q-028）', () => {
    const r = parseForm(ok, { ...base, alwaysOnTop: false });
    expect('ok' in r && r.ok.alwaysOnTop).toBe(false);
  });

  it('文字の色は theme か #rrggbb（小文字にする）。ほかは弾く（F-016）', () => {
    expect(parseForm({ ...ok, fontColor: '#ABCDEF' }, base)).toEqual({
      ok: { ...base, fontColor: '#abcdef' },
    });
    expect(errorsOf({ fontColor: 'theme' })).toEqual({});
    for (const bad of [
      '',
      'red',
      '#abc',
      '#abcdeg',
      'abcdef',
      'Theme',
      'custom',
      ' #ffffff',
      '#ffffff ',
    ]) {
      expect(errorsOf({ fontColor: bad }).fontColor).toBeDefined();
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
      fontColor: fc.oneof(
        fc.constant('theme'),
        fc.tuple(fc.integer({ min: 0, max: 0xffffff }), fc.boolean()).map(([n, upper]) => {
          const h = `#${n.toString(16).padStart(6, '0')}`;
          return upper ? h.toUpperCase() : h;
        }),
      ),
      opacity: fc.integer({ min: 30, max: 100 }).map(String),
      autostart: fc.boolean(),
      vimMode: fc.boolean(),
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
          expect(r.ok.vimMode).toBe(v.vimMode);
          expect(r.ok.fontColor).toBe(v.fontColor.toLowerCase());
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

describe('renderTextField（編集中の欄を描き直さない。Q-029）', () => {
  // 文字の欄の手順（src/settings/main.ts の renderText）をまねる: 知らせのたびに描き直す。
  function textField(initial: string) {
    const f = { value: initial, rendered: initial, focused: false };
    return {
      f,
      render(next: string) {
        const r = renderTextField(next, f.value, f.rendered, f.focused);
        f.value = r.value;
        f.rendered = r.rendered;
      },
    };
  }

  it('性質: 入力のあとに前の保存の知らせが届いても、欄を離れたときに送られるのは入力した値', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), fc.array(fc.string()), (start, typed, stale) => {
        const t = textField(start);
        t.f.focused = true;
        t.f.value = typed; // 入力する
        for (const s of stale) t.render(s); // 前の保存の知らせ（どの値でも）
        // 欄を離れたとき（change）に読む値
        expect(t.f.value).toBe(typed === start ? (stale.at(-1) ?? start) : typed);
      }),
    );
  });

  it('性質: フォーカスがあっても編集していなければ、外からの変更を受ける', () => {
    fc.assert(
      fc.property(fc.string(), fc.array(fc.string(), { minLength: 1 }), (start, changes) => {
        const t = textField(start);
        t.f.focused = true; // 選んだだけ
        for (const c of changes) t.render(c);
        expect(t.f.value).toBe(changes.at(-1));
      }),
    );
  });

  it('フォーカスが無ければ、いつも新しい値', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), fc.string(), (next, current, rendered) => {
        expect(renderTextField(next, current, rendered, false)).toEqual({
          value: next,
          rendered: next,
        });
      }),
    );
  });
});

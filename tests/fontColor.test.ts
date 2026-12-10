import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type AppearanceMode, resolveScheme } from '../src/lib/appearance';
import {
  chooseFontColorOption,
  displayedFg,
  FONT_COLOR_CUSTOM,
  FONT_COLOR_PRESETS,
  FONT_COLOR_THEME,
  fontColorSelection,
  formFontColor,
  lowContrastBackgrounds,
  lowContrastMessage,
  MIN_CONTRAST,
  normalizeFontColor,
} from '../src/lib/fontColor';
import {
  contrastRatio,
  findTheme,
  paletteFor,
  type Scheme,
  THEMES,
  type Theme,
  themeVars,
} from '../src/lib/themes';

const hex = fc.integer({ min: 0, max: 0xffffff }).map((n) => `#${n.toString(16).padStart(6, '0')}`);
const mode = fc.constantFrom<AppearanceMode>('system', 'light', 'dark');
const theme = fc.constantFrom(...THEMES);

describe('文字の色の値（F-016）', () => {
  it('既定の色は 10 色で、#rrggbb（小文字）・名前も色も重ならない', () => {
    expect(FONT_COLOR_PRESETS).toHaveLength(10);
    for (const p of FONT_COLOR_PRESETS) expect(p.hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(FONT_COLOR_PRESETS.map((p) => p.hex)).size).toBe(10);
    expect(new Set(FONT_COLOR_PRESETS.map((p) => p.name)).size).toBe(10);
  });

  it('既定の色には、白地と黒地のどちらかで 4.5:1 以上になる色だけを置く', () => {
    for (const p of FONT_COLOR_PRESETS) {
      const best = Math.max(contrastRatio(p.hex, '#ffffff'), contrastRatio(p.hex, '#000000'));
      expect(best, p.name).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
  });

  it('theme と #rrggbb を受け付け、#rrggbb は小文字にする', () => {
    expect(normalizeFontColor('theme')).toBe('theme');
    expect(normalizeFontColor('#ABCDEF')).toBe('#abcdef');
    for (const bad of ['', '#', '#fff', '#ggggGG', 'ffffff', ' #ffffff', 'Theme', '#ffffff0']) {
      expect(normalizeFontColor(bad), bad).toBeNull();
    }
  });

  it('性質: どんな文字列でも、結果は null・theme・小文字の #rrggbb のどれかで、もう一度通しても同じ', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          hex,
          hex.map((h) => h.toUpperCase()),
        ),
        (raw) => {
          const n = normalizeFontColor(raw);
          if (n === null) return;
          expect(n === FONT_COLOR_THEME || /^#[0-9a-f]{6}$/.test(n)).toBe(true);
          expect(normalizeFontColor(n)).toBe(n);
        },
      ),
    );
  });

  it('displayedFg: メモ画面の --fg と同じ（theme ならテーマの文字の色、色ならその色）', () => {
    fc.assert(
      fc.property(theme, mode, fc.boolean(), fc.oneof(fc.constant('theme'), hex), (t, m, os, c) => {
        const { scheme } = resolveScheme(m, os, t);
        expect(displayedFg(t, m, os, c)).toBe(themeVars(t, scheme, 100, c)['--fg']);
      }),
    );
    expect(displayedFg(findTheme('mono'), 'dark', false, 'theme')).toBe('#ffffff');
    expect(displayedFg(findTheme('mono'), 'dark', false, '#123ABC')).toBe('#123abc');
  });
});

describe('読みにくさの注意（コントラスト比 4.5:1 未満）', () => {
  it('例: 白黒のテーマで白い文字は、ライトの背景で注意、ダークだけなら注意しない', () => {
    const mono = findTheme('mono');
    const lows = lowContrastBackgrounds('#ffffff', mono, 'system');
    expect(lows.map((l) => l.scheme)).toEqual(['light']);
    expect(lows[0]?.ratio).toBeCloseTo(1, 5);
    expect(lowContrastBackgrounds('#ffffff', mono, 'dark')).toEqual([]);
    expect(lowContrastBackgrounds('#ffffff', mono, 'light')).toHaveLength(1);
  });

  it('例: システムに合わせると、ライトとダークの両方の背景で調べる', () => {
    // #777777 は白地で 4.48:1（足りない）、黒地で 4.69:1
    expect(
      lowContrastBackgrounds('#777777', findTheme('mono'), 'system').map((l) => l.scheme),
    ).toEqual(['light']);
    const palette = {
      label: '',
      bar: '#000000',
      barFg: '#ffffff',
      accent: '#000000',
      fg: '#000000',
    };
    const mid: Theme = {
      id: 'mid',
      name: 'mid',
      group: 'simple',
      source: '',
      license: '',
      variants: { light: { ...palette, bg: '#cccccc' }, dark: { ...palette, bg: '#333333' } },
    };
    expect(lowContrastBackgrounds('#808080', mid, 'system').map((l) => l.scheme)).toEqual([
      'light',
      'dark',
    ]);
    expect(lowContrastBackgrounds('#808080', mid, 'dark').map((l) => l.scheme)).toEqual(['dark']);
  });

  it('ダークだけのテーマ（Nord）は、ライトを選んでもダークの背景で調べる', () => {
    const lows = lowContrastBackgrounds('#000000', findTheme('nord'), 'light');
    expect(lows.map((l) => l.scheme)).toEqual(['dark']);
  });

  it('テーマに合わせる・読めない値では注意しない', () => {
    for (const t of THEMES) {
      expect(lowContrastBackgrounds('theme', t, 'system')).toEqual([]);
      expect(lowContrastBackgrounds('red', t, 'system')).toEqual([]);
    }
  });

  it('性質: 注意が出るのは、出うる背景のどれかとの比が 4.5 未満のときだけ', () => {
    fc.assert(
      fc.property(hex, theme, mode, (c, t, m) => {
        const possible = new Set<Scheme>([false, true].map((os) => resolveScheme(m, os, t).scheme));
        const expected = [...possible].filter(
          (s) => contrastRatio(c, paletteFor(t, s).bg) < MIN_CONTRAST,
        );
        const lows = lowContrastBackgrounds(c, t, m);
        expect(lows.map((l) => l.scheme).sort()).toEqual(expected.sort());
        for (const l of lows) {
          expect(l.ratio).toBeLessThan(MIN_CONTRAST);
          expect(l.bg).toBe(paletteFor(t, l.scheme).bg);
        }
        expect(lowContrastMessage(lows) === null).toBe(lows.length === 0);
      }),
    );
  });

  it('注意の文には背景の種類と比（小数 1 桁、切り捨て）が入る', () => {
    expect(lowContrastMessage([])).toBeNull();
    const msg = lowContrastMessage([{ scheme: 'dark', bg: '#000000', ratio: 4.49 }]);
    expect(msg).toContain('背景（ダーク）とのコントラスト比が 4.4:1');
    expect(msg).toContain('4.5:1 以上');
  });
});

describe('設定画面の文字の色の欄（レビュー PR #10 の 1、Q-029）', () => {
  it('性質: テーマに合わせる → 自由に選ぶ にすると、今の文字の色を保存し、見た目（メモの --fg）は変わらない', () => {
    fc.assert(
      fc.property(theme, mode, fc.boolean(), (t, m, os) => {
        const { scheme } = resolveScheme(m, os, t);
        const before = themeVars(t, scheme, 100, FONT_COLOR_THEME)['--fg'];
        const c = chooseFontColorOption(FONT_COLOR_CUSTOM, displayedFg(t, m, os, FONT_COLOR_THEME));
        expect(c.save).toBe(before);
        expect(c.keepCustom).toBe(true);
        expect(c.picker).toBe(before);
        const form = formFontColor(FONT_COLOR_CUSTOM, c.picker ?? '');
        expect(themeVars(t, scheme, 100, form)['--fg']).toBe(before);
      }),
    );
  });

  it('例: 白黒・ダークで自由に選ぶと、保存するのは今の文字の色（白）で、背景と同じ黒ではない', () => {
    const displayed = displayedFg(findTheme('mono'), 'dark', false, FONT_COLOR_THEME);
    expect(displayed).toBe('#ffffff');
    expect(chooseFontColorOption(FONT_COLOR_CUSTOM, displayed)).toEqual({
      picker: '#ffffff',
      save: '#ffffff',
      keepCustom: true,
    });
  });

  it('テーマに合わせる・既定の色はすぐ保存する', () => {
    expect(chooseFontColorOption(FONT_COLOR_THEME, '#123456')).toEqual({
      picker: null,
      save: FONT_COLOR_THEME,
      keepCustom: false,
    });
    expect(chooseFontColorOption('#1e3a8a', '#123456')).toEqual({
      picker: '#1e3a8a',
      save: '#1e3a8a',
      keepCustom: false,
    });
  });

  it('再描画の選択欄: 自由に選んだままなら、既定の色と同じ値でも「自由に選ぶ」を保つ。テーマに合わせるは保たない', () => {
    expect(fontColorSelection('#000000', true)).toBe(FONT_COLOR_CUSTOM);
    expect(fontColorSelection(FONT_COLOR_THEME, true)).toBe(FONT_COLOR_THEME);
    expect(fontColorSelection('#000000', false)).toBe('#000000');
    expect(fontColorSelection('#123456', false)).toBe(FONT_COLOR_CUSTOM);
    expect(fontColorSelection(FONT_COLOR_THEME, false)).toBe(FONT_COLOR_THEME);
  });

  it('フォームに渡す値: 既定の色はその色、自由に選ぶは色の選択欄の色（小文字）', () => {
    expect(formFontColor(FONT_COLOR_THEME, '#ABCDEF')).toBe(FONT_COLOR_THEME);
    expect(formFontColor('#1e3a8a', '#ABCDEF')).toBe('#1e3a8a');
    expect(formFontColor(FONT_COLOR_CUSTOM, '#ABCDEF')).toBe('#abcdef');
  });
});

/**
 * 設定画面の文字の色の欄の動き（src/settings/main.ts と同じ手順）を、DOM を使わずにまねる。
 * 保存すると、接続層から settings-changed が届いて再描画される（render）ところまでまねる。
 */
function settingsWindow(t0: Theme, m0: AppearanceMode, osDark: boolean) {
  const s = {
    theme: t0,
    mode: m0,
    saved: FONT_COLOR_THEME as string,
    selection: FONT_COLOR_THEME as string,
    picker: '#000000',
    keepCustom: false,
  };
  const render = () => {
    s.selection = fontColorSelection(s.saved, s.keepCustom);
    s.picker = displayedFg(s.theme, s.mode, osDark, s.saved);
  };
  const submit = () => {
    s.saved = normalizeFontColor(formFontColor(s.selection, s.picker)) ?? s.saved;
    render();
  };
  render();
  return {
    s,
    /** 選択欄で選ぶ */
    choose(option: string) {
      const c = chooseFontColorOption(option, displayedFg(s.theme, s.mode, osDark, s.saved));
      s.keepCustom = c.keepCustom;
      s.selection = option;
      if (c.picker !== null) s.picker = c.picker;
      if (c.save !== null) submit();
    },
    /** 色の選択欄で色を決める（change） */
    pick(hex: string) {
      s.keepCustom = true;
      s.selection = FONT_COLOR_CUSTOM;
      s.picker = hex;
      submit();
    },
    setTheme(t: Theme) {
      s.theme = t;
      submit();
    },
    setMode(m: AppearanceMode) {
      s.mode = m;
      submit();
    },
    /** 今メモに出ている本文の文字の色 */
    memoFg: () => displayedFg(s.theme, s.mode, osDark, s.saved),
  };
}

const change = fc.oneof(
  theme.map((t) => ({ kind: 'theme' as const, t })),
  mode.map((m) => ({ kind: 'mode' as const, m })),
);

describe('文字の色はメモの色（テーマ）・表示モードを変えても変わらない（Q-029、イシュー #24）', () => {
  const op = fc.oneof(
    fc.constant({ kind: 'custom' as const }),
    fc.constantFrom(...FONT_COLOR_PRESETS).map((p) => ({ kind: 'preset' as const, hex: p.hex })),
    hex.map((h) => ({ kind: 'pick' as const, hex: h })),
  );

  it('性質: テーマに合わせる以外を選んだら、そのあとテーマ・表示モードを何度変えても、メモの文字の色も選択欄も色の選択欄もそのまま', () => {
    fc.assert(
      fc.property(
        theme,
        mode,
        fc.boolean(),
        op,
        fc.array(change, { maxLength: 6 }),
        (t, m, os, o, changes) => {
          const w = settingsWindow(t, m, os);
          if (o.kind === 'custom') w.choose(FONT_COLOR_CUSTOM);
          else if (o.kind === 'preset') w.choose(o.hex);
          else w.pick(o.hex);
          const fg = w.memoFg();
          const selection = w.s.selection;
          expect(w.s.saved).toBe(fg);
          for (const c of changes) {
            if (c.kind === 'theme') w.setTheme(c.t);
            else w.setMode(c.m);
            expect(w.memoFg()).toBe(fg);
            expect(w.s.selection).toBe(selection);
            expect(w.s.picker).toBe(fg);
          }
        },
      ),
    );
  });

  it('例: 白黒・ライトで「自由に選ぶ」を選び、出発点の黒のままティールのダークにしても黒のまま', () => {
    const w = settingsWindow(findTheme('mono'), 'light', false);
    w.choose(FONT_COLOR_CUSTOM);
    expect(w.s.saved).toBe('#000000');
    w.setTheme(findTheme('teal'));
    w.setMode('dark');
    expect(w.memoFg()).toBe('#000000');
    expect(w.s.selection).toBe(FONT_COLOR_CUSTOM);
    expect(w.s.picker).toBe('#000000');
  });

  it('テーマに合わせるを選んだら、テーマ・表示モードに従う', () => {
    fc.assert(
      fc.property(
        theme,
        mode,
        fc.boolean(),
        hex,
        fc.array(change, { maxLength: 6 }),
        (t, m, os, h, changes) => {
          const w = settingsWindow(t, m, os);
          w.pick(h);
          w.choose(FONT_COLOR_THEME);
          for (const c of changes) {
            if (c.kind === 'theme') w.setTheme(c.t);
            else w.setMode(c.m);
            expect(w.s.saved).toBe(FONT_COLOR_THEME);
            expect(w.s.selection).toBe(FONT_COLOR_THEME);
            const { scheme } = resolveScheme(w.s.mode, os, w.s.theme);
            expect(w.memoFg()).toBe(paletteFor(w.s.theme, scheme).fg);
          }
        },
      ),
    );
  });
});

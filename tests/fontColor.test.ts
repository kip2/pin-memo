import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type AppearanceMode, resolveScheme } from '../src/lib/appearance';
import {
  effectiveFg,
  FONT_COLOR_PRESETS,
  FONT_COLOR_THEME,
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

  it('effectiveFg: theme ならテーマの文字の色、色ならその色', () => {
    const p = paletteFor(findTheme('nord'), 'dark');
    expect(effectiveFg(p, 'theme')).toBe(p.fg);
    expect(effectiveFg(p, 'bad')).toBe(p.fg);
    expect(effectiveFg(p, '#123ABC')).toBe('#123abc');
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

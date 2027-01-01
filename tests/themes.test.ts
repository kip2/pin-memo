import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  dangerColor,
  findTheme,
  hasBothSchemes,
  isHexColor,
  paletteFor,
  parseHex,
  type Scheme,
  THEMES,
  themeVars,
} from '../src/lib/themes';

const SIMPLE = [
  'mono',
  'indigo',
  'blue',
  'teal',
  'green',
  'yellow',
  'orange',
  'rose',
  'purple',
  'gray',
];
const POPULAR = [
  'tokyo-night',
  'catppuccin',
  'gruvbox',
  'nord',
  'rose-pine',
  'everforest',
  'kanagawa',
  'osaka-jade',
  'flexoki',
];

const combos = THEMES.flatMap((t) =>
  (Object.keys(t.variants) as Scheme[]).map((s) => [t.id, s] as const),
);

describe('テーマの一覧（F-015）', () => {
  it('シンプルな色 10 個と人気のテーマ 9 個が、この順に並ぶ', () => {
    expect(THEMES.filter((t) => t.group === 'simple').map((t) => t.id)).toEqual(SIMPLE);
    expect(THEMES.filter((t) => t.group === 'popular').map((t) => t.id)).toEqual(POPULAR);
  });

  it('ID が重ならず、出典とライセンスがある', () => {
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
    for (const t of THEMES) {
      expect(t.name.length).toBeGreaterThan(0);
      expect(t.source.length).toBeGreaterThan(0);
      expect(t.license.length).toBeGreaterThan(0);
    }
  });

  it('白黒はライトで白地に黒字、ダークで黒地に白字', () => {
    const mono = findTheme('mono');
    expect(mono.variants.light).toMatchObject({ bg: '#ffffff', fg: '#000000' });
    expect(mono.variants.dark).toMatchObject({ bg: '#000000', fg: '#ffffff' });
  });

  it('Osaka Jade と Nord はダークだけ（上流にライト版がない）。ほかは両方を持つ', () => {
    const darkOnly = ['osaka-jade', 'nord'];
    for (const t of THEMES) {
      expect(hasBothSchemes(t)).toBe(!darkOnly.includes(t.id));
    }
    for (const id of darkOnly) {
      expect(findTheme(id).variants.dark).toBeDefined();
      expect(findTheme(id).variants.light).toBeUndefined();
    }
  });

  it('配色は全部で 36（片方だけのテーマが 2 つ）', () => {
    expect(combos.length).toBe(36);
  });

  it('知らない ID は白黒になる', () => {
    expect(findTheme('solarized').id).toBe('mono');
  });

  it.each(combos)('%s（%s）の色はすべて #rrggbb', (id, scheme) => {
    const p = paletteFor(findTheme(id), scheme);
    for (const c of [p.bg, p.fg, p.bar, p.barFg, p.accent]) {
      expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(p.label.length).toBeGreaterThan(0);
  });
});

describe('コントラスト比（すべてのテーマ × 配色）', () => {
  it.each(combos)('%s（%s）の本文の文字と背景が 4.5:1 以上', (id, scheme) => {
    const p = paletteFor(findTheme(id), scheme);
    expect(contrastRatio(p.fg, p.bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(combos)('%s（%s）のバーの文字と背景が 4.5:1 以上', (id, scheme) => {
    const p = paletteFor(findTheme(id), scheme);
    expect(contrastRatio(p.barFg, p.bar)).toBeGreaterThanOrEqual(4.5);
  });

  // accent は本文の上のカーソルとフォーカスの枠に使う（文字ではない部品なので 3:1。WCAG 1.4.11）
  it.each(combos)('%s（%s）の accent と本文の背景が 3:1 以上', (id, scheme) => {
    const p = paletteFor(findTheme(id), scheme);
    expect(contrastRatio(p.accent, p.bg)).toBeGreaterThanOrEqual(3);
  });
  // 赤い知らせ（Vim のキーのぶつかり。Q-036）はステータスバーの上の文字なので 4.5:1。赤みも残す
  it.each(combos)('%s（%s）の赤い知らせとバーが 4.5:1 以上で、赤みがある', (id, scheme) => {
    const p = paletteFor(findTheme(id), scheme);
    const c = dangerColor(p);
    expect(contrastRatio(c, p.bar)).toBeGreaterThanOrEqual(4.5);
    expect(themeVars(findTheme(id), scheme, 100)['--danger']).toBe(c);
    const [r, g, b] = parseHex(c);
    expect(r).toBeGreaterThan(Math.max(g, b));
  });
});

const hex = fc
  .tuple(
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
  )
  .map(([r, g, b]) => `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`);

describe('contrastRatio', () => {
  it('既知の値: 白と黒は 21、同じ色は 1', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
  });

  it('対称で、1〜21 に収まる', () => {
    fc.assert(
      fc.property(hex, hex, (a, b) => {
        const r = contrastRatio(a, b);
        expect(r).toBeCloseTo(contrastRatio(b, a), 10);
        expect(r).toBeGreaterThanOrEqual(1);
        expect(r).toBeLessThanOrEqual(21 + 1e-9);
      }),
    );
  });

  it('形の違う色は弾く', () => {
    expect(() => parseHex('red')).toThrow();
    expect(() => parseHex('#fff')).toThrow();
  });
});

describe('themeVars（透明度）', () => {
  const scheme = fc.constantFrom<Scheme>('light', 'dark');
  const theme = fc.constantFrom(...THEMES);

  it('どの透明度でも背景とバーの alpha は 0.3〜1、文字は不透明のまま', () => {
    fc.assert(
      fc.property(theme, scheme, fc.double({ min: -1000, max: 1000, noNaN: true }), (t, s, o) => {
        const vars = themeVars(t, s, o);
        const p = paletteFor(t, s);
        for (const key of ['--bg', '--bar']) {
          const m = /rgba\(\d+, \d+, \d+, ([\d.]+)\)/.exec(vars[key] ?? '');
          const alpha = Number(m?.[1]);
          expect(alpha).toBeGreaterThanOrEqual(0.3);
          expect(alpha).toBeLessThanOrEqual(1);
        }
        expect(vars['--fg']).toBe(p.fg);
        expect(vars['--bar-fg']).toBe(p.barFg);
        expect(vars['--accent']).toBe(p.accent);
      }),
    );
  });

  it('100% は不透明、30% は 0.3、数でないものは 100%', () => {
    const mono = findTheme('mono');
    expect(themeVars(mono, 'light', 100)['--bg']).toBe('rgba(255, 255, 255, 1)');
    expect(themeVars(mono, 'light', 30)['--bg']).toBe('rgba(255, 255, 255, 0.3)');
    expect(themeVars(mono, 'dark', Number.NaN)['--bg']).toBe('rgba(0, 0, 0, 1)');
  });

  it('文字の色（F-016）: #rrggbb なら --fg だけその色、theme や形の違う値ならテーマの色', () => {
    fc.assert(
      fc.property(theme, scheme, hex, (t, s, c) => {
        const p = paletteFor(t, s);
        const vars = themeVars(t, s, 100, c.toUpperCase());
        expect(vars['--fg']).toBe(c);
        expect(vars['--bar-fg']).toBe(p.barFg);
        expect(vars['--accent']).toBe(p.accent);
        expect(vars['--bg']).toBe(themeVars(t, s, 100)['--bg']);
        expect(themeVars(t, s, 100, 'theme')['--fg']).toBe(p.fg);
        expect(themeVars(t, s, 100, 'red')['--fg']).toBe(p.fg);
      }),
    );
  });

  it('isHexColor: #rrggbb（大文字・小文字）だけを受け付ける', () => {
    expect(isHexColor('#abcdef')).toBe(true);
    expect(isHexColor('#ABCDEF')).toBe(true);
    for (const bad of ['', 'theme', '#abc', 'abcdef', '#abcdeg', ' #abcdef', '#abcdef0']) {
      expect(isHexColor(bad), bad).toBe(false);
    }
  });

  it('持っていない配色を求めたら、持っている方を使う', () => {
    const jade = findTheme('osaka-jade');
    expect(themeVars(jade, 'light', 100)).toEqual(themeVars(jade, 'dark', 100));
  });
});

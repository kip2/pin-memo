// 入力欄のフォーカスの枠を出さないことと、ウィンドウの縁の枠（Q-023）・フォーカス中の枠（Q-024、案 B）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BORDER_MIX,
  borderColor,
  contrastRatio,
  FOCUS_BORDER_MIX,
  findTheme,
  focusBorderColor,
  mixHex,
  paletteFor,
  relativeLuminance,
  type Scheme,
  THEMES,
  themeVars,
} from '../src/lib/themes';

// テストはリポジトリの直下から流す（jsdom の中では import.meta.url が file: でない）
const css = readFileSync(resolve(process.cwd(), 'src/styles/memo.css'), 'utf8');

/** セレクタがちょうど一致する規則の中身を集める（`a, b {` のような並びも分けて見る）。 */
function rulesFor(selector: string): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (m[1] ?? '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split(',')
      .map((s) => s.trim());
    if (selectors.includes(selector)) out.push(m[2] ?? '');
  }
  return out;
}

const combos = THEMES.flatMap((t) =>
  (Object.keys(t.variants) as Scheme[]).map((s) => [t.id, s] as const),
);

describe('メモの入力欄のフォーカスの枠（Q-023）', () => {
  it('本文・:focus・:focus-visible のどれでも outline と box-shadow を消している', () => {
    for (const sel of ['.memo__text', '.memo__text:focus', '.memo__text:focus-visible']) {
      const body = rulesFor(sel).join('\n');
      expect(body, sel).toMatch(/outline:\s*none/);
      expect(body, sel).toMatch(/box-shadow:\s*none/);
    }
  });

  it('入力欄のフォーカスに枠や影を付ける規則がない', () => {
    for (const sel of ['.memo__text:focus', '.memo__text:focus-visible']) {
      for (const body of rulesFor(sel)) {
        expect(body).not.toMatch(/outline:\s*(?!none)[^\s;][^;]*;/);
        expect(body).not.toMatch(/box-shadow:\s*(?!none)[^\s;][^;]*;/);
      }
    }
  });

  it('歯車ボタン（ステータスバー。Q-027）のフォーカスの表示は残す', () => {
    expect(rulesFor('.status__gear:focus-visible').join('\n')).toMatch(/outline:\s*2px solid/);
  });
});

describe('ウィンドウの縁の枠（Q-023）', () => {
  it('.memo に枠と角丸があり、枠の色はテーマの変数から取る', () => {
    const body = rulesFor('.memo').join('\n');
    expect(body).toMatch(/border:\s*var\(--border-width\) solid var\(--border\)/);
    expect(body).toMatch(/border-radius:\s*var\(--radius\)/);
    expect(body).toMatch(/overflow:\s*hidden/);
    // 枠の分を中に収める（ドラッグのバーや入力欄がはみ出さない）
    expect(rulesFor('*').join('\n')).toMatch(/box-sizing:\s*border-box/);
  });

  it('枠の太さは 1〜2px', () => {
    const m = /--border-width:\s*(\d+)px/.exec(rulesFor(':root').join('\n'));
    const w = Number(m?.[1]);
    expect(w).toBeGreaterThanOrEqual(1);
    expect(w).toBeLessThanOrEqual(2);
  });

  it.each(combos)('%s（%s）: 枠は背景と見分けられ、ライトは暗く・ダークは明るく', (id, s) => {
    const p = paletteFor(findTheme(id), s);
    const c = borderColor(p);
    expect(contrastRatio(c, p.bg)).toBeGreaterThanOrEqual(1.5);
    expect(contrastRatio(c, p.bar)).toBeGreaterThanOrEqual(1.4);
    // 文字色の方へ寄るので、背景が文字より明るければ枠は背景より暗い
    const bgLighter = relativeLuminance(p.bg) > relativeLuminance(p.fg);
    if (bgLighter) expect(relativeLuminance(c)).toBeLessThan(relativeLuminance(p.bg));
    else expect(relativeLuminance(c)).toBeGreaterThan(relativeLuminance(p.bg));
  });

  it('白黒はライトで #999999、ダークで #666666', () => {
    const mono = findTheme('mono');
    expect(borderColor(paletteFor(mono, 'light'))).toBe('#999999');
    expect(borderColor(paletteFor(mono, 'dark'))).toBe('#666666');
    expect(BORDER_MIX).toBe(0.4);
  });

  it('themeVars の --border は透明度によらず不透明な同じ色', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...THEMES),
        fc.constantFrom<Scheme>('light', 'dark'),
        fc.double({ min: -1000, max: 1000, noNaN: true }),
        (t, s, o) => {
          expect(themeVars(t, s, o)['--border']).toBe(borderColor(paletteFor(t, s)));
          expect(themeVars(t, s, o)['--border']).toMatch(/^#[0-9a-f]{6}$/);
        },
      ),
    );
  });

  it('文字の色（F-016）を変えても、枠の色はテーマの文字の色から作ったまま', () => {
    const color = fc
      .integer({ min: 0, max: 0xffffff })
      .map((n) => `#${n.toString(16).padStart(6, '0')}`);
    fc.assert(
      fc.property(
        fc.constantFrom(...THEMES),
        fc.constantFrom<Scheme>('light', 'dark'),
        fc.double({ min: 30, max: 100, noNaN: true }),
        fc.oneof(color, fc.constant('theme')),
        (t, s, o, fontColor) => {
          const vars = themeVars(t, s, o, fontColor);
          expect(vars['--border']).toBe(borderColor(paletteFor(t, s)));
          expect(vars['--border']).toBe(themeVars(t, s, o)['--border']);
        },
      ),
    );
    const mono = findTheme('mono');
    const red = themeVars(mono, 'light', 100, '#ff0000');
    expect(red['--fg']).toBe('#ff0000');
    expect(red['--border']).toBe('#999999');
  });
});

describe('フォーカス中の枠（Q-024、案 B）', () => {
  it('.memo:focus-within で枠の色を --border-focus に変える', () => {
    expect(rulesFor('.memo:focus-within').join('\n')).toMatch(
      /border-color:\s*var\(--border-focus\)/,
    );
  });

  it.each(combos)('%s（%s）: フォーカス中の枠も背景・バーと見分けられる', (id, s) => {
    const p = paletteFor(findTheme(id), s);
    const c = focusBorderColor(p);
    expect(c).toBe(mixHex(p.bg, p.accent, FOCUS_BORDER_MIX));
    expect(contrastRatio(c, p.bg)).toBeGreaterThanOrEqual(1.5);
    expect(contrastRatio(c, p.bar)).toBeGreaterThanOrEqual(1.4);
  });

  it('白黒（ダーク）では白い枠にしない（Q-023 で消した白い枠に戻さない）', () => {
    const mono = findTheme('mono');
    expect(focusBorderColor(paletteFor(mono, 'dark'))).toBe('#8c8c8c');
    expect(focusBorderColor(paletteFor(mono, 'light'))).toBe('#737373');
    expect(FOCUS_BORDER_MIX).toBe(0.55);
  });

  it('themeVars の --border-focus は透明度・文字の色によらず不透明な同じ色', () => {
    const color = fc
      .integer({ min: 0, max: 0xffffff })
      .map((n) => `#${n.toString(16).padStart(6, '0')}`);
    fc.assert(
      fc.property(
        fc.constantFrom(...THEMES),
        fc.constantFrom<Scheme>('light', 'dark'),
        fc.double({ min: -1000, max: 1000, noNaN: true }),
        fc.oneof(color, fc.constant('theme')),
        (t, s, o, fontColor) => {
          const v = themeVars(t, s, o, fontColor)['--border-focus'];
          expect(v).toBe(focusBorderColor(paletteFor(t, s)));
          expect(v).toMatch(/^#[0-9a-f]{6}$/);
        },
      ),
    );
  });
});

describe('Windows 10 の角（Q-024）', () => {
  it('data-corners="square" で角丸を 0 にする', () => {
    expect(rulesFor(':root[data-corners="square"]').join('\n')).toMatch(/--radius:\s*0(px)?;/);
    expect(rulesFor(':root').join('\n')).toMatch(/--radius:\s*8px;/);
  });
});

describe('上部のバーとステータスバー（Q-024、案 B。Q-027）', () => {
  it('つかむ印と歯車の絵は押せず、押すとバー（ドラッグ）・ボタンに届く', () => {
    expect(rulesFor('.bar__grip').join('\n')).toMatch(/pointer-events:\s*none/);
    expect(rulesFor('.status__gear svg').join('\n')).toMatch(/pointer-events:\s*none/);
  });

  it('知らせの文字はバーの文字色のまま（強調色の文字にしない）', () => {
    expect(rulesFor('.status__notice').join('\n')).not.toMatch(/(^|[^-])color:\s*var\(--accent\)/);
  });
});

describe('mixHex', () => {
  const hex = fc
    .integer({ min: 0, max: 0xffffff })
    .map((n) => `#${n.toString(16).padStart(6, '0')}`);

  it('t=0 で 1 つ目、t=1 で 2 つ目', () => {
    fc.assert(
      fc.property(hex, hex, (a, b) => {
        expect(mixHex(a, b, 0)).toBe(a);
        expect(mixHex(a, b, 1)).toBe(b);
      }),
    );
  });

  it('真ん中は各成分の平均（四捨五入）', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#102030', '#305070', 0.5)).toBe('#203850');
  });
});

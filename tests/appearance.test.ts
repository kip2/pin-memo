import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type AppearanceMode, resolveScheme } from '../src/lib/appearance';
import { findTheme, hasBothSchemes, THEMES } from '../src/lib/themes';

const mode = fc.constantFrom<AppearanceMode>('system', 'light', 'dark');
const theme = fc.constantFrom(...THEMES);

describe('resolveScheme（F-014）', () => {
  it('どの組み合わせでも、決まる配色はライトかダークの 1 つで、テーマが持っている', () => {
    fc.assert(
      fc.property(mode, fc.boolean(), theme, (m, os, t) => {
        const r = resolveScheme(m, os, t);
        expect(['light', 'dark']).toContain(r.scheme);
        expect(t.variants[r.scheme]).toBeDefined();
      }),
    );
  });

  it('「システムに合わせる」で両方を持つテーマなら、OS と同じ', () => {
    fc.assert(
      fc.property(fc.boolean(), theme.filter(hasBothSchemes), (os, t) => {
        expect(resolveScheme('system', os, t)).toEqual({
          scheme: os ? 'dark' : 'light',
          fixed: false,
        });
      }),
    );
  });

  it('ライト・ダークの指定は、両方を持つテーマで OS より優先される', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<'light' | 'dark'>('light', 'dark'),
        fc.boolean(),
        theme.filter(hasBothSchemes),
        (m, os, t) => {
          expect(resolveScheme(m, os, t)).toEqual({ scheme: m, fixed: false });
        },
      ),
    );
  });

  it('片方だけのテーマは、表示モードに関係なくその配色で fixed', () => {
    fc.assert(
      fc.property(mode, fc.boolean(), (m, os) => {
        expect(resolveScheme(m, os, findTheme('osaka-jade'))).toEqual({
          scheme: 'dark',
          fixed: true,
        });
      }),
    );
    const mono = findTheme('mono');
    const lightOnly = mono.variants.light
      ? { ...mono, variants: { light: mono.variants.light } }
      : mono;
    expect(resolveScheme('dark', true, lightOnly)).toEqual({ scheme: 'light', fixed: true });
  });
});

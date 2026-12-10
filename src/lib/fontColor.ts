// 文字の色（F-016、Q-022）。テーマとは別に、本文の文字の色を選べる。
// 保存の形は "theme"（テーマに合わせる）か小文字の #rrggbb。core（settings.rs）と同じ決まり。
import { type AppearanceMode, resolveScheme } from './appearance';
import { contrastRatio, type Palette, paletteFor, type Scheme, type Theme } from './themes';

/** 「テーマに合わせる」を表す値。 */
export const FONT_COLOR_THEME = 'theme';

/** 読みにくいと注意するコントラスト比の境（WCAG 2.x の AA、本文）。 */
export const MIN_CONTRAST = 4.5;

export interface FontColorPreset {
  name: string;
  hex: string;
}

/** 読みやすい既定の色（付箋の色のシンプルな色と同じ 10 色）。 */
export const FONT_COLOR_PRESETS: readonly FontColorPreset[] = [
  { name: '白', hex: '#ffffff' },
  { name: '黒', hex: '#000000' },
  { name: '濃い灰', hex: '#333333' },
  { name: '灰', hex: '#666666' },
  { name: '薄い灰', hex: '#d4d4d4' },
  { name: '紺', hex: '#1e3a8a' },
  { name: '深緑', hex: '#14532d' },
  { name: 'こげ茶', hex: '#5b3a1a' },
  { name: '生成り', hex: '#f5f0e1' },
  { name: '淡い黄', hex: '#fef3c7' },
];

const HEX6 = /^#[0-9a-fA-F]{6}$/;

/** 受け付けるなら保存の形（"theme" か小文字の #rrggbb）にして返す。受け付けなければ null。 */
export function normalizeFontColor(raw: string): string | null {
  if (raw === FONT_COLOR_THEME) return raw;
  return HEX6.test(raw) ? raw.toLowerCase() : null;
}

/** 本文の文字に使う色。「テーマに合わせる」（や読めない値）ならテーマの文字の色。 */
export function effectiveFg(palette: Palette, fontColor: string): string {
  const c = normalizeFontColor(fontColor);
  return c === null || c === FONT_COLOR_THEME ? palette.fg : c;
}

export interface LowContrast {
  scheme: Scheme;
  bg: string;
  ratio: number;
}

/**
 * 出うる背景のうち、文字の色とのコントラスト比が MIN_CONTRAST 未満のものを返す（空なら注意は要らない）。
 * 「システムに合わせる」のときは OS のライト・ダークの両方で出うる背景を調べる。
 * 「テーマに合わせる」はテーマの配色そのもの（4.5:1 以上をテストで確かめている）なので調べない。
 */
export function lowContrastBackgrounds(
  fontColor: string,
  theme: Theme,
  mode: AppearanceMode,
): LowContrast[] {
  const fg = normalizeFontColor(fontColor);
  if (fg === null || fg === FONT_COLOR_THEME) return [];
  const schemes = new Set<Scheme>(
    (mode === 'system' ? [false, true] : [mode === 'dark']).map(
      (osDark) => resolveScheme(mode, osDark, theme).scheme,
    ),
  );
  const out: LowContrast[] = [];
  for (const scheme of (['light', 'dark'] as const).filter((s) => schemes.has(s))) {
    const bg = paletteFor(theme, scheme).bg;
    const ratio = contrastRatio(fg, bg);
    if (ratio < MIN_CONTRAST) out.push({ scheme, bg, ratio });
  }
  return out;
}

/** 設定画面に出す注意の文。注意が要らなければ null。 */
export function lowContrastMessage(lows: readonly LowContrast[]): string | null {
  if (lows.length === 0) return null;
  const parts = lows.map(
    (l) =>
      `背景（${l.scheme === 'light' ? 'ライト' : 'ダーク'}）とのコントラスト比が ${(Math.floor(l.ratio * 10) / 10).toFixed(1)}:1`,
  );
  return `${parts.join('、')}で、読みにくいかもしれません（目安は ${MIN_CONTRAST}:1 以上）`;
}

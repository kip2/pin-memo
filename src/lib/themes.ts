// テーマの配色（F-015）。値は themes.json にあり、core（Rust）も同じファイルの ID を使う。
import data from '../../themes.json';

export type Scheme = 'light' | 'dark';

export interface Palette {
  label: string;
  bg: string;
  fg: string;
  bar: string;
  barFg: string;
  accent: string;
}

export interface Theme {
  id: string;
  name: string;
  group: 'simple' | 'popular';
  source: string;
  license: string;
  variants: Partial<Record<Scheme, Palette>>;
}

export const DEFAULT_THEME_ID = 'mono';

export const THEMES: readonly Theme[] = data.themes as Theme[];

/** ID からテーマを探す。知らない ID は白黒（mono）を返す。 */
export function findTheme(id: string): Theme {
  const found = THEMES.find((t) => t.id === id) ?? THEMES.find((t) => t.id === DEFAULT_THEME_ID);
  if (!found) throw new Error('themes.json に mono がありません');
  return found;
}

/** ライトとダークの両方を持つか。 */
export function hasBothSchemes(theme: Theme): boolean {
  return theme.variants.light !== undefined && theme.variants.dark !== undefined;
}

/** 配色を選ぶ。持っていない配色を求められたら、持っている方を返す。 */
export function paletteFor(theme: Theme, scheme: Scheme): Palette {
  const p = theme.variants[scheme] ?? theme.variants.light ?? theme.variants.dark;
  if (!p) throw new Error(`テーマ ${theme.id} に配色がありません`);
  return p;
}

const HEX = /^#([0-9a-f]{6})$/i;

/** #rrggbb（16 進 6 桁。大文字・小文字どちらも）か。色の形の判定はここだけで行う。 */
export function isHexColor(s: string): boolean {
  return HEX.test(s);
}

/** #rrggbb を [r, g, b]（0〜255）にする。 */
export function parseHex(hex: string): [number, number, number] {
  const m = HEX.exec(hex);
  if (!m?.[1]) throw new Error(`色の形が違います: ${hex}`);
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x の相対輝度。 */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** コントラスト比（1〜21）。 */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export const OPACITY_MIN = 30;
export const OPACITY_MAX = 100;

/** 2 色を混ぜる。t=0 で a、t=1 で b。結果は #rrggbb。 */
export function mixHex(a: string, b: string, t: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  return `#${ca
    .map((v, i) =>
      Math.round(v + ((cb[i] ?? v) - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** ウィンドウの枠で、背景を文字色の方へ寄せる割合（Q-023）。 */
export const BORDER_MIX = 0.4;

/**
 * ウィンドウの縁の枠の色（Q-023）。背景を文字色の方へ寄せるので、ライトでは背景より暗く、
 * ダークでは背景より明るくなる。透明度は当てない（透けていても縁が見えるように）。
 */
export function borderColor(p: Palette): string {
  return mixHex(p.bg, p.fg, BORDER_MIX);
}

/** フォーカス中の枠で、背景を強調色の方へ寄せる割合（Q-024、案 B）。 */
export const FOCUS_BORDER_MIX = 0.55;

/**
 * メモのウィンドウにフォーカスがある間の枠の色（Q-024、案 B）。背景を強調色の方へ寄せた不透明の色。
 * 強調色そのものにしないのは、白黒（ダーク）で白い枠（Q-023 で消したもの）に戻らないようにするため。
 */
export function focusBorderColor(p: Palette): string {
  return mixHex(p.bg, p.accent, FOCUS_BORDER_MIX);
}

/** 赤い知らせのもとの色（Q-036）。ライト・ダークでそれぞれ見やすい赤から始める */
export const DANGER_BASE = { light: '#d32f2f', dark: '#ff6b6b' } as const;
/** 赤い知らせとバーの、文字が読めるコントラスト比 */
export const DANGER_MIN_CONTRAST = 4.5;

/**
 * ステータスバーの赤い知らせの色（Vim のキーのぶつかり。F-023・Q-036）。バーの色との比が 4.5:1 に
 * 届くまで、赤をバーの文字の色の方へ寄せる（赤みは残る。届かなければバーの文字の色）。
 */
export function dangerColor(p: Palette): string {
  const base = relativeLuminance(p.bar) > 0.18 ? DANGER_BASE.light : DANGER_BASE.dark;
  for (let i = 0; i <= 20; i++) {
    const c = mixHex(base, p.barFg, i / 20);
    if (contrastRatio(c, p.bar) >= DANGER_MIN_CONTRAST) return c;
  }
  return p.barFg;
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * 本文の文字の色（F-016）。文字の色の設定が #rrggbb なら（小文字にした）その色、
 * "theme" や形の違う値ならテーマの文字の色。
 */
export function bodyFg(palette: Palette, fontColor: string): string {
  return isHexColor(fontColor) ? fontColor.toLowerCase() : palette.fg;
}

/**
 * CSS 変数の組。透明度（%）は背景とバーにだけ当て、文字と枠は不透明のままにする（読みやすさを保つ）。
 * fontColor が #rrggbb なら、本文の文字（--fg）だけをその色にする（F-016）。"theme" ならテーマの色。
 * 縁の枠（--border）はテーマの文字の色から作り、fontColor には従わない（Q-023）。
 * フォーカス中の枠（--border-focus）はテーマの強調色から作る（Q-024）。
 */
export function themeVars(
  theme: Theme,
  scheme: Scheme,
  opacity: number,
  fontColor = 'theme',
): Record<string, string> {
  const p = paletteFor(theme, scheme);
  const pct = Number.isFinite(opacity)
    ? Math.min(OPACITY_MAX, Math.max(OPACITY_MIN, Math.round(opacity)))
    : OPACITY_MAX;
  const alpha = pct / 100;
  return {
    '--bg': rgba(p.bg, alpha),
    '--fg': bodyFg(p, fontColor),
    '--bar': rgba(p.bar, alpha),
    '--bar-fg': p.barFg,
    '--accent': p.accent,
    '--border': borderColor(p),
    '--border-focus': focusBorderColor(p),
    '--danger': dangerColor(p),
  };
}

// 文字の色（F-016、Q-022）。テーマとは別に、本文の文字の色を選べる。
// 保存の形は "theme"（テーマに合わせる）か小文字の #rrggbb。core（settings.rs）と同じ決まり。
import { type AppearanceMode, resolveScheme } from './appearance';
import { bodyFg, contrastRatio, isHexColor, paletteFor, type Scheme, type Theme } from './themes';

/** 「テーマに合わせる」を表す値。 */
export const FONT_COLOR_THEME = 'theme';

/** 読みにくいと注意するコントラスト比の境（WCAG 2.x の AA、本文）。 */
export const MIN_CONTRAST = 4.5;

export interface FontColorPreset {
  name: string;
  hex: string;
}

/** 読みやすい既定の色（付箋のシンプルな色と同じく 10 色）。 */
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

/** 受け付けるなら保存の形（"theme" か小文字の #rrggbb）にして返す。受け付けなければ null。 */
export function normalizeFontColor(raw: string): string | null {
  if (raw === FONT_COLOR_THEME) return raw;
  return isHexColor(raw) ? raw.toLowerCase() : null;
}

/** 今メモに出ている本文の文字の色（メモ画面の themeVars の --fg と同じ決め方）。 */
export function displayedFg(
  theme: Theme,
  mode: AppearanceMode,
  osDark: boolean,
  fontColor: string,
): string {
  return bodyFg(paletteFor(theme, resolveScheme(mode, osDark, theme).scheme), fontColor);
}

// ---- 設定画面の「文字の色」の欄（選択欄＋色の選択欄）の決めごと ----

/** 選択欄の「自由に選ぶ」の値。 */
export const FONT_COLOR_CUSTOM = 'custom';

/**
 * 保存されている値に合う選択欄の値。keepCustom（利用者が「自由に選ぶ」を選んだまま）なら、
 * 値が既定の色と同じでも「テーマに合わせる」でも「自由に選ぶ」のままにする（勝手に戻さない）。
 */
export function fontColorSelection(saved: string, keepCustom: boolean): string {
  if (keepCustom) return FONT_COLOR_CUSTOM;
  if (saved === FONT_COLOR_THEME) return FONT_COLOR_THEME;
  return FONT_COLOR_PRESETS.some((p) => p.hex === saved) ? saved : FONT_COLOR_CUSTOM;
}

export interface FontColorChoice {
  /** 色の選択欄に入れる値（null なら変えない） */
  picker: string | null;
  /** 保存する値（null なら保存しない） */
  save: string | null;
  /** 選択欄を「自由に選ぶ」のまま保つか */
  keepCustom: boolean;
}

/**
 * 選択欄で選んだときの動き。「自由に選ぶ」は、色の選択欄の出発点を今メモに出ている文字の色
 * （displayed）にするだけで保存しない。保存は色の選択欄で色を決めたとき（change）に行う。
 */
export function chooseFontColorOption(option: string, displayed: string): FontColorChoice {
  if (option === FONT_COLOR_CUSTOM) return { picker: displayed, save: null, keepCustom: true };
  if (option === FONT_COLOR_THEME)
    return { picker: null, save: FONT_COLOR_THEME, keepCustom: false };
  return { picker: option, save: option, keepCustom: false };
}

/**
 * フォームに渡す文字の色。「自由に選ぶ」で、まだ色の選択欄で色を決めていない（pickerChosen が false）
 * ときは、保存されている値のまま（ほかの欄を変えたときに、出発点の色を勝手に保存しない）。
 */
export function formFontColor(
  selection: string,
  picker: string,
  pickerChosen: boolean,
  saved: string,
): string {
  if (selection === FONT_COLOR_THEME) return FONT_COLOR_THEME;
  if (selection === FONT_COLOR_CUSTOM) return pickerChosen ? picker.toLowerCase() : saved;
  return selection;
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

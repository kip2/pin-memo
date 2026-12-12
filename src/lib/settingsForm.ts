// 設定フォームの値の検証と、設定オブジェクトへの変換（詳細設計 2.3・4.2）。
// 最終的な検証は core（update_settings）が行う。ここでは入力欄の段階で分かる誤りを先に知らせる。
import type { AppearanceMode } from './appearance';
import { normalizeFontColor } from './fontColor';
import {
  FONT_FAMILY_MAX,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  type Settings,
  SYSTEM_FONT,
} from './settings';
import { OPACITY_MAX, OPACITY_MIN, THEMES } from './themes';

/** 入力欄から読んだままの値（数値も文字列のまま）。 */
export interface FormValues {
  theme: string;
  appearance: string;
  hotkey: string;
  fontSize: string;
  fontFamily: string;
  /** "theme" か #rrggbb */
  fontColor: string;
  opacity: string;
  autostart: boolean;
  /** Vim モード（Q-036） */
  vimMode: boolean;
}

export type FormField = keyof FormValues;

export type FormErrors = Partial<Record<FormField, string>>;

export type ParseResult = { ok: Settings } | { errors: FormErrors };

const APPEARANCES: readonly AppearanceMode[] = ['system', 'light', 'dark'];

// 制御文字と、CSS に入れると壊れる文字（core の settings.rs と同じ）
// biome-ignore lint/suspicious/noControlCharactersInRegex: 制御文字を弾くための正規表現
const FONT_FORBIDDEN = /[\u0000-\u001f\u007f-\u009f;{}<>"\\]/;

export function toFormValues(s: Settings): FormValues {
  return {
    theme: s.theme,
    appearance: s.appearance,
    hotkey: s.hotkey,
    fontSize: String(s.fontSize),
    fontFamily: s.fontFamily,
    fontColor: s.fontColor,
    opacity: String(s.opacity),
    autostart: s.autostart,
    vimMode: s.vimMode,
  };
}

/**
 * 設定が変わった知らせ（settings-changed）で文字の入力欄を描き直すときの、欄の値と
 * 「最後に描いた値」。利用者がその欄を編集中（フォーカスがあり、最後に描いた値 rendered から
 * 変えた）なら、入力を消さないよう今の値 current のままにする（最後に描いた値も変えない）。
 * 編集中の値は、欄を離れたとき（change）に保存され、その知らせで描き直される。
 * フォーカスがあっても編集していなければ、外からの変更（メモの側のキーなど）を受けるため
 * 新しい値 next にする（Q-029）。
 */
export function renderTextField(
  next: string,
  current: string,
  rendered: string,
  focused: boolean,
): { value: string; rendered: string } {
  const editing = focused && current !== rendered;
  return editing ? { value: current, rendered } : { value: next, rendered: next };
}

function intInRange(raw: string, min: number, max: number): number | null {
  const t = raw.trim();
  if (!/^-?\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

/**
 * フォームの値を検証し、base（今の設定）に重ねた設定を返す。
 * 保存先（saveDir）と大きさ（windowSize）はフォームで変えないので base のまま。
 */
export function parseForm(values: FormValues, base: Settings): ParseResult {
  const errors: FormErrors = {};

  if (!THEMES.some((t) => t.id === values.theme)) errors.theme = 'テーマを選んでください';

  const appearance = APPEARANCES.find((a) => a === values.appearance);
  if (appearance === undefined) errors.appearance = '表示モードを選んでください';

  const hotkey = values.hotkey.trim();
  if (hotkey.length === 0) errors.hotkey = 'キーを押して設定してください';

  const fontSize = intInRange(values.fontSize, FONT_SIZE_MIN, FONT_SIZE_MAX);
  if (fontSize === null) {
    errors.fontSize = `${FONT_SIZE_MIN}〜${FONT_SIZE_MAX} の整数を入れてください`;
  }

  const fontFamily = values.fontFamily.trim() === '' ? SYSTEM_FONT : values.fontFamily.trim();
  if ([...fontFamily].length > FONT_FAMILY_MAX || FONT_FORBIDDEN.test(fontFamily)) {
    errors.fontFamily = `${FONT_FAMILY_MAX} 文字までで、記号 ; { } < > " \\ は使えません`;
  }

  const fontColor = normalizeFontColor(values.fontColor);
  if (fontColor === null) errors.fontColor = '文字の色を選んでください';

  const opacity = intInRange(values.opacity, OPACITY_MIN, OPACITY_MAX);
  if (opacity === null) {
    errors.opacity = `${OPACITY_MIN}〜${OPACITY_MAX} の整数を入れてください`;
  }

  if (Object.keys(errors).length > 0 || appearance === undefined || fontColor === null) {
    return { errors };
  }
  return {
    ok: {
      ...base,
      theme: values.theme,
      appearance,
      hotkey,
      fontSize: fontSize as number,
      fontFamily,
      fontColor,
      opacity: opacity as number,
      autostart: values.autostart,
      vimMode: values.vimMode,
      windowSize: { ...base.windowSize },
    },
  };
}

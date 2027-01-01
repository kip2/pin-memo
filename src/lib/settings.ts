// 設定の型と既定値。core（crates/core/src/settings.rs）と同じ形（詳細設計 4.2）。
import type { AppearanceMode } from './appearance';
import { DEFAULT_SHORTCUTS, type ShortcutMap } from './memoShortcuts';

export interface WindowSize {
  width: number;
  height: number;
}

export interface Settings {
  version: number;
  theme: string;
  appearance: AppearanceMode;
  hotkey: string;
  saveDir: string | null;
  fontSize: number;
  fontFamily: string;
  /** "theme"（テーマに合わせる）か #rrggbb（F-016） */
  fontColor: string;
  opacity: number;
  autostart: boolean;
  /** メモのウィンドウを常に最前面に置くか（F-002。Q-028。切り替えはメモのキー・トレイ） */
  alwaysOnTop: boolean;
  windowSize: WindowSize;
  /** メモの中で効くキー（F-018・F-019。Q-030。変えるのはショートカットキーのウィンドウだけ） */
  shortcuts: ShortcutMap;
  /** Vim モード（実験。F-020。Q-036）。既定は切る */
  vimMode: boolean;
  /** vimrc のファイル（絶対パス）。null は設定フォルダの vimrc（F-021。変えるのは「ファイルを選ぶ…」だけ） */
  vimrcPath: string | null;
}

export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 32;
export const FONT_FAMILY_MAX = 64;
export const SYSTEM_FONT = 'system';
export const DEFAULT_HOTKEY = 'Super+Shift+E';

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  theme: 'mono',
  appearance: 'system',
  hotkey: DEFAULT_HOTKEY,
  saveDir: null,
  fontSize: 14,
  fontFamily: SYSTEM_FONT,
  fontColor: 'theme',
  opacity: 100,
  autostart: false,
  alwaysOnTop: true,
  windowSize: { width: 320, height: 240 },
  shortcuts: DEFAULT_SHORTCUTS,
  vimMode: false,
  vimrcPath: null,
};

/** CSS の font-family に入れる値。"system" は OS の標準フォント。 */
export function fontStack(fontFamily: string): string {
  const system = "system-ui, 'Segoe UI', 'Yu Gothic UI', 'Meiryo', sans-serif";
  if (fontFamily === SYSTEM_FONT) return system;
  return `'${fontFamily.replace(/['\\]/g, '')}', ${system}`;
}

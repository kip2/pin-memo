// キーの表示（F-010・F-019）。キーの文字列は core が正規化した形（Super+Shift+E）。

export type Platform = 'windows' | 'mac' | 'linux';

const NAMES: Record<Platform, Record<string, string>> = {
  windows: { super: 'Win', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift' },
  mac: { super: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧' },
  linux: { super: 'Super', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift' },
};

/** どの OS でも同じ名前（矢印は記号、Esc はそのまま。Q-030） */
const KEY_NAMES: Record<string, string> = {
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  esc: 'Esc',
};

export const UNSET_LABEL = '（キー未設定）';

export function detectPlatform(userAgent: string): Platform {
  if (/Windows/i.test(userAgent)) return 'windows';
  if (/Mac OS X|Macintosh/i.test(userAgent)) return 'mac';
  return 'linux';
}

/** 表示の文字列。空にはならず、同じキーなら同じ表示になる。 */
export function hotkeyLabel(hotkey: string, platform: Platform): string {
  const parts = hotkey
    .split('+')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return UNSET_LABEL;
  const names = NAMES[platform];
  const shown = parts.map((p) => {
    const l = p.toLowerCase();
    return names[l] ?? KEY_NAMES[l] ?? p.toUpperCase();
  });
  return shown.join(platform === 'mac' ? '' : '+');
}

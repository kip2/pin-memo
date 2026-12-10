// キーボードの入力をキーの文字列（Super+Shift+E の形）にする（ショートカットキーのウィンドウ・メモの判定）。

export interface KeyLike {
  code: string;
  /** 押して出た文字（記号のキーの判定に使う。Q-030） */
  key?: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** 記号のキーの物理キー（code）→ 英語配列の刻印（core の hotkey::SYMBOLS と同じ 11 個） */
export const SYMBOL_CODES: Readonly<Record<string, string>> = {
  Equal: '=',
  Minus: '-',
  Semicolon: ';',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Backquote: '`',
};

const ARROWS: Readonly<Record<string, string>> = {
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
};

/** 主キーの名前。修飾キーだけ・対応していないキーは null。 */
export function mainKeyFromCode(code: string): string | null {
  let m = /^Key([A-Z])$/.exec(code);
  if (m?.[1]) return m[1];
  m = /^Digit([0-9])$/.exec(code);
  if (m?.[1]) return m[1];
  m = /^F([1-9]|1[0-9]|2[0-4])$/.exec(code);
  if (m?.[1]) return `F${m[1]}`;
  if (code === 'Space') return 'Space';
  if (code === 'Escape') return 'Esc';
  return ARROWS[code] ?? SYMBOL_CODES[code] ?? null;
}

/** 修飾キーの部分（Super・Ctrl・Alt・Shift の順） */
export function modifierNames(ev: KeyLike): string[] {
  const mods: string[] = [];
  if (ev.metaKey) mods.push('Super');
  if (ev.ctrlKey) mods.push('Ctrl');
  if (ev.altKey) mods.push('Alt');
  if (ev.shiftKey) mods.push('Shift');
  return mods;
}

/** 押されたキーをキーの文字列にする。主キーがなければ null。順は Super・Ctrl・Alt・Shift。 */
export function hotkeyFromEvent(ev: KeyLike): string | null {
  const key = mainKeyFromCode(ev.code);
  if (key === null) return null;
  return [...modifierNames(ev), key].join('+');
}

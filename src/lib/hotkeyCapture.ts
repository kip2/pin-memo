// 設定画面のキー入力欄: 押されたキーをキーの文字列（Super+Shift+E の形）にする。

export interface KeyLike {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** 主キーの名前。修飾キーだけ・対応していないキーは null。 */
export function mainKeyFromCode(code: string): string | null {
  let m = /^Key([A-Z])$/.exec(code);
  if (m?.[1]) return m[1];
  m = /^Digit([0-9])$/.exec(code);
  if (m?.[1]) return m[1];
  m = /^F([1-9]|1[0-9]|2[0-4])$/.exec(code);
  if (m?.[1]) return `F${m[1]}`;
  if (code === 'Space') return 'Space';
  return null;
}

/** 押されたキーをキーの文字列にする。主キーがなければ null。順は Super・Ctrl・Alt・Shift。 */
export function hotkeyFromEvent(ev: KeyLike): string | null {
  const key = mainKeyFromCode(ev.code);
  if (key === null) return null;
  const mods: string[] = [];
  if (ev.metaKey) mods.push('Super');
  if (ev.ctrlKey) mods.push('Ctrl');
  if (ev.altKey) mods.push('Alt');
  if (ev.shiftKey) mods.push('Shift');
  return [...mods, key].join('+');
}

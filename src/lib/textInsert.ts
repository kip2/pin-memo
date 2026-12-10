// 本文のカーソルの位置に文字を入れる（日付・時刻のキー。Q-030）。
// ブラウザの insertText の操作で入れるので、元に戻す（Ctrl+Z）で消せる。

export interface InsertTarget {
  value: string;
  selectionStart: number | null;
  selectionEnd: number | null;
  setRangeText(text: string, start: number, end: number, mode: 'end'): void;
  dispatchEvent(ev: Event): boolean;
}

export interface CommandDoc {
  execCommand?(command: string, showUi: boolean, value: string): boolean;
}

/**
 * 選んでいる範囲を text に置き換える（選んでいなければカーソルの位置に入れる）。
 * insertText が使えなければ setRangeText で入れ、input の知らせを出して保存させる。
 * どちらで入れたかを返す（'command' なら元に戻せる）。
 */
export function insertAtCursor(
  target: InsertTarget,
  text: string,
  doc: CommandDoc,
): 'command' | 'range' {
  let ok = false;
  try {
    ok = doc.execCommand?.('insertText', false, text) === true;
  } catch {
    ok = false;
  }
  if (ok) return 'command';
  const start = target.selectionStart ?? target.value.length;
  const end = target.selectionEnd ?? start;
  target.setRangeText(text, start, end, 'end');
  target.dispatchEvent(new Event('input', { bubbles: true }));
  return 'range';
}

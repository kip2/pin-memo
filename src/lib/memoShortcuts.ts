// メモのウィンドウの中だけで効くショートカットキー（F-002・F-017。Q-028）。
// どこからでも効くキー（表示・非表示）とは別で、キーは固定（設定では変えない）。
import type { KeyLike } from './hotkeyCapture';

export type MemoShortcut = 'alwaysOnTop' | 'fullscreen';

export interface MemoShortcutDef {
  action: MemoShortcut;
  /** キーの文字列（hotkeyLabel で表示する形。Super・Ctrl・Alt・Shift の順） */
  keys: string;
  /** 設定画面の一覧に出す名前 */
  label: string;
}

/** 一覧の順に並べる。 */
export const MEMO_SHORTCUTS: readonly MemoShortcutDef[] = [
  { action: 'alwaysOnTop', keys: 'Ctrl+Alt+T', label: '常に最前面の切り替え' },
  { action: 'fullscreen', keys: 'F11', label: '全画面の切り替え' },
];

/**
 * 押されたキーがメモのショートカットなら、その動きを返す。
 * 文字ではなく物理キー（code）で見る（Alt を押すと key の文字が変わる配列があるため）。
 * 修飾キーはちょうどその組み合わせのときだけ（Ctrl+Alt+Shift+T などは違う）。
 */
export function memoShortcutFromEvent(ev: KeyLike): MemoShortcut | null {
  const { ctrlKey: c, altKey: a, shiftKey: s, metaKey: m } = ev;
  if (ev.code === 'KeyT' && c && a && !s && !m) return 'alwaysOnTop';
  if (ev.code === 'F11' && !c && !a && !s && !m) return 'fullscreen';
  return null;
}

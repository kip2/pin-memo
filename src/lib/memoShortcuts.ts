// メモの中だけで効くショートカットキー（F-002・F-017・F-018。Q-028・Q-030）。
// どこからでも効くキー（表示・非表示）とは別。キーは設定の shortcuts に持ち、ショートカットキーの
// ウィンドウで変えられる（F-019）。操作の ID・既定のキーは core（crates/core/src/shortcuts.rs）と同じ。
import { type KeyLike, mainKeyFromCode, SYMBOL_CODES } from './hotkeyCapture';

export type MemoShortcut =
  | 'alwaysOnTop'
  | 'fullscreen'
  | 'fontLarger'
  | 'fontSmaller'
  | 'fontReset'
  | 'opacityUp'
  | 'opacityDown'
  | 'toggleScheme'
  | 'insertDate'
  | 'insertTime'
  | 'openSettings'
  | 'hideMemo';

/** 操作の ID → キーの文字列（空の文字列は「なし」） */
export type ShortcutMap = Record<MemoShortcut, string>;

export interface MemoShortcutDef {
  action: MemoShortcut;
  /** 既定のキー（hotkeyLabel で表示する形。Super・Ctrl・Alt・Shift の順。空の文字列は「なし」） */
  defaultKeys: string;
  /** 一覧に出す名前 */
  label: string;
}

/** 表示・非表示のキー（グローバル）を変えるときの ID（core の shortcuts::VISIBILITY_ID と同じ） */
export const VISIBILITY_ID = 'toggleVisibility';
export const VISIBILITY_LABEL = 'メモの表示・非表示';

/** 一覧の順に並べる（core の Action::ALL と同じ順）。 */
export const MEMO_SHORTCUTS: readonly MemoShortcutDef[] = [
  { action: 'alwaysOnTop', defaultKeys: 'Ctrl+Alt+T', label: '常に最前面の切り替え' },
  { action: 'fullscreen', defaultKeys: 'F11', label: '全画面の切り替え' },
  { action: 'fontLarger', defaultKeys: 'Ctrl+=', label: '文字を大きく' },
  { action: 'fontSmaller', defaultKeys: 'Ctrl+-', label: '文字を小さく' },
  { action: 'fontReset', defaultKeys: 'Ctrl+0', label: '文字を元の大きさに' },
  { action: 'opacityUp', defaultKeys: 'Ctrl+Alt+Up', label: '透明度を濃く（10%）' },
  { action: 'opacityDown', defaultKeys: 'Ctrl+Alt+Down', label: '透明度を薄く（10%）' },
  { action: 'toggleScheme', defaultKeys: 'Ctrl+Shift+L', label: 'ライト・ダークの切り替え' },
  { action: 'insertDate', defaultKeys: 'Ctrl+;', label: '今日の日付を入れる' },
  { action: 'insertTime', defaultKeys: 'Ctrl+Shift+;', label: '今の時刻を入れる' },
  { action: 'openSettings', defaultKeys: 'Ctrl+,', label: '設定を開く' },
  // 既定はなし（Q-037。Esc は Vim モードなどとぶつかるため外した）
  { action: 'hideMemo', defaultKeys: '', label: 'メモを隠す' },
];

export const DEFAULT_SHORTCUTS: ShortcutMap = Object.fromEntries(
  MEMO_SHORTCUTS.map((d) => [d.action, d.defaultKeys]),
) as ShortcutMap;

/** 押しっぱなしで繰り返してよい操作（文字の大きさ・透明度） */
const REPEATABLE: ReadonlySet<MemoShortcut> = new Set([
  'fontLarger',
  'fontSmaller',
  'opacityUp',
  'opacityDown',
]);

export function isRepeatable(action: MemoShortcut): boolean {
  return REPEATABLE.has(action);
}

export function memoShortcutLabel(action: string): string | null {
  if (action === VISIBILITY_ID) return VISIBILITY_LABEL;
  return MEMO_SHORTCUTS.find((d) => d.action === action)?.label ?? null;
}

interface ParsedKeys {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  /** 主キーの名前（mainKeyFromCode と同じ形。大文字・Esc・Up・記号など） */
  key: string;
}

const MODIFIERS = new Set(['super', 'ctrl', 'alt', 'shift']);
const SYMBOLS = new Set(Object.values(SYMBOL_CODES));

/** キーの文字列を分ける（正規化した形を前提にする。読めなければ null） */
export function parseKeys(keys: string): ParsedKeys | null {
  const parts = keys.split('+').map((p) => p.trim());
  if (parts.length === 0 || parts.some((p) => p === '')) return null;
  const main = parts[parts.length - 1] as string;
  const mods = parts.slice(0, -1).map((p) => p.toLowerCase());
  if (mods.some((m) => !MODIFIERS.has(m)) || MODIFIERS.has(main.toLowerCase())) return null;
  return {
    ctrl: mods.includes('ctrl'),
    alt: mods.includes('alt'),
    shift: mods.includes('shift'),
    meta: mods.includes('super'),
    key: main,
  };
}

const sameMods = (p: ParsedKeys, ev: KeyLike, ignoreShift = false) =>
  p.ctrl === ev.ctrlKey &&
  p.alt === ev.altKey &&
  p.meta === ev.metaKey &&
  (ignoreShift || p.shift === ev.shiftKey);

/**
 * 押されたキーがメモのショートカットなら、その動きを返す（Q-030）。
 * 1. 物理キー（code）と修飾キーがちょうど合うもの（Alt を押すと key の文字が変わる配列があるため）。
 * 2. 無ければ、記号のキーだけ、押して出た文字（key）で合わせる（Shift は見ない）。
 *    日本語配列の Ctrl+=（Shift+- の位置）を刻印のとおりに押して効かせるため。
 */
export function memoShortcutFromEvent(ev: KeyLike, map: ShortcutMap): MemoShortcut | null {
  const pressed = mainKeyFromCode(ev.code);
  const entries = MEMO_SHORTCUTS.map(
    (d) => [d.action, parseKeys(map[d.action] ?? '')] as const,
  ).filter((e): e is readonly [MemoShortcut, ParsedKeys] => e[1] !== null);
  if (pressed !== null) {
    for (const [action, p] of entries) {
      if (p.key === pressed && sameMods(p, ev)) return action;
    }
  }
  if (ev.key !== undefined && SYMBOLS.has(ev.key)) {
    for (const [action, p] of entries) {
      if (SYMBOLS.has(p.key) && p.key === ev.key && sameMods(p, ev, true)) return action;
    }
  }
  return null;
}

/** 今日の日付（`2026-12-11`。PC の時刻） */
export function dateStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 今の時刻（`14:05`。24 時間。PC の時刻） */
export function timeStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

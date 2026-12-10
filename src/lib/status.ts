// メモのウィンドウの下のステータスバーに出す文字（Q-027、詳細設計 2.3）。

/**
 * 保存の状態。
 * - loading: 起動してメモを読んでいる
 * - saved: 入力はすべて保存の要求を送り終えた
 * - saving: 入力が止まるのを待っている、または保存の要求を送っている
 * - failed: 保存できなかった（知らせが出ている）
 * - readonly: メモを読み込めず、上書きしないよう入力を止めている
 */
export type SaveState = 'loading' | 'saved' | 'saving' | 'failed' | 'readonly';

const SAVE_STATE_LABELS: Record<SaveState, string> = {
  loading: '読み込み中…',
  saved: '保存済み',
  saving: '保存中…',
  failed: '保存できませんでした',
  readonly: '編集できません',
};

export function saveStateLabel(state: SaveState): string {
  return SAVE_STATE_LABELS[state];
}

/** 文字数（Unicode のコードポイントで数える。改行も 1 文字）。配列を作らずに数える。 */
export function countChars(text: string): number {
  let n = 0;
  for (const _ of text) n++;
  return n;
}

const NUMBER = new Intl.NumberFormat('ja-JP');

/** 「1,234 文字」 */
export function charCountLabel(count: number): string {
  return `${NUMBER.format(count)} 文字`;
}

/** 「v0.1.0」。取れなかったら空 */
export function versionLabel(version: string | null): string {
  return version ? `v${version}` : '';
}

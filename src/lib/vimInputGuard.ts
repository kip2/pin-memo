// 挿入以外のモードで本文の変更を捨てる関所（F-022。Q-036、詳細設計 9.5）。CodeMirror の
// transactionFilter にする。Vim モードの入れ物（src/memo/vimEditor.ts）だけが使い、あとから読み込む
// かたまりに入る（メモの画面の最初の JS には入らない）。
import { Annotation, EditorState, type Extension, Transaction } from '@codemirror/state';
import { blocksChange } from './vimConfig';

/**
 * pin-memo が入れる変更の印。どのモードでも通す。
 * load は読み込み・入れ物の切り替え（保存の要求を出さない）、insert は日付・時刻の入力（保存する）
 */
export const pinMemoChange = Annotation.define<'load' | 'insert'>();

export interface GuardSource {
  /** 挿入モード（置き換えモードを含む）か */
  insertMode(): boolean;
  /** IME の変換の途中か */
  composing(): boolean;
}

export function inputGuard(src: GuardSource): Extension {
  return EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged) return tr;
    const ev = tr.annotation(Transaction.userEvent);
    const block = blocksChange({
      insertMode: src.insertMode(),
      composing: src.composing(),
      allowed: tr.annotation(pinMemoChange) !== undefined,
      userEvents: ev === undefined ? [] : [ev],
    });
    return block ? [] : tr;
  });
}

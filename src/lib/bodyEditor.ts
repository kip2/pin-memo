// 本文の入れ物（Q-036、詳細設計 9.2）。Vim モードを切っているときは今の textarea、入れているときは
// CodeMirror（src/memo/vimEditor.ts。あとから読み込む）。メモの画面（main.ts）はこの形だけを使う。
import { type CommandDoc, insertAtCursor } from './textInsert';

export interface BodyEditor {
  /** 本文の全体（保存するときだけ読む。打つたびには読まない） */
  getText(): string;
  /** 本文を置き換える（読み込み・入れ物の切り替え。元に戻すの履歴には入れない） */
  setText(text: string): void;
  /** カーソルの位置に文字を入れる（選んでいれば置き換え。元に戻せる形で） */
  insertText(text: string): void;
  setReadOnly(readOnly: boolean): void;
  focus(): void;
  /** 本文にフォーカスがあるか */
  hasFocus(): boolean;
  /** カーソルの位置（先頭からの文字数。UTF-16 の位置） */
  cursor(): number;
  setCursor(pos: number): void;
  /** 片付ける（textarea は隠すだけ） */
  destroy(): void;
}

/** 今の textarea を本文の入れ物にする */
export function textareaEditor(ta: HTMLTextAreaElement, doc: CommandDoc & Document): BodyEditor {
  return {
    getText: () => ta.value,
    setText(text) {
      ta.value = text;
    },
    insertText(text) {
      ta.focus();
      insertAtCursor(ta, text, doc);
    },
    setReadOnly(readOnly) {
      ta.readOnly = readOnly;
    },
    focus: () => ta.focus(),
    hasFocus: () => doc.activeElement === ta,
    cursor: () => ta.selectionStart ?? ta.value.length,
    setCursor(pos) {
      const p = Math.max(0, Math.min(pos, ta.value.length));
      ta.setSelectionRange(p, p);
    },
    destroy() {
      ta.hidden = true;
    },
  };
}

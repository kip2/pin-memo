// ショートカットキーのウィンドウの入力モード（Q-030）: 押されたキーをどう扱うかを決める（DOM に触らない）。
import { hotkeyFromEvent, type KeyLike, mainKeyFromCode, modifierNames } from './hotkeyCapture';
import { hotkeyLabel, type Platform } from './hotkeyLabel';

/** 入力モードの欄に出す案内 */
export const CAPTURE_PROMPT = 'キーを押してください';
/** 入力モードの行の下に出す案内 */
export const CAPTURE_HINT = 'Esc でやめる（ほかの場所を押してもやめます）';
export const UNSUPPORTED_KEY = 'このキーは使えません';

export type CaptureStep =
  /** Esc: やめる（元のまま） */
  | { kind: 'cancel' }
  /** Tab: 入力モードのまま、ブラウザに任せる（フォーカスが動けばやめる） */
  | { kind: 'pass' }
  /** 修飾キーだけ・使えないキー: 待つ。欄に出す文字 */
  | { kind: 'pending'; label: string }
  /** 主キーが押された: このキーで決める */
  | { kind: 'done'; keys: string };

const MODIFIER_CODE = /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$|^AltGraph$/;

/** 入力モードで押されたキーの扱い。 */
export function captureStep(ev: KeyLike, platform: Platform): CaptureStep {
  const plain = !ev.ctrlKey && !ev.altKey && !ev.shiftKey && !ev.metaKey;
  if (ev.code === 'Escape' && plain) return { kind: 'cancel' };
  if (ev.code === 'Tab') return { kind: 'pass' };
  if (MODIFIER_CODE.test(ev.code)) {
    const mods = modifierNames(ev);
    return {
      kind: 'pending',
      label: mods.length === 0 ? CAPTURE_PROMPT : `${hotkeyLabel(mods.join('+'), platform)}+…`,
    };
  }
  const keys = hotkeyFromEvent(ev);
  if (keys === null || mainKeyFromCode(ev.code) === null) {
    return { kind: 'pending', label: UNSUPPORTED_KEY };
  }
  return { kind: 'done', keys };
}

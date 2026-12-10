// 起動のあとで場面に合わせる（プレビュー用。Q-026）。画面のコードより後に読み込まれる。
import { SYMBOL_CODES } from '../../src/lib/hotkeyCapture';
import { emitFake } from './fakeEvent';
import { scene } from './scene';

/** `Ctrl+Alt+T` → keydown の中身（ショートカットキーのウィンドウの入力モードの見本。Q-030） */
function keyEvent(keys: string): KeyboardEventInit {
  const parts = keys.split('+');
  const main = parts.pop() ?? '';
  const mods = new Set(parts.map((p) => p.toLowerCase()));
  const symbol = Object.entries(SYMBOL_CODES).find(([, s]) => s === main)?.[0];
  const code =
    main === ''
      ? mods.has('ctrl')
        ? 'ControlLeft'
        : 'AltLeft'
      : /^[A-Z]$/.test(main)
        ? `Key${main}`
        : /^\d$/.test(main)
          ? `Digit${main}`
          : (symbol ?? main);
  return {
    code,
    key: main,
    ctrlKey: mods.has('ctrl'),
    altKey: mods.has('alt'),
    shiftKey: mods.has('shift'),
    metaKey: mods.has('super'),
    bubbles: true,
    cancelable: true,
  };
}

// 画面のコードの start() が終わるのを待ってから動かす
setTimeout(() => {
  if (scene.notice === 'save') {
    emitFake('save-error', { message: 'ディスクがいっぱいです（見本）' });
  }
  if (scene.capture !== null) {
    document.getElementById(`change-${scene.capture}`)?.click();
    if (scene.press !== null) {
      document.dispatchEvent(new KeyboardEvent('keydown', keyEvent(scene.press)));
    }
  }
  if (!scene.focus && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  document.documentElement.dataset.previewReady = '1';
}, 300);

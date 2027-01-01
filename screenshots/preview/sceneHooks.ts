// 起動のあとで場面に合わせる（プレビュー用。Q-026・Q-027・Q-030）。画面のコードより後に読み込まれる。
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

/** 設定画面での操作を 1 つ行う（scene.ts の steps）。 */
function step(s: string) {
  const [kind, value = ''] = s.split(':');
  const select = (id: string) => {
    const el = document.getElementById(id) as HTMLSelectElement | null;
    if (!el) return;
    el.value = value;
    el.dispatchEvent(new Event('change'));
  };
  if (kind === 'font') select('font-color');
  else if (kind === 'theme') select('theme');
  else if (kind === 'mode') document.getElementById(`appearance-${value}`)?.click();
}

/** 操作を 1 つずつ、保存と再描画（settings-changed）が終わるのを待ちながら行う。 */
async function runSteps() {
  for (const s of scene.steps) {
    step(s);
    await new Promise((r) => setTimeout(r, 100));
  }
}

// 画面のコードの start() が終わるのを待ってから動かす
setTimeout(async () => {
  await runSteps();
  if (scene.notice === 'save') {
    emitFake('save-error', { message: 'ディスクがいっぱいです（見本）' });
  }
  if (scene.capture !== null) {
    document.getElementById(`change-${scene.capture}`)?.click();
    if (scene.press !== null) {
      document.dispatchEvent(new KeyboardEvent('keydown', keyEvent(scene.press)));
    }
  }
  // Vim モード（Q-036）: CodeMirror を読み込み終えてから、キーを送る
  if (scene.settings.vimMode && scene.vimKeys !== '') {
    await new Promise((r) => setTimeout(r, 200));
    const content = document.querySelector('.cm-content');
    if (content instanceof HTMLElement) {
      content.focus();
      for (const key of scene.vimKeys) {
        content.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
        );
      }
    }
  }
  const text = document.getElementById('memo-text');
  if (text instanceof HTMLTextAreaElement) {
    if (scene.type) {
      // 打ったことにする（保存の要求は save=hang なら返事が来ず、「保存中…」のまま）
      text.value += '\n追記した行';
      text.dispatchEvent(new Event('input'));
    }
    if (scene.scroll === 'end') text.scrollTop = text.scrollHeight;
  }
  if (!scene.focus && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  document.documentElement.dataset.previewReady = '1';
}, 300);

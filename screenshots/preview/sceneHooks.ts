// 起動のあとで場面に合わせる（プレビュー用。Q-026・Q-027）。画面のコードより後に読み込まれる。
import { emitFake } from './fakeEvent';
import { scene } from './scene';

// 画面のコードの start() が終わるのを待ってから動かす
setTimeout(() => {
  if (scene.notice === 'save') {
    emitFake('save-error', { message: 'ディスクがいっぱいです（見本）' });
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

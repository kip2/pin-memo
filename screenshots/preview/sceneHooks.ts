// 起動のあとで場面に合わせる（プレビュー用。Q-026）。画面のコードより後に読み込まれる。
import { emitFake } from './fakeEvent';
import { scene } from './scene';

// 画面のコードの start() が終わるのを待ってから動かす
setTimeout(() => {
  if (scene.notice === 'save') {
    emitFake('save-error', { message: 'ディスクがいっぱいです（見本）' });
  }
  if (!scene.focus && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  document.documentElement.dataset.previewReady = '1';
}, 300);

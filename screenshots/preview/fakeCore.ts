// @tauri-apps/api/core の偽物（プレビュー用。Q-026）。見本の設定とメモを返す。設定の保存は、
// 本物の接続層と同じく settings-changed を送り返す（ファイルには書かない）。
import { COMMANDS } from '../../src/lib/ipc';
import type { Settings } from '../../src/lib/settings';
import { emitFake } from './fakeEvent';
import { scene } from './scene';

export function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const answer = (v: unknown) => Promise.resolve(v as T);
  switch (cmd) {
    case COMMANDS.loadMemo:
      if (scene.notice === 'load') return Promise.reject(new Error('読み込めません（見本）'));
      return answer({ text: scene.text, notice: null });
    case COMMANDS.getSettings:
      return answer(scene.settings);
    case COMMANDS.hotkeyStatus:
      return answer({ hotkey: scene.settings.hotkey, registered: scene.notice !== 'hotkey' });
    case COMMANDS.updateSettings: {
      scene.settings = args?.settings as Settings;
      setTimeout(() => emitFake('settings-changed', scene.settings), 0);
      return answer({ hotkeyRegistered: true, errors: [] });
    }
    case COMMANDS.perfMark:
      return answer(false);
    case COMMANDS.chooseSaveDir:
      return answer(null);
    default:
      // save_memo・open_settings・flush_done・settings_ready は何もしない
      return answer(undefined);
  }
}

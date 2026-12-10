// @tauri-apps/api/core の偽物（プレビュー用。Q-026）。見本の設定とメモを返し、保存は何もしない。
import { COMMANDS } from '../../src/lib/ipc';
import { scene } from './scene';

export function invoke<T>(cmd: string, _args?: Record<string, unknown>): Promise<T> {
  const answer = (v: unknown) => Promise.resolve(v as T);
  switch (cmd) {
    case COMMANDS.loadMemo:
      if (scene.notice === 'load') return Promise.reject(new Error('読み込めません（見本）'));
      return answer({ text: scene.text, notice: null });
    case COMMANDS.getSettings:
      return answer(scene.settings);
    case COMMANDS.hotkeyStatus:
      return answer({ hotkey: scene.settings.hotkey, registered: scene.notice !== 'hotkey' });
    case COMMANDS.updateSettings:
      return answer({ hotkeyRegistered: true, errors: [] });
    case COMMANDS.perfMark:
      return answer(false);
    case COMMANDS.chooseSaveDir:
      return answer(null);
    case COMMANDS.getAlwaysOnTop:
    case COMMANDS.toggleAlwaysOnTop:
      return answer(scene.settings.alwaysOnTop);
    case COMMANDS.toggleFullscreen:
      return answer(false);
    default:
      // save_memo・open_settings・flush_done は何もしない
      return answer(undefined);
  }
}
